const H = require('./harness.js');
const { tap, keys, xeq, lcd, annunciators, x, stack, typeAlpha } = H;
const ROM = process.argv[2] || (process.env.HP41_ROM||require('path').join(__dirname,'..','roms','41cx.mod'));

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = want instanceof RegExp ? want.test(got) : got === want;
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' -> ' + JSON.stringify(got) + (ok ? '' : '  expected ' + want));
}

let c = H.boot([ROM]);
check('cold start message', lcd(c).trim(), 'MEMORY LOST');
tap(c, 'BS');
check('cleared display', lcd(c).trim(), '0.0000');

// arithmetic
keys(c, [1, 2, 'ENTER', 3, '+']); check('12 ENTER 3 +', x(c), '15');
keys(c, [2, '*']); check('x2', x(c), '30');
keys(c, [7, '/']); check('/7 display', lcd(c).trim(), '4.2857');
check('/7 full precision', x(c), '4.285714286');
keys(c, ['CHS']); check('CHS', x(c), '-4.285714286');
keys(c, [2, 'EEX', 1, 0, '*']); check('EEX', x(c), '-8.571428572E10');
keys(c, ['SQRT']); check('sqrt negative -> error', lcd(c).trim(), 'DATA ERROR');
tap(c, 'BS');
keys(c, [9, 'SQRT']); check('sqrt 9', x(c), '3');
keys(c, ['1/X']); check('1/x', x(c), '0.3333333333');
keys(c, [2, 'LN']); check('ln 2', x(c), '0.6931471806');
keys(c, [1, 0, 0, 'LOG']); check('log 100', x(c), '2');

// trig (DEG default)
keys(c, [3, 0, 'SIN']); check('sin 30 deg', x(c), '0.5');
keys(c, ['SHIFT', 'COS']); check('acos 0.5', x(c), '60');
// shifted functions
keys(c, [2, 'ENTER', 1, 0, 'SHIFT', '1/X']); check('2^10', x(c), '1024');
keys(c, ['SHIFT', 0]); check('pi', x(c), '3.141592654');
keys(c, ['SHIFT', 'SQRT']); check('pi^2', x(c), '9.869604404');
// stack ops
keys(c, [1, 'ENTER', 2, 'ENTER', 3, 'ENTER', 4]);
check('stack fill', stack(c), /T=2 {2}Z=3 {2}Y=3|T=1  Z=2  Y=3  X=4/);
keys(c, ['RDN']); check('R down', x(c), '3');
keys(c, ['XY']); check('x<>y', x(c), '2');
keys(c, ['SHIFT', '.']); check('LASTx', x(c), /.+/);

// display modes
keys(c, [2, 'ENTER', 3, 'SHIFT', 'SQRT']); // 3^2
keys(c, ['SHIFT', 1, 2]); check('FIX 2', lcd(c).trim(), '9.00');
keys(c, ['SHIFT', 2, 3]); check('SCI 3', lcd(c).trim(), /^9\.000 +00$/);
keys(c, ['SHIFT', 1, 4]); check('FIX 4', lcd(c).trim(), '9.0000');

// STO/RCL
keys(c, [4, 2, 'STO', 0, 5, 'BS', 'RCL', 0, 5]); check('STO/RCL 05', x(c), '42');

// RAD mode via XEQ
xeq(c, 'RAD'); check('RAD annunciator', annunciators(c), /RAD/);
keys(c, ['SHIFT', 0, 'COS']); check('cos pi (rad)', x(c), '-1');
xeq(c, 'DEG'); check('DEG annunciator off', /RAD/.test(annunciators(c)) ? 'RAD' : 'none', 'none');

// ALPHA
tap(c, 'ALPHA'); check('ALPHA annunciator', annunciators(c), /ALPHA/);
typeAlpha(c, 'HELLO 41');
check('alpha entry', lcd(c).trim(), /HELLO 41/);
tap(c, 'ALPHA');
xeq(c, 'ALENG'); check('XF: ALENG', x(c), '8');

