# Changelog

All notable changes are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-12

First public release.

### Added
- PRGM always opens your own program memory: if a plug-in module's program was stopped part-way, it does GTO . . first (setting, on by default). With it off, the real HP-41 behaviour ("ROM" when keying into a module program) is kept, with an explanation.
- Memory management: the engine reuses one Blob URL across restarts, and a full browser storage is reported instead of failing silently.
- Automatic ROM install: on first start the calculator downloads the HP-41CX ROM (`41cx.mod`) once and starts as a genuine HP-41CX with MEMORY LOST already cleared. Owners can build a personal copy with the ROM built in (`build.py --with-rom`).
- Basic mode: if the ROM can't be fetched (offline), the calculator works immediately without it (built-in RPN engine). "Load ROM" switches to the exact emulation.
- "Get the ROM for me": one-click download of `41cx.mod` from the open-source Nonpareil project; saved web pages are recognised and explained.
- Nut CPU emulator running the original HP-41C, CV and CX ROMs, with bank switching, the 41CX Time module (Phineas clock, alarms, interval timer) and Extended Memory.
- ROM loading from `.MOD` (MOD1/MOD2), `.ROM` and `.BIN` files, kept in the browser after the first load. Plug-in modules go into ports 1–4.
- Faceplate modelled on the HP-41CX keyboard, with a 14-segment LCD and annunciators.
- PC keyboard support, and holding a key to preview its function name and see NULL.
- Stack view (T, Z, Y, X, LASTx, ALPHA) at full precision; copy X and paste numbers.
- "On top" floating window (Document Picture-in-Picture).
- Programs: export as text listing or `.raw`; import `.txt`/`.raw`, keyed in through the ROM; clear errors that name the line.
- Full-memory backup and restore (`.h41`).
- Real speed, 2×, 10× and Max; key sound; clock kept in step with the PC.
- Chrome/Edge Manifest V3 extension with a global <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>4</kbd> hotkey, single-window behaviour and a pinned extension ID so memory survives moving the folder.
- Single-file `HP41CX.html` build.
- Test suites: 54 headless ROM checks, 11 program codec checks, browser end-to-end tests, extension tests and an 86-check stress run.
