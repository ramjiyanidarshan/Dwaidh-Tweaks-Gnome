#!/usr/bin/env bash
# Tests the Updates page of Desktop Tweaks in a hidden desktop, on a copy. Usage: app_update.sh WORKDIR
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; mkdir -p "$1"; T="$(cd "$1" && pwd)"
[ -z "$(ls -A "$T")" ] || { echo "$T is not empty."; exit 1; }
mkdir "$T/copy"; cp -r "$D"/{app,dock,lock,files,scripts} "$T/copy/"; echo 1.0.0 > "$T/copy/VERSION"
printf '%s\n' "    for (let i = 0; i < 45; i++) await wait(500); log('done');" '}}' > "$T/wait.js"
bash "$D/tests/run.sh" "$T/desk" "$T/wait.js" "python3 -B '$D/tests/app_update.py' '$T/copy'" > /dev/null 2>&1 || true
grep -E '^(PASS|FAIL|done)|Error|line [0-9]+' "$T/desk/applog"
[ "$(grep -c ^PASS "$T/desk/applog")" = 9 ] && ! grep -q ^FAIL "$T/desk/applog"
