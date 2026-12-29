#!/usr/bin/env bash
# Removes Dwaidh Tweaks Gnome and puts back the settings you had before it.
set -euo pipefail
H="$(cd "$(dirname "$0")" && pwd)"
if [ -e /usr/share/gnome-shell/extensions/macgreeter@local ]; then
  echo "The login screen still has the new look. Remove it first with:"; echo; echo "  sudo $H/scripts/login-screen.sh off"; echo; echo "Then run this again."; exit 1
fi
"$H/scripts/restore.sh" >/dev/null
"$H/scripts/timer.sh" remove
rm -rf "${XDG_STATE_HOME:-${HOME:?}/.local/state}/dwaidh-tweaks" "${HOME:?}/.local/share/dwaidh-tweaks"
echo "Removed, and your old settings are back. Log out and back in to finish."
