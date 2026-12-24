// Executable reference for the rule of LRAT. The program must give the same verdict on every test file. It is more lenient
// about lines: a step may span some there, with comments between, and must stand on one line here.
// It is written for clarity, not speed, and shares no structure with the checker (maps, not a stamped table).

/** What the program says of the formula's file, before it names the reason. */
export const NOT_DIMACS = "the formula is not DIMACS text";
/** What the program says of the certificate's file, before it names the byte. */
export const NOT_LRAT = "the certificate is not LRAT";

export const MAX_SKIPPED_IDS = 1 << 24;
export const MAX_SKIPPED_VARIABLES = 1 << 24;

/** Solvers number variables with a signed 32-bit integer. */
const MAX_COUNT = 0x7fffffff;

/** The program stops reading a number whose digits but the last are above this. */
const MAX_LEADING_DIGITS = 2 ** 40;

export interface Literal {
  variable: number;
  negated: boolean;
}
export type Clause = Literal[];

/** `says` is what the program says too, and `line` is the certificate's. */
export type Verdict = { accepted: true } | { accepted: false; says: string; line: number };

export interface Resolvent {
  clause: number;
  hints: number[];
}

export type Step =
  | { kind: "add"; id: number; clause: Clause; hints: number[]; resolvents: Resolvent[] }
  | { kind: "delete"; ids: number[] };

export const linesOf = (text: string) => text.split(/\r?\n/);

/** Only spaces and tabs separate words, so `trim` and `\s`, which know more blanks, do not serve. */
const wordsOf = (line: string) => line.split(/[ \t]+/).filter((word) => word !== "");

const isBlankOrComment = (words: string[]) => words.length === 0 || words[0].startsWith("c");

const literalOf = (value: number): Literal => ({ variable: Math.abs(value), negated: value < 0 });

const isSame = (one: Literal, other: Literal) => one.variable === other.variable && one.negated === other.negated;

const opposite = (literal: Literal): Literal => ({ ...literal, negated: !literal.negated });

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
        current.push(literalOf(value));
      }
    }
  }
  return current.length === 0 ? clauses : undefined;
}

/** The formula of a DIMACS file. Undefined if a CR has no LF behind it, or unless the first line that is not a comment is `p cnf V C` and agrees with the body. */
export function parseDimacs(text: string): Clause[] | undefined {
  if (/\r(?!\n)/.test(text)) return undefined;
  const lines = linesOf(text);
  const headerIndex = lines.findIndex((line) => !isBlankOrComment(wordsOf(line)));
  if (headerIndex === -1) return undefined;
  const words = wordsOf(lines[headerIndex]);
  if (words.length !== 4 || words[0] !== "p" || words[1] !== "cnf") return undefined;
  if (!/^[0-9]+$/.test(words[2]) || !/^[0-9]+$/.test(words[3])) return undefined;
  if (Number(words[2]) > MAX_COUNT || Number(words[3]) > MAX_COUNT) return undefined;
  const clauses = parseClauses(lines.slice(headerIndex + 1));
  if (clauses === undefined || clauses.length !== Number(words[3])) return undefined;
  const largestVariable = clauses.flat().reduce((largest, literal) => Math.max(largest, literal.variable), 0);
  return largestVariable <= Number(words[2]) ? clauses : undefined;
}

/** The step on one line of LRAT text, "nothing" for a blank line or a comment, and undefined for a line that is no LRAT. */
export function parseStep(line: string): Step | "nothing" | undefined {
  const words = wordsOf(line);
  if (isBlankOrComment(words)) return "nothing";
  const isDeletion = words[1] === "d";
  const digits = isDeletion ? words.toSpliced(1, 1) : words;
  if (!digits.every((word) => /^-?[0-9]+$/.test(word))) return undefined;
  const numbers = digits.map(Number);
  if (numbers.some((value) => Math.trunc(Math.abs(value) / 10) > MAX_LEADING_DIGITS)) return undefined;
  const [id, ...rest] = numbers;
  if (id <= 0 || rest.pop() !== 0) return undefined;
  if (isDeletion) return rest.every((deleted) => deleted > 0) ? { kind: "delete", ids: rest } : undefined;

  const end = rest.indexOf(0);
  if (end === -1) return undefined;
  const literals = rest.slice(0, end);
  if (literals.some((value) => value > MAX_COUNT || value < -MAX_COUNT - 1)) return undefined;
  const hints: number[] = [];
  const resolvents: Resolvent[] = [];
  let group = hints;
  for (const hint of rest.slice(end + 1)) {
    if (hint === 0) return undefined;
    if (hint > 0) {
      group.push(hint);
      continue;
    }
    group = [];
    resolvents.push({ clause: -hint, hints: group });
  }
  return { kind: "add", id, clause: literals.map(literalOf), hints, resolvents };
}

