// Executable reference for the rule of the LRAT subset. The program must give the same verdict on every test file. It is more
// lenient about line breaks: a step may span lines there, and must stand on one line here.
// It is written for clarity, not speed, and shares no structure with the checker (maps, not a stamped table).

export const Rejection = {
  IdNotIncreasing: "IdNotIncreasing",
  TooManySkippedIds: "TooManySkippedIds",
  UnknownVariable: "UnknownVariable",
  UnknownHint: "UnknownHint",
  HintNotUnit: "HintNotUnit",
  NoConflict: "NoConflict",
  NegativeHint: "NegativeHint",
  Malformed: "Malformed",
  BadDimacs: "BadDimacs",
  NoEmptyClause: "NoEmptyClause",
} as const;
export type Rejection = (typeof Rejection)[keyof typeof Rejection];

export const MAX_SKIPPED_IDS = 1 << 24;

/** Solvers number variables with a signed 32-bit integer. */
const MAX_COUNT = 0x7fffffff;

export interface Literal {
  variable: number;
  negated: boolean;
}
export type Clause = Literal[];

export type Verdict = { accepted: true } | { accepted: false; reason: Rejection; line: number };

export type Step =
  | { kind: "add"; id: number; clause: Clause; hints: number[] }
  | { kind: "delete"; ids: number[] };

const linesOf = (text: string) => text.split(/\r?\n/);

/** Only spaces and tabs separate words, so `trim` and `\s`, which know more blanks, do not serve. */
const wordsOf = (line: string) => line.split(/[ \t]+/).filter((word) => word !== "");

const isBlankOrComment = (words: string[]) => words.length === 0 || words[0].startsWith("c");

/** The clauses of the lines after the header; undefined when a word is not a number or the last clause is not closed. */
export function parseClauses(lines: string[]): Clause[] | undefined {
  const clauses: Clause[] = [];
  let current: Clause = [];
  for (const line of lines) {
    const words = wordsOf(line);
    if (isBlankOrComment(words)) continue;
    for (const token of words) {
      if (!/^-?[0-9]+$/.test(token)) return undefined;
      const value = Number(token);
      if (Math.abs(value) > 0xffffffff) return undefined;
      if (value === 0) {
        clauses.push(current);
        current = [];
      } else {
        current.push({ variable: Math.abs(value), negated: value < 0 });
      }
    }
  }
  return current.length === 0 ? clauses : undefined;
}

/** The formula of a DIMACS file, or undefined unless the first line that is not a comment is `p cnf V C` and agrees with the body. */
export function parseDimacs(text: string): Clause[] | undefined {
  const lines = linesOf(text);
  const headerIndex = lines.findIndex((line) => !isBlankOrComment(wordsOf(line)));
  if (headerIndex === -1) return undefined;
  const words = wordsOf(lines[headerIndex]);
  if (words.length !== 4 || words[0] !== "p" || words[1] !== "cnf") return undefined;
  if (!/^[0-9]+$/.test(words[2]) || !/^[0-9]+$/.test(words[3])) return undefined;
  if (Number(words[2]) > MAX_COUNT || Number(words[3]) > MAX_COUNT) return undefined;
  const clauses = parseClauses(lines.slice(headerIndex + 1));
  if (clauses === undefined || clauses.length !== Number(words[3])) return undefined;
  const largestVariable = Math.max(0, ...clauses.flat().map((literal) => literal.variable));
  return largestVariable <= Number(words[2]) ? clauses : undefined;
}

/** Returns the steps, or the line number of the first line that is not in the text subset. */
export function parseLrat(text: string): Step[] | { malformedLine: number } {
  const steps: Step[] = [];
  const lines = linesOf(text);
  for (let index = 0; index < lines.length; index++) {
    const tokens = wordsOf(lines[index]);
    if (isBlankOrComment(tokens)) continue;
    const digits = tokens.filter((token, position) => position !== 1 || token !== "d");
    const numbers = digits.map(Number);
    if (!digits.every((token) => /^-?[0-9]+$/.test(token)) || numbers.length < 2 || numbers[numbers.length - 1] !== 0) {
      return { malformedLine: index + 1 };
    }
    if (tokens[1] === "d") {
      steps.push({ kind: "delete", ids: numbers.slice(1, -1) });
      continue;
    }
    const firstZero = numbers.indexOf(0, 1);
    if (firstZero === numbers.length - 1) return { malformedLine: index + 1 };
    const clause = numbers.slice(1, firstZero).map((value) => ({ variable: Math.abs(value), negated: value < 0 }));
    steps.push({ kind: "add", id: numbers[0], clause, hints: numbers.slice(firstZero + 1, -1) });
  }
  return steps;
}

export function checkFiles(dimacsText: string, lratText: string): Verdict {
  const formula = parseDimacs(dimacsText);
  if (formula === undefined) return { accepted: false, reason: Rejection.BadDimacs, line: 0 };
  return check(formula, lratText);
}

export function check(formula: Clause[], lratText: string): Verdict {
  const store = new Map<number, Clause>();
  formula.forEach((clause, index) => store.set(index + 1, clause));
  let highestId = formula.length;
  const variableCount = Math.max(-1, ...formula.flat().map((literal) => literal.variable)) + 1;
  if (formula.some((clause) => clause.length === 0)) return { accepted: true };

  const steps = parseLrat(lratText);
  if ("malformedLine" in steps) return { accepted: false, reason: Rejection.Malformed, line: steps.malformedLine };

  for (const [index, step] of steps.entries()) {
    const reject = (reason: Rejection): Verdict => ({ accepted: false, reason, line: index + 1 });
    if (step.kind === "delete") {
      for (const id of step.ids) store.delete(id);
      continue;
    }
    if (step.id <= highestId) return reject(Rejection.IdNotIncreasing);
    if (step.id - (highestId + 1) > MAX_SKIPPED_IDS) return reject(Rejection.TooManySkippedIds);
    highestId = step.id;

    const values = new Map<number, boolean>();
    const record = (variable: number, value: boolean): Rejection | undefined => {
      if (variable >= variableCount) return Rejection.UnknownVariable;
      values.set(variable, value);
      return undefined;
    };
    for (const literal of step.clause) {
      const unknown = record(literal.variable, literal.negated);
      if (unknown) return reject(unknown);
    }

    let conflict = false;
    for (const hint of step.hints) {
      if (hint < 0) return reject(Rejection.NegativeHint);
      const stored = store.get(hint);
      if (!stored) return reject(Rejection.UnknownHint);
      const open = stored.filter((literal) => values.get(literal.variable) !== literal.negated);
      const distinct = open.filter(
        (literal, position) =>
          open.findIndex((other) => other.variable === literal.variable && other.negated === literal.negated) === position,
      );
      if (distinct.length === 0) {
        conflict = true;
        break;
      }
      if (distinct.length > 1) return reject(Rejection.HintNotUnit);
      const unknown = record(distinct[0].variable, !distinct[0].negated);
      if (unknown) return reject(unknown);
    }
    if (!conflict) return reject(Rejection.NoConflict);

    store.set(step.id, step.clause);
    if (step.clause.length === 0) return { accepted: true };
  }
  return { accepted: false, reason: Rejection.NoEmptyClause, line: steps.length };
}
