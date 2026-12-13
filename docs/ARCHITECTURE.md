# Architecture

The calculator is plain JavaScript with no dependencies. It has three layers: an emulator core, a background engine that runs it in real time, and the user interface.

```
 ┌───────────────────────── page (app.js) ─────────────────────────┐
 │ faceplate · LCD renderer · stack view · menus · files · hotkeys │
 └───────────────┬───────────────────────────────▲─────────────────┘
      key / tap / import / save       lcd / regs / tone / state
 ┌───────────────▼──── Web Worker (worker-main.js) ┴─────────────────┐
 │ real-time loop · key queue · clock ticks · autosave snapshots    │
 │   ┌──────────────┐  ┌──────────────────┐  ┌──────────────────┐   │
 │   │ nut.js       │  │ programs.js      │  │ charset.js       │   │
 │   │ Nut CPU, LCD,│  │ listings, .raw,  │  │ 14-segment table │   │
 │   │ timer, RAM,  │  │ memory decoder,  │  │                  │   │
 │   │ ROM loader   │  │ keystroke import │  │                  │   │
 │   └──────────────┘  └──────────────────┘  └──────────────────┘   │
 └───────────────────────────────────────────────────────────────────┘
```

## Basic mode engine (`src/basic41.js`)

The engine used until a system ROM is loaded. It implements the HP-41 keyboard behaviour directly in JavaScript:
- the stack with lift and enable rules and LASTx;
- 10-significant-digit rounding;
- FIX/SCI/ENG display formatting with digit grouping;
- number entry with EEX and CHS;
- register prompts (including ST+ ST- ST* ST/, `.` stack registers and top-row shortcuts);
- flags, Σ+/Σ− statistics in R11–R16, DEG/RAD/GRAD;
- ALPHA entry and APPEND;
- `XEQ "NAME"` for the common functions.

Programs, CATALOG, ASN and Time functions report **NEEDS ROM**. It produces the same LCD snapshots as the emulator, so the UI treats both alike. The worker chooses it when no system pages (0–2) are loaded.

## Emulator core (`src/nut.js`)

- **CPU:** the HP Nut processor. Fourteen-nibble A, B, C, M and N registers, a 14-bit status register, P and Q pointers, G, a 4-level return stack, and the 1024-entry opcode table (arithmetic on field selectors, short and long branches, CXISA, LDI, bank switching through ENROM1–4, and SELPF smart-peripheral passthrough). One `step()` is one 56-bit word cycle. The real machine runs about 6,700 cycles per second.
- **Memory:** 16 ROM pages × up to 4 banks, with bank groups so that pages switch together, as the 41CX's page 5 Time/Extended-Functions pair does. RAM (registers of 14 nibbles) is configured from the MOD header: status registers, main memory modules, and Extended Memory at `0x040–0x0BF` plus the optional `0x201–0x2EF` and `0x301–0x3EF`.
- **Peripherals:** the Coconut LCD pair at peripheral address `0xFD` (12 characters, punctuation and annunciators, including the rotating read and write semantics) and the Phineas clock at `0xFB` (clocks A/B, alarms, interval timer, status bits, external flags 12 and 13). The clock advances in real hundredths of a second from the host clock, not from CPU cycles, so it keeps time at any emulation speed.
- **Keyboard:** the hardware key scanner state machine (idle → pressed → released → wait for check → debounce). A deferred release holds a very short click until the ROM has read the key, so taps aren't lost while the ROM is busy; a cycle limit keeps this from blocking paths that wait for key-up without reading.
- **Sleep:** POWOFF enters light sleep (display on) or deep sleep (display off). A key, or a timer service request, wakes the CPU at address 0 with the carry set as the hardware would.
- **Persistence:** `saveState()`/`loadState()` serialise the CPU, RAM, LCD and timer to JSON. On load the clocks are advanced by the time that passed.

## Background engine (`src/worker-main.js`)

The emulator runs in a dedicated Web Worker, so it keeps real time when its window is in the background or covered by Excel (browsers throttle timers on the page itself). Each loop iteration:
1. advances the timer by elapsed wall-clock hundredths;
2. runs CPU cycles in proportion to elapsed time × the speed setting (or flat out while typed or imported keys are queued);
3. feeds queued keys. Typed keys may interrupt a running program; imported keys wait until the ROM has finished the previous key;
4. posts the LCD when it changes, the stack registers when RAM changes, tones from the beeper output, and a state snapshot at most once a second.

## User interface (`src/app.js`, `src/index.html`, `src/style.css`)

- Faceplate keys send press and release events, so a held key previews its function name as on the real calculator. PC keys are mapped to keycodes (the blue ALPHA letters double as PC keys). ALPHA mode is predicted ahead of the display so fast typing is routed correctly.
- The LCD is SVG: 12 cells × 14 segments plus punctuation, driven by `charset.js`.
- Storage: `localStorage` keeps the ROM images (base64), the latest state and settings, and the page writes the final snapshot on `pagehide`. A `BroadcastChannel` ensures only one window runs the calculator at a time.
- "On top" moves the whole app into a Document Picture-in-Picture window.
- The layout scales to fit any window size.

## Program codec (`src/programs.js`)

- **Reading memory:** user programs occupy the registers from the curtain (`c` register nibbles 5–3) down to `.END.` (nibbles 2–0), as a byte stream starting at byte 6 of the highest register. The decoder implements the HP-41 byte table (single-byte functions, parameterised functions and their postfixes, short and long GTO/XEQ, global labels and END, text, numbers, XROM). XROM names come from the function address tables in the loaded ROM images.
- **Export:** listings in the usual `NN INSTRUCTION` form, and `.raw` as the program's bytes terminated by `C0 00 2F`.
- **Import:** a listing (or a decoded `.raw`) is validated, then turned into keystrokes. PRGM mode, `XEQ "NAME"` for functions, `STO`/`RCL`/`LBL`/`GTO` prompts and ALPHA text entry are all used, so the ROM assembles each line itself. Number lines are followed by PRGM PRGM to end digit entry, and `GTO ..` separates programs. Names that a program label would shadow are rejected with an explanation.

## Extension (`extension/`)

Manifest V3. The background service worker opens `calc.html` as a compact popup window, focuses it if it's already open, remembers its bounds, and handles the global `open-calculator` command (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>4</kbd>). The manifest `key` pins the extension ID for unpacked installs, so `localStorage` survives moving the folder; the store builds remove it. The only permission is `storage`.

## File formats

| Format | Notes |
|---|---|
| `.MOD` | MOD1/MOD2: 729-byte header, then 5188-byte pages (name, ID, page/position, bank, bank group, RAM flag, packed 5120-byte image) |
| `.ROM` | 4096 big-endian 16-bit words (10 bits used) |
| `.BIN` | 5120 bytes, four 10-bit words packed into five bytes |
| `.raw` | HP-41 program bytes |
| `.h41` | JSON `{format:"HP41CX-memory", version:1, saved, state}` |
