#!/usr/bin/env bash
# Installs, updates and uninstalls in a throwaway home with its own settings. Usage: install.sh WORKDIR
# Leaves WORKDIR/keyfile and WORKDIR/home as a fresh install made them, for look.sh.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; W="$(mkdir -p "${1:?Give a folder to work in}" && cd "$1" && pwd)"
[ -z "$(ls -A "$W")" ] || { echo "$W is not empty."; exit 1; }
mkdir -p "$W/home/.config/gtk-4.0" "$W/run"; chmod 700 "$W/run"
echo '/* mine */' > "$W/home/.config/gtk-4.0/gtk.css"
cat > "$W/inside.sh" <<'X'
set -uo pipefail
ok() { if eval "$2"; then echo "PASS $1"; else echo "FAIL $1"; fi; }
P="$HOME/.local/share/dwaidh-tweaks"; DK=/org/gnome/shell/extensions/dash-to-dock; C="$HOME/.config/desktop-redesign"
dconf write $DK/dash-max-icon-size 40; dconf write /org/gnome/desktop/interface/color-scheme "'prefer-light'"; dconf dump / > "$W/before"
"$D/install.sh" > "$W/log1" 2>&1; ok "installs" "[ $? = 0 ]"; cat "$W/log1"
ok "program copied without extras" '[ -x "$P/app/tweaks.py" ] && [ ! -e "$P/tests" ] && [ ! -e "$P/backup" ] && [ ! -e "$P/.git" ]'
ok "settings applied" '[ "$(dconf read $DK/dock-position)$(dconf read $DK/dash-max-icon-size)" = "'"'BOTTOM'"'24" ]'
ok "extension on" 'gsettings get org.gnome.shell enabled-extensions | grep -q macdock@local && cmp -s "$D/dock/extension.js" "$HOME/.local/share/gnome-shell/extensions/macdock@local/extension.js"'
ok "lock screen on" 'gsettings get org.gnome.shell enabled-extensions | grep -q maclock@local && cmp -s "$D/lock/extension.js" "$HOME/.local/share/gnome-shell/extensions/maclock@local/extension.js"'
ok "widgets placed" '[ "$(python3 -c "import json;print(json.load(open(\"$C/positions.json\"))[\"cpu\"])")" = "[1765, 28]" ]'
ok "daily check added" '[ -e "$HOME/.config/systemd/user/dwaidh-tweaks-update.timer" ]'
ok "app starts from the program folder" 'grep -q "Exec=.*$P/app/tweaks.py" "$HOME/.local/share/applications/io.local.DesktopTweaks.desktop"'
dconf dump / > "$W/keyfile"; cp -r "$HOME" "$W/fresh"
# choices made afterwards survive an update
dconf write $DK/dash-max-icon-size 56; echo '{"zoom": 99}' > "$C/settings.json"; echo '{"cpu": [5, 5]}' > "$C/positions.json"; dconf dump / > "$W/changed"
touch "$HOME/.local/share/gnome-shell/extensions/macdock@local/old-file.js"
"$P/install.sh" --update > "$W/log2" 2>&1; ok "updates" "[ $? = 0 ]"
ok "update keeps every setting" 'dconf dump / | cmp -s - "$W/changed" && grep -q 99 "$C/settings.json" && grep -q "5, 5" "$C/positions.json"'
ok "update clears old files" '[ ! -e "$HOME/.local/share/gnome-shell/extensions/macdock@local/old-file.js" ]'
# an installation from before the lock screen existed gets it with an update
rm -r "$HOME/.local/share/gnome-shell/extensions/maclock@local"; python3 -B "$D/scripts/extension.py" off maclock@local
"$P/install.sh" --update > "$W/log4" 2>&1; ok "update adds the lock screen" '[ -e "$HOME/.local/share/gnome-shell/extensions/maclock@local/lock.css" ] && dconf dump / | cmp -s - "$W/changed"'
"$P/uninstall.sh" > "$W/log3" 2>&1; ok "uninstalls" "[ $? = 0 ]"; cat "$W/log3"
dconf dump / > "$W/after"; ok "old settings are back" 'diff <(grep -v "^$" "$W/before") <(grep -vE "^$|abled-extensions|^\[org/gnome/shell\]$" "$W/after")'
ok "old style file is back" 'grep -q mine "$HOME/.config/gtk-4.0/gtk.css"'
ok "nothing left behind" '[ -z "$(find "$HOME" -path "*dconf*" -prune -o -type f \( -path "*dwaidh*" -o -path "*macdock*" -o -path "*maclock*" -o -path "*desktop-redesign*" -o -name "glass.css" -o -name "dark-minimal*" \) -print | tee /dev/stderr)" ]'
X
cat > "$W/session.sh" <<'X'
python3 -B "$D/tests/minibus.py" "$W/run/bus" > "$W/buslog" 2>&1 & B=$!
for _ in $(seq 40); do [ -S "$W/run/bus" ] && break; sleep 0.1; done
"$(ls /usr/libexec/dconf-service /usr/lib/*/dconf-service 2>/dev/null | head -1)" > "$W/dconflog" 2>&1 & S=$!
sleep 1; bash "$W/inside.sh"; kill $S $B
X
# A private bus and settings service, so your own settings cannot be reached.
# The computer's own login screen may already have the new look: hide it, so the test starts from a clean system.
cp -r /usr/share/gnome-shell/extensions "$W/extensions"; rm -rf "${W:?}/extensions/macgreeter@local"
bwrap --dev-bind / / --bind "$W/extensions" /usr/share/gnome-shell/extensions \
  env -i PATH=/usr/bin:/bin HOME="$W/home" XDG_RUNTIME_DIR="$W/run" DBUS_SESSION_BUS_ADDRESS="unix:path=$W/run/bus" LANG=C.UTF-8 W="$W" D="$D" XDG_CURRENT_DESKTOP=ubuntu:GNOME bash "$W/session.sh" 2>&1 | tee "$W/result"
! grep -q FAIL "$W/result" && grep -q "PASS nothing left behind" "$W/result"
