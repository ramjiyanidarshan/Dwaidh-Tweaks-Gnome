#!/usr/bin/env bash
# Turns off the Mac-style dock behaviour. Ubuntu's normal dock comes straight back.
set -euo pipefail
ID=macdock@local
python3 - "$ID" <<'P'
import sys
from gi.repository import Gio
s=Gio.Settings.new('org.gnome.shell'); i=sys.argv[1]
s.set_strv('enabled-extensions',[x for x in s.get_strv('enabled-extensions') if x!=i])
Gio.Settings.sync()
P
rm -rf "${HOME:?}/.local/share/gnome-shell/extensions/${ID:?}"
systemctl --user stop desktop-eq 2>/dev/null || true
echo "Off."
