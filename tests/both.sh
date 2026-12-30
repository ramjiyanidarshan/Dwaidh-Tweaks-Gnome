#!/usr/bin/env bash
# Runs a scenario in a light and a dark hidden desktop at once. Usage: both.sh WORKDIR bar.js|dock.js|launcher.js|launcher2.js|launcher3.js|system.js
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; J="$2"; mkdir -p "$1"; R="$(cd "$1" && pwd)"
[ -z "$(ls -A "$R")" ] || { echo "$R is not empty."; exit 1; }
photo="$(find /usr/share/backgrounds -name '*.jpg' -o -name '*.png' | sort | grep -vi dark | head -1)"
run() {
  T="$R/$1"; mkdir -p "$T"/cfg/{glib-2.0/settings,gtk-4.0,gtk-3.0,desktop-redesign} "$T/data/gnome-shell/extensions" "$T/home/Desktop"
  cp -r "$D/dock" "$T/data/gnome-shell/extensions/macdock@local"; cp "$photo" "$T/photo"
  for c in white:eef1f5 black:10131a; do python3 -c 'import sys, gi
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import GdkPixbuf
p = GdkPixbuf.Pixbuf.new(0, False, 8, 960, 540); p.fill(int(sys.argv[2] + "ff", 16)); p.savev(sys.argv[1], "png", [], [])' "$T/${c%%:*}.png" "${c#*:}"; done
  [ "$1" = dark ] || cp "$D/files/positions.json" "$T/cfg/desktop-redesign/"
  printf "%s\n" "[org/gnome/shell]" "enabled-extensions=['macdock@local', 'shot@test']" "welcome-dialog-last-shown-version='99'" \
    "[org/gnome/desktop/interface]" "color-scheme='$2'" "gtk-theme='$3'" "enable-animations=false" \
    "[org/gnome/desktop/background]" "picture-uri='file://$T/photo'" "picture-uri-dark='file://$T/photo'" > "$T/cfg/glib-2.0/settings/keyfile"
  echo '{"powered":true,"devices":{}}' > "$T/bt"
  BEFORE="python3 '$D/tests/fake_bluez.py' '$T/bt'" bash "$D/tests/run.sh" "$T" "$D/tests/$J" "sleep 50" > "$T/result" 2>&1 || true
}
run light default Yaru & run dark prefer-dark Yaru-dark & wait
bad=0
for t in light dark; do
  echo "== $t: $(grep -c ^PASS "$R/$t/result") passed"; grep -E '^(FAIL|failed)' "$R/$t/result" && bad=1
  grep -q '^done' "$R/$t/result" || { echo "did not finish"; bad=1; }
  grep -E 'macdock.*rror|JS ERROR.*macdock' "$R/$t/log" && bad=1
done
exit $bad