// Programming: LBL "SQ"  x^2  RTN, then run
tap(c, 'PRGM'); check('PRGM annunciator', annunciators(c), /PRGM/);
keys(c, ['SHIFT', 'STO']); tap(c, 'ALPHA'); typeAlpha(c, 'SQ'); tap(c, 'ALPHA');
keys(c, ['SHIFT', 'SQRT', 'SHIFT', 'EEX']);
tap(c, 'PRGM');
keys(c, [7]); xeq(c, 'SQ'); check('run program SQ(7)', x(c), '49');

// Loop program using ISG: sum 1..100
tap(c, 'PRGM');
keys(c, ['SHIFT', 'STO']); tap(c, 'ALPHA'); typeAlpha(c, 'SUM'); tap(c, 'ALPHA');
keys(c, [0, 'STO', 0, 1]);            // R01 = 0
keys(c, [1, '.', 1, 0, 0, 'STO', 0, 2]); // R02 = 1.100
keys(c, ['SHIFT', 'STO', 0, 1]);      // LBL 01
keys(c, ['RCL', 0, 2, 'ENTER']); xeq(c, 'INT'); // IP of counter
keys(c, ['STO', '+', 0, 1]);          // ST+ 01
keys(c, ['SHIFT', 'CHS', 0, 2]);      // ISG 02
keys(c, ['SHIFT', 'RCL', 0, 1]);      // GTO 01
keys(c, ['RCL', 0, 1, 'SHIFT', 'EEX']);
tap(c, 'PRGM');
xeq(c, 'SUM'); H.settle(c, 120); check('program loop sum 1..100', x(c), '5050');

// CX time functions
c.setClockToHost(new Date(2026, 11, 12, 14, 30, 15));
xeq(c, 'TIME'); check('TIME', x(c), /^14\.3015/);
xeq(c, 'DATE'); check('DATE', x(c), '12.122026');
xeq(c, 'DOW'); check('DOW display', lcd(c).trim(), /SAT/);

// BEEP produces a tone
c.tones = [];
keys(c, ['SHIFT', 4]); check('BEEP produced tone', c.tones.filter(f => f > 0).length > 0 ? 'yes' : 'no', 'yes');

// CATALOG 3 shows functions
tap(c, 'SHIFT'); tap(c, 'ENTER'); tap(c, 3, 60, 0.15); check('CATALOG 3 starts', lcd(c).trim(), /\+|ABS|ACOS/);
tap(c, 'RS'); tap(c, 'BS');

// x memory directory works
xeq(c, 'EMDIR'); check('EMDIR', lcd(c).trim(), /\d|DIR EMPTY|^\s*$/);

// USER mode assign SIN to Σ+ key using ASN
keys(c, ['SHIFT', 'XEQ']); tap(c, 'ALPHA'); typeAlpha(c, 'SQRT'); tap(c, 'ALPHA'); tap(c, 'S+');
tap(c, 'USER'); check('USER annunciator', annunciators(c), /USER/);
keys(c, [8, 1, 'S+']); check('assigned key in USER', x(c), '9');
tap(c, 'USER');

// Power off and back on: continuous memory
tap(c, 'ON'); check('off', lcd(c), '<off>');
tap(c, 'ON'); check('back on keeps X', x(c), '9');

// save/restore state roundtrip into a new machine
const st = JSON.parse(JSON.stringify(c.saveState()));
const c2 = H.boot([ROM]); c2.loadState(st); H.settle(c2, 1);
tap(c2, 'RCL'); tap(c2, 0); tap(c2, 5); check('state restore R05', x(c2), '42');
keys(c2, [7]); xeq(c2, 'SQ'); check('state restore program', x(c2), '49');

