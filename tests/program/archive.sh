#!/bin/bash
# Each file is stdout of the named release on this CaDiCaL pair.
# From 0.3.0 onward it includes both comments.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
pair="$root/certificates/solver/pigeonhole-3"
program=${UNSATCERT_PROGRAM:?}
case "$program" in /*) ;; *) program="$PWD/$program" ;; esac
for verdict in "$root"/program/verdicts/v*.txt; do
    case "${verdict##*/}" in
        v0.[12].*) args=() ;;
        *) args=(--digest) ;;
    esac
    "$program" "${args[@]}" "$pair.cnf" "$pair.lrat" | cmp "$verdict" -
done
