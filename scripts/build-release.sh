#!/usr/bin/env bash
# Packs the committed files into dist/, as the updater expects them.
set -euo pipefail
cd "$(dirname "$0")/.."
V="$(cat VERSION)"; N="dwaidh-tweaks-$V"
mkdir -p dist
git archive --format=tar.gz --prefix="$N/" -o "dist/$N.tar.gz" HEAD app dock lock files scripts install.sh uninstall.sh VERSION LICENSE NOTICE README.md
(cd dist && sha256sum "$N.tar.gz" > SHA256SUMS)
echo "dist/$N.tar.gz"
