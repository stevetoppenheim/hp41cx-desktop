const H = require('./harness.js');
const PR = require('../src/programs.js');
const CH = require('../src/charset.js');
const { tap, keys, x } = H;
let pass = 0, fail = 0;
const check = (n, got, want) => { const ok = want instanceof RegExp ? want.test(got) : got === want; ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '\n  got:  ' + JSON.stringify(got) + '\n  want: ' + want)); };

function importListing(c, text) {
  const xr = PR.xromTable(c, CH);
  const { keys: ks } = PR.listingToKeys(text, Object.keys(xr.byName));
  for (const k of ks) { c.press(k); c.run(40); c.release(); H.settle(c, 30); }
}
const SRC = `01 LBL "DEMO"
02 "RESULT="
03 ├" OK"
04 FIX 4
05 1.5E-3
06 -2
07 STO 05
08 ST+ IND 05
09 RCL X
10 X<>Y
11 X^2
12 SQRT
13 X≠Y?
14 X<=0?
15 GTO 01
16 LBL 01
17 XEQ "SQ"
18 ISG 10
19 SF 21
20 Σ+
21 CLΣ
22 ALENG
23 XYZALM
24 VIEW L
25 LBL A
26 GTO IND 03
27 TONE 9
28 E^X
29 10^X
30 R^
31 RDN
32 ENTER^
33 CHS
34 RTN
35 END
`;
let c = H.boot([(process.env.HP41_ROM||require('path').join(__dirname,'..','roms','41cx.mod'))]); tap(c, 'BS');
importListing(c, SRC);
let progs = PR.programs(c, CH);
check('one program in memory', progs.length, 1);
check('named DEMO', progs[0] && progs[0].name, 'DEMO');
check('round trip listing identical', progs[0] && PR.listing(progs[0]), SRC);

// a working program, then run it
importListing(c, `LBL "HYP"\nX^2\nX<>Y\nX^2\n+\nSQRT\nRTN\nEND\n`);
keys(c, [3, 'ENTER', 4]); H.xeq(c, 'HYP'); check('imported HYP(3,4) runs', x(c), '5');
progs = PR.programs(c, CH);
check('two programs now', progs.map(p => p.name).join(','), 'DEMO,HYP');

// raw export -> raw import into a fresh calculator
const raw = progs[1].raw;
const c2 = H.boot([(process.env.HP41_ROM||require('path').join(__dirname,'..','roms','41cx.mod'))]); tap(c2, 'BS');
const lst = PR.rawToListing(raw, c2, CH);
check('raw decodes', lst, /LBL "HYP"[\s\S]*SQRT[\s\S]*END/);
importListing(c2, lst);
keys(c2, [5, 'ENTER', 1, 2]); H.xeq(c2, 'HYP'); check('raw-imported HYP(5,12) runs', x(c2), '13');
check('raw bytes identical after re-import (ignoring chain link)', JSON.stringify(PR.programs(c2, CH)[0].raw.slice(2)), JSON.stringify(raw.slice(2)));

// bad listings are rejected before anything is keyed
let err = '';
try { PR.listingToKeys('LBL "X"\nFOOBAR\n', []); } catch (e) { err = e.message; }
check('unknown function reported', err, /Line 2: unknown function "FOOBAR"/);
err = '';
try { PR.listingToKeys('LBL "FACT"\nFACT\nEND\n', []); } catch (e) { err = e.message; }
check('label that hides a function is caught', err, /Line 2: FACT is also a program label/);
err = '';
try { PR.listingToKeys('LBL "Z"\nSIN\nEND\n', [], ['SIN']); } catch (e) { err = e.message; }
check('label already in memory that hides a function is caught', err, /SIN is also a program label/);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
