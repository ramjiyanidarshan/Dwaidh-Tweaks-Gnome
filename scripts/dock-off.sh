#!/usr/bin/env bash
# Turns off the desktop part and the lock screen. Ubuntu's normal ones come straight back.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"
for ID in maclock@local macdock@local; do
  python3 -B "$D/scripts/extension.py" off "$ID"
  rm -rf "${HOME:?}/.local/share/gnome-shell/extensions/${ID:?}"
done
systemctl --user stop desktop-eq 2>/dev/null || true
echo "Off."
