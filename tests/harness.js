// Headless test harness: drives the emulator with keystrokes and reads the LCD.
const fs = require('fs');
const path = require('path');
const HP41 = require('../src/nut.js');
const CH = require('../src/charset.js');

const KEYS = {
  ON: 0x18, USER: 0xc6, PRGM: 0xc5, ALPHA: 0xc4,
  'S+': 0x10, '1/X': 0x30, SQRT: 0x70, LOG: 0x80, LN: 0xc0,
  XY: 0x11, RDN: 0x31, SIN: 0x71, COS: 0x81, TAN: 0xc1,
  SHIFT: 0x12, XEQ: 0x32, STO: 0x72, RCL: 0x82, SST: 0xc2,
  ENTER: 0x13, CHS: 0x73, EEX: 0x83, BS: 0xc3,
  '-': 0x14, 7: 0x34, 8: 0x74, 9: 0x84,
  '+': 0x15, 4: 0x35, 5: 0x75, 6: 0x85,
  '*': 0x16, 1: 0x36, 2: 0x76, 3: 0x86,
  '/': 0x17, 0: 0x37, '.': 0x77, RS: 0x87
};
// alpha-mode letter -> key
const ALPHA_KEYS = {};
'ABCDE'.split('').forEach((l, i) => ALPHA_KEYS[l] = ['S+', '1/X', 'SQRT', 'LOG', 'LN'][i]);
'FGHIJ'.split('').forEach((l, i) => ALPHA_KEYS[l] = ['XY', 'RDN', 'SIN', 'COS', 'TAN'][i]);
ALPHA_KEYS.K = 'XEQ'; ALPHA_KEYS.L = 'STO'; ALPHA_KEYS.M = 'RCL';
ALPHA_KEYS.N = 'ENTER'; ALPHA_KEYS.O = 'CHS'; ALPHA_KEYS.P = 'EEX';
'QRST'.split('').forEach((l, i) => ALPHA_KEYS[l] = ['-', 7, 8, 9][i]);
'UVWX'.split('').forEach((l, i) => ALPHA_KEYS[l] = ['+', 4, 5, 6][i]);
ALPHA_KEYS.Y = '*'; ALPHA_KEYS.Z = 1; ALPHA_KEYS['='] = 2; ALPHA_KEYS['?'] = 3;
ALPHA_KEYS[':'] = '/'; ALPHA_KEYS[' '] = 0; ALPHA_KEYS[','] = '.';

function boot(romFiles, opts = {}) {
  const calc = new HP41();
  calc.clearRoms();
  for (const f of romFiles) calc.loadImage(HP41.parseImage(path.basename(f), fs.readFileSync(f)), opts.extraXmem);
  calc.coldReset();
  calc.tones = [];
  calc.on('tone', f => calc.tones.push(f));
  settle(calc, 3);
  return calc;
}

// run until CPU sleeps (or max seconds of emulated time)
function settle(calc, maxSec = 5) {
  const max = HP41.CYCLES_PER_SEC * maxSec;
  let n = 0;
  while (n < max) {
    const r = calc.run(500);
    n += r;
    if (!calc.awake) break;
    calc.timerTick(Math.round(r / 67));
  }
  return n;
}

function tap(calc, k, holdCycles = 60, settleSec = 30) {
  const code = typeof k === 'number' && k > 9 ? k : KEYS[k];
  if (code === undefined) throw new Error('unknown key ' + k);
  // wait for keyboard idle
  let guard = 0;
  while (calc.kbState !== 0 && guard++ < 200) { calc.run(10); if (!calc.awake) break; }
  calc.press(code);
  calc.run(holdCycles);
  calc.release();
  settle(calc, settleSec);
}

function keys(calc, seq) { for (const k of seq) tap(calc, k); }

function typeAlpha(calc, text) {
  for (const ch of text.toUpperCase()) {
    if (/[0-9]/.test(ch)) { tap(calc, 'SHIFT'); tap(calc, ch); }
    else tap(calc, ALPHA_KEYS[ch]);
  }
}

function xeq(calc, name) {
  tap(calc, 'XEQ'); tap(calc, 'ALPHA'); typeAlpha(calc, name); tap(calc, 'ALPHA');
}

function lcd(calc) {
  const s = calc.lcdSnapshot();
  if (!s.on) return '<off>';
  return CH.text(s.chars, s.punct);
}
function annunciators(calc) {
  const names = ['BAT', 'USER', 'G', 'RAD', 'SHIFT', '0', '1', '2', '3', '4', 'PRGM', 'ALPHA'];
  const s = calc.lcdSnapshot();
  return names.filter((n, i) => s.ann[i]).join(' ');
}
function x(calc) { return HP41.formatNum(HP41.decodeReg(calc.reg(3))); }
function stack(calc) { return ['T', 'Z', 'Y', 'X', 'L'].map((n, i) => n + '=' + HP41.formatNum(HP41.decodeReg(calc.reg(i)))).join('  '); }

module.exports = { boot, settle, tap, keys, typeAlpha, xeq, lcd, annunciators, x, stack, KEYS, HP41 };
