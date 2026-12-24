#!/bin/bash
# The Rattle code of the README must stand in example/src/lib.rt, line after line; indentation may differ.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
shown=$(sed -n '/^```rattle$/,/^```$/p' "$root/README.md" | sed '/^```/d; s/^ *//; /^$/d')
built=$(sed 's/^ *//; /^$/d' "$root/example/src/lib.rt")
[ -n "$shown" ] || { echo "README.md has no block of Rattle code"; exit 1; }
[[ $'\n'$built$'\n' == *$'\n'"$shown"$'\n'* ]] || { echo "the README's code is not in example/src/lib.rt"; exit 1; }
