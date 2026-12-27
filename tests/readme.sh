#!/bin/bash
# Keep the examples and the release gate identical to the files under test.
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
shows README.md tests/program/gate.sh
echo "README.md and docs/api.md show the examples and gate as they are"

# Install leaves the reader in examples, with the checker one directory up.
for proof in rooms.lrat cut.lrat; do
  grep -Fxq "\$ ../unsatcert_cli rooms.cnf $proof" README.md || {
    echo "README.md must show the checker path from examples for $proof" >&2
    exit 1
  }
done
