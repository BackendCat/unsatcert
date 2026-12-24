// Usage: tsx differential.mts [DIRECTORY...]   (default: solver/)
// Checks every FILE.cnf with FILE.lrat, and changed copies of both, on the reference model.
// - Whatever the model accepts, a solver's own certificate or a changed copy, drat-trim's lrat-check must accept.
// - Whatever the model or the program accepts, CaDiCaL must find unsatisfiable. lrat-check alone is too weak a judge: it
//   accepts some wrong certificates of satisfiable formulas.
// - With UNSATCERT_PROGRAM set, the compiled program must give the model's verdict on every file.
// Tools come from UNSATCERT_CORPUS_DIR (default ../../.cache/corpus): dt/lrat-check and cadical/build/cadical.
// Exit status: 0 passed, 1 failed, 3 passed but CaDiCaL or the program was not there to ask.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFiles, parseClauses } from "../model/model.mts";
import { programPath, runProgram } from "../program/program.mts";
import { seeded } from "./seeded.mts";

const here = new URL(".", import.meta.url).pathname;
const corpus = process.env.UNSATCERT_CORPUS_DIR ?? join(here, "../../.cache/corpus");
const lratCheck = join(corpus, "dt/lrat-check");
const cadical = join(corpus, "cadical/build/cadical");
const hasCadical = existsSync(cadical);
const scratch = mkdtempSync(join(tmpdir(), "unsatcert-diff-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));

interface Mutant {
  label: string;
  cnf: string;
  lrat: string;
  /** The formula lost a clause's content, so it may be satisfiable. */
  isWeakened?: boolean;
}

function run(tool: string, args: string[]): number {
  return spawnSync(tool, args, { stdio: "ignore" }).status ?? -1;
}

function referenceAccepts(cnf: string, lrat: string): boolean {
  writeFileSync(join(scratch, "f.cnf"), cnf);
  writeFileSync(join(scratch, "f.lrat"), lrat);
  return run(lratCheck, [join(scratch, "f.cnf"), join(scratch, "f.lrat")]) === 0;
}

type Answer = "satisfiable" | "unsatisfiable" | "none";

function askCadical(cnf: string): Answer {
  writeFileSync(join(scratch, "s.cnf"), cnf);
  const status = run(cadical, ["-q", join(scratch, "s.cnf")]);
  return status === 10 ? "satisfiable" : status === 20 ? "unsatisfiable" : "none";
}

function mutants(cnf: string, lrat: string): Mutant[] {
  const random = seeded(1);
  const pick = (count: number) => Math.floor(random() * count);
  const lines = lrat.split("\n").filter((line) => line.trim() !== "");
  const addLines = lines.map((line, index) => ({ line, index })).filter(({ line }) => !line.includes(" d "));
  const edit = (change: (tokens: string[]) => string[] | undefined) => {
    const target = addLines[pick(addLines.length)];
    const changed = change(target.line.trim().split(/\s+/));
    if (!changed) return undefined;
    return lines.map((line, index) => (index === target.index ? changed.join(" ") : line)).join("\n") + "\n";
  };
  const hintsStart = (tokens: string[]) => tokens.indexOf("0") + 1;
  const found: Mutant[] = [];
  const add = (label: string, changedLrat: string | undefined) => changedLrat && found.push({ label, cnf, lrat: changedLrat });

  for (let round = 0; round < 6; round++) {
    add("drop a hint", edit((tokens) => {
      const start = hintsStart(tokens);
      if (tokens.length - 1 - start < 2) return undefined;
      const victim = start + pick(tokens.length - 1 - start);
      return tokens.filter((_, position) => position !== victim);
    }));
    add("swap two hints", edit((tokens) => {
      const start = hintsStart(tokens);
      const count = tokens.length - 1 - start;
      if (count < 2) return undefined;
      const first = start + pick(count);
      const second = start + pick(count);
      const swapped = [...tokens];
      [swapped[first], swapped[second]] = [tokens[second], tokens[first]];
      return swapped;
    }));
    add("flip a literal", edit((tokens) => {
      const end = tokens.indexOf("0");
      if (end < 2) return undefined;
      const position = 1 + pick(end - 1);
      return tokens.map((token, index) => (index === position ? String(-Number(token)) : token));
    }));
  }
  add("repeat an id", lines.length > 1 ? [lines[0], lines[0], ...lines.slice(1)].join("\n") + "\n" : undefined);
  add("truncate", lines.slice(0, Math.max(0, lines.length - 1)).join("\n") + "\n");

  const clauses = cnf.split("\n").filter((line) => line.trim() !== "" && !line.startsWith("p") && !line.startsWith("c"));
  const header = cnf.split("\n").find((line) => line.startsWith("p"))!;
  for (let round = 0; round < 6; round++) {
    // A tautology keeps every id in place and takes the clause's content away.
    const victim = pick(clauses.length);
    const variable = parseClauses([clauses[victim]])?.[0]?.[0]?.variable ?? 1;
    const weakened = clauses.map((clause, index) => (index === victim ? `${variable} -${variable} 0` : clause));
    found.push({ label: `clause ${victim + 1} made a tautology`, cnf: [header, ...weakened].join("\n") + "\n", lrat, isWeakened: true });
  }
  return found;
}

const tally = { files: 0, rejected: 0, accepted: 0, agreedByLratCheck: 0, originalsAgreed: 0, foundUnsatisfiable: 0, satisfiableAndRejected: 0 };
let failures = 0;

function fail(label: string, message: string) {
  console.log(`FAIL ${label}: ${message}`);
  failures++;
}

/** The model's verdict, after holding the compiled program to it and asking CaDiCaL about an accepted formula. */
function verdictOf(label: string, cnf: string, lrat: string) {
  tally.files++;
  const verdict = checkFiles(cnf, lrat);
  const programAnswer = programPath === undefined ? undefined : runProgram(programPath, cnf, lrat);
  const isProgramAccepting = programAnswer === "accepted";
  if (programAnswer !== undefined && (programAnswer.startsWith("unexpected") || isProgramAccepting !== verdict.accepted)) {
    fail(label, `model ${verdict.accepted ? "accepts" : `rejects: ${verdict.reason}`}, program ${programAnswer}`);
  }
  if (hasCadical && (verdict.accepted || isProgramAccepting)) {
    const answer = askCadical(cnf);
    if (answer === "unsatisfiable") tally.foundUnsatisfiable++;
    else fail(label, `accepted, but CaDiCaL says ${answer}`);
  }
  return verdict;
}

const directories = process.argv.length > 2 ? process.argv.slice(2) : [join(here, "solver")];
for (const directory of directories) {
  for (const file of readdirSync(directory).filter((name) => name.endsWith(".lrat"))) {
    const name = file.replace(".lrat", "");
    const cnf = readFileSync(join(directory, `${name}.cnf`), "utf8");
    const lrat = readFileSync(join(directory, file), "utf8");
    const original = verdictOf(name, cnf, lrat);
    if (original.accepted && referenceAccepts(cnf, lrat)) tally.originalsAgreed++;
    else if (original.accepted) fail(name, "model accepts, lrat-check does not");
    else fail(name, `the solver's own certificate is rejected: ${original.reason}`);

    for (const mutant of mutants(cnf, lrat)) {
      const label = `${name} (${mutant.label})`;
      const verdict = verdictOf(label, mutant.cnf, mutant.lrat);
      if (verdict.accepted) {
        tally.accepted++;
        if (referenceAccepts(mutant.cnf, mutant.lrat)) tally.agreedByLratCheck++;
        else fail(label, "model accepts, lrat-check does not");
      } else {
        tally.rejected++;
        if (hasCadical && mutant.isWeakened && askCadical(mutant.cnf) === "satisfiable") tally.satisfiableAndRejected++;
      }
    }
  }
}

console.log(`files: ${tally.files}; corrupted copies rejected by the model: ${tally.rejected}`);
console.log(`solver's own certificates accepted by the model and by lrat-check: ${tally.originalsAgreed}`);
console.log(`corrupted copies accepted by the model: ${tally.accepted}, by lrat-check too: ${tally.agreedByLratCheck}`);
if (hasCadical) {
  console.log(`accepted files that CaDiCaL finds unsatisfiable: ${tally.foundUnsatisfiable}`);
  console.log(`weakened formulas that CaDiCaL finds satisfiable, all rejected: ${tally.satisfiableAndRejected}`);
} else console.log(`skipped: no CaDiCaL at ${cadical}, so no accepted formula was solved`);
if (programPath !== undefined) console.log("the compiled program ran on every file");
else console.log("skipped: the compiled program, UNSATCERT_PROGRAM is not set");
console.log(`failures: ${failures}`);
process.exit(failures > 0 ? 1 : hasCadical && programPath !== undefined ? 0 : 3);
