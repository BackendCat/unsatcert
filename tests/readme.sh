#!/bin/bash
# The documents show the examples as the files have them: README.md has the program of example/refute and its output, and
# the five lines of the example's function; docs/api.md has the proofs file of the example.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

shows() { # shows DOCUMENT FILE: the document has the whole file as one block
  python3 - "$1" "$2" <<'PY'
import pathlib, sys
document, name = sys.argv[1:]
text, shown = pathlib.Path(document).read_text(), pathlib.Path(name).read_text()
if f'\n{shown}```\n' not in text:
    raise SystemExit(f'{document} does not show {name} as it is')
PY
}

shows README.md example/refute/src/main.rt
shows README.md example/refute/expected.txt
shows docs/api.md example/proofs/Lib.antt
echo "README.md and docs/api.md show the examples as they are"
shows README.md tests/program/gate.sh
