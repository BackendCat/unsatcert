// Runs the compiled program and names its answer as the reference model does.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Rejection } from "../model/model.mts";

const NOT_VERIFIED = "s NOT VERIFIED: ";
const messages: [pattern: RegExp, reason: Rejection][] = [
  [/^the certificate is not LRAT at byte \d+$/, Rejection.Malformed],
  [/^the certificate ends without the empty clause$/, Rejection.NoEmptyClause],
  [/^step \d+, clause \d+: a clause id does not increase$/, Rejection.IdNotIncreasing],
  [/^step \d+, clause \d+: a step skips too many ids$/, Rejection.TooManySkippedIds],
  [/^step \d+, clause \d+: a step skips too many variables$/, Rejection.TooManySkippedVariables],
  [/^step \d+, clause \d+: the hint \d+ names no stored clause$/, Rejection.UnknownHint],
  [/^step \d+, clause \d+: the hint \d+ is not unit$/, Rejection.HintNotUnit],
  [/^step \d+, clause \d+: the hints end without a conflict$/, Rejection.NoConflict],
  [
    /^step \d+, clause \d+: the hints end without a conflict, and the resolvent with clause \d+ is not refuted$/,
    Rejection.ResolventNotRefuted,
  ],
];

function reasonOf(message: string): Rejection | undefined {
  return messages.find(([pattern]) => pattern.test(message))?.[1];
}

/** The executable that `tests/program/build.sh` writes; unset when the program is not under test. */
export const programPath = process.env.UNSATCERT_PROGRAM || undefined;

export function runProgram(path: string, cnf: string, certificate: string | Uint8Array): string {
  const scratch = mkdtempSync(join(tmpdir(), "unsatcert-program-"));
  try {
    writeFileSync(join(scratch, "f.cnf"), cnf);
    writeFileSync(join(scratch, "f.lrat"), certificate);
    const run = spawnSync(path, [join(scratch, "f.cnf"), join(scratch, "f.lrat")], { encoding: "utf8" });
    const line = run.stdout.trim();
    if (run.status === 0 && line === "s VERIFIED") return "accepted";
    if (run.status === 2 && run.stderr.includes("not DIMACS")) return `rejected: ${Rejection.BadDimacs}`;
    const reason = line.startsWith(NOT_VERIFIED) ? reasonOf(line.slice(NOT_VERIFIED.length)) : undefined;
    if (run.status === 1 && reason) return `rejected: ${reason}`;
    return `unexpected: status ${run.status}, signal ${run.signal}, output ${JSON.stringify(line + run.stderr)}`;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
