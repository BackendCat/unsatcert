// Each FILE.expect holds what the program says about FILE.cnf and FILE.lrat, with every number in it: the verdict, or why there
// is none, and in a line before that what it notes.
// The program is under test only if UNSATCERT_PROGRAM names it.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { toBinary } from "../certificates/binary.mts";
import { answerThatSays, lineFor, programPath, runProgram } from "../program/program.mts";
import { checkFiles } from "./model.mts";

const directory = new URL("../certificates/small/", import.meta.url);
const cases = readdirSync(directory).filter((file) => file.endsWith(".expect")).map((file) => file.replace(".expect", ""));
const read = (name: string, extension: string) => readFileSync(new URL(`${name}.${extension}`, directory), "utf8");

for (const name of cases) {
  const [cnf, lrat] = [read(name, "cnf"), read(name, "lrat")];
  const expected = read(name, "expect").replace(/\n$/, "").split("\n");
  test(`reference model: ${name}`, () => {
    const { line, isBeginning } = lineFor(checkFiles(cnf, lrat));
    const last = expected.at(-1);
    assert.equal(isBeginning ? last?.slice(0, line.length) : last, line);
  });
  if (programPath === undefined) continue;
  test(`compiled program: ${name}`, () => {
    assert.deepEqual(runProgram(programPath, cnf, lrat), answerThatSays(...expected));
  });
  const binary = toBinary(lrat);
  if (binary === undefined) continue;
  test(`compiled program, binary certificate: ${name}`, () => {
    assert.deepEqual(runProgram(programPath, cnf, binary), answerThatSays(...expected));
  });
}

test("every certificate but the two that are no LRAT also runs in binary", () => {
  assert.deepEqual(cases.filter((name) => toBinary(read(name, "lrat")) === undefined), ["literal-too-large", "zero-id"]);
});
