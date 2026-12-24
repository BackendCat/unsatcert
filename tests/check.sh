#!/bin/bash
# Checks the AnTT side with no holes allowed; prints only the checked modules and the summary line.
# ANTT_CHECK is the command that runs the AnTT checker of the pinned upstream, for example
# "UPSTREAM/antt/target/release/antt check".
root=$(cd "$(dirname "$0")/.." && pwd)
read -ra check <<<"${ANTT_CHECK:?set ANTT_CHECK to the command that runs the AnTT checker, see docs/verification.md}"
"${check[@]}" "$root/checker" --no-cache 2>&1 \
  | grep -E "check/[A-Za-z/]+\.antt|libraries checked"
exit "${PIPESTATUS[0]}"
