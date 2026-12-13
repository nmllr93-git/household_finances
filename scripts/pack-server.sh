#!/usr/bin/env bash
# Packs the server for Linux installs: larenest-server-<version>.tar.gz (no personal data, no keys),
# plus a .sha256 checksum file that install-linux.sh verifies (fail-closed) before extracting.
set -euo pipefail
cd "$(dirname "$0")/.."
V="$(node -p "require('./package.json').version")"
OUT="${1:-.}/larenest-server-$V.tar.gz"
tar --exclude='seed' -czf "$OUT" package.json server.js digest.js core public scripts/install-linux.sh
( cd "$(dirname "$OUT")" && sha256sum "$(basename "$OUT")" > "$(basename "$OUT").sha256" )
echo "$OUT"
