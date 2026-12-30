# Dwaidh Tweaks Gnome

[![Tests](https://github.com/ramjiyanidarshan/Dwaidh-Tweaks-Gnome/actions/workflows/tests.yml/badge.svg)](https://github.com/ramjiyanidarshan/Dwaidh-Tweaks-Gnome/actions/workflows/tests.yml)

A macOS-inspired look for the Ubuntu desktop, with desktop widgets, a livelier dock and glass
notifications. One app controls all of it, and it keeps itself up to date.

It uses its own code only. There are no themes or extensions to download from elsewhere, and it needs `sudo` only for the optional login screen.

![The desktop after a fresh install](docs/desktop.png)

## What you get

- **Dock:** icons grow under the pointer. Rest on an icon to see its windows, browse your folders or look in the Trash
- **Apps panel:** a floating sheet of glass with a search box, kinds of apps and suggestions. Open it from the dock, with Super+A or by pressing Super twice
- **Widgets:** clock, calendar, weather, now playing with an equalizer, CPU, memory, graphics and Bluetooth batteries.
  Drag them anywhere; their colours follow the wallpaper
- **Top bar:** see-through, with text that turns light or dark to suit the wallpaper
- **Glass:** blurred notifications, system dialogs and app dialog boxes
- **Windows:** rounded corners on every window, including browsers
- **Lock screen:** a large clock over your wallpaper, with a small picture and password box. The login screen can match
- **Files:** a flat, Finder-style look
- **Desktop Tweaks:** an app to change or turn off any of this
- **Updates:** a daily check for new releases

![Desktop Tweaks](docs/settings.png)

## Install

You need **Ubuntu 26.10** with its normal desktop (GNOME 51). The installer checks this first, and
changes nothing if your system does not fit.

1. Install the few packages it uses. Most are already on Ubuntu:

   ```bash
   sudo apt install git python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-secret-1 gir1.2-soup-3.0 gir1.2-gnomebluetooth-3.0 gir1.2-gnomedesktop-4.0 gir1.2-gstreamer-1.0 libnotify-bin
   ```

2. Download and install:

   ```bash
   git clone https://github.com/ramjiyanidarshan/Dwaidh-Tweaks-Gnome.git && ./Dwaidh-Tweaks-Gnome/install.sh
   ```

3. Log out and back in.

You can delete the downloaded folder afterwards. Without Git, download the `.tar.gz` file from
[Releases](https://github.com/ramjiyanidarshan/Dwaidh-Tweaks-Gnome/releases), unpack it and run its `install.sh`.

### What the installer changes

Everything is for your user only, except the login screen, which is off until you set it up:

| Place | What goes there |
|---|---|
| `~/.local/share/dwaidh-tweaks` | The program |
| `~/.local/share/gnome-shell/extensions/macdock@local` | The dock, apps panel, widgets, top bar, glass and corners |
| `~/.local/share/gnome-shell/extensions/maclock@local` | The lock screen |
| `~/.config/gtk-3.0` and `~/.config/gtk-4.0` | Styles for apps. **This replaces your own `gtk.css`**, if you have one |
| `~/.config/systemd/user` | The daily update check, and the style for menus |
| `~/.config/desktop-redesign` | Your settings and widget positions |
| `~/.local/state/dwaidh-tweaks/backup` | Your old settings and files, for uninstalling |

It also changes some desktop settings, such as dark mode, the wallpaper, the dock's place and size, and the clock.
They are listed at the top of [`scripts/apply.sh`](scripts/apply.sh).

## Settings

Open **Desktop Tweaks** from the app drawer. Most changes show at once. [docs/CONFIG.md](docs/CONFIG.md) describes
every setting, for changing them in a file or a script.

**Weather** needs a free key from [OpenWeather](https://openweathermap.org/api). Enter it with your city under
Desktop Widgets. The key is kept in your system keyring, not in a file.

### Login screen

This is the screen you see when the computer starts. It belongs to the whole computer, so it needs your password:

```bash
sudo ~/.local/share/dwaidh-tweaks/scripts/login-screen.sh on
```

Or use **Desktop Tweaks → Lock Screen**. It copies your wallpaper to a place the login screen can read, so do this
again after changing the wallpaper. Everyone who uses the computer sees that picture. Automatic updates never touch
the login screen; Desktop Tweaks shows when a newer design is ready.

Ubuntu still asks for and checks your password on both screens. If the design cannot load, for example after a GNOME
update, you get Ubuntu's own screen.

## Updates

Once a day it asks GitHub whether there is a new release. If there is, it downloads and installs it, then
shows a notification. Your settings are kept, and the new version starts the next time you log in.

- Turn this off, or check yourself, in **Desktop Tweaks → Updates**
- Or in a terminal:

  ```bash
  python3 ~/.local/share/dwaidh-tweaks/app/update.py check
  ```

  Use `install` instead of `check` to install it.

Each download is compared with the release's checksum. If a new version cannot be installed, the old one is
put back. The checksum finds damaged downloads; it is not a signature, so automatic updates mean trusting this GitHub
project. Turn them off if you would rather read the changes first.

## Uninstall

```bash
~/.local/share/dwaidh-tweaks/uninstall.sh
```

This puts back the settings and files you had before. The list settings of Files return to Ubuntu's defaults. A
saved OpenWeather key stays in your keyring; remove it with the Passwords and Keys app.

If you set up the login screen, remove it first. The uninstaller shows the command.

## If something goes wrong

- **Trouble at the login screen:** press Ctrl+Alt+F3, sign in there with your user name and password, and run this:

  ```bash
  sudo ~/.local/share/dwaidh-tweaks/scripts/login-screen.sh off && sudo reboot
  ```

- **Nothing changed:** log out and back in. GNOME loads this only at login
- **The desktop acts strangely:** turn off the desktop effects, then log out and back in:

  ```bash
  ~/.local/share/dwaidh-tweaks/scripts/dock-off.sh
  ```

- **It feels slow:** turn off *Round Every Window* and *Glass Effect* in Desktop Tweaks first
- **See the errors:** `journalctl --user -b | grep -E "macdock|maclock"`

## Known limits

- It works on GNOME 51 only, and is tested on one laptop with a 1920×1080 screen. On other sizes the widgets move to suit
- Apps that draw their own dialog boxes, such as browsers, do not get the glass effect
- Intel graphics show how long the chip was awake, which can read a little high. Its exact load needs administrator rights
- Some older Radeon cards do not report their load. They show only "Asleep" or "On"
- The font and wallpaper in your own setup are up to you. The one in the picture comes with the project

## Contributing

Bug reports, ideas and code are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) says how to run the tests and what each file does.

## How it was made

Dwaidh Tweaks is directed by Darshan Ramjiyani. Its code, tests and documentation were written largely by
Claude, an AI assistant.

## License

Copyright 2026 Darshan Ramjiyani and Dwaidh Labs.

Licensed under the [Apache License 2.0](LICENSE).

This project is not connected with Apple, Canonical or the GNOME project. macOS and Finder are trademarks of Apple Inc.
