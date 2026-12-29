#!/usr/bin/env bash
# Starts a hidden desktop from the fresh install that install.sh made. Usage: [PAGE="Lock Screen"] look.sh INSTALL_WORKDIR WORKDIR
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; I="$1"; mkdir -p "$2"; T="$(cd "$2" && pwd)"
[ -z "$(ls -A "$T")" ] || { echo "$T is not empty."; exit 1; }
mkdir -p "$T"/home/{Desktop,Documents,Downloads,Music,Pictures,Videos}; cp -r "$I/fresh/.config" "$T/cfg"; cp -r "$I/fresh/.local/share" "$T/data"
mkdir -p "$T/cfg/glib-2.0/settings"
sed -e "s#$I/home/.local/share#$T/data#g" -e "s/enabled-extensions=\[/&'shot@test', /" -e "s/^\[org\/gnome\/shell\]$/&\nwelcome-dialog-last-shown-version='99'/" "$I/keyfile" > "$T/cfg/glib-2.0/settings/keyfile"
echo '{"powered":true,"devices":{}}' > "$T/bt"
BEFORE="python3 '$D/tests/fake_bluez.py' '$T/bt'" bash "$D/tests/run.sh" "$T" "$D/tests/look.js" "sleep 9; cd '$T/data/dwaidh-tweaks/app' && ADW_DEBUG_COLOR_SCHEME=prefer-dark python3 -B -c \"import tweaks; a = tweaks.App(); a.connect_after('activate', lambda a: a.get_active_window().select('${PAGE:-Desktop Widgets}')); a.run([])\""
