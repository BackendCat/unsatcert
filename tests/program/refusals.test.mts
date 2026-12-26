// What the program says and how it exits when there is no verdict, when a certificate is no LRAT, and when it is asked about itself.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

const notLratAt = (offset: number) =>
  `s NOT VERIFIED: the certificate is not LRAT at byte ${offset}; is it DRAT? CaDiCaL writes LRAT with --lrat`;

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
    assert.deepEqual(answer, answerThatSays(notLratAt(offset)));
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

test("asks whether a DRAT proof is one", () => {
  assert.deepEqual(runProgram(program, "p cnf 1 2\n1 0\n-1 0\n", "0\n"), answerThatSays(notLratAt(1)));
});

test("counts the clauses past the comments between them", () => {
  const answer = runProgram(program, "c 7\np cnf 1 2\nc 1 0\n1 0\nc 9 0\n-1 0\nc 3\n", "3 0 1 2 0\n");
  assert.deepEqual(answer, answerThatSays("s VERIFIED"));
});

test("says that any certificate would do for a formula with an empty clause", () => {
  for (const certificate of ["", "3 0 1 2 0\n", "no LRAT"]) {
    const answer = runProgram(program, "p cnf 1 2\n1 0\n0\n", certificate);
    const note = "unsatcert_cli: note: the formula has an empty clause, so any certificate would do";
    assert.deepEqual(answer, answerThatSays(note, "s VERIFIED"));
  }
});

test("the empty clause note can be lost", () => {
  const run = shell('"$0" "$1" "$2" 2>/dev/full', "p cnf 1 1\n-0\n");
  assert.deepEqual([run.status, run.stdout, run.stderr], [0, "s VERIFIED\n", ""]);
});

const usage = "usage: unsatcert_cli [--digest] FORMULA.cnf CERTIFICATE.lrat";
for (const [name, line] of [
  ["none", '"$0"'],
  ["one", '"$0" "$1"'],
  ["three", '"$0" "$1" "$2" "$2"'],
  ["a question and two files", '"$0" --version "$1" "$2"'],
  ["missing certificate after --digest", '"$0" --digest "$1"'],
  ["extra argument after --digest and two files", '"$0" --digest "$1" "$2" "$2"'],
]) {
  test(`tells the usage for the wrong arguments: ${name}`, () => {
    const run = shell(line);
    assert.deepEqual([run.status, run.stdout, run.stderr], [2, "", `unsatcert_cli: ${usage}\n`]);
  });
}

test("tells its version, which is that of the module", () => {
  const version = readFileSync(new URL("../../MODULE.bazel", import.meta.url), "utf8").match(/version = "(.*)"/)?.[1];
  const [asked, helped] = [shell('"$0" --version'), shell('"$0" --help')];
  assert.deepEqual([asked.status, asked.stdout, asked.stderr], [0, `unsatcert_cli ${version}\n`, ""]);
  assert.deepEqual([helped.status, helped.stdout, helped.stderr], [0, `unsatcert_cli ${version}, ${usage}\n`, ""]);
  assert.deepEqual([shell('"$0" --version >/dev/full').status, shell('"$0" --help >&-').status], [2, 2]);
});

// Too little for the formula, for the certificate, and to start at all. A signal ends it, and which one is not promised.
for (const kilobytes of [400_000, 300_000, 200_000]) {
  test(`gives no verdict in ${kilobytes} KB of memory`, () => {
    const run = shell(`ulimit -c 0; ulimit -v ${kilobytes}; exec "$0" "$1" "$2"`, "p cnf 100000000 1\n100000000 0\n");
    assert.ok(run.status !== 0 && run.status !== 1, `exits with ${run.status}`);
    assert.equal(run.stdout, "");
  });
}

test("names the file that it cannot read", () => {
  const run = shell(`"$0" "$1" "$2.missing"`);
  assert.deepEqual([run.status, run.stderr], [2, "unsatcert_cli: cannot read the certificate's file\n"]);
});
