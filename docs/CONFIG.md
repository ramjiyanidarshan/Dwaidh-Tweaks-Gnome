# Settings

The easy way is the **Desktop Tweaks** app. This page is for changing settings in a file or a script.

Settings are in `~/.config/desktop-redesign/settings.json`. The desktop notices a change as soon as the file is
saved. A setting that is missing or of the wrong kind uses its default, and numbers outside the range are brought
back into it. Close Desktop Tweaks before you edit the file, because the app writes all settings at once.

```json
{
  "zoom": 60,
  "showWeather": false,
  "barTint": 25
}
```

## Dock

| Setting | Default | Range | What it does |
|---|---|---|---|
| `magnify` | `true` | | Icons grow under the pointer |
| `zoom` | `43` | 10–150 | How much they grow, in percent |
| `reach` | `80` | 80–320 | How far the effect spreads, in pixels |
| `previews` | `true` | | Shows an app's windows when resting on its icon |
| `filesPopup` | `true` | | Shows your folders when resting on Files or Navigator |
| `trashPopup` | `true` | | Shows deleted items when resting on the Trash |
| `popupDelay` | `330` | 100–1500 | How long to rest before these open, in milliseconds |

## Apps panel

| Setting | Default | Range | What it does |
|---|---|---|---|
| `launcher` | `true` | | The apps button, Super+A and pressing Super twice open the floating panel. Off uses Ubuntu's full-screen apps |
| `launcherIcon` | `64` | 40–96 | Size of the app icons, in pixels |

The panel's glass follows `glass`, `glassBlur` and `glassTint`, but stays blurred and tinted enough to read.

## Windows

| Setting | Default | Range | What it does |
|---|---|---|---|
| `corners` | `true` | | Rounds every window |
| `radius` | `18` | 4–32 | Corner size, in pixels |
| `roundMaximized` | `true` | | Rounds maximised windows too |

## Widgets

| Setting | Default | Range | What it does |
|---|---|---|---|
| `showTime` | `true` | | Large time and date |
| `showClock` | `true` | | Analogue clock |
| `showCalendar` | `true` | | This month |
| `showWeather` | `true` | | Weather |
| `showPlayer` | `true` | | Now playing |
| `showEqualizer` | `true` | | Live bars and sound controls inside now playing |
| `showCpu` | `true` | | Processor load, each core and temperature |
| `showMemory` | `true` | | Memory and swap |
| `showGraphics` | `true` | | RAM and each graphics card |
| `showBluetooth` | `true` | | Connected devices and their batteries |
| `widgetScale` | `84` | 70–160 | Size, in percent |
| `widgetsRight` | `false` | | Starts widgets you have not moved at the top right |
| `lockWidgets` | `false` | | Stops widgets from being dragged |
| `weatherCity` | `""` | | For example `"Pune, IN"` |
| `weatherUnits` | `"metric"` | `"metric"`, `"imperial"` | Celsius or Fahrenheit |

The places you drag widgets to are in `positions.json` in the same folder, as `[left, top]` in pixels on the main
screen. Delete that file and log in again to let every widget find its own place.

The OpenWeather key is not in these files. Desktop Tweaks saves it in the system keyring.

## Top bar

| Setting | Default | Range | What it does |
|---|---|---|---|
| `barClear` | `true` | | See-through bar |
| `barTint` | `0` | 0–90 | Tint behind the text, in percent |
| `clockRight` | `true` | | Moves the clock, and notifications, to the right |

## Lock screen

| Setting | Default | What it does |
|---|---|---|
| `lockScreen` | `true` | Mac-style lock screen. When `false`, the next lock screen is Ubuntu's own |

The login screen has no setting here, because it belongs to the whole computer. Use
`sudo ~/.local/share/dwaidh-tweaks/scripts/login-screen.sh on` or `off`.

## Glass

| Setting | Default | Range | What it does |
|---|---|---|---|
| `glass` | `true` | | Blurs notifications and dialog boxes |
| `glassBlur` | `14` | 5–60 | Strength of the blur, in pixels |
| `glassTint` | `20` | 20–95 | Higher is easier to read, in percent |

Apps read their part of these from a style that Desktop Tweaks writes. After editing the file by hand, run:

```bash
python3 ~/.local/share/dwaidh-tweaks/app/glass.py update
```

## Updates

| Setting | Default | What it does |
|---|---|---|
| `autoUpdate` | `true` | Installs new releases once a day. When `false`, the daily check does not connect to GitHub |

`weatherStamp` and `layoutStamp` are counters that tell the desktop to redraw. Leave them alone.

## Ubuntu's own settings

Desktop Tweaks also changes some of Ubuntu's settings. You can set these with `gsettings`:

| Setting | Installed as |
|---|---|
| `org.gnome.shell.extensions.dash-to-dock dock-position` | `'BOTTOM'` |
| `org.gnome.shell.extensions.dash-to-dock dash-max-icon-size` | `24` |
| `org.gnome.shell.extensions.dash-to-dock background-opacity` | `0.0` |
| `org.gnome.shell.extensions.dash-to-dock intellihide-mode` | `'ALL_WINDOWS'` |
| `org.gnome.desktop.interface color-scheme` | `'prefer-dark'` |
| `org.gnome.desktop.interface clock-format` | `'12h'` |
| `org.gnome.desktop.wm.preferences button-layout` | `':minimize,maximize,close'` |

The full list is at the top of [`scripts/apply.sh`](../scripts/apply.sh). For example, for larger dock icons:

```bash
gsettings set org.gnome.shell.extensions.dash-to-dock dash-max-icon-size 48
```

## Turning parts on and off

These scripts are in `~/.local/share/dwaidh-tweaks/scripts`. Log out and back in after the first two.

| Script | Part |
|---|---|
| `dock-on.sh`, `dock-off.sh` | Dock effects, widgets, top bar, glass, corners and the lock screen |
| `shell-on.sh`, `shell-off.sh` | Style of menus and the app drawer, in dark mode |
| `finder-on.sh`, `finder-off.sh` | Finder-style Files |
| `glass-on.sh`, `glass-off.sh` | Glass |
| `login-screen.sh on`, `login-screen.sh off` | The login screen. Needs `sudo` |
