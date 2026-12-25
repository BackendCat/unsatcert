// Runs the compiled program, and tells what it must answer for the reference model's verdict.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NOT_DIMACS, NOT_LRAT, type Verdict } from "../model/model.mts";

/** The executable under test. */
export const programPath = process.env.UNSATCERT_PROGRAM || undefined;

export interface Answer {
  status: number | null;
  stdout: string;
  stderr: string;
}

export const VERIFIED = "s VERIFIED";
const NOT_VERIFIED = "s NOT VERIFIED: ";
const NO_VERDICT = "unsatcert_cli: ";

/** All that the program does when it says these lines, of which the last tells how it ends: verdicts go to standard output. */
export function answerThatSays(...lines: string[]): Answer {
  const isVerdict = (line: string) => line === VERIFIED || line.startsWith(NOT_VERIFIED);
  const last = lines.at(-1);
  return {
    status: last === VERIFIED ? 0 : last?.startsWith(NOT_VERIFIED) ? 1 : 2,
    stdout: lines.filter(isVerdict).map((line) => `${line}\n`).join(""),
    stderr: lines.filter((line) => !isVerdict(line)).map((line) => `${line}\n`).join(""),
  };
}

/** The line that the verdict asks for. The model does not know the end of two of them, which then begin like this. */
export function lineFor(verdict: Verdict): { line: string; isBeginning: boolean } {
  if (verdict.accepted) return { line: VERIFIED, isBeginning: false };
  if (verdict.says === NOT_DIMACS) return { line: `${NO_VERDICT}${NOT_DIMACS}: `, isBeginning: true };
  if (verdict.says === NOT_LRAT) return { line: `${NOT_VERIFIED}${NOT_LRAT} at byte `, isBeginning: true };
  return { line: NOT_VERIFIED + verdict.says, isBeginning: false };
}

export function runProgram(path: string, cnf: string, certificate: string | Uint8Array): Answer {
  const scratch = mkdtempSync(join(tmpdir(), "unsatcert-program-"));
  try {
    writeFileSync(join(scratch, "f.cnf"), cnf);
    writeFileSync(join(scratch, "f.lrat"), certificate);
    const { status, stdout, stderr } = spawnSync(path, [join(scratch, "f.cnf"), join(scratch, "f.lrat")], { encoding: "utf8" });
    return { status, stdout, stderr };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
