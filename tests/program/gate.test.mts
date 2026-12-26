import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { programPath } from "./program.mts";

if (!programPath) throw new Error("UNSATCERT_PROGRAM must name the compiled program");
const checker = resolve(programPath);
const corpus = process.env.UNSATCERT_CORPUS_DIR ?? fileURLToPath(new URL("../../.cache/corpus", import.meta.url));
const solver = resolve(corpus, "cadical/build/cadical");
const gate = fileURLToPath(new URL("gate.sh", import.meta.url));
const units = "p cnf 1 2\n1 0\n-1 0\n";
const whole = "p cnf 2 2\n1 0\n-1 02 0\n";

interface Trial {
  input?: string;
  intended?: string;
  beforeCheck?: string;
  solverCommand?: string;
  wrongToolHash?: boolean;
  cutToolList?: boolean;
}

describe("README gate", { skip: !existsSync(solver) && "needs CaDiCaL" }, () => {
  test("checks native binary LRAT", () => {
    const run = trial({});

    assert.equal(run.status, 0);
    assert.equal(run.firstByte, 0x61);
  });

  test("checks native text LRAT", () => {
    const run = trial({ solverCommand: 'exec "$solver" --lrat --no-binary -q formula.cnf certificate.lrat' });

    assert.equal(run.status, 0);
    assert.equal(run.firstByte, 0x33);
  });

  const rejected: [string, Trial][] = [
    ["stale input", { input: units.replace("-1", " 1") }],
    ["short transfer", { input: whole.slice(0, 18), intended: whole }],
    ["satisfiable input", { input: whole, intended: whole }],
    ["a tool list cut after the solver", { cutToolList: true }],
    ["different checker", { wrongToolHash: true }],
    ["default DRAT", { solverCommand: 'exec "$solver" -q formula.cnf certificate.lrat' }],
    ["failed solver with an old proof", { solverCommand: "echo '3 0 1 2 0' >certificate.lrat\nexit 1" }],
    ["solver status 20 with a cut proof", { solverCommand: "printf '\\141\\006\\000\\002\\004' >certificate.lrat\nexit 20" }],
    ["a different contradiction after solving", { beforeCheck: "echo 'c new generation' >>formula.cnf" }],
    ["a different proof with the same verdict", { beforeCheck: "echo 'ignored tail' >>certificate.lrat" }],
    ["a failed checker with full output", { beforeCheck: '"$checker" "$@"\nexit 1' }],
    ["a short write with exit zero", { beforeCheck: '"$checker" "$@" | head -c -1\nexit 0' }],
  ];
  for (const [name, options] of rejected) {
    test(`stops on ${name}`, () => {
      assert.equal(trial(options).status, 2);
    });
  }
});

function trial({ input = units, intended = units, beforeCheck, solverCommand, wrongToolHash, cutToolList }: Trial) {
  const cwd = mkdtempSync(join(tmpdir(), "unsatcert-gate-"));
  const cnf = join(cwd, "formula.cnf");
  const proof = join(cwd, "certificate.lrat");
  const tool = join(cwd, "unsatcert_cli");
  const cadical = join(cwd, "cadical");
  try {
    writeFileSync(cnf, input);
    if (beforeCheck) {
      writeFileSync(tool, `#!/bin/sh\n${beforeCheck}\nexec "$checker" "$@"\n`, { mode: 0o700 });
    } else {
      copyFileSync(checker, tool);
    }
    if (solverCommand) {
      writeFileSync(cadical, `#!/bin/sh\n${solverCommand}\n`, { mode: 0o700 });
    } else {
      copyFileSync(solver, cadical);
    }

    const expectedChecker = hash(readFileSync(wrongToolHash ? cadical : tool));
    const tools = `${hash(readFileSync(cadical))}  cadical\n${expectedChecker}  unsatcert_cli\n`;
    writeFileSync(join(cwd, "tools.sha256"), cutToolList ? tools.slice(0, tools.indexOf("\n") + 1) : tools);

    const env = { ...process.env, checker, solver, expected: hash(intended) };
    const run = spawnSync("sh", [gate], { cwd, env });
    return { status: run.status, firstByte: existsSync(proof) ? readFileSync(proof)[0] : undefined };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function hash(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}
