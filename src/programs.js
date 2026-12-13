/* HP-41 user-program codec.
   - read programs out of emulated memory (byte stream between the curtain and .END.)
   - decode bytes (.raw files or memory) to a text listing
   - turn a text listing into keystrokes that the real ROM keys in, line by line */
(function (root) {
  'use strict';

  const ONE = {
    0x40: '+', 0x41: '-', 0x42: '*', 0x43: '/', 0x44: 'X<Y?', 0x45: 'X>Y?', 0x46: 'X<=Y?', 0x47: 'Σ+',
    0x48: 'Σ-', 0x49: 'HMS+', 0x4a: 'HMS-', 0x4b: 'MOD', 0x4c: '%', 0x4d: '%CH', 0x4e: 'P-R', 0x4f: 'R-P',
    0x50: 'LN', 0x51: 'X^2', 0x52: 'SQRT', 0x53: 'Y^X', 0x54: 'CHS', 0x55: 'E^X', 0x56: 'LOG', 0x57: '10^X',
    0x58: 'E^X-1', 0x59: 'SIN', 0x5a: 'COS', 0x5b: 'TAN', 0x5c: 'ASIN', 0x5d: 'ACOS', 0x5e: 'ATAN', 0x5f: 'DEC',
    0x60: '1/X', 0x61: 'ABS', 0x62: 'FACT', 0x63: 'X≠0?', 0x64: 'X>0?', 0x65: 'LN1+X', 0x66: 'X<0?', 0x67: 'X=0?',
    0x68: 'INT', 0x69: 'FRC', 0x6a: 'D-R', 0x6b: 'R-D', 0x6c: 'HMS', 0x6d: 'HR', 0x6e: 'RND', 0x6f: 'OCT',
    0x70: 'CLΣ', 0x71: 'X<>Y', 0x72: 'PI', 0x73: 'CLST', 0x74: 'R^', 0x75: 'RDN', 0x76: 'LASTX', 0x77: 'CLX',
    0x78: 'X=Y?', 0x79: 'X≠Y?', 0x7a: 'SIGN', 0x7b: 'X<=0?', 0x7c: 'MEAN', 0x7d: 'SDEV', 0x7e: 'AVIEW', 0x7f: 'CLD',
    0x80: 'DEG', 0x81: 'RAD', 0x82: 'GRAD', 0x83: 'ENTER^', 0x84: 'STOP', 0x85: 'RTN', 0x86: 'BEEP', 0x87: 'CLA',
    0x88: 'ASHF', 0x89: 'PSE', 0x8a: 'CLRG', 0x8b: 'AOFF', 0x8c: 'AON', 0x8d: 'OFF', 0x8e: 'PROMPT', 0x8f: 'ADV'
  };
  const PARAM = {
    0x90: 'RCL', 0x91: 'STO', 0x92: 'ST+', 0x93: 'ST-', 0x94: 'ST*', 0x95: 'ST/', 0x96: 'ISG', 0x97: 'DSE',
    0x98: 'VIEW', 0x99: 'ΣREG', 0x9a: 'ASTO', 0x9b: 'ARCL', 0x9c: 'FIX', 0x9d: 'SCI', 0x9e: 'ENG', 0x9f: 'TONE',
    0xa8: 'SF', 0xa9: 'CF', 0xaa: 'FS?C', 0xab: 'FC?C', 0xac: 'FS?', 0xad: 'FC?', 0xce: 'X<>', 0xcf: 'LBL'
  };
  const ONE_DIGIT = { FIX: 1, SCI: 1, ENG: 1, TONE: 1 };
  const STACK = { 0x70: 'T', 0x71: 'Z', 0x72: 'Y', 0x73: 'X', 0x74: 'L', 0x75: 'M', 0x76: 'N', 0x77: 'O', 0x78: 'P', 0x79: 'Q', 0x7a: '├', 0x7b: 'a', 0x7c: 'b', 0x7d: 'c', 0x7e: 'd', 0x7f: 'e' };

  // HP-41 character byte -> text, and back
  const CHAR_OUT = { 0x0c: 'μ', 0x0d: '∠', 0x1d: '≠', 0x7e: 'Σ', 0x7f: '├', 0x5e: '^' };
  const charText = b => CHAR_OUT[b] !== undefined ? CHAR_OUT[b] : (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '\\x' + b.toString(16).padStart(2, '0'));

  function fmtPostfix(p, labelCtx) {
    const ind = (p & 0x80) ? 'IND ' : '';
    const v = p & 0x7f;
    if (v >= 0x70) {
      // stack registers (and local labels a-e)
      if (labelCtx && !ind && v >= 0x7b) return STACK[v];
      return ind + STACK[v];
    }
    if (labelCtx && !ind && v >= 0x66) return String.fromCharCode(65 + v - 0x66);
    return ind + String(v).padStart(2, '0');
  }

  // ---- decode a byte array into instructions ----
  function decode(bytes, xromName) {
    const out = [];
    let i = 0;
    const n = bytes.length;
    const text = (from, len) => { let s = ''; for (let k = 0; k < len && from + k < n; k++) s += charText(bytes[from + k]); return s; };
    while (i < n) {
      const b = bytes[i];
      const start = i;
      let s = null, len = 1, end = false, dotEnd = false, label = null;
      if (b === 0x00) { i++; continue; }
      else if (b <= 0x0f) s = 'LBL ' + String(b - 1).padStart(2, '0');
      else if (b <= 0x1c) {
        let mant = '', exp = '', inExp = false, mNeg = false, eNeg = false;
        while (i + len - 1 < n && bytes[i + len - 1] >= 0x10 && bytes[i + len - 1] <= 0x1c) {
          const d = bytes[i + len - 1];
          if (d === 0x1b) inExp = true;
          else if (d === 0x1c) { if (inExp) eNeg = !eNeg; else mNeg = !mNeg; }
          else { const ch = d === 0x1a ? '.' : String(d - 0x10); if (inExp) exp += ch; else mant += ch; }
          len++;
        }
        len--;
        s = (mNeg ? '-' : '') + mant + (inExp ? 'E' + (eNeg ? '-' : '') + exp : '');
      } else if (b === 0x1d || b === 0x1e || b === 0x1f) {
        const l = bytes[i + 1] & 0x0f; len = 2 + l;
        s = (b === 0x1d ? 'GTO ' : b === 0x1e ? 'XEQ ' : 'W ') + '"' + text(i + 2, l) + '"';
      } else if (b >= 0x20 && b <= 0x2f) s = 'RCL ' + String(b - 0x20).padStart(2, '0');
      else if (b >= 0x30 && b <= 0x3f) s = 'STO ' + String(b - 0x30).padStart(2, '0');
      else if (ONE[b]) s = ONE[b];
      else if (PARAM[b]) {
        len = 2; const nm = PARAM[b], p = bytes[i + 1];
        if (ONE_DIGIT[nm] && !(p & 0x80)) s = nm + ' ' + String(p & 0x7f);
        else s = nm + ' ' + fmtPostfix(p, nm === 'LBL');
        if (nm === 'LBL') label = s.slice(4);
      } else if (b >= 0xa0 && b <= 0xa7) {
        len = 2; const id = ((b & 7) << 2) | (bytes[i + 1] >> 6), fn = bytes[i + 1] & 0x3f;
        s = (xromName && xromName(id, fn)) || ('XROM ' + String(id).padStart(2, '0') + ',' + String(fn).padStart(2, '0'));
      } else if (b === 0xae) {
        len = 2; const p = bytes[i + 1];
        s = ((p & 0x80) ? 'XEQ IND ' : 'GTO IND ') + fmtPostfix(p & 0x7f, false);
      } else if (b >= 0xb1 && b <= 0xbf) { len = 2; s = 'GTO ' + String((b & 0x0f) - 1).padStart(2, '0'); }
      else if (b >= 0xc0 && b <= 0xcd) {
        const t = bytes[i + 2];
        if (t >= 0xf0) { const l = (t & 0x0f) - 1; len = 4 + l; s = 'LBL "' + text(i + 4, l) + '"'; label = s.slice(4); }
        else { len = 3; end = true; dotEnd = !!(t & 0x20); s = dotEnd ? '.END.' : 'END'; }
      } else if (b >= 0xd0 && b <= 0xdf) { len = 3; s = 'GTO ' + fmtPostfix(bytes[i + 2] & 0x7f, true); }
      else if (b >= 0xe0 && b <= 0xef) { len = 3; s = 'XEQ ' + fmtPostfix(bytes[i + 2] & 0x7f, true); }
      else if (b >= 0xf0) {
        const l = b & 0x0f; len = 1 + l;
        if (l && bytes[i + 1] === 0x7f) s = '├"' + text(i + 2, l - 1) + '"';
        else s = '"' + text(i + 1, l) + '"';
      } else s = '(byte ' + b.toString(16) + ')';
      out.push({ text: s, start, len, end, dotEnd, label });
      i = start + len;
    }
    return out;
  }

  // ---- XROM names from the loaded ROM pages (function address table) ----
  function xromTable(calc, CH) {
    const names = {};
    const byName = {};
    for (let bank = 0; bank < calc.rom.length; bank++) for (let page = 3; page < 16; page++) {
      const w = calc.rom[bank][page];
      if (!w) continue;
      const id = w[0], count = w[1];
      if (!(id >= 1 && id <= 31 && count >= 1 && count <= 64)) continue;
      for (let fn = 0; fn < count; fn++) {
        const hi = w[2 + 2 * fn], lo = w[3 + 2 * fn];
        if (hi & 0x200) continue;     // user-code function: name not in this form
        const addr = ((hi & 0xff) << 8) | (lo & 0xff);
        let s = '';
        for (let k = 1; k < 16; k++) {
          const ch = w[(addr - k) & 0xfff];
          s += CH.TXT[ch & 0x3f] || '?';
          if (ch & 0x80) break;
        }
        if (fn === 0 || !s) continue;
        names[id + ',' + fn] = s;
        byName[s] = [id, fn];
      }
    }
    return { name: (id, fn) => names[id + ',' + fn], byName };
  }

  // ---- read user memory ----
  function readMemory(calc) {
    const c = calc.reg(0x0d);
    const endReg = (c[2] << 8) | (c[1] << 4) | c[0];
    const curtain = (c[5] << 8) | (c[4] << 4) | c[3];
    const bytes = [];
    if (curtain > 0x3ff || endReg > curtain) return { bytes, endReg, curtain };
    for (let a = curtain - 1; a >= endReg; a--) {
      const r = calc.reg(a);
      for (let k = 6; k >= 0; k--) bytes.push((r[2 * k + 1] << 4) | r[2 * k]);
    }
    return { bytes, endReg, curtain };
  }

  function programs(calc, CH) {
    const { bytes } = readMemory(calc);
    const xr = xromTable(calc, CH);
    const ins = decode(bytes, xr.name);
    const progs = [];
    let cur = null;
    for (const it of ins) {
      if (!cur) cur = { lines: [], first: it.start, name: null };
      if (it.dotEnd) {
        if (cur.lines.length) { cur.lines.push('END'); cur.raw = bytes.slice(cur.first, it.start).concat([0xc0, 0x00, 0x2f]); progs.push(cur); }
        cur = null; break;
      }
      cur.lines.push(it.text);
      if (!cur.name && it.label && it.label.startsWith('"')) cur.name = it.label.slice(1, -1);
      if (it.end) { cur.raw = bytes.slice(cur.first, it.start).concat([0xc0, 0x00, 0x2f]); progs.push(cur); cur = null; }
    }
    progs.forEach((p, i) => { if (!p.name) p.name = 'PROGRAM ' + (i + 1); });
    return progs;
  }

  function listing(prog) {
    const w = String(prog.lines.length).length < 2 ? 2 : String(prog.lines.length).length;
    return prog.lines.map((t, i) => String(i + 1).padStart(w, '0') + ' ' + t).join('\n') + '\n';
  }

  function rawToListing(bytes, calc, CH) {
    const xr = calc ? xromTable(calc, CH) : { name: () => null };
    const ins = decode(Array.from(bytes), xr.name);
    const lines = [];
    for (const it of ins) { if (it.dotEnd) break; lines.push(it.text); }
    if (!lines.length || !/^END$/.test(lines[lines.length - 1])) lines.push('END');
    return lines.map((t, i) => String(i + 1).padStart(2, '0') + ' ' + t).join('\n') + '\n';
  }

  // ---- listing -> keystrokes ----
  const K = {
    SPLUS: 0x10, INV: 0x30, SQRT: 0x70, LOG: 0x80, LN: 0xc0, XY: 0x11, RDN: 0x31, SIN: 0x71, COS: 0x81, TAN: 0xc1,
    SHIFT: 0x12, XEQ: 0x32, STO: 0x72, RCL: 0x82, SST: 0xc2, ENTER: 0x13, CHS: 0x73, EEX: 0x83, BACK: 0xc3,
    MINUS: 0x14, PLUS: 0x15, TIMES: 0x16, DIV: 0x17, DOT: 0x77, RS: 0x87, ALPHA: 0xc4, PRGM: 0xc5, USER: 0xc6
  };
  const DIG = [0x37, 0x36, 0x76, 0x86, 0x35, 0x75, 0x85, 0x34, 0x74, 0x84];
  const LETTERKEY = {};
  'ABCDE'.split('').forEach((l, i) => LETTERKEY[l] = [0x10, 0x30, 0x70, 0x80, 0xc0][i]);
  'FGHIJ'.split('').forEach((l, i) => LETTERKEY[l] = [0x11, 0x31, 0x71, 0x81, 0xc1][i]);
  Object.assign(LETTERKEY, { K: 0x32, L: 0x72, M: 0x82, N: 0x13, O: 0x73, P: 0x83 });
  'QRST'.split('').forEach((l, i) => LETTERKEY[l] = [0x14, 0x34, 0x74, 0x84][i]);
  'UVWX'.split('').forEach((l, i) => LETTERKEY[l] = [0x15, 0x35, 0x75, 0x85][i]);
  Object.assign(LETTERKEY, { Y: 0x16, Z: 0x36 });
  // characters typed in ALPHA mode
  const ALPHA_CH = {};
  for (const l in LETTERKEY) ALPHA_CH[l] = [LETTERKEY[l]];
  Object.assign(ALPHA_CH, { '=': [0x76], '?': [0x86], ':': [0x17], ' ': [0x37], ',': [0x77] });
  const SH = (k) => [K.SHIFT, k];
  'abcde'.split('').forEach((l, i) => ALPHA_CH[l] = SH([0x10, 0x30, 0x70, 0x80, 0xc0][i]));
  Object.assign(ALPHA_CH, {
    'Σ': SH(0x11), '%': SH(0x31), '≠': SH(0x71), '<': SH(0x81), '>': SH(0xc1), '^': SH(0x13), '↑': SH(0x13),
    '∠': SH(0x73), '$': SH(0x83), '-': SH(0x14), '+': SH(0x15), '*': SH(0x16), '/': SH(0x17), '.': SH(0x77)
  });
  for (let d = 0; d <= 9; d++) ALPHA_CH[String(d)] = SH(DIG[d]);

  function alphaKeys(text, lineNo) {
    const out = [];
    for (const ch of text) {
      const k = ALPHA_CH[ch] || ALPHA_CH[ch.toUpperCase && /[f-z]/.test(ch) ? ch.toUpperCase() : ch];
      if (!k) throw new Error('Line ' + lineNo + ': the character "' + ch + '" cannot be keyed on an HP-41');
      out.push(...k);
    }
    return out;
  }

  const ALIAS = {
    'ENTER': 'ENTER^', 'ENTER↑': 'ENTER^', 'R↑': 'R^', 'RUP': 'R^', 'R↓': 'RDN', 'RDOWN': 'RDN',
    'X↑2': 'X^2', 'X²': 'X^2', '√X': 'SQRT', 'Y↑X': 'Y^X', 'YˣX': 'Y^X', 'E↑X': 'E^X', '10↑X': '10^X', 'E↑X-1': 'E^X-1',
    'X#Y?': 'X≠Y?', 'X!=Y?': 'X≠Y?', 'X<>Y?': 'X≠Y?', 'X#0?': 'X≠0?', 'X!=0?': 'X≠0?', 'X≤Y?': 'X<=Y?', 'X≤0?': 'X<=0?',
    'SUM+': 'Σ+', 'S+': 'Σ+', 'SUM-': 'Σ-', 'S-': 'Σ-', 'CLSUM': 'CLΣ', 'CLS': 'CLΣ', 'SUMREG': 'ΣREG', 'SREG': 'ΣREG',
    'ST×': 'ST*', 'ST÷': 'ST/', '×': '*', '÷': '/', '−': '-', 'π': 'PI', 'X≷Y': 'X<>Y', 'X⇄Y': 'X<>Y', 'X<->Y': 'X<>Y',
    'R/S': 'STOP', 'LAST X': 'LASTX', 'CL X': 'CLX', '%CHG': '%CH', 'P→R': 'P-R', 'R→P': 'R-P', 'D→R': 'D-R', 'R→D': 'R-D'
  };
  const KNOWN = new Set([...Object.values(ONE), ...Object.values(PARAM), 'GTO', 'XEQ', 'END']);
  const STO_OPS = { 'STO': [], 'RCL': [], 'ST+': [K.PLUS], 'ST-': [K.MINUS], 'ST*': [K.TIMES], 'ST/': [K.DIV] };
  const STACK_KEY = { X: 0x85, Y: 0x16, Z: 0x36, T: 0x84, L: 0x72 };

  function argKeys(arg, name, lineNo, labelCtx) {
    arg = arg.trim();
    const keys = [];
    let m;
    if ((m = /^IND\s+(.+)$/i.exec(arg))) { keys.push(K.SHIFT); arg = m[1].trim(); labelCtx = false; }
    if ((m = /^\.?\s*([XYZTL])$/i.exec(arg)) && !(labelCtx && /^[A-J]$/.test(arg))) {
      keys.push(K.DOT, STACK_KEY[m[1].toUpperCase()]); return keys;
    }
    // local alpha labels are keyed as one letter in ALPHA mode
    if (labelCtx && /^[A-J]$/.test(arg)) { keys.push(K.ALPHA, LETTERKEY[arg], K.ALPHA); return keys; }
    if (labelCtx && /^[a-e]$/.test(arg)) { keys.push(K.ALPHA, K.SHIFT, LETTERKEY[arg.toUpperCase()], K.ALPHA); return keys; }
    if (labelCtx && (m = /^"(.*)"$/.exec(arg))) { keys.push(K.ALPHA, ...alphaKeys(m[1], lineNo), K.ALPHA); return keys; }
    if (/^\d{1,3}$/.test(arg)) {
      const v = parseInt(arg, 10);
      if (ONE_DIGIT[name] && !keys.length) { if (v > 9) throw new Error('Line ' + lineNo + ': ' + name + ' takes one digit'); keys.push(DIG[v]); return keys; }
      if (v > 99) { keys.push(K.EEX); const s = String(v).padStart(3, '0'); for (const ch of s) keys.push(DIG[+ch]); return keys; }
      const s = String(v).padStart(2, '0'); for (const ch of s) keys.push(DIG[+ch]); return keys;
    }
    throw new Error('Line ' + lineNo + ': cannot read the argument "' + arg + '"');
  }

  function numberKeys(t, lineNo) {
    const m = /^([-+]?)(\d*\.?\d*)(?:\s*E\s*([-+]?)(\d+))?$/i.exec(t.replace(/\s+/g, ''));
    if (!m || (!m[2] && !m[4])) throw new Error('Line ' + lineNo + ': not a number "' + t + '"');
    const keys = [];
    for (const ch of m[2]) keys.push(ch === '.' ? K.DOT : DIG[+ch]);
    if (m[1] === '-') keys.push(K.CHS);
    if (m[4] !== undefined) {
      keys.push(K.EEX);
      for (const ch of m[4]) keys.push(DIG[+ch]);
      if (m[3] === '-') keys.push(K.CHS);
    }
    return keys;
  }

  // Parse a text listing; returns {keys, lines, programs}
  function listingToKeys(text, knownNames, memoryLabels) {
    const known = new Set([...KNOWN, ...(knownNames || [])]);
    // global labels in this listing and already in memory: a function keyed by name
    // (XEQ "NAME") is shadowed by a program label of the same name, as on the real 41
    const labels = new Set((memoryLabels || []).map(x => x.toUpperCase()));
    for (const m of text.matchAll(/LBL\s*[⊤T]?\s*"([^"]+)"/gi)) labels.add(m[1].toUpperCase());
    const keys = [];
    const GTO_DOTDOT = [K.SHIFT, K.RCL, K.DOT, K.DOT];
    keys.push(...GTO_DOTDOT, K.PRGM);
    let count = 0, progs = 0, pendingEnd = false;
    const lines = text.replace(/\r/g, '').split('\n');
    for (let ln = 0; ln < lines.length; ln++) {
      const lineNo = ln + 1;
      let t = lines[ln].replace(/\t/g, ' ').trim();
      if (!t || /^(#|;|\/\/)/.test(t)) continue;
      t = t.replace(/^[◆▸>*]?\s*\d{1,4}\s*[◆▸:.)]?\s+/, '');   // line number
      t = t.replace(/^[◆▸]\s*/, '').trim();
      if (!t) continue;
      t = t.replace(/[“”]/g, '"').replace(/^(LBL|GTO|XEQ)\s*T"/i, '$1 "').replace(/^(LBL|GTO|XEQ)\s*⊤(.*)$/i, '$1 "$2"');
      if (/^\.END\.$/i.test(t)) break;
      if (pendingEnd) { keys.push(...GTO_DOTDOT); pendingEnd = false; }
      count++;
      let m;
      if (/^END$/i.test(t)) { pendingEnd = true; progs++; continue; }
      // text lines
      if ((m = /^(├|\|-|>|APPEND\s*)\s*"(.*)"?$/i.exec(t))) { keys.push(K.ALPHA, K.SHIFT, K.XEQ, ...alphaKeys(m[2].replace(/"$/, ''), lineNo), K.ALPHA); continue; }
      if ((m = /^"(.*)"$/.exec(t)) || (m = /^"(.*)$/.exec(t))) { keys.push(K.ALPHA, ...alphaKeys(m[1], lineNo), K.ALPHA); continue; }
      // numbers
      if (/^[-+]?(\d+\.?\d*|\.\d+|\d*\.?\d*\s*E\s*[-+]?\d+)$/i.test(t)) {
        // PRGM off/on ends digit entry, so a following number or CHS starts a new line
        keys.push(...numberKeys(t, lineNo), K.PRGM, K.PRGM); continue;
      }
      // name + optional argument
      m = /^(\S+)(?:\s+(.*))?$/.exec(t);
      const token = m[1];
      let name = m[1].toUpperCase().replace(/[×]/g, '*'), arg = (m[2] || '').trim();
      if (ALIAS[name]) name = ALIAS[name];
      if (/^(LAST|CL)$/.test(name) && /^X$/i.test(arg)) { name = name === 'LAST' ? 'LASTX' : 'CLX'; arg = ''; }
      if ((m = /^XROM\s*(\d+)\s*,\s*(\d+)$/i.exec(t))) throw new Error('Line ' + lineNo + ': XROM ' + m[1] + ',' + m[2] + ' needs its module loaded');
      if (name === 'LBL' && !arg) throw new Error('Line ' + lineNo + ': LBL needs a label');
      if (name === 'LBL') { keys.push(K.SHIFT, K.STO, ...argKeys(arg, name, lineNo, true)); continue; }
      if (name === 'GTO') { if (/^IND/i.test(arg)) keys.push(K.SHIFT, K.RCL, ...argKeys(arg, name, lineNo, false)); else keys.push(K.SHIFT, K.RCL, ...argKeys(arg, name, lineNo, true)); continue; }
      if (name === 'XEQ') { if (/^IND/i.test(arg)) keys.push(K.XEQ, ...argKeys(arg, name, lineNo, false)); else keys.push(K.XEQ, ...argKeys(arg, name, lineNo, true)); continue; }
      if (STO_OPS[name]) {
        if (!arg) throw new Error('Line ' + lineNo + ': ' + name + ' needs a register');
        keys.push(name === 'RCL' ? K.RCL : K.STO, ...STO_OPS[name], ...argKeys(arg, name, lineNo, false)); continue;
      }
      if (!known.has(name)) {
        // a user program called by name in the listing is fine as XEQ "NAME"; anything else is a typo
        throw new Error('Line ' + lineNo + ': unknown function "' + token + '"');
      }
      if (labels.has(name) && name !== 'CHS' && name !== 'ENTER^')
        throw new Error('Line ' + lineNo + ': ' + name + ' is also a program label, so the calculator would key XEQ "' + name + '" (a call to that program) instead of the ' + name + ' function. Rename the label and load it again.');
      if (name === 'CHS') { keys.push(K.CHS); continue; }
      if (name === 'ENTER^') { keys.push(K.ENTER); continue; }
      keys.push(K.XEQ, K.ALPHA, ...alphaKeys(name, lineNo), K.ALPHA);
      if (arg) keys.push(...argKeys(arg, name, lineNo, false));
      else if (PARAM_NAMES.has(name)) throw new Error('Line ' + lineNo + ': ' + name + ' needs an argument');
    }
    if (count && !pendingEnd) progs++;
    keys.push(K.PRGM, ...GTO_DOTDOT);
    return { keys, lines: count, programs: progs };
  }
  const PARAM_NAMES = new Set(Object.values(PARAM));

  function memoryLabels(calc, CH) {
    const ins = decode(readMemory(calc).bytes, null);
    return ins.filter(i => i.label && i.label.startsWith('"')).map(i => i.label.slice(1, -1));
  }

  const api = { memoryLabels, decode, programs, listing, rawToListing, listingToKeys, readMemory, xromTable };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HP41PROG = api;
})(typeof self !== 'undefined' ? self : this);
