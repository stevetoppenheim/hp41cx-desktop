<!-- Generated from docs/user-guide.html (the PDF source). Edit that file, then run: pandoc docs/user-guide.html -t gfm-raw_html --wrap=none -o docs/USER-GUIDE.md -->
# HP-41CX Desktop Calculator

User guide · version 1.0.0 · for Windows with Google Chrome or Microsoft Edge

This is an HP-41CX on your desktop. It runs HP's original HP-41CX ROM, which is built in (personal copy) or installed automatically on first start, so there is nothing to set up. An emulation of the 41's own processor runs HP's software, so every key, function, program, alarm and error message behaves the way your calculator does.

It opens in its own small window with Ctrl+Shift+4 from any program, can float above Excel or Word, shows the whole stack, copies and pastes numbers, and saves and loads programs.

### Contents

1.  What's in the zip
2.  Install (Chrome or Edge)
3.  First start: the HP-41CX ROM installs itself
4.  Everyday use
5.  Keyboard shortcuts
6.  Stack view, copy and paste
7.  Floating on top of other windows
8.  Programs: save and load
9.  Memory backups
10. Plug-in modules
11. Settings
12. The single-file version
13. Updating and uninstalling
14. Troubleshooting
15. Credits and licence

![The calculator window](img/calculator.png)

The calculator window

## 1. What's in the zip

| Item                      | What it is                                                                                                 |
|---------------------------|------------------------------------------------------------------------------------------------------------|
| `HP41CX-extension` folder | The browser extension. This is the one to install (section 2).                                             |
| `HP41CX.html`             | The same calculator as a single file you can double-click. Handy as a spare or on another PC (section 12). |
| `HP41CX User Guide.pdf`   | This guide.                                                                                                |
| `README.txt`              | A one-page quick start.                                                                                    |
| `COPYING.txt`             | The GPL-3.0 licence for the emulator code.                                                                 |

The public download doesn't include the HP-41 ROM (it is HP's software); instead the calculator fetches it automatically on first start (section 3). The **personal copy** (file name ending `PERSONAL-with-ROM`) has the ROM built in and works offline from the first click. It is for the owner's own use only: don't publish or share it.

## 2. Install (Chrome or Edge)

You need Windows 10 or 11 with an up-to-date Google Chrome or Microsoft Edge. (It also works on a Mac or Linux with Chrome or Edge.)

1.  **Unzip** the download to a folder you'll keep, for example `Documents\HP41CX`. Don't leave it in the Downloads folder if you clean that out: the browser runs the extension from this folder.
2.  **Open the extensions page.** In Chrome type `chrome://extensions` in the address bar; in Edge type `edge://extensions`.
3.  **Turn on Developer mode.** Chrome: the switch at the top right. Edge: the switch in the left-hand panel.
4.  **Click "Load unpacked"** and choose the `HP41CX-extension` folder (the folder that contains `manifest.json`). "HP-41CX Desktop Calculator" appears in the list.
5.  **Pin it.** Click the puzzle-piece icon on the toolbar, then the pin next to "HP-41CX Desktop Calculator". The calculator icon now stays on the toolbar.
6.  **Make the shortcut work from any program.** Go to `chrome://extensions/shortcuts` (Edge: `edge://extensions/shortcuts`). Next to "Open or bring forward the calculator" you'll see Ctrl+Shift+4. Set the drop-down beside it to **Global**.

Because it's installed in Developer mode rather than from the Chrome Web Store, the browser may occasionally remind you that a developer extension is installed. That's expected; keep it enabled.

## 3. First start: the HP-41CX ROM installs itself

Click the calculator icon (or press Ctrl+Shift+4). There is nothing to set up.

- **Personal copy (ROM built in).** The HP-41CX ROM is inside the extension. The calculator starts as a genuine HP-41CX straight away, even offline.
- **Public download.** On the very first start the calculator fetches the HP-41CX ROM (`41cx.mod`, 32 KB) once from the open-source Nonpareil project on GitHub. It shows **HP-41CX ROM installed** and is ready, showing **0.0000**. From then on the ROM is stored in your browser and no further download happens.

Either way, memory, programs and the clock are kept between sessions.

### Basic mode (if the ROM can't be fetched)

If the first start happens offline, the calculator opens in **Basic mode** instead of waiting, and the toolbar shows a **Load ROM** button. The built-in engine follows the HP-41's rules: RPN stack with automatic lift, LASTx, every function on the keyboard and its gold shifted functions, `STO`/`RCL` with register arithmetic, FIX/SCI/ENG, DEG/RAD/GRAD, flags, Σ+ statistics, ALPHA, and `XEQ` by name for the common functions.

