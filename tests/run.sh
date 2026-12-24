#!/bin/bash
# Checks the proofs, the planted bugs, the model, the compiled program and the README's example.
# Usage: tests/run.sh [--allow-skips]
#
# Tools come from the environment, and a step whose tool is not named is skipped:
#   ANTT_CHECK             the command that runs the AnTT checker, as in tests/check.sh
#   UNSATCERT_WORKSPACE    a Bazel workspace that depends on this module, as in tests/mutants/proved.sh
#   BUILD_COMMAND          replaces `bazel` in that workspace
#   UNSATCERT_PROGRAM      the compiled program
#   UNSATCERT_CORPUS_DIR   where tests/certificates/regenerate.sh built CaDiCaL and lrat-trim (default .cache/corpus)
#
# Exit status: 0 everything passed; 1 something failed; 3 nothing failed, but a step was skipped (0 with --allow-skips).
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
allow_skips=
case ${1:-} in
  "") ;;
  --allow-skips) allow_skips=1 ;;
  *) echo "usage: tests/run.sh [--allow-skips]" >&2; exit 2 ;;
esac
passed=0 failed=0 skipped=0

# A step that exits 3 passed as far as it went.
step() {
  echo "== $1"; shift
  "$@"
  case $? in
    0) passed=$((passed + 1)) ;;
    3) skipped=$((skipped + 1)); echo "-- skipped in part" ;;
    *) failed=$((failed + 1)); echo "-- FAILED" ;;
  esac
}

skip() { echo "== $1"; echo "-- skipped: $2"; skipped=$((skipped + 1)); }

proved_build() (
  cd "$UNSATCERT_WORKSPACE" || exit 1
  "${BUILD_COMMAND:-bazel}" build @unsatcert//checker:unsatcert @unsatcert//example:example @unsatcert//cli:unsatcert_cli \
    && "${BUILD_COMMAND:-bazel}" test @unsatcert//checker:unsatcert_test @unsatcert//example:example_test
)

# The large certificates are not checked in, so a fresh clone has none.
differential() {
  local certificates=$root/tests/certificates
  if compgen -G "$certificates/large/*.lrat" > /dev/null; then
    tsx "$certificates/differential.mts" "$certificates/solver" "$certificates/large"
  else
    tsx "$certificates/differential.mts" "$certificates/solver" || return
    echo "skipped: the large certificates; tests/certificates/regenerate.sh --large makes them"
    return 3
  fi
}

step "README's example is code that is built" "$root/tests/readme.sh"

name="AnTT alone: definitions and lemmas, no holes"
if [ -n "${ANTT_CHECK:-}" ]; then step "$name" "$root/tests/check.sh"; else skip "$name" "ANTT_CHECK is not set"; fi

name="AnTT alone: weakened definitions are refused"
if [ -n "${ANTT_CHECK:-}" ]; then step "$name" "$root/tests/mutants/lemmas.sh"; else skip "$name" "ANTT_CHECK is not set"; fi

name="proved build and the tests in Rattle"
if [ -n "${UNSATCERT_WORKSPACE:-}" ]; then step "$name" proved_build; else skip "$name" "UNSATCERT_WORKSPACE is not set"; fi

name="planted bugs are refused by the proved build"
if [ -n "${UNSATCERT_WORKSPACE:-}" ]; then step "$name" "$root/tests/mutants/proved.sh"
else skip "$name" "UNSATCERT_WORKSPACE is not set"; fi

step "model on the hand-written certificates" tsx --test --test-reporter=dot "$root/tests/model/small.test.mts"

name="compiled program: hand-written certificates and refusals"
if [ -n "${UNSATCERT_PROGRAM:-}" ]; then
  step "$name" tsx --test --test-reporter=dot "$root/tests/model/small.test.mts" "$root/tests/program/refusals.test.mts"
else skip "$name" "UNSATCERT_PROGRAM is not set"; fi

name="differential run on the solver's certificates"
if [ -x "${UNSATCERT_CORPUS_DIR:-$root/.cache/corpus}/lrat-trim/lrat-trim" ]; then
  step "$name" differential
else skip "$name" "no lrat-trim; tests/certificates/regenerate.sh builds it"; fi

echo
echo "steps passed: $passed, failed: $failed, skipped in whole or in part: $skipped"
[ "$failed" -eq 0 ] || exit 1
[ "$skipped" -eq 0 ] || [ -n "$allow_skips" ] || exit 3
