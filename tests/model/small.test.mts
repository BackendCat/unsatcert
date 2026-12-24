import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { toBinary } from "../certificates/binary.mts";
import { programPath, runProgram } from "../program/program.mts";
import { checkFiles } from "./model.mts";

const directory = new URL("../certificates/small/", import.meta.url);
const cases = readdirSync(directory).filter((file) => file.endsWith(".expect")).map((file) => file.replace(".expect", ""));

for (const name of cases) {
  const read = (extension: string) => readFileSync(new URL(`${name}.${extension}`, directory), "utf8");
  test(`reference model: ${name}`, () => {
    const verdict = checkFiles(read("cnf"), read("lrat"));
    const answer = verdict.accepted ? "accepted" : `rejected: ${verdict.reason}`;
    assert.equal(answer, read("expect").trim());
  });
  test(`compiled program: ${name}`, { skip: programPath === undefined }, () => {
    assert.equal(runProgram(programPath!, read("cnf"), read("lrat")), read("expect").trim());
  });
  const binary = toBinary(read("lrat"));
  test(`compiled program, binary certificate: ${name}`, { skip: programPath === undefined || binary === undefined }, () => {
    assert.equal(runProgram(programPath!, read("cnf"), binary!), read("expect").trim());
  });
}