Programs, CATALOG, key assignments (ASN), Extended Functions and the time and alarm functions need the real ROM. Use one and the display shows **NEEDS ROM**, and the **Load ROM** button pulses.

### Load the ROM by hand

1.  Click **Load ROM** on the toolbar (or ☰ menu → **Load ROM…**).
2.  Click **Get the ROM for me** when you're online, or click **Choose ROM file…** and pick one system **.MOD** (`41cx.mod` or `NUT-CX.MOD`) or the six **.ROM** files together (`NUT0`, `NUT1`, `NUT2`, `XFUNS3`, `TIME`, `XFUNS5`). You can also drag them onto the calculator.

To go back to Basic mode on purpose, use ☰ menu → **Remove**; the calculator then won't fetch the ROM again by itself. Basic mode keeps its own memory.

If you saved the ROM from GitHub with "Save link as…", you may have saved the web page instead of the file. The calculator recognises this and tells you.

![First start: the calculator shows 0.0000 and the message HP-41CX ROM installed](img/first_start.png)

First start: the ROM installs itself and the calculator is ready

## 4. Everyday use

- **Click the keys** just like the real calculator. The gold labels are the shifted functions (press the gold key first). The blue letters are what each key types in ALPHA mode.
- **Hold a key** with the mouse to see the function's name, as on the real HP-41; keep holding until **NULL** to cancel it.
- **Or type** on your PC keyboard (section 5).
- **Continuous Memory:** everything is saved automatically as you go: the stack, registers, programs, key assignments, flags, alarms and X-Memory. Close the window whenever you like.
- **ON** turns the calculator off and on like the real one; nothing is lost.
- **ROM mode vs Basic mode:** everything below describes the calculator with the HP-41CX ROM loaded. Basic mode covers the keyboard functions (section 3).
- **The clock** keeps the PC's time and date (`XEQ TIME`, `DATE`, `CLOCK`), and alarms ring even while the window is behind other programs, as long as the window is open.

## 5. Keyboard shortcuts

The rule is simple: **each blue letter is also the PC key** for that calculator key (H = SIN, K = XEQ, L = STO, M = RCL…). In ALPHA mode, letters type letters.

| PC key               | Calculator key                                                                                                                     |
|----------------------|------------------------------------------------------------------------------------------------------------------------------------|
| 0–9 . + - \* /       | Digits, decimal point and arithmetic (the numeric keypad works too)                                                                |
| Enter                | ENTER↑ (in ALPHA mode: leaves ALPHA)                                                                                               |
| Backspace Esc Delete | ← (correct the entry, clear X)                                                                                                     |
| Tab                  | Gold shift key                                                                                                                     |
| \_ or ~              | CHS (change sign)                                                                                                                  |
| ^ / %                | yˣ / %                                                                                                                             |
| Space                | R/S (in ALPHA mode: a space)                                                                                                       |
| ↓ / ↑                | SST / BST                                                                                                                          |
| F2 F3 F4             | USER, PRGM, ALPHA                                                                                                                  |
| A–Z                  | The key with that blue letter (in ALPHA mode, the letter)                                                                          |
| Ctrl+C               | Copy X (full precision) to the clipboard                                                                                           |
| Ctrl+V               | Type the clipboard in: a number goes into X; in ALPHA mode, text goes into ALPHA; a whole program listing is keyed in as a program |

Example: `XEQ "TIME"` is K F4 TIME Enter. The keyboard button on the toolbar shows this table at any time.

## 6. Stack view, copy and paste

Click **Stack** on the toolbar to show T, Z, Y, X, LASTx and the ALPHA register beside the calculator. The values are shown to the full 10 digits the HP-41 holds internally, whatever FIX, SCI or ENG shows on the display. In the extension window, the window widens to make room.

- The copy button beside each line copies that value.
- Ctrl+C copies X, ready to paste into an Excel cell.
- Copy a cell in Excel and press Ctrl+V in the calculator: the number is keyed into X. Thousands separators, a decimal comma (`3,5`), currency signs, `(42)` for −42 and exponents like `6.02E23` are all understood.

![Stack view](img/stack.png)

The stack view beside the calculator

## 7. Floating on top of other windows

Click **On top** on the toolbar. The calculator moves into a small floating window that stays above Excel, Word and everything else; resize it by dragging its edge. Close the floating window to put the calculator back in its normal window. The keyboard shortcuts work in the floating window too.

"On top" needs a current Chrome or Edge (version 116 or later). If the button isn't shown, update the browser.

