# Contributing

Thank you for helping. Bug reports, ideas, testing on other screens and code are all welcome.

## Report a problem

[Open an issue](https://github.com/ramjiyanidarshan/Dwaidh-Tweaks-Gnome/issues). Say which Ubuntu version and screen size you
have, and include any lines from `journalctl --user -b | grep macdock`.

## Files

| File | Purpose |
|---|---|
| `install.sh`, `uninstall.sh` | Install for one user, and undo it |
| `app/tweaks.py` | The Desktop Tweaks app |
| `app/update.py` | Finds, checks and installs releases |
| `app/glass.py` | Writes the glass styles for apps |
| `dock/extension.js` | Starts and stops each part; dock magnification and popups |
| `dock/launcher.js` | The apps panel |
| `dock/widgets.js`, `dock/widget-*.js` | The desktop widgets |
| `dock/clearbar.js`, `dock/menubar.js` | Top bar and clock |
| `dock/glass.js`, `dock/corners.js` | Glass and rounded windows |
| `lock/` | The lock screen, and the login screen that `scripts/login-screen.sh` sets up |
| `dock/defaults.json` | Every setting and its default |
| `files/` | Styles, wallpaper, terminal colours and widget places |
| `scripts/` | Parts of the installer, each usable alone |

## Tests

| Command | What it checks | What it needs |
|---|---|---|
| `python3 -B tests/test_update.py` | The updater, against a pretend GitHub | Python |
| `tests/app_update.sh DIR` | The Updates page of the app | GNOME Shell 51 |
| `tests/install.sh DIR` | Install, update and uninstall in a throwaway home | Ubuntu 26.10 |
| `tests/both.sh DIR system.js` | System and Bluetooth widgets | GNOME Shell 51 |
| `tests/both.sh DIR dock.js` | Folder popups in the dock | GNOME Shell 51 |
| `tests/both.sh DIR launcher.js`, `launcher2.js`, `launcher3.js` | The apps panel | GNOME Shell 51 |
| `tests/both.sh DIR bar.js` | The top bar on light and dark wallpapers | GNOME Shell 51 |
| `tests/glass.sh DIR` | Glass | GNOME Shell 51 |
| `tests/lock.sh DIR` | The lock and login screens, with a made-up login service and password | GNOME Shell 51 |
| `tests/login-install.sh DIR` | Setting up and removing the login screen, on copies of the system folders | Ubuntu 26.10, `bwrap` |
| `tests/look.sh INSTALL_DIR DIR` | A fresh install, with pictures | A `DIR` from `tests/install.sh` |

`DIR` is a new, empty folder. The desktop tests run in a hidden desktop with its own home and settings, so they do not
touch yours. Each runs up to two at once, so do not start several together. GitHub runs only the first test, so say in
your pull request which others you ran.

## Style

- Use plain words in messages: what happened, and what the user can do
- Stop timers and disconnect signals in `destroy()`, because GNOME turns extensions off at the lock screen
- Never do slow work on the desktop's main thread, or the whole screen freezes
- A new setting goes in `dock/defaults.json`, `dock/config.js` if it has a range, `app/tweaks.py` and `docs/CONFIG.md`

## Make a release

1. Change `VERSION`, and add a section with the same number to `CHANGELOG.md`
2. Commit, then tag it: `git tag v1.2.3 && git push origin main v1.2.3`

GitHub tests it, packs it and publishes it. Installed copies pick it up within a day, so test first.

## License

By contributing, you agree that your work is shared under the [Apache License 2.0](LICENSE).
