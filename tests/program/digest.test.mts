import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { programPath } from "./program.mts";

if (!programPath) throw new Error("UNSATCERT_PROGRAM must name the compiled program");
const program = resolve(programPath);
const scratch = mkdtempSync(join(tmpdir(), "unsatcert-digests-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const formula = join(scratch, "f\ns VERIFIED\n.cnf");
const certificate = join(scratch, "proof");
const units = "p cnf 1 2\n1 0\n-1 0\n";
const conflict = "3 0 1 2 0\n";
const verified = "s VERIFIED\n";
const args = ["--digest", formula, certificate];

function hash(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function comments(cnf: string, proof: string | Uint8Array) {
  return `c ${hash(cnf)}  formula\nc ${hash(proof)}  certificate\n`;
}

function check(cnf: string, proof: string | Uint8Array) {
  writeFileSync(formula, cnf);
  writeFileSync(certificate, proof);

  const plain = spawnSync(program, [formula, certificate], { encoding: "utf8" });
  const report = spawnSync(program, args, { encoding: "utf8" });

  assert.equal(report.status, plain.status);
  assert.equal(report.stderr, plain.stderr);
  assert.equal(report.stdout, (plain.status === 2 ? "" : comments(cnf, proof)) + plain.stdout);
  return report;
}

for (const size of [55, 56, 63, 64, 65, 65535, 65536, 65537, 131073]) {
  test(`hashes all ${size} bytes including CR LF and the tail after binary refutation`, () => {
    const cnf = "c" + "x".repeat(size - units.length - 3) + "\r\n" + units;
    const proof = Buffer.alloc(size, 0xff);
    proof.set([0x61, 6, 0, 2, 4, 0]);

    assert.equal(check(cnf, proof).status, 0);
  });
}

test("reads a formula named ./--digest", () => {
  writeFileSync(join(scratch, "--digest"), units);
  writeFileSync(certificate, conflict);
  const run = spawnSync(program, ["./--digest", certificate], { cwd: scratch, encoding: "utf8" });

  assert.deepEqual([run.status, run.stdout], [0, verified]);
});

test("the same hints fail for the satisfiable clauses 1 and -2", () => {
  assert.equal(check("p cnf 2 2\n1 0\n-2 0\n", conflict).status, 1);
});

test("gives no comments on a read failure", () => {
  writeFileSync(formula, units);
  const run = spawnSync(program, ["--digest", formula, scratch], { encoding: "utf8" });

  assert.deepEqual([run.status, run.stdout], [2, ""]);
});

test("the valid 18-byte prefix identifies a different formula", () => {
  const whole = "p cnf 2 2\n1 0\n-1 02 0\n";
  const prefix = whole.slice(0, 18);

  assert.equal(check(whole, conflict).status, 1);
  const cut = check(prefix, conflict);

  assert.equal(cut.status, 0);
  assert.notEqual(cut.stdout, comments(whole, conflict) + verified);
});

test("hashes even an unused empty certificate", () => {
  const answer = check("p cnf 1 1\n0\n", "");

  assert.equal(answer.status, 0);
  assert.match(answer.stderr, /empty clause/);
});

test("hashes both sides of a cut at the last required terminator", () => {
  const proof = Buffer.from([0x61, 6, 0, 2, 4, 0]);

  assert.equal(check(units, proof.subarray(0, 5)).status, 1);
  assert.equal(check(units, proof).status, 0);
});

test("gives no comments on a formula error", () => {
  assert.equal(check("bad header", conflict).status, 2);
});

test("hashes a long unused certificate tail under the same memory limit", () => {
  const limited = () => spawnSync("prlimit", ["--as=307200000", "--core=0", "--", program, ...args], {
    encoding: "utf8", timeout: 10000,
  });
  writeFileSync(formula, units);
  writeFileSync(certificate, conflict);
  assert.equal(limited().status, 0);

  truncateSync(certificate, 128 * 1024 * 1024);
  const run = limited();

  assert.ifError(run.error);
  assert.equal(run.status, 0);
  assert.equal(run.stdout, comments(units, readFileSync(certificate)) + verified);
});

test("fails on a full output for either verdict", () => {
  for (const proof of [conflict, ""]) {
    writeFileSync(formula, units);
    writeFileSync(certificate, proof);

    const run = spawnSync("sh", ["-c", 'exec "$@" >/dev/full', "sh", program, ...args], { encoding: "utf8" });

    assert.equal(run.status, 2);
    assert.equal(run.stderr, "unsatcert_cli: cannot write the verdict\n");
  }
});

const record = comments(units, conflict) + verified;
for (const limit of [10, record.indexOf("\n") + 1, record.indexOf(verified), record.length - 1]) {
  test(`a ${limit}-byte write loses the complete verdict and fails`, () => {
    writeFileSync(formula, units);
    writeFileSync(certificate, conflict);
    const out = join(scratch, "output");
    const fd = openSync(out, "w");

    try {
      const run = spawnSync("prlimit", [`--fsize=${limit}:${limit}`, "--", program, ...args], {
        encoding: "utf8", stdio: ["ignore", fd, "pipe"],
      });

      assert.equal(run.status, 2);
      assert.equal(run.stderr, "unsatcert_cli: cannot write the verdict\n");
      assert.equal(readFileSync(out, "utf8"), record.slice(0, limit));
    } finally {
      closeSync(fd);
    }
  });
}
