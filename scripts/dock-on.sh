#!/usr/bin/env bash
# Turns on the Mac-style dock behaviour at next login.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; ID=macdock@local
T="$HOME/.local/share/gnome-shell/extensions/$ID"
mkdir -p "$T"
install -m644 "$D"/dock/* "$T/"
python3 - "$ID" <<'P'
import sys
from gi.repository import Gio
s=Gio.Settings.new('org.gnome.shell'); i=sys.argv[1]
s.set_strv('enabled-extensions',[x for x in s.get_strv('enabled-extensions') if x!=i]+[i])
s.set_strv('disabled-extensions',[x for x in s.get_strv('disabled-extensions') if x!=i])
Gio.Settings.sync()
P
[ "$(gsettings get org.gnome.shell disable-user-extensions)" = false ] || echo "Note: user extensions are switched off in GNOME, so this will not load."
echo "On. Log out and back in to see it. Undo with: $D/scripts/dock-off.sh"
