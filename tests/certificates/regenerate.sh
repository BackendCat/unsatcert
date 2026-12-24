#!/bin/bash
# Rebuilds the solver-made corpus: formulas from generate-cnf.mts, certificates from CaDiCaL at a pinned commit.
# Small files go to solver/ (checked in, with the command beside each); large ones to large/ (git-ignored).
# Usage: tests/certificates/regenerate.sh [--large]      Needs git, make, a C++ compiler, and tsx.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=${UNSATCERT_CORPUS_DIR:-$here/../../.cache/corpus}
cadical_commit=601d873c26b9061c6f35a5a39d59a18ed175010e
mkdir -p "$work"

if [ ! -x "$work/cadical/build/cadical" ]; then
  [ -d "$work/cadical" ] || git clone -q https://github.com/arminbiere/cadical "$work/cadical"
  (cd "$work/cadical" && git checkout -q "$cadical_commit" && ./configure >/dev/null && make -j"$(nproc)" >/dev/null)
fi
if [ ! -x "$work/dt/lrat-check" ]; then
  [ -d "$work/dt" ] || git clone -q https://github.com/marijnheule/drat-trim "$work/dt"
  (cd "$work/dt" && git checkout -q 2e3b2dc && gcc -O2 -std=gnu99 -o lrat-check lrat-check.c)
fi
cadical=$work/cadical/build/cadical
flags=(--lrat --no-binary -q)

# name | generator arguments
small=("pigeonhole-3|pigeonhole 3" "pigeonhole-4|pigeonhole 4" "pigeonhole-5|pigeonhole 5"
       "random-40|random 40 200 1" "random-60|random 60 300 2" "random-80|random 80 400 3")
large=("pigeonhole-6|pigeonhole 6" "pigeonhole-8|pigeonhole 8" "random-250|random 250 1150 7"
       "random-250-seed-1|random 250 1150 1")
cases=("${small[@]/#/small:}")
[ "${1:-}" = "--large" ] && cases+=("${large[@]/#/large:}")

for entry in "${cases[@]}"; do
  size=${entry%%:*}; row=${entry#*:}; name=${row%%|*}; generator=${row#*|}
  [ "$size" = small ] && out=$here/solver || out=$here/large
  mkdir -p "$out"
  # shellcheck disable=SC2086
  tsx "$here/generate-cnf.mts" $generator > "$out/$name.cnf"
  status=0
  "$cadical" "${flags[@]}" "$out/$name.cnf" "$out/$name.lrat" > /dev/null || status=$?
  if [ $status -ne 20 ]; then echo "$name: expected UNSATISFIABLE (exit 20), got $status"; rm -f "$out/$name.lrat"; continue; fi
  echo "cadical $("$cadical" --version) $cadical_commit ${flags[*]} $name.cnf $name.lrat; tsx generate-cnf.mts $generator" > "$out/$name.cmd"
  echo "$name: $(wc -c < "$out/$name.lrat") bytes"
done
