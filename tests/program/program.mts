// Runs the compiled program and names its answer as the reference model does.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Rejection } from "../model/model.mts";

const NOT_VERIFIED = "s NOT VERIFIED: ";
const reasonOfMessage: Record<string, Rejection> = {
  "a clause id does not increase": Rejection.IdNotIncreasing,
  "a step skips too many ids": Rejection.TooManySkippedIds,
  "a clause names a variable that the formula lacks": Rejection.UnknownVariable,
  "a hint names no stored clause": Rejection.UnknownHint,
  "a hint clause is not unit": Rejection.HintNotUnit,
  "the hints end without a conflict": Rejection.NoConflict,
  "a negative hint: RAT steps are not supported": Rejection.NegativeHint,
  "the certificate is not LRAT text": Rejection.Malformed,
  "the certificate ends without the empty clause": Rejection.NoEmptyClause,
};

/** The executable that `tests/program/build.sh` writes; unset when the program is not under test. */
export const programPath = process.env.UNSATCERT_PROGRAM || undefined;

export function runProgram(path: string, cnf: string, lrat: string): string {
  const scratch = mkdtempSync(join(tmpdir(), "unsatcert-program-"));
  try {
    writeFileSync(join(scratch, "f.cnf"), cnf);
    writeFileSync(join(scratch, "f.lrat"), lrat);
    const run = spawnSync(path, [join(scratch, "f.cnf"), join(scratch, "f.lrat")], { encoding: "utf8" });
    const line = run.stdout.trim();
    if (run.status === 0 && line === "s VERIFIED") return "accepted";
    if (run.status === 2 && run.stderr.includes("not DIMACS")) return `rejected: ${Rejection.BadDimacs}`;
    const reason = line.startsWith(NOT_VERIFIED) ? reasonOfMessage[line.slice(NOT_VERIFIED.length)] : undefined;
    if (run.status === 1 && reason) return `rejected: ${reason}`;
    return `unexpected: status ${run.status}, signal ${run.signal}, output ${JSON.stringify(line + run.stderr)}`;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