// ---- alarm: XYZALM 10 s ahead with a message ----
{
  const a = H.boot([ROM]); tap(a, 'BS');
  a.setClockToHost(new Date(2026, 11, 12, 9, 0, 0));
  tap(a, 'ALPHA'); typeAlpha(a, 'TEA'); tap(a, 'ALPHA');
  keys(a, [1, 2, '.', 1, 2, 2, 0, 2, 6, 'ENTER', 9, '.', 0, 0, 1, 0]);
  xeq(a, 'XYZALM');
  a.tones = [];
  for (let i = 0; i < 25 * 100 && !(a.awake && /TEA/.test(lcd(a))); i++) { a.timerTick(1); a.run(67); }
  H.settle(a, 0.5);
  check('alarm fires with message', lcd(a).trim(), /TEA/);
  check('alarm beeps', a.tones.length > 0 ? 'yes' : 'no', 'yes');
}

// ---- boot from individual .ROM files (V41 style) ----
{
  const fs = require('fs');
  const img = H.HP41.parseImage('cx.mod', fs.readFileSync(ROM));
  fs.mkdirSync('/tmp/roms', { recursive: true });
  const names = { 0: 'NUT0.ROM', 1: 'NUT1.ROM', 2: 'NUT2.ROM', 3: 'XFUNS3.ROM' };
  const files = [];
  for (const pg of img.pages) {
    const nm = pg.page === 5 ? (pg.bank === 1 ? 'TIME.ROM' : 'XFUNS5.ROM') : names[pg.page];
    const buf = Buffer.alloc(8192);
    pg.words.forEach((w, i) => buf.writeUInt16BE(w, 2 * i));
    fs.writeFileSync('/tmp/roms/' + nm, buf); files.push('/tmp/roms/' + nm);
  }
  const r = H.boot(files); tap(r, 'BS');
  keys(r, [2, 'ENTER', 3, 'SHIFT', '1/X']); check('.ROM boot: 2^3', x(r), '8');
  xeq(r, 'DATE'); check('.ROM boot: CX DATE works', x(r), /\d+\.\d+/);
  tap(r, 'ALPHA'); typeAlpha(r, 'ABC'); tap(r, 'ALPHA'); xeq(r, 'ALENG'); check('.ROM boot: XF ALENG', x(r), '3');
}

// ---- plug-in module (optional: set HP41_PRINTER_MOD to an 82143A printer .MOD) ----
if (process.env.HP41_PRINTER_MOD) {
  const fs = require('fs');
  const m = H.boot([ROM]);
  const pr = H.HP41.parseImage('82143a.mod', fs.readFileSync(process.env.HP41_PRINTER_MOD));
  m.loadImage(pr); m.coldReset(); H.settle(m, 3); tap(m, 'BS');
  keys(m, [6, 'ENTER', 7, '*']); check('with printer ROM loaded: 6x7', x(m), '42');
}

// ---- stress: 3000 random keystrokes never hang or crash ----
{
  const s = H.boot([ROM]); tap(s, 'BS');
  const codes = Object.values(H.KEYS).filter(k => k !== 0x18);
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let maxCycles = 0;
  for (let i = 0; i < 3000; i++) {
    const k = codes[Math.floor(rnd() * codes.length)];
    s.press(k); s.run(40); s.release();
    const n = H.settle(s, 2); maxCycles = Math.max(maxCycles, n);
    if (s.awake) { s.press(0x87); s.run(40); s.release(); H.settle(s, 2); } // R/S stops a running program
    if (s.awake) { s.press(0xc3); s.run(40); s.release(); H.settle(s, 2); }
  }
  // the machine still calculates afterwards
  for (let i = 0; i < 4; i++) tap(s, 'BS');
  if (/PRGM/.test(annunciators(s))) tap(s, 'PRGM');
  if (/ALPHA/.test(annunciators(s))) tap(s, 'ALPHA');
  if (/USER/.test(annunciators(s))) tap(s, 'USER');
  keys(s, ['BS', 2, 'ENTER', 2, '+']);
  check('after 3000 random keys still works (2+2)', x(s), '4');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
