#!/bin/bash
# Applies each patch to a copy of the repository; the proved build must fail on every one, at an open goal or in a written
# proof. The second is weaker evidence: a proof can also stop fitting code that is right.
# Usage: UNSATCERT_WORKSPACE=DIR tests/mutants/proved.sh
# DIR is a Bazel workspace that depends on this module, so that the library's proofs are not checked again for the copies.
# BUILD_COMMAND replaces `bazel`, for a machine where builds take turns.
set -uo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
workspace=${UNSATCERT_WORKSPACE:?a Bazel workspace that depends on unsatcert}
targets=(@unsatcert//checker:unsatcert @unsatcert//example:example @unsatcert//cli:unsatcert_cli)
build=${BUILD_COMMAND:-bazel}
mkdir -p "$root/.cache"
scratch=$(mktemp -d "$root/.cache/mutants.XXXXXX")
trap 'rm -rf "${scratch:?}"' EXIT
cd "$workspace" || exit 2

"$build" build "${targets[@]}" > "$scratch/log" 2>&1 || { tail -5 "$scratch/log"; echo "the unpatched build fails; patches prove nothing"; exit 2; }
failed=0
for patch in "$root"/tests/mutants/patches/*.patch; do
  name=$(basename "$patch" .patch)
  tree=$scratch/$name
  mkdir "$tree"
  (cd "$root" && git ls-files -z | xargs -0 cp -P --parents -t "$tree")
  (cd "$tree" && patch -p1 -s < "$patch") || { echo "$name: does not apply"; failed=1; continue; }
  if "$build" build --override_module="unsatcert=$tree" "${targets[@]}" > "$scratch/log" 2>&1; then
    echo "$name: BUILT (must fail)"; failed=1
  elif grep -q '^    goal ' "$scratch/log"; then
    echo "$name: refused, open:$(grep -oE '^    goal [^,]*' "$scratch/log" | sed 's/^    goal//' | tr '\n' ';')"
  elif misfit=$(grep -m1 -oE '[a-z]+/proofs/[A-Za-z]+\.antt:[0-9]+' "$scratch/log"); then
    echo "$name: refused, the written proof does not fit at $misfit"
  else
    echo "$name: failed for another reason"; grep -m5 -iE 'error' "$scratch/log"; failed=1
  fi
done
exit $failed