export function checkFiles(dimacsText: string, lratText: string): Verdict {
  const formula = parseDimacs(dimacsText);
  if (formula === undefined) return { accepted: false, says: NOT_DIMACS, line: 0 };
  return check(formula, lratText);
}

const NO_CONFLICT = "the hints end without a conflict";

/** The clauses that a certificate has built up so far. */
class Store {
  readonly clauses = new Map<number, Clause>();
  private highestId: number;
  /** One above the largest variable of the formula and of the accepted steps. */
  private variableCount: number;

  constructor(formula: Clause[]) {
    formula.forEach((clause, index) => this.clauses.set(index + 1, clause));
    this.highestId = formula.length;
    this.variableCount = formula.flat().reduce((count, literal) => Math.max(count, literal.variable + 1), 0);
  }

  /** Why unit propagation over the hints gives no conflict with the clause's negation; undefined when it gives one. */
  private propagate(clause: Clause, hints: number[]): string | undefined {
    /** The sign of each variable's false literal. */
    const falseSigns = new Map<number, boolean>();
    const isFalse = (literal: Literal) => falseSigns.get(literal.variable) === literal.negated;
    const makeFalse = (literal: Literal) => falseSigns.set(literal.variable, literal.negated);
    for (const literal of clause) {
      if (isFalse(opposite(literal))) return undefined;
      makeFalse(literal);
    }
    for (const hint of hints) {
      const stored = this.clauses.get(hint);
      if (!stored) return `the hint ${hint} names no stored clause`;
      const open = stored.filter((literal) => !isFalse(literal));
      if (open.length === 0) return undefined;
      if (open.some((literal) => !isSame(literal, open[0]))) return `the hint ${hint} is not unit`;
      makeFalse(opposite(open[0]));
    }
    return NO_CONFLICT;
  }

  private resolve(step: Step & { kind: "add" }): string | undefined {
    if (step.clause.length === 0) return NO_CONFLICT;
    const pivot = opposite(step.clause[0]);
    for (const [id, stored] of this.clauses) {
      if (!stored.some((literal) => isSame(literal, pivot))) continue;
      const resolvent = [...step.clause, ...stored.filter((literal) => !isSame(literal, pivot))];
      const hints = [...step.hints, ...(step.resolvents.find(({ clause }) => clause === id)?.hints ?? [])];
      if (this.propagate(resolvent, hints)) return `${NO_CONFLICT}, and the resolvent with clause ${id} is not refuted`;
    }
    return undefined;
  }

  add(step: Step & { kind: "add" }): string | undefined {
    if (step.id <= this.highestId) return "a clause id does not increase";
    if (step.id - (this.highestId + 1) > MAX_SKIPPED_IDS) return "a step skips too many ids";
    const variableCount = step.clause.reduce((count, { variable }) => Math.max(count, variable + 1), this.variableCount);
    if (variableCount - 1 - this.variableCount > MAX_SKIPPED_VARIABLES) return "a step skips too many variables";
    let reason = this.propagate(step.clause, step.hints);
    if (reason === NO_CONFLICT) reason = this.resolve(step);
    if (reason) return reason;
    this.highestId = step.id;
    this.variableCount = variableCount;
    this.clauses.set(step.id, step.clause);
    return undefined;
  }
}

export function check(formula: Clause[], lratText: string): Verdict {
  if (formula.some((clause) => clause.length === 0)) return { accepted: true };
  const store = new Store(formula);
  const lines = linesOf(lratText);
  let position = 0;
  for (const [index, line] of lines.entries()) {
    const step = parseStep(line);
    if (step === "nothing") continue;
    if (step === undefined) return { accepted: false, says: NOT_LRAT, line: index + 1 };
    if (step.kind === "delete") {
      for (const id of step.ids) store.clauses.delete(id);
      position += step.ids.length;
      continue;
    }
    const reason = store.add(step);
    if (reason) return { accepted: false, says: `step ${position}, clause ${step.id}: ${reason}`, line: index + 1 };
    position++;
    if (step.clause.length === 0) return { accepted: true };
  }
  return { accepted: false, says: "the certificate ends without the empty clause", line: lines.length };
}
