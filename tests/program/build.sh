#!/bin/bash
# Builds the command-line program without proofs, for tests of its behaviour. No theorem covers this executable.
# Usage: tests/program/build.sh [OUTPUT]      Default: .cache/unsatcert_cli
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
output=$(realpath -m "${1:-$root/.cache/unsatcert_cli}")
libraries=core,os,access,heap,global,alloc,std

# The interfaces of the library come from the checkout's own unproved build:
#   bazel build --output_groups=code //library/{core,os,access,heap,global,alloc,std}
cd "$root/.cache/rattle"
interfaces=()
for library in ${libraries//,/ }; do interfaces+=("$library=bazel-bin/library/$library/$library.rti"); done
nice -n 15 build/rattle build --unproved --crate-name unsatcert_cli --output "$output" --library-crates "$libraries" "${interfaces[@]}" \
  "unsatcert=$root/checker/src/lib.rt,core,alloc,std" "sha256=$root/.cache/passhash/hashing/sha256/src/lib.rt,core,alloc,std" \
  "unsatcert_cli=$root/cli/src/main.rt,core,alloc,std,unsatcert,sha256"
