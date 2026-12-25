// Usage: tsx differential.mts DIRECTORY=COUNT...   (for example solver=7)
// Checks every FILE.cnf with FILE.lrat, and changed copies of both, on the reference model. Each directory must hold as many
// certificates as COUNT says.
// - What the model accepts, lrat-trim must accept too when it checks every addition as the model does. One kind of change is
//   an exception, see `isOnlyOurs`. Its default mode, which skips the additions that no later step uses, is only counted.
// - Whatever the model or the program accepts, CaDiCaL must find unsatisfiable.
// - With UNSATCERT_PROGRAM set, the compiled program must answer exactly as the model says, for the text and for the binary form.
// - The program must accept the DRAT proof that CaDiCaL writes for the same formula, once drat-trim has turned it into LRAT.
// Tools come from UNSATCERT_CORPUS_DIR (default ../../.cache/corpus): lrat-trim/lrat-trim, cadical/build/cadical and
// drat-trim/drat-trim.
// Exit status: 0 passed, 1 failed. It says so when one of the last two or the program was not there to ask.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFiles, parseClauses } from "../model/model.mts";
import { toBinary } from "./binary.mts";
import { answerThatSays, lineFor, programPath, runProgram, VERIFIED } from "../program/program.mts";
import { seeded } from "./seeded.mts";