## 8. Programs: save and load

Click **Programs** on the toolbar. Programs need the HP-41CX ROM (section 3). The panel lists every program in the calculator, with:

- **.txt**: save that program as a text listing you can read, print, edit or email;
- **.raw**: save it in the standard `.raw` format used by V41, Free42 and the SwissMicros DM41X;
- **Copy**: copy the listing to the clipboard;
- **Save all as listing**: every program in one text file.

To **load** a program, click **Load .txt or .raw file…**, drop the file on the calculator, paste a listing into the box and click **Key in this listing**, or just press Ctrl+V with a listing on the clipboard. The calculator keys the program in itself, line by line, after the programs already in memory, exactly as you would by hand. That's why a loaded program is always valid HP-41 code.

![Programs panel](img/programs.png)

The Programs panel

### Listing format

One instruction per line, written as the calculator displays it. Line numbers are optional. For example:

    01 LBL "HYP"
    02 X^2
    03 X<>Y
    04 X^2
    05 +
    06 SQRT
    07 END

- Text lines in quotes: `"RESULT="`; append text with `├"MORE"` (or `>"MORE"`).
- Registers and stack: `STO 05`, `ST+ IND 05`, `RCL X`, `VIEW L`.
- Labels: `LBL 01`, `LBL A`, `GTO 01`, `XEQ "SQ"`, `GTO IND 03`.
- Common spellings are accepted: `X≠Y?` or `X#Y?`, `√X` or `SQRT`, `X²` or `X^2`, `ENTER` or `ENTER^`, `R↓` or `RDN`, `Σ+` or `SUM+`.
- CX, Extended Functions, Time and plug-in module functions are written by name: `ALENG`, `XYZALM`, `CLKEYS`.

If a line can't be keyed in, nothing is changed and the message names the line, for example *Line 7: unknown function "SQRTT"*.

**One HP-41 quirk to know:** a program label with the same name as a built-in function hides that function. If a listing has `LBL "FACT"` and also uses the `FACT` function, the real calculator would key in a call to the program instead. The loader spots this and asks you to rename the label.

Synthetic instructions, which can't be keyed in on a real HP-41 either, can't be loaded from a listing. Keep them in a memory backup (section 9), which preserves memory exactly.

## 9. Memory backups

A backup is one `.h41` file holding the complete calculator: programs, data registers, flags, key assignments, X-Memory files, alarms and the stack.

- **Save:** Programs → **Save backup (.h41)**. The file goes to your Downloads folder, named with today's date.
- **Restore:** Programs → **Restore backup…** (or drop the `.h41` file on the calculator). The calculator returns exactly to the saved state. A backup made with the ROM loaded restores with the ROM loaded; one made in Basic mode restores in Basic mode.

**Make a backup before** removing the extension, resetting the browser, clearing browsing data or moving to another PC. Continuous Memory lives inside the browser, so those actions erase it.

## 10. Plug-in modules

Like the four ports on your calculator, you can plug in application modules from `.MOD` files, such as the Math Pac or the HP-41 Advantage (the HP-41CX ROM must be loaded first). Open the **…** menu, click **Add module or ROM…** and choose the `.MOD` file, or drop it on the calculator. It goes into the next free port and stays installed. To unplug it, click **Remove** next to it in the same list.

**Where to find module files.** Module images are HP's copyrighted software, so none are included. If you own the physical module, as many HP-41 owners do, the HP-41 community archives carry `.MOD` files for personal use: Warren Furlow's HP-41 archive (hp41.org), which also hosts the V41 emulator's module library, and J-F Garnier's Emu41 page (jeffcalc.hp41.eu/emu41), which includes the Advantage module.

Modules that drive extra hardware (printer, card reader, HP-IL, wand) can be loaded, but the hardware itself isn't emulated, so their printing and I/O functions won't produce output.

## 11. Settings

Click **…** on the toolbar.

