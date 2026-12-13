# Building and testing

## Requirements
- Python 3.9 or later
- Node.js 18 or later (for the headless tests)
- Optional, for the PDF guide and browser tests: `pip install playwright`, plus Google Chrome (point `CHROME_PATH` at it) or `playwright install chromium`
- Your own HP-41CX ROM as `roms/41cx.mod`, or set `HP41_ROM=/path/to/41cx.mod`. ROMs are ignored by git; never commit them.

## Build
```bash
python scripts/build.py
```
| Output in `dist/` | Use |
|---|---|
| `HP41CX.html` | Single-file calculator |
| `extension/` | Unpacked extension (Load unpacked) |
| `HP41CX-Desktop-Calculator-v<ver>.zip` | End-user download for releases and your website |
| `store/chrome-web-store-v<ver>.zip`, `store/edge-addons-v<ver>.zip` | Store uploads (manifest without `key`) |
| `HP41CX User Guide.pdf` | Printable guide from `docs/user-guide.html` |

The version comes from `extension/manifest.json`. Bump it there, and in `CHANGELOG.md` and the guide's cover, for each release.

## Test suites

| Command | What it checks | Last result |
|---|---|---|
| `node tests/run-tests.js` | Real ROM: arithmetic, trig, display modes, ALPHA, programs and loops, TIME/DATE/DOW, alarms, BEEP, ASN/USER, power cycle, save/restore, booting from six `.ROM` files, 3,000 random keys | 54/54 |
| `node tests/basic-tests.js` | Basic mode engine: arithmetic, display formats, prompts, registers, comparisons, ALPHA, XEQ by name, errors, statistics, power, state, 20,000 random keys | 42/42 |
| `python tests/norom_test.py` | First run in Chrome: works with no ROM, Load ROM panel optional, saved-web-page detection, one-click ROM download, ROM mode, back to Basic mode | 21/21 |
| `node tests/prog-tests.js` | 35-line listing round trip, `.raw` round trip, error reporting, label/function clashes | 11/11 |
| `python tests/browser_test.py` | Chrome end to end: ROM prompt, mouse and keyboard, stack, copy, paste formats, hold-to-NULL, background running, clock, reload persistence, turbo, two windows, resizing, rapid random keys, programs panel, downloads, backup restore | 42/42 |
| `python tests/stress_browser.py 2` | Repeated cycles of key-in, run, backup, wipe, restore, `.raw` reload, combined-listing reload; ROM swaps (`.MOD` ⇄ six `.ROM`s); plug-in module add and remove; five reloads; corrupt files | 58/58 (2 rounds; 86/86 with 4 rounds) |
| `python tests/autorom_test.py` | Automatic install: public build fetches the ROM and is ready (0.0000), CX TIME works, reload keeps memory, offline falls back to Basic mode with a message; personal page and personal extension start as the HP-41CX offline | 12/12 |
| `python tests/keyin_test.py` | Hand programming: PRGM, LBL, key in, run, save from the Programs panel, CLP, reload, run; a plug-in module program stopped part-way (original test module from `make_test_module.py`): PRGM opens your own memory and a program keyed there runs; with the setting off, the real HP-41 behaviour (module line, ROM, GTO . .) | 17/17 |
| `python tests/ext_test.py` | The packaged extension: pinned ID, window opening and focusing, shortcut registration, worker engine, window resize, memory after close and reopen | 14/14 |

Optional: set `HP41_PRINTER_MOD` to an 82143A printer `.MOD` to include the plug-in module checks.

`autorom_test.py` needs internet access to raw.githubusercontent.com and a personal build (`python3 scripts/build.py --with-rom $HP41_ROM`). The other browser suites open the page with `?noautorom` so they start from a clean, ROM-less state.

Personal build: `python3 scripts/build.py --with-rom path/to/41cx.mod` also writes `dist/personal/` and `HP41CX-Desktop-Calculator-PERSONAL-with-ROM-v1.0.0.zip`. That zip contains HP's ROM: keep it for your own use and never attach it to a release.

On Linux without a display, run the browser suites under `xvfb-run -a`.
