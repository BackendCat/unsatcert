// The binary DRAT example is a two-stage check. Keep converter output away from the verdict.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { programPath } from "./program.mts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const corpus = process.env.UNSATCERT_CORPUS_DIR ?? join(root, ".cache/corpus");
const trim = resolve(corpus, "drat-trim/drat-trim");

const block = readFileSync(join(root, "README.md"), "utf8").match(/\n([ \t]*\.\/drat-trim [^\n]+\n[ \t]*\.\/unsatcert_cli [^\n]+)\n/);
assert.ok(block);
const recipe = block[1];

test("the binary DRAT recipe reaches the checker on complementary units", { skip: !existsSync(trim) }, (t) => {
  assert.ok(programPath);
  const cwd = mkdtempSync(join(tmpdir(), "unsatcert-drat-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  copyFileSync(trim, join(cwd, "drat-trim"));
  copyFileSync(resolve(programPath), join(cwd, "unsatcert_cli"));
  writeFileSync(join(cwd, "formula.cnf"), "p cnf 1 2\n1 0\n-1 0\n");
  writeFileSync(join(cwd, "trace.drat"), Uint8Array.of(97, 0, 97, 0, 100, 3, 0));
  const checked = spawnSync("/bin/sh", ["-c", recipe], { cwd, encoding: "utf8" });
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout, "s VERIFIED\n");
  assert.ok(readFileSync(join(cwd, "converted.lrat")).length);
});

test("a failed converter cannot pass a leftover LRAT to the checker", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "unsatcert-converter-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, "converted.lrat"), "3 0 1 2 0\n");
  writeFileSync(join(cwd, "drat-trim"), "#!/bin/sh\necho failed\nexit 7\n", { mode: 0o700 });
  writeFileSync(join(cwd, "unsatcert_cli"), "#!/bin/sh\necho ran >called\n", { mode: 0o700 });
  const checked = spawnSync("/bin/sh", ["-c", recipe], { cwd, encoding: "utf8" });
  assert.equal(checked.status, 7);
  assert.equal(checked.stdout, "");
  assert.ok(!existsSync(join(cwd, "called")));
});