|                                        |                                                                                                                                                                                                                                                |
|----------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Speed**                              | **Real** runs at the HP-41's own speed (recommended: pauses, beeps and key timing behave as on the calculator). 2×, 10× and Max run programs faster. Typing and pasting always go at full speed.                                               |
| **Sound**                              | Turns BEEP, TONE and alarm sounds on or off.                                                                                                                                                                                                   |
| **Keep clock in step**                 | Sets the calculator's clock to the PC's time each time it starts. Turn off if you set the time yourself with SETIME/SETDATE. **Set clock now** syncs immediately.                                                                              |
| **PRGM opens your own program memory** | On (default): if a plug-in module's program was stopped part-way, PRGM first does GTO . . so you land at **00 REG**, ready to program. Off: exactly like a real HP-41, PRGM shows the module's program, and keying a step there shows **ROM**. |
| **Two extra X-Memory modules**         | Adds the two X-Memory modules an HP-41CX could hold, for the maximum Extended Memory.                                                                                                                                                          |
| **Copy X**                             | Same as Ctrl+C.                                                                                                                                                                                                                                |
| **Clear…**                             | MEMORY LOST: erases everything (asks to confirm). Make a backup first if in doubt.                                                                                                                                                             |
| **Load ROM…**                          | Opens the Load ROM panel (section 3).                                                                                                                                                                                                          |
| **Remove the ROMs**                    | Forgets the ROMs and the HP-41CX memory in this browser and returns to Basic mode.                                                                                                                                                             |

![Settings](img/settings.png)

Settings

## 12. The single-file version

`HP41CX.html` is the same calculator in one file. Double-click it to open it in your browser, load the ROM once, and use it as described above. Differences from the extension: it opens in a normal browser tab, and the Ctrl+Shift+4 shortcut isn't available. Its memory is separate from the extension's; use a backup file to move between them.

## 13. Updating and uninstalling

- **Update:** make a backup, replace the files in your `HP41CX-extension` folder with the new ones, then click the reload arrow on the extension's card in `chrome://extensions`. Your memory and ROM are kept, even if you move the folder.
- **Uninstall:** make a backup if you want to keep your programs, then click **Remove** on the extension's card.

## 14. Troubleshooting

| What you see                                | What to do                                                                                                                                                                                                                                                                                                       |
|---------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| The toolbar shows **Load ROM** (Basic mode) | The first start was offline, or you chose Remove. Click Load ROM → Get the ROM for me. If browsing data was cleared, restore your latest backup afterwards.                                                                                                                                                      |
| Keying a program step shows **ROM**         | Only with Settings › **PRGM opens your own program memory** switched off: a plug-in module's program (for example the Advantage matrix editor) was stopped part-way, and its steps can't be changed, as on a real HP-41. Press PRGM, then **GTO . .** (gold key, RCL, . twice), then PRGM: you're at **00 REG**. |
| The display says **NEEDS ROM**              | That feature (programs, CATALOG, ASN, time functions) needs the HP-41CX ROM. Click **Load ROM**.                                                                                                                                                                                                                 |
| The ROM won't download                      | The automatic download and "Get the ROM for me" need an internet connection to github.com. If your network blocks it, download `41cx.mod` on another PC from github.com/brouhaha/nonpareil (folder `ncd/41c`) and use Choose ROM file.                                                                           |
| Keys don't respond to the PC keyboard       | Click once on the calculator window so it has the focus. If a panel (Settings, Programs, Keyboard) is open, close it.                                                                                                                                                                                            |
| "The calculator is open in another window"  | Only one copy runs at a time so memory can't get mixed up. Click **Use it here**, or switch to the other window.                                                                                                                                                                                                 |
| Ctrl+Shift+4 does nothing from Excel        | Chrome or Edge must be running (it can be minimised). Check the shortcut is set to **Global** (section 2, step 6). If another program uses the same keys, choose another Ctrl+Shift+digit.                                                                                                                       |
| No "On top" button                          | Update Chrome or Edge (version 116 or later).                                                                                                                                                                                                                                                                    |
| No beep                                     | Turn on Sound in Settings. Browsers only allow sound after your first click or key press in the window.                                                                                                                                                                                                          |
| The time is wrong                           | Settings → **Set clock now**, and leave "Keep clock in step" on.                                                                                                                                                                                                                                                 |
| A program won't load                        | The message names the line. Fix that line (spelling, or a character a 41 can't type) and load it again.                                                                                                                                                                                                          |
| A program runs forever                      | Press R/S (or Space) to stop it, as on the calculator.                                                                                                                                                                                                                                                           |
| The calculator seems stuck                  | Press ← or R/S. If that doesn't help, close and reopen the window: memory is kept.                                                                                                                                                                                                                               |

## 15. Credits and licence

The emulator code is released under the GNU General Public License version 3 (see `COPYING.txt`). Its processor, display and timer emulation is a JavaScript port of Eric Smith's Nonpareil simulator. The HP-41 ROM software is © Hewlett-Packard and is not part of the public release; it is fetched from the Nonpareil project on first start. HP-41, HP-41CX and HP are trademarks of HP Inc.; this project is a personal tribute and is not affiliated with HP. The CryptSecure insignia is used with its owner's permission.
