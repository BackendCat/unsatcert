#!/bin/bash
# Each mutant weakens a definition of the specs; AnTT must refuse the proofs that depend on it.
# Usage: ANTT_CHECK=COMMAND tests/mutants/lemmas.sh   (exit 0 when every mutant is refused; COMMAND as in tests/check.sh)
set -uo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
read -ra check <<<"${ANTT_CHECK:?set ANTT_CHECK to the command that runs the AnTT checker, see docs/verification.md}"
scratch=$(mktemp -d "${TMPDIR:-/tmp}/unsatcert-mutants.XXXXXX")
trap 'rm -rf "${scratch:?}"' EXIT

# name | file | text to replace | replacement | declaration that must be refused
mutants=(
  "unit-with-open-literals|specs/Lib.antt|(is_false values l ⊎ (l ≡ unit))|(Unit ⊎ (l ≡ unit))|Chain.antt"
  "marks-ignore-stamp|specs/Lib.antt|cond (eqb mark.0 stamp) (some mark.1) none|some mark.1|Stamps.antt"
  "join-without-the-clause|specs/Lib.antt|Satisfies d slots × (clause_holds d clause ≡ true)|Satisfies d slots × (true ≡ true)|Kept.antt"
  "comments-are-content|specs/Dimacs.antt|not (eqb first 99)|true|DimacsExamples.antt"
  "stray-returns-allowed|specs/Dimacs.antt|not (starts_with_newline rest)|false|DimacsExamples.antt"
  "minus-means-nothing|specs/Dimacs.antt|(signed true (number rest))|(signed false (number rest))|DimacsExamples.antt"
)

failed=0
"${check[@]}" "$root/checker" --no-cache >/dev/null 2>&1 || { echo "unmutated project is not accepted; mutants prove nothing"; exit 2; }
for row in "${mutants[@]}"; do
  IFS='|' read -r name file from to expect <<<"$row"
  rm -rf "${scratch:?}"/* "${scratch:?}"/.cache; cp -r "$root/checker" "$scratch/checker"; ln -s "$root/.cache" "$scratch/.cache"
  grep -qF -- "$from" "$scratch/checker/$file" || { echo "$name: pattern not found"; failed=1; continue; }
  FROM=$from TO=$to perl -0pi -e 's/\Q$ENV{FROM}\E/$ENV{TO}/' "$scratch/checker/$file"
  output=$("${check[@]}" "$scratch/checker" --no-cache 2>&1); status=$?
  if [ $status -ne 0 ] && grep -q "$expect" <<<"$output"; then echo "$name: refused (as required)"
  else echo "$name: NOT refused, exit $status"; failed=1; fi
done
exit $failed
