#!/usr/bin/env bash
# Tests the glass effect in a light and a dark hidden desktop. Usage: glass.sh WORKDIR [wallpaper]
D="$(cd "$(dirname "$0")/.." && pwd)"; W="${2:-$D/files/dark-minimal.png}"
[ -n "${2:-}" ] || for f in /usr/share/backgrounds/Ascending_Waves_Light*; do [ ! -e "$f" ] || W="$f"; done # large photos draw too slowly here
run() { T="${1:?}/${2:?}"; rm -rf "${T:?}"; mkdir -p "$T"/cfg/{glib-2.0/settings,gtk-4.0,gtk-3.0} "$T/data/gnome-shell/extensions" "$T/home/Desktop"; cp -r "$D/dock" "$T/data/gnome-shell/extensions/macdock@local"
cat > "$T/cfg/glib-2.0/settings/keyfile" <<K
[org/gnome/shell]
enabled-extensions=['macdock@local', 'shot@test']
welcome-dialog-last-shown-version='99'
[org/gnome/desktop/interface]
color-scheme='$3'
gtk-theme='$4'
accent-color='blue'
enable-animations=false
[org/gnome/desktop/wm/preferences]
button-layout='close,minimize,maximize:'
[org/gnome/desktop/background]
picture-uri='file://$W'
picture-uri-dark='file://$W'
K
cp "$D/files/gtk4.css" "$T/cfg/gtk-4.0/gtk.css"; : > "$T/cfg/gtk-4.0/finder.css"; cp "$D/files/gtk3.css" "$T/cfg/gtk-3.0/gtk.css"; XDG_CONFIG_HOME="$T/cfg" python3 -B "$D/app/glass.py" update
bash "$D/tests/run.sh" "$T" "$D/tests/glass.js" "ADW_DEBUG_COLOR_SCHEME=$3 python3 '$D/tests/glass_app.py'" > "$T/res" 2>&1; }
run "$1" light default Yaru & run "$1" dark prefer-dark Yaru-dark & wait
for t in light dark; do echo "== $t"; cat "$1/$t/res"; grep -E 'macdock|glass.js|shader|Theme parsing' "$1/$t/log" | head -8; grep -vE 'GDBus|GResource|^$' "$1/$t/applog" | sort | uniq -c | head -6; done
