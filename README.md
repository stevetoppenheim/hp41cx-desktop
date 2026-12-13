# HP-41CX Desktop Calculator

**The HP-41CX, back on your desktop.** It runs HP's original HP-41CX ROM on an emulation of the HP-41's Nut processor, instruction by instruction, so every function, program, alarm and error message behaves exactly as it does on the real calculator. The ROM installs itself on first start. It installs as a Chrome or Edge extension, opens in its own compact window with a global hotkey, and fits around everyday work in Excel and other programs.

<p align="center"><img src="docs/img/stack.png" width="640" alt="The calculator with the stack view open"></p>

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
![Version](https://img.shields.io/badge/version-1.0.0-c9a227)
![Platforms](https://img.shields.io/badge/runs%20in-Chrome%20%7C%20Edge-1a2a3a)

**Website:** [opey.org/opeyit/hp41cx](https://www.opey.org/opeyit/hp41cx/) · **Try it in your browser:** [opey.org/opeyit/hp41cx-try-page](https://www.opey.org/opeyit/hp41cx-try-page/) · **User guide:** [docs/USER-GUIDE.md](docs/USER-GUIDE.md)

## Features

- **The real thing:** a Nut CPU emulator runs HP's HP-41CX ROM, including Extended Functions, Extended Memory and the Time module with its clock and alarms. The ROM is fetched once on first start.
- **Never stuck:** offline on first start, it opens in Basic mode (full RPN keyboard, functions, registers, flags, statistics, ALPHA) and offers **Load ROM** when you're back online.
- **Ready to program:** PRGM always opens your own program memory, even if a module program was left stopped part-way (a setting, on by default).
- **Desktop-ready:** opens in its own window with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>4</kbd> from any application, or floats **on top** of Excel, Word and everything else.
- **Stack view:** T, Z, Y, X, LASTx and the ALPHA register at full 10-digit precision, beside the calculator.
- **Copy and paste:** <kbd>Ctrl</kbd>+<kbd>C</kbd> copies X; <kbd>Ctrl</kbd>+<kbd>V</kbd> keys in a number from Excel, including thousands separators, decimal commas, `(42)` negatives and exponents.
- **Programs in and out:** save programs as text listings or standard `.raw` files (V41, Free42, DM41X) and load them back. Imports are keyed in by the ROM itself, so every line is assembled exactly as a real 41CX would.
- **Continuous Memory:** state is saved as you work; full-memory backups go to a `.h41` file.
- **Plug-in modules:** load application modules (`.MOD`) into ports 1–4.
- **Faithful faceplate** with the gold shifted legends, blue ALPHA letters and a 14-segment LCD.
- **Full PC keyboard support:** every blue letter is also its PC key.
- **Runs at real speed** by default, or 2×, 10× or as fast as the PC allows.
- **No telemetry.** The only network request is a single ROM download on first start. See [PRIVACY.md](PRIVACY.md).

## Install

1. Download `HP41CX-Desktop-Calculator-v1.0.0.zip` from the [latest release](../../releases/latest) (or from [opey.org](https://www.opey.org/opeyit/wp-content/uploads/2026/12/HP41CX-Desktop-Calculator-v1.0.0.zip)) and unzip it somewhere permanent.
2. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose the `HP41CX-extension` folder.
3. Pin the icon, then open `chrome://extensions/shortcuts` and set *Open or bring forward the calculator* (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>4</kbd>) to **Global**.

Prefer no install? Open `HP41CX.html` in Chrome or Edge.

### The ROM (optional)

On first start the calculator downloads the HP-41CX system ROM (`41cx.mod`, 32 KB) once from the [Nonpareil](https://github.com/brouhaha/nonpareil) project (`ncd/41c`) and is ready as a genuine HP-41CX. If it's offline, it opens in Basic mode (an RPN engine needing no ROM) with a **Load ROM** button. You can also load your own system `.MOD` (`41cx.mod`, `NUT-CX.MOD`) or the six `.ROM` files (`NUT0`, `NUT1`, `NUT2`, `XFUNS3`, `TIME`, `XFUNS5`). The HP-41 ROM is HP's copyrighted software and is never committed to this repository or included in release zips. Owners who want it built in can make a personal copy with `python3 scripts/build.py --with-rom path/to/41cx.mod` (see BUILDING-AND-TESTING). Application modules (Math, Advantage, …) can be added from `.MOD` files you own. HP-41C and HP-41CV system files also work.

## Documentation

| Document | For |
|---|---|
| [User guide](docs/USER-GUIDE.md) (also as a PDF in each release) | Installing and using the calculator |
| [Architecture](docs/ARCHITECTURE.md) | How the emulator, UI and file formats work |
| [Building and testing](docs/BUILDING-AND-TESTING.md) | Building the packages and running the test suites |
| [Publishing](docs/PUBLISHING.md) | Releasing to GitHub, the Chrome Web Store, Edge Add-ons and hpcalc.org |
| [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Credits](CREDITS.md) | |

## Building from source

```bash
python scripts/build.py          # writes dist/: HP41CX.html, extension/, store zips, user zip, PDF guide
node tests/run-tests.js          # 54 checks against the real ROM (set HP41_ROM=path/to/41cx.mod)
node tests/basic-tests.js        # the built-in Basic mode engine (no ROM needed)
node tests/prog-tests.js         # program listing and .raw round trips
```

Requirements: Python 3.9+ and Node.js 18+. Building the PDF guide and running the browser tests also need `pip install playwright` and Chrome. There is no other toolchain: the app is plain JavaScript, HTML and CSS with no dependencies.

## Project layout

```
src/           emulator core (nut.js), Basic mode engine (basic41.js), program codec (programs.js), LCD charset,
               background engine (worker-main.js), user interface (app.js, index.html, style.css)
extension/     Manifest V3 files: manifest, background service worker, worker loader
icons/         extension icons
docs/          user guide (HTML source, Markdown, screenshots) and developer documents
tests/         headless suites (Node) and browser suites (Playwright)
scripts/       build script
```

## HP-41 resources

Links checked on 12 December 2026.

- **HP heritage:** [HP Virtual Museum: HP-41CX](https://www.hp.com/hpinfo/abouthp/histnfacts/museum/personalsystems/0043/index.html) · [HP Archives: the HP-41C in space](https://www.hewlettpackardhistory.com/item/ready-for-launch-the-hp-41c-in-space/) · [Smithsonian: the Shuttle HP-41C](https://airandspace.si.edu/collection-objects/calculator-hand-held-hp-41/nasm_A19890003000) · [Computer History Museum: April 12, 1981](https://www.computerhistory.org/tdih/april/12/)
- **ROMs and emulators:** [Nonpareil](https://github.com/brouhaha/nonpareil) (`ncd/41c` holds the system ROM this calculator loads) · [V41](https://www.hpcalc.org/details/3695) · [HP41.org forum](https://forum.hp41.org/) · [41CL ROM archive](https://systemyde.com/hp41/archive.html)
- **Manuals:** [HP-41CX Owner's Manual Vol. 1](https://literature.hpcalc.org/items/909) · [Vol. 2](https://literature.hpcalc.org/items/913) · [HP Calculator Literature](https://literature.hpcalc.org/) · [HP Calculator Archive](https://www.hpcalc.org/)
- **Community:** [Museum of HP Calculators: HP-41](https://hpmuseum.org/hp41.htm) · [HP Forum](https://www.hpmuseum.org/forum/) · [HP Calculator Club: HP-41](https://hpcc.org/calculators/hp41.html) · [SwissMicros DM41X](https://www.swissmicros.com/products/dm41x)

## Credits

The Nut CPU, LCD driver and Phineas timer emulation are a JavaScript port of Eric Smith's [Nonpareil](https://github.com/brouhaha/nonpareil) simulator (GPL-3.0). See [CREDITS.md](CREDITS.md).

## License

Copyright © 2026 Steve Oppenheim, [Opey's IT](https://opey.org/opeyit). Licensed under the **GNU General Public License v3.0 only**; see [LICENSE](LICENSE).

*HP, HP-41 and HP-41CX are trademarks of HP Inc. This is an independent, non-commercial tribute by a former HP employee and is not affiliated with or endorsed by HP. No HP software is distributed with this project.*
