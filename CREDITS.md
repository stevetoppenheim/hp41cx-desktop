# Credits and notices

## Nonpareil
The Nut CPU, Coconut LCD driver and Phineas timer emulation in `src/nut.js`, and the LCD character table in `src/charset.js`, are a JavaScript port of **Nonpareil** by Eric Smith (https://github.com/brouhaha/nonpareil), Copyright © 1995–2023 Eric Smith. The Nut processor source it follows is licensed GPL version 3, and the display and timer sources GPL version 2 or later; combined, this project is GPL-3.0.

Changes from Nonpareil include:
- external flags are level signals (Nonpareil latches them on);
- a deferred key release so quick clicks are not lost while the ROM is busy;
- wall-clock timing for the Time module.

## HP-41 software and trademarks
The HP-41C/CV/CX ROM software is © Hewlett-Packard and is **not** distributed with this project; users supply their own copy. HP, HP-41 and HP-41CX are trademarks of HP Inc. This project is an independent, non-commercial tribute and is not affiliated with or endorsed by HP Inc.

## File formats
The `.MOD` module format is by Warren Furlow (V41). The `.raw` program format is the common HP-41 byte stream used by V41, Free42 and the SwissMicros DM41X.

## CryptSecure insignia
The CryptSecure insignia on the faceplate is used by permission of its owner, Opey's IT.

## Author
Steve Oppenheim, Opey's IT, https://opey.org/opeyit
