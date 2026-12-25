#!/bin/bash
# Rebuilds the solver-made corpus: formulas from generate-cnf.mts, certificates from CaDiCaL at a pinned commit.
# Small files go to solver/ (checked in, with the command beside each); large ones to large/ (git-ignored).
# Usage: tests/certificates/regenerate.sh [--large | --tools]      Needs git, make, a C++ compiler, and tsx.
# With --tools it only builds CaDiCaL, lrat-trim and drat-trim, and changes no certificate.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=${UNSATCERT_CORPUS_DIR:-$here/../../.cache/corpus}
cadical_commit=601d873c26b9061c6f35a5a39d59a18ed175010e
trim_commit=423194927df747528d5b7364806b5b77b2660c12
drat_trim_commit=2e3b2dc0ecf938addbd779d42877b6ed69d9a985
mkdir -p "$work"

if [ ! -x "$work/cadical/build/cadical" ]; then
  [ -d "$work/cadical" ] || git clone -q https://github.com/arminbiere/cadical "$work/cadical"
  (cd "$work/cadical" && git checkout -q "$cadical_commit" && ./configure >/dev/null && make -j"$(nproc)" >/dev/null)
fi
if [ ! -x "$work/lrat-trim/lrat-trim" ]; then
  [ -d "$work/lrat-trim" ] || git clone -q https://github.com/arminbiere/lrat-trim "$work/lrat-trim"
  (cd "$work/lrat-trim" && git checkout -q "$trim_commit" && ./configure >/dev/null && make >/dev/null)
fi
if [ ! -x "$work/drat-trim/drat-trim" ]; then
  [ -d "$work/drat-trim" ] || git clone -q https://github.com/marijnheule/drat-trim "$work/drat-trim"
  (cd "$work/drat-trim" && git checkout -q "$drat_trim_commit" &&
    gcc -std=gnu99 -O2 -o drat-trim drat-trim.c) # its makefile asks for c99, which hides getc_unlocked
fi
# A checkout from before may be at another commit, and the .cmd files name the commit that was used.
is_at() { [ "$(git -C "$work/$1" rev-parse HEAD)" = "$2" ] || { echo "$work/$1 is not at $2; remove it" >&2; exit 1; }; }
is_at cadical "$cadical_commit"
is_at lrat-trim "$trim_commit"
is_at drat-trim "$drat_trim_commit"
[ "${1:-}" != "--tools" ] || exit 0
cadical=$work/cadical/build/cadical
flags=(--lrat --no-binary -q)
# Makes the solver define new variables, which takes RAT steps.
define="--factor=1 --factorxor=2 --factorthresh=0 --factordelay=0"

# name | generator arguments | more flags for the solver
small=("pigeonhole-3|pigeonhole 3" "pigeonhole-4|pigeonhole 4" "pigeonhole-5|pigeonhole 5"
       "parity-12|parity 12 2 2|$define" "random-40|random 40 200 1" "random-60|random 60 300 2" "random-80|random 80 400 3")
large=("pigeonhole-6|pigeonhole 6" "pigeonhole-8|pigeonhole 8" "pigeonhole-8-rat|pigeonhole 8|--factor=1"
       "parity-24|parity 24 2 2|$define" "random-250|random 250 1150 7"
       "random-250-seed-1|random 250 1150 1")
cases=("${small[@]/#/small:}")
[ "${1:-}" = "--large" ] && cases+=("${large[@]/#/large:}")

for entry in "${cases[@]}"; do
  size=${entry%%:*}
  IFS='|' read -r name generator more <<<"${entry#*:}"
  read -ra all_flags <<<"${flags[*]} $more"
  [ "$size" = small ] && out=$here/solver || out=$here/large
  mkdir -p "$out"
  # shellcheck disable=SC2086
  tsx "$here/generate-cnf.mts" $generator > "$out/$name.cnf"
  status=0
  "$cadical" "${all_flags[@]}" "$out/$name.cnf" "$out/$name.lrat" > /dev/null || status=$?
  if [ $status -ne 20 ]; then
    echo "$name: expected UNSATISFIABLE (exit 20), got $status" >&2
    rm -f "$out/$name.lrat"
    exit 1
  fi
  echo "cadical $("$cadical" --version) $cadical_commit ${all_flags[*]} $name.cnf $name.lrat; tsx generate-cnf.mts $generator" > "$out/$name.cmd"
  echo "$name: $(wc -c < "$out/$name.lrat") bytes"
done
