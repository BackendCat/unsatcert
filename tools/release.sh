#!/bin/bash
# Makes the files of a release in `.scratch/release/`: an archive with the program and all licences, and its SHA-256. This
# publishes nothing.
# Usage: tools/release.sh VERSION PROGRAM
# PROGRAM is `cli/unsatcert_cli` as a build with all proofs made it. This script can't tell it from one without proofs.
set -euo pipefail

cd "$(dirname "$0")/.."
version=$1
program=$2
if [[ -n $(git status --porcelain) ]]; then
  echo "there are changes without a commit, so nobody could make the same release" >&2
  exit 1
fi
if [[ $(file -bL "$program") != *static* ]]; then
  echo "$program needs libraries of the system" >&2
  exit 1
fi

name=unsatcert-$version-linux-x86_64
upstream=.cache/upstream
out=.scratch/release
mkdir -p "$out/$name"
install -m 755 "$program" "$out/$name/unsatcert_cli"
install -m 644 LICENSE "$out/$name/"
{
  echo "The program is under the MIT license, in the file LICENSE beside this one."
  echo "It includes passhash (https://github.com/BackendCat/passhash), under the same license."
  echo "Its SHA-256 is ported from RustCrypto sha2 under the following license."
  cat tools/sha2-MIT
  echo "It contains parts of Rattle's library, https://github.com/anthropics/rattle, under the licenses below."
  find $upstream/LICENSE $upstream/NOTICE $upstream/rattle/NOTICE $upstream/rattle/library \
    $upstream/rattle/third_party/{bumpalo,crossbeam,fdlibm,flume,rustix} -type f ! -name '*.rt' \
    \( -iname '*license*' -o -iname 'copying*' -o -iname 'copyright*' -o -iname 'notice*' \) -print0 | LC_ALL=C sort -z |
    while IFS= read -r -d '' file; do
      printf '\n%s\n%s\n\n' "$(printf '=%.0s' {1..80})" "${file#"$upstream/"}"
      cat "$file"
    done
} > "$out/$name/LICENSES-OF-OTHERS.txt"

# The README names the archive, so a commit of the README alone must not change it.
committed=$(git log -1 --format=%ct -- . ':!README.md')

cd $out
# Two runs give the same archive.
tar --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$committed" -c "$name" | gzip -n9 > "$name.tar.gz"
rm -r "${name:?}"
sha256sum "$name.tar.gz" | tee "$name.tar.gz.sha256"
