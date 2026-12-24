// What the program says and how it exits when there is no verdict, and when a binary certificate is no LRAT.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { answerThatSays, programPath, runProgram } from "./program.mts";

if (programPath === undefined) throw new Error("UNSATCERT_PROGRAM must name the compiled program");
const program = programPath;
const scratch = mkdtempSync(join(tmpdir(), "unsatcert-refusals-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const formula = join(scratch, "f.cnf");
const certificate = join(scratch, "f.lrat");
writeFileSync(certificate, "3 0 1 2 0\n");

/** Runs a line of shell, in which "$0" is the program, "$1" the formula and "$2" the certificate. */
function shell(line: string, dimacs = "p cnf 1 2\n1 0\n-1 0\n") {
  writeFileSync(formula, dimacs);
  return spawnSync("bash", ["-c", line, program, formula, certificate], { encoding: "utf8" });
}

// Written byte by byte, for no text encodes to these.
const brokenBinaries: [name: string, bytes: number[], offset: number][] = [
  ["the id 0", [0x61, 0, 0, 2, 4, 0], 2],
  ["a literal above the largest", [0x61, 6, 0x80, 0x80, 0x80, 0x80, 0x10, 0, 2, 4, 0], 7],
  ["no 0 at the end", [0x61, 6, 0, 2, 4], 5],
  ["a number of ten bytes", [0x61, ...Array(9).fill(0x80), 1, 0, 2, 4, 0], 1],
  ["a negative id in a deletion", [0x64, 3, 0], 2],
  ["another letter behind a step", [0x64, 0, 0x62], 2],
];
for (const [name, bytes, offset] of brokenBinaries) {
  test(`refuses a binary certificate with ${name}`, () => {
    const answer = runProgram(program, "p cnf 1 2\n1 0\n1 -1 0\n", Uint8Array.from(bytes));
    assert.deepEqual(answer, answerThatSays(`s NOT VERIFIED: the certificate is not LRAT at byte ${offset}`));
  });
}

const reasons: [name: string, dimacs: string, reason: string][] = [
  ["no header", "1 0\n-1 0\n", "the first line that is not a comment must read `p cnf VARIABLES CLAUSES`"],
  ["wrong clause count", "p cnf 1 3\n1 0\n-1 0\n", "the header gives another number of clauses"],
  ["variable above the header's", "p cnf 1 2\n2 0\n-2 0\n", "a variable is above the header's number of variables"],
  ["count above a solver's limit", "p cnf 2147483648 2\n1 0\n-1 0\n", "a count in the header is above 2147483647"],
  ["open last clause", "p cnf 1 2\n1 0\n-1\n", "the last clause does not end in 0"],
  ["comment behind a clause", "p cnf 1 2\n1 0 c x\n-1 0\n", "a word after the header is not a number; a comment needs a line of its own"],
  ["SATLIB tail", "p cnf 1 2\n1 0\n-1 0\n%\n0\n", "a `%`, as at the end of SATLIB files; remove it and what follows"],
];
for (const [name, dimacs, reason] of reasons) {
  test(`names the reason: ${name}`, () => {
    const run = shell('"$0" "$1" "$2"', dimacs);
    assert.deepEqual([run.status, run.stdout, run.stderr], [2, "", `unsatcert_cli: the formula is not DIMACS text: ${reason}\n`]);
  });
}

for (const [name, redirect] of [["full disk", ">/dev/full"], ["closed output", ">&-"]]) {
  test(`says that the verdict was not written: ${name}`, () => {
    const run = shell(`"$0" "$1" "$2" ${redirect}`);
    assert.deepEqual([run.status, run.stderr], [2, "unsatcert_cli: cannot write the verdict\n"]);
  });
}

test("exits 2 with both outputs closed", () => {
  assert.equal(shell('"$0" "$1" "$2" >&- 2>&-').status, 2);
});

test("reads a file whose name is not UTF-8", () => {
  const run = shell(`name=$(dirname "$1")/$'\\xff.cnf'; cp "$1" "$name"; "$0" "$name" "$2"`);
  assert.deepEqual([run.status, run.stdout], [0, "s VERIFIED\n"]);
});

test("names the file that it cannot read", () => {
  const run = shell(`"$0" "$1" "$2.missing"`);
  assert.deepEqual([run.status, run.stderr], [2, "unsatcert_cli: cannot read the certificate's file\n"]);
});
