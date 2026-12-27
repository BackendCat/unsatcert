#!/bin/bash
# Keep the examples and the release gate identical to the files under test.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path

for document, name in (
    ("README.md", "example/refute/src/main.rt"),
    ("README.md", "example/refute/expected.txt"),
    ("docs/api.md", "example/proofs/Lib.antt"),
    ("README.md", "tests/program/gate.sh"),
):
    if f"\n{Path(name).read_text()}```\n" not in Path(document).read_text():
        raise SystemExit(f"{document} does not show {name} as it is")

commands = [line.split() for line in Path("README.md").read_text().splitlines()]
for name in ("rooms.lrat", "cut.lrat"):
    if ["$", "../unsatcert_cli", "rooms.cnf", name] not in commands:
        raise SystemExit(f"README.md must show the checker path from examples for {name}")
PY
echo "README.md and docs/api.md show the examples and gate as they are"
