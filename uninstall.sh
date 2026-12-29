#!/usr/bin/env bash
# Removes Dwaidh Tweaks Gnome and puts back the settings you had before it.
set -euo pipefail
H="$(cd "$(dirname "$0")" && pwd)"
"$H/scripts/restore.sh" >/dev/null
"$H/scripts/timer.sh" remove
rm -rf "${XDG_STATE_HOME:-${HOME:?}/.local/state}/dwaidh-tweaks" "${HOME:?}/.local/share/dwaidh-tweaks"
echo "Removed, and your old settings are back. Log out and back in to finish."