const corpus = process.env.UNSATCERT_CORPUS_DIR ?? new URL("../../.cache/corpus", import.meta.url).pathname;
const lratTrim = join(corpus, "lrat-trim/lrat-trim");
const cadical = join(corpus, "cadical/build/cadical");
const hasCadical = existsSync(cadical);
const dratTrim = join(corpus, "drat-trim/drat-trim");
const hasDratTrim = existsSync(dratTrim);
const scratch = mkdtempSync(join(tmpdir(), "unsatcert-diff-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));

interface Mutant {
  label: string;
  cnf: string;
  lrat: string;
  /** The formula lost a clause's content, so it may be satisfiable. */
  isWeakened?: boolean;
  /** lrat-trim may refuse what the model accepts, but only because the step does not name every resolvent. */
  isOnlyOurs?: boolean;
}

const RESOLVENT_NOT_NAMED = /^lrat-trim: (empty antecedents|occurrences of '\d+' not equal antecedents \(missing \d+\))/;

/** "accepted", or lrat-trim's own reason. Any end but these two is a failure of the tool and stops the run. */
function askLratTrim(cnf: string, lrat: string, ...mode: string[]): string {
  writeFileSync(join(scratch, "f.cnf"), cnf);
  writeFileSync(join(scratch, "f.lrat"), lrat);
  const run = spawnSync(lratTrim, ["-q", ...mode, join(scratch, "f.cnf"), join(scratch, "f.lrat")], { encoding: "utf8" });
  if (run.status === 20) return "accepted";
  if (run.status === 1 && run.stderr.startsWith("lrat-trim: ")) return run.stderr.trim();
  throw new Error(`lrat-trim ended with status ${run.status}, signal ${run.signal}: ${run.stderr}`);
}

const CHECK_EVERY_ADDITION = ["--forward", "--no-trim"];

type Answer = "satisfiable" | "unsatisfiable";

function askCadical(cnf: string): Answer {
  writeFileSync(join(scratch, "s.cnf"), cnf);
  const { status, signal } = spawnSync(cadical, ["-q", join(scratch, "s.cnf")], { stdio: "ignore" });
  if (status === 10) return "satisfiable";
  if (status === 20) return "unsatisfiable";
  throw new Error(`cadical ended with status ${status}, signal ${signal}`);
}

/** The LRAT form of the DRAT proof that CaDiCaL writes for an unsatisfiable formula. */
function lratByDratTrim(cnf: string): Buffer {
  const [formula, drat, lrat] = ["d.cnf", "d.drat", "d.lrat"].map((name) => join(scratch, name));
  writeFileSync(formula, cnf);
  rmSync(lrat, { force: true });
  const solver = spawnSync(cadical, ["-q", formula, drat], { stdio: "ignore" });
  if (solver.status !== 20) throw new Error(`cadical ended with status ${solver.status}, signal ${solver.signal}`);
  const { status, signal } = spawnSync(dratTrim, [formula, drat, "-L", lrat], { stdio: "ignore" });
  if (status !== 0) throw new Error(`drat-trim ended with status ${status}, signal ${signal}`);
  return readFileSync(lrat);
}

const COPIES_OF_EACH_KIND = 6;
const MAX_DRAWS = 200;

/** Changed copies, all different from each other and from the original. */
function mutants(cnf: string, lrat: string): Mutant[] {
  const random = seeded(1);
  const pick = (count: number) => Math.floor(random() * count);
  const lines = lrat.split("\n").filter((line) => line.trim() !== "");
  const addLines = lines.map((line, index) => ({ line, index })).filter(({ line }) => !line.includes(" d "));
  const ratLines = addLines.filter(({ line }) => / 0 (.* )?-/.test(line));
  const edit = (change: (tokens: string[]) => string[] | undefined, pool = addLines) => {
    if (pool.length === 0) return undefined;
    const target = pool[pick(pool.length)];
    const changed = change(target.line.trim().split(/\s+/));
    if (!changed) return undefined;
    return lines.map((line, index) => (index === target.index ? changed.join(" ") : line)).join("\n") + "\n";
  };
  const hintsStart = (tokens: string[]) => tokens.indexOf("0") + 1;
  const found: Mutant[] = [];
  const contentOf = (file: { cnf: string; lrat: string }) => JSON.stringify([file.cnf, file.lrat]);
  const seen = new Set([contentOf({ cnf, lrat: lines.join("\n") + "\n" })]);
  const add = (mutant: Mutant): boolean => {
    if (seen.has(contentOf(mutant))) return false;
    seen.add(contentOf(mutant));
    found.push(mutant);
    return true;
  };
  /** Draws until there are enough copies. A small certificate may not have so many. */
  const drawCopies = (draw: () => Mutant | undefined) => {
    for (let draws = 0, copies = 0; draws < MAX_DRAWS && copies < COPIES_OF_EACH_KIND; draws++) {
      const mutant = draw();
      if (mutant && add(mutant)) copies++;
    }
  };
  const drawEdits = (label: string, change: (tokens: string[]) => string[] | undefined, pool = addLines, isOnlyOurs = false) =>
    drawCopies(() => {
      const changed = edit(change, pool);
      return changed === undefined ? undefined : { label, cnf, lrat: changed, isOnlyOurs };
    });

  drawEdits("drop a hint", (tokens) => {
    const start = hintsStart(tokens);
    if (tokens.length - 1 - start < 2) return undefined;
    const victim = start + pick(tokens.length - 1 - start);
    return tokens.filter((_, position) => position !== victim);
  });
  drawEdits("swap two hints", (tokens) => {
    const start = hintsStart(tokens);
    const count = tokens.length - 1 - start;
    if (count < 2) return undefined;
    const first = start + pick(count);
    const second = start + ((first - start + 1 + pick(count - 1)) % count);
    const swapped = [...tokens];
    [swapped[first], swapped[second]] = [tokens[second], tokens[first]];
    return swapped;
  });
  drawEdits("flip a literal", (tokens) => {
    const end = tokens.indexOf("0");
    if (end < 2) return undefined;
    const position = 1 + pick(end - 1);
    return tokens.map((token, index) => (index === position ? String(-Number(token)) : token));
  });
  drawEdits("resolve on another literal", (tokens) => {
    const [id, pivot, ...others] = tokens;
    return others[0] === "0" ? undefined : [id, others[0], pivot, ...others.slice(1)];
  }, ratLines);
  // The rule here needs no mention of a resolvent that is refuted without more hints. lrat-trim wants each one named.
  drawEdits("drop a resolvent's clause id", (tokens) => {
    const start = hintsStart(tokens);
    const groups = tokens.flatMap((token, position) => (position >= start && token.startsWith("-") ? [position] : []));
    const victim = groups[pick(groups.length)];
    return tokens.filter((_, position) => position !== victim);
  }, ratLines, true);
  add({ label: "repeat an id", cnf, lrat: [lines[0], ...lines].join("\n") + "\n" });
  add({ label: "truncate", cnf, lrat: lines.slice(0, -1).join("\n") + "\n" });

  const clauses = cnf.split("\n").filter((line) => line.trim() !== "" && !line.startsWith("p") && !line.startsWith("c"));
  const header = cnf.split("\n").find((line) => line.startsWith("p"))!;
  drawCopies(() => {
    // A tautology keeps every id in place and takes the clause's content away.
    const victim = pick(clauses.length);
    const variable = parseClauses([clauses[victim]])?.[0]?.[0]?.variable ?? 1;
    const weakened = clauses.map((clause, index) => (index === victim ? `${variable} -${variable} 0` : clause));
    return { label: `clause ${victim + 1} made a tautology`, cnf: [header, ...weakened].join("\n") + "\n", lrat, isWeakened: true };
  });
  return found;
}

const tally = {
  originals: 0, originalsAcceptedByDefault: 0, copies: 0, rejected: 0, accepted: 0, acceptedByLratTrim: 0, acceptedByDefault: 0,
  foundUnsatisfiable: 0, satisfiableAndRejected: 0, acceptedFromDrat: 0,
};
let failures = 0;

function fail(label: string, message: string) {
  console.log(`FAIL ${label}: ${message}`);
  failures++;
}

/** The model's verdict, after holding the compiled program to it and asking CaDiCaL about an accepted formula. */
function verdictOf(label: string, cnf: string, lrat: string) {
  const verdict = checkFiles(cnf, lrat);
  const { line, isBeginning } = lineFor(verdict);
  if (isBeginning) fail(label, `a file here should at least be read: ${line}`);
  let isProgramAccepting = false;
  for (const [form, certificate] of [["text", lrat], ["binary", toBinary(lrat)]] as const) {
    if (programPath === undefined || certificate === undefined) continue;
    const answer = runProgram(programPath, cnf, certificate);
    isProgramAccepting ||= answer.status === 0 || answer.stdout.includes(VERIFIED);
    const [found, wanted] = [JSON.stringify(answer), JSON.stringify(answerThatSays(line))];
    if (found !== wanted) fail(`${label}, ${form}`, `the program answers ${found}, not ${wanted}`);
  }
  if (hasCadical && (verdict.accepted || isProgramAccepting)) {
    if (askCadical(cnf) === "unsatisfiable") tally.foundUnsatisfiable++;
    else fail(label, "accepted, but CaDiCaL finds the formula satisfiable");
  }
  return verdict;
}

function checkOriginal(name: string, cnf: string, lrat: string) {
  tally.originals++;
  const verdict = verdictOf(name, cnf, lrat);
  if (!verdict.accepted) fail(name, `the solver's own certificate is rejected: ${verdict.says}`);
  const reference = askLratTrim(cnf, lrat, ...CHECK_EVERY_ADDITION);
  if (reference !== "accepted") fail(name, `${reference}, about the solver's own certificate`);
  if (askLratTrim(cnf, lrat) === "accepted") tally.originalsAcceptedByDefault++;
  if (programPath === undefined || !hasCadical || !hasDratTrim) return;
  const fromDrat = JSON.stringify(runProgram(programPath, cnf, lratByDratTrim(cnf)));
  if (fromDrat === JSON.stringify(answerThatSays(VERIFIED))) tally.acceptedFromDrat++;
  else fail(`${name}, from DRAT`, `the program answers ${fromDrat}`);
}

function checkCopy(name: string, copy: Mutant) {
  const label = `${name} (${copy.label})`;
  tally.copies++;
  if (!verdictOf(label, copy.cnf, copy.lrat).accepted) {
    tally.rejected++;
    if (hasCadical && copy.isWeakened && askCadical(copy.cnf) === "satisfiable") tally.satisfiableAndRejected++;
    return;
  }
  tally.accepted++;
  if (askLratTrim(copy.cnf, copy.lrat) === "accepted") tally.acceptedByDefault++;
  const reference = askLratTrim(copy.cnf, copy.lrat, ...CHECK_EVERY_ADDITION);
  if (reference === "accepted") tally.acceptedByLratTrim++;
  else if (copy.isOnlyOurs && RESOLVENT_NOT_NAMED.test(reference)) console.log(`only here: ${label}`);
  else fail(label, `the model accepts, and ${reference}`);
}

const directories = process.argv.slice(2).map((argument) => argument.split("="));
if (directories.length === 0) throw new Error("usage: tsx differential.mts DIRECTORY=COUNT...");
for (const [directory, count] of directories) {
  const names = readdirSync(directory).filter((file) => file.endsWith(".lrat")).map((file) => file.replace(".lrat", ""));
  if (names.length !== Number(count)) fail(directory, `${names.length} certificates, not ${count}`);
  for (const name of names) {
    const cnf = readFileSync(join(directory, `${name}.cnf`), "utf8");
    const lrat = readFileSync(join(directory, `${name}.lrat`), "utf8");
    checkOriginal(name, cnf, lrat);
    for (const copy of mutants(cnf, lrat)) checkCopy(name, copy);
  }
}

console.log(`solver's own certificates: ${tally.originals}, of which lrat-trim by default accepts ${tally.originalsAcceptedByDefault}`);
console.log(`changed copies, all different: ${tally.copies}; rejected by the model: ${tally.rejected}, accepted: ${tally.accepted}`);
console.log(`of the accepted copies, lrat-trim accepts ${tally.acceptedByLratTrim}, and by default ${tally.acceptedByDefault}`);
if (hasCadical) {
  console.log(`accepted files that CaDiCaL finds unsatisfiable: ${tally.foundUnsatisfiable}`);
  console.log(`weakened formulas that CaDiCaL finds satisfiable, all rejected: ${tally.satisfiableAndRejected}`);
} else console.log(`skipped: no CaDiCaL at ${cadical}, so no accepted formula was solved`);
console.log(hasDratTrim ? `DRAT proofs accepted after drat-trim: ${tally.acceptedFromDrat}` : `skipped: no drat-trim at ${dratTrim}`);
if (programPath === undefined) console.log("skipped: the compiled program, UNSATCERT_PROGRAM is not set");
console.log(`failures: ${failures}`);
process.exit(failures > 0 ? 1 : 0);
