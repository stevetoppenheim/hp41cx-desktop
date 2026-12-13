/* Built-in RPN engine: lets the calculator work before any HP ROM is loaded.
   It follows HP-41 conventions (stack lift, LASTx, FIX/SCI/ENG display,
   prompts, flags, statistics registers, ALPHA) for keyboard use.
   Programs, CATALOG, ASN and the CX time functions need the real ROM. */
(function (root) {
  'use strict';

  const CODES = {
    SPLUS: 0x10, INV: 0x30, SQRT: 0x70, LOG: 0x80, LN: 0xc0,
    XY: 0x11, RDN: 0x31, SIN: 0x71, COS: 0x81, TAN: 0xc1,
    SHIFT: 0x12, XEQ: 0x32, STO: 0x72, RCL: 0x82, SST: 0xc2,
    ENTER: 0x13, CHS: 0x73, EEX: 0x83, BACK: 0xc3,
    MINUS: 0x14, PLUS: 0x15, TIMES: 0x16, DIV: 0x17,
    D0: 0x37, D1: 0x36, D2: 0x76, D3: 0x86, D4: 0x35, D5: 0x75, D6: 0x85, D7: 0x34, D8: 0x74, D9: 0x84,
    DOT: 0x77, RS: 0x87, ON: 0x18, USER: 0xc6, PRGM: 0xc5, ALPHA: 0xc4
  };
  const DIGIT_OF = {};
  [CODES.D0, CODES.D1, CODES.D2, CODES.D3, CODES.D4, CODES.D5, CODES.D6, CODES.D7, CODES.D8, CODES.D9].forEach((c, i) => DIGIT_OF[c] = i);
  // top-row shortcut digits in register prompts (Σ+ = 01 ... TAN = 10)
  const TOPROW = { 0x10: 1, 0x30: 2, 0x70: 3, 0x80: 4, 0xc0: 5, 0x11: 6, 0x31: 7, 0x71: 8, 0x81: 9, 0xc1: 10 };
  // ALPHA keyboard (unshifted / shifted)
  const ALPHA_KEY = {
    0x10: 'A', 0x30: 'B', 0x70: 'C', 0x80: 'D', 0xc0: 'E', 0x11: 'F', 0x31: 'G', 0x71: 'H', 0x81: 'I', 0xc1: 'J',
    0x32: 'K', 0x72: 'L', 0x82: 'M', 0x13: 'N', 0x73: 'O', 0x83: 'P', 0x14: 'Q', 0x34: 'R', 0x74: 'S', 0x84: 'T',
    0x15: 'U', 0x35: 'V', 0x75: 'W', 0x85: 'X', 0x16: 'Y', 0x36: 'Z', 0x76: '=', 0x86: '?', 0x17: ':', 0x37: ' ', 0x77: ','
  };
  const ALPHA_SHIFT = {
    0x10: 'a', 0x30: 'b', 0x70: 'c', 0x80: 'd', 0xc0: 'e', 0x11: 'Σ', 0x31: '%', 0x71: '≠', 0x81: '<', 0xc1: '>',
    0x13: '^', 0x73: '∠', 0x83: '$', 0x14: '-', 0x15: '+', 0x16: '*', 0x17: '/', 0x77: '.',
    0x37: '0', 0x36: '1', 0x76: '2', 0x86: '3', 0x35: '4', 0x75: '5', 0x85: '6', 0x34: '7', 0x74: '8', 0x84: '9'
  };
  const STACK_LETTER = { 0x85: 'X', 0x16: 'Y', 0x36: 'Z', 0x84: 'T', 0x72: 'L' };

  const r10 = (v) => (v === 0 || !isFinite(v)) ? v : Number(v.toPrecision(10));

  function Basic41(CH) {
    this.CH = CH;
    this.listeners = {};
    this.reset();
  }
  const P = Basic41.prototype;

  P.reset = function () {
    this.x = 0; this.y = 0; this.z = 0; this.t = 0; this.l = 0;
    this.regs = new Array(100).fill(0);
    this.flags = new Array(56).fill(false);
    this.flags[28] = true; this.flags[29] = true;    // radix '.', digit grouping on
    this.disp = 'FIX'; this.digits = 4; this.angle = 'DEG';
    this.alpha = ''; this.alphaMode = false; this.alphaEntry = false;
    this.shift = false; this.user = false; this.power = true;
    this.entry = null;      // {mant:'', exp:null, neg:false, eneg:false}
    this.lift = true;
    this.prompt = null;     // {kind, name, digits, buf, op, ind, dot}
    this.msg = null;        // temporary message text
    this.sreg = 11;
  };
  P.on = function (ev, fn) { this.listeners[ev] = fn; };
  P.emit = function (ev, a) { const f = this.listeners[ev]; if (f) f(a); };

  // ---------- stack ----------
  P.push = function (v) { this.t = this.z; this.z = this.y; this.y = this.x; this.x = v; };
  P.drop = function () { this.x = this.y; this.y = this.z; this.z = this.t; };
  P.finishEntry = function () {
    if (!this.entry) return;
    this.x = r10(this.entryValue());
    this.entry = null;
  };
  P.entryValue = function () {
    const e = this.entry;
    let s = (e.mant === '' || e.mant === '.') ? '1' : e.mant;
    if (e.mant === '' && e.exp === null) s = '0';
    let v = parseFloat(s);
    if (e.exp !== null) v = v * Math.pow(10, (e.eneg ? -1 : 1) * (parseInt(e.exp || '0', 10)));
    return e.neg ? -v : v;
  };
  P.result = function (v) {
    if (typeof v !== 'number' || isNaN(v)) throw 'DATA ERROR';
    if (!isFinite(v) || Math.abs(v) >= 1e100) { if (!this.flags[24]) throw 'OUT OF RANGE'; v = Math.sign(v) * 9.999999999e99; }
    if (v !== 0 && Math.abs(v) < 1e-99) v = 0;
    return r10(v);
  };
  P.unary = function (fn) {
    this.finishEntry();
    const v = this.result(fn(this.x));
    this.l = this.x; this.x = v; this.lift = true;
  };
  P.binary = function (fn) {
    this.finishEntry();
    const v = this.result(fn(this.y, this.x));
    this.l = this.x; this.drop(); this.x = v; this.lift = true;
  };
  P.toRad = function (a) { return this.angle === 'DEG' ? a * Math.PI / 180 : this.angle === 'GRAD' ? a * Math.PI / 200 : a; };
  P.fromRad = function (a) { return this.angle === 'DEG' ? a * 180 / Math.PI : this.angle === 'GRAD' ? a * 200 / Math.PI : a; };
  P.trig = function (f, v) {
    const a = this.toRad(v);
    // exact zeros for multiples of 90 degrees
    if (this.angle !== 'RAD') {
      const q = this.angle === 'DEG' ? v / 90 : v / 100;
      if (Number.isInteger(q)) {
        const m = ((q % 4) + 4) % 4;
        if (f === 'sin') return [0, 1, 0, -1][m];
        if (f === 'cos') return [1, 0, -1, 0][m];
        if (f === 'tan') { if (m % 2) throw 'OUT OF RANGE'; return 0; }
      }
    }
    return Math[f](a);
  };
  const need = (cond) => { if (!cond) throw 'DATA ERROR'; };
  const fact = (n) => { need(n >= 0 && Number.isInteger(n) && n <= 69); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  const hms = (h) => { const s = Math.sign(h); h = Math.abs(h); let d = Math.floor(h); let m = (h - d) * 60; let mi = Math.floor(m + 1e-9); let sec = (m - mi) * 60; return s * (d + mi / 100 + sec / 10000); };
  const hr = (x) => { const s = Math.sign(x); x = Math.abs(x); const d = Math.floor(x); const mm = Math.floor((x - d) * 100 + 1e-9); const ss = ((x - d) * 100 - mm) * 100; return s * (d + mm / 60 + ss / 3600); };

  // ---------- functions by name (XEQ "NAME") ----------
  P.named = function (name) {
    const self = this;
    const N = {
      '+': () => self.binary((y, x) => y + x), '-': () => self.binary((y, x) => y - x),
      '*': () => self.binary((y, x) => y * x), '/': () => self.binary((y, x) => { if (x === 0) throw 'DATA ERROR'; return y / x; }),
      'SQRT': () => self.unary(x => { need(x >= 0); return Math.sqrt(x); }), 'X^2': () => self.unary(x => x * x),
      '1/X': () => self.unary(x => { need(x !== 0); return 1 / x; }), 'Y^X': () => self.binary((y, x) => { if (y < 0 && !Number.isInteger(x)) throw 'DATA ERROR'; if (y === 0 && x <= 0) throw 'DATA ERROR'; return Math.pow(y, x); }),
      'LOG': () => self.unary(x => { need(x > 0); return Math.log10(x); }), '10^X': () => self.unary(x => Math.pow(10, x)),
      'LN': () => self.unary(x => { need(x > 0); return Math.log(x); }), 'E^X': () => self.unary(x => Math.exp(x)),
      'LN1+X': () => self.unary(x => { need(x > -1); return Math.log1p(x); }), 'E^X-1': () => self.unary(x => Math.expm1(x)),
      'SIN': () => self.unary(x => self.trig('sin', x)), 'COS': () => self.unary(x => self.trig('cos', x)), 'TAN': () => self.unary(x => self.trig('tan', x)),
      'ASIN': () => self.unary(x => { need(Math.abs(x) <= 1); return self.fromRad(Math.asin(x)); }),
      'ACOS': () => self.unary(x => { need(Math.abs(x) <= 1); return self.fromRad(Math.acos(x)); }),
      'ATAN': () => self.unary(x => self.fromRad(Math.atan(x))),
      'ABS': () => self.unary(Math.abs), 'INT': () => self.unary(Math.trunc), 'FRC': () => self.unary(x => r10(x - Math.trunc(x))),
      'FACT': () => self.unary(fact), 'SIGN': () => self.unary(x => x < 0 ? -1 : 1), 'CHS': () => self.unary(x => -x),
      'MOD': () => self.binary((y, x) => { if (x === 0) return y; const m = y - x * Math.floor(y / x); return m; }),
      '%': () => { self.finishEntry(); self.l = self.x; self.x = self.result(self.y * self.x / 100); self.lift = true; },
      '%CH': () => self.binary((y, x) => { need(y !== 0); return (x - y) * 100 / y; }),
      'D-R': () => self.unary(x => x * Math.PI / 180), 'R-D': () => self.unary(x => x * 180 / Math.PI),
      'HMS': () => self.unary(hms), 'HR': () => self.unary(hr),
      'HMS+': () => self.binary((y, x) => hms(hr(y) + hr(x))), 'HMS-': () => self.binary((y, x) => hms(hr(y) - hr(x))),
      'RND': () => self.unary(x => Number(self.format(x).replace(/[^0-9.\-E]/g, '').replace(/E\s*/, 'e')) || 0),
      'OCT': () => self.unary(x => { need(Number.isInteger(x) && Math.abs(x) <= 1073741823); return Number((x < 0 ? '-' : '') + Math.abs(x).toString(8)); }),
      'DEC': () => self.unary(x => { need(Number.isInteger(x) && !/[89]/.test(String(Math.abs(x)))); return (x < 0 ? -1 : 1) * parseInt(String(Math.abs(x)), 8); }),
      'PI': () => { self.finishEntry(); if (self.lift) self.push(0); self.x = 3.141592654; self.lift = true; },
      'X<>Y': () => { self.finishEntry(); const t = self.x; self.x = self.y; self.y = t; self.lift = true; },
      'RDN': () => { self.finishEntry(); const t = self.x; self.drop(); self.t = t; self.lift = true; },
      'R^': () => { self.finishEntry(); const t = self.t; self.t = self.z; self.z = self.y; self.y = self.x; self.x = t; self.lift = true; },
      'ENTER^': () => { self.finishEntry(); self.push(self.x); self.lift = false; },
      'CLX': () => { self.entry = null; self.x = 0; self.lift = false; },
      'CLST': () => { self.finishEntry(); self.x = self.y = self.z = self.t = 0; self.lift = true; },
      'LASTX': () => { self.finishEntry(); if (self.lift) self.push(0); self.x = self.l; self.lift = true; },
      'CLRG': () => { self.regs.fill(0); }, 'CLA': () => { self.alpha = ''; }, 'CLD': () => {},
      'DEG': () => { self.angle = 'DEG'; }, 'RAD': () => { self.angle = 'RAD'; }, 'GRAD': () => { self.angle = 'GRAD'; },
      'P-R': () => { self.finishEntry(); const r = self.x, a = self.toRad(self.y); self.l = r; self.x = self.result(r * Math.cos(a)); self.y = self.result(r * Math.sin(a)); self.lift = true; },
      'R-P': () => { self.finishEntry(); const x = self.x, y = self.y; self.l = x; self.x = self.result(Math.hypot(x, y)); self.y = self.result(self.fromRad(Math.atan2(y, x))); self.lift = true; },
      'Σ+': () => self.sigma(1), 'Σ-': () => self.sigma(-1),
      'CLΣ': () => { for (let i = 0; i < 6; i++) self.regs[self.sreg + i] = 0; },
      'MEAN': () => { self.finishEntry(); const R = self.regs, s = self.sreg, n = R[s + 5]; need(n !== 0); self.push(0); self.x = self.result(R[s] / n); self.y = self.result(R[s + 2] / n); self.lift = true; },
      'SDEV': () => {
        self.finishEntry(); const R = self.regs, s = self.sreg, n = R[s + 5]; need(n > 1);
        const vx = (R[s + 1] - R[s] * R[s] / n) / (n - 1), vy = (R[s + 3] - R[s + 2] * R[s + 2] / n) / (n - 1);
        need(vx >= 0 && vy >= 0); self.push(0); self.x = self.result(Math.sqrt(vx)); self.y = self.result(Math.sqrt(vy)); self.lift = true;
      },
      'BEEP': () => self.beep([[0.25, 1150], [0.25, 900], [0.25, 1150], [0.25, 700]]),
      'AVIEW': () => { self.msg = self.alpha.slice(-12) || ' '; },
      'ALENG': () => { self.finishEntry(); if (self.lift) self.push(0); self.x = self.alpha.length; self.lift = true; },
      'AON': () => { self.alphaMode = true; self.alphaEntry = false; }, 'AOFF': () => { self.alphaMode = false; },
      'TIME': () => { const d = new Date(); self.finishEntry(); if (self.lift) self.push(0); self.x = r10(d.getHours() + d.getMinutes() / 100 + d.getSeconds() / 10000 + Math.floor(d.getMilliseconds() / 10) / 1000000); self.lift = true; },
      'DATE': () => { const d = new Date(); self.finishEntry(); if (self.lift) self.push(0); self.x = r10((d.getMonth() + 1) + d.getDate() / 100 + d.getFullYear() / 1000000); self.lift = true; },
      'X=Y?': () => self.test(() => self.x === self.y), 'X≠Y?': () => self.test(() => self.x !== self.y), 'X<Y?': () => self.test(() => self.x < self.y),
      'X<=Y?': () => self.test(() => self.x <= self.y), 'X>Y?': () => self.test(() => self.x > self.y), 'X=0?': () => self.test(() => self.x === 0),
      'X≠0?': () => self.test(() => self.x !== 0), 'X<0?': () => self.test(() => self.x < 0), 'X<=0?': () => self.test(() => self.x <= 0), 'X>0?': () => self.test(() => self.x > 0),
      'OFF': () => { self.power = false; }
    };
    return N[name];
  };
  P.test = function (pred) { this.finishEntry(); const ok = typeof pred === 'function' ? pred() : pred; this.msg = ok ? 'YES' : 'NO'; this.lift = true; };
  P.sigma = function (sgn) {
    this.finishEntry();
    const R = this.regs, s = this.sreg, x = this.x, y = this.y;
    R[s] = r10(R[s] + sgn * x); R[s + 1] = r10(R[s + 1] + sgn * x * x); R[s + 2] = r10(R[s + 2] + sgn * y);
    R[s + 3] = r10(R[s + 3] + sgn * y * y); R[s + 4] = r10(R[s + 4] + sgn * x * y); R[s + 5] = R[s + 5] + sgn;
    this.l = x; this.x = R[s + 5]; this.lift = false;
  };
  P.beep = function (notes) {
    let t = 0;
    for (const [dur, f] of notes) { this.emit('note', { at: t, dur, f }); t += dur; }
  };

  // ---------- display formatting ----------
  // returns a string where '.' and ',' follow the digit they attach to
  P.format = function (v) {
    const mode = this.disp, n = this.digits;
    const radix = this.flags[28] ? '.' : ',', group = this.flags[28] ? ',' : '.';
    const groupOn = this.flags[29];
    const sign = v < 0 ? '-' : ' ';
    const a = Math.abs(v);
    const sci = (eng) => {
      let e = a === 0 ? 0 : Math.floor(Math.log10(a));
      let digs = Math.min(n, 7);
      let m = a / Math.pow(10, e);
      let mr = Number(m.toFixed(digs));
      if (mr >= 10) { e += 1; m = a / Math.pow(10, e); mr = Number(m.toFixed(digs)); }
      let shift = 0;
      if (eng) { shift = ((e % 3) + 3) % 3; e -= shift; }
      let mant = (mr * Math.pow(10, shift)).toFixed(Math.max(0, digs - shift));
      mant = mant.replace('.', radix);
      const es = (e < 0 ? '-' : ' ') + String(Math.abs(e)).padStart(2, '0');
      const cells = (sign + mant).replace(/[.,]/g, '').length;
      const pad = Math.max(1, 12 - cells - 3);
      return sign + mant + ' '.repeat(pad) + es;
    };
    if (mode === 'SCI') return sci(false);
    if (mode === 'ENG') return sci(true);
    // FIX
    if (a !== 0 && (a >= 1e10)) return sci(false);
    const e = a === 0 ? 0 : Math.floor(Math.log10(a));
    const intDigits = Math.max(e + 1, 1);
    const dec = Math.max(0, Math.min(n, 10 - intDigits));
    let s = a.toFixed(dec);
    if (a !== 0 && Number(s) === 0) return sci(false);
    if (s.replace('.', '').replace(/^0+/, '').length > 10 && Number(s) >= 1e10) return sci(false);
    let [ip, fp] = s.split('.');
    if (groupOn) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, group);
    return sign + ip + radix + (fp || '');
  };

  P.entryText = function () {
    const e = this.entry;
    let m = (e.neg ? '-' : ' ') + (e.mant || '');
    if (e.exp === null) return m + '_';
    const ex = (e.eneg ? '-' : ' ') + (e.exp + '__').slice(0, 2);
    const cells = m.replace(/[.,]/g, '').length;
    return m + ' '.repeat(Math.max(1, 12 - cells - 3)) + ex;
  };

  P.promptText = function () {
    const p = this.prompt;
    if (p.kind === 'xeq') return 'XEQ ' + (p.alpha !== undefined ? p.alpha + '_' : '__');
    let s = p.name + ' ' + (p.ind ? 'IND ' : '') + (p.dot ? '.' : '');
    if (p.dot) return s + '_';
    const want = p.digits;
    return s + (p.buf + '__').slice(0, want).replace(/_/g, '_');
  };

  P.screen = function () {
    if (!this.power) return null;
    if (this.msg !== null) return this.msg;
    if (this.prompt) return this.promptText();
    if (this.alphaMode) {
      const a = this.alpha;
      if (this.alphaEntry) return (a + '_').slice(-12);
      return a.slice(0, 12);
    }
    if (this.entry) return this.entryText();
    return this.format(this.x);
  };

  P.lcdSnapshot = function () {
    const txt = this.screen();
    const chars = [], punct = [];
    if (txt !== null) {
      for (const ch of txt) {
        if ((ch === '.' || ch === ',' || ch === ':') && chars.length && punct[punct.length - 1] === 0 && !this.alphaMode && !this.prompt) {
          punct[punct.length - 1] = ch === '.' ? 1 : ch === ',' ? 3 : 2; continue;
        }
        chars.push(this.code(ch)); punct.push(0);
      }
    }
    // right-pad (or trim) to 12 cells
    while (chars.length < 12) { chars.push(0x20); punct.push(0); }
    chars.length = 12; punct.length = 12;
    const f = this.flags;
    const ann = [0, this.user ? 1 : 0, this.angle === 'GRAD' ? 1 : 0, this.angle !== 'DEG' ? 1 : 0, this.shift ? 1 : 0,
      f[0] ? 1 : 0, f[1] ? 1 : 0, f[2] ? 1 : 0, f[3] ? 1 : 0, f[4] ? 1 : 0, 0, this.alphaMode ? 1 : 0];
    return { on: txt !== null, chars, punct, ann };
  };
  P.code = function (ch) {
    const T = this.CH.TXT;
    const special = { '_': 0x1f, 'Σ': 0x4e, '≠': 0x4d, '∠': 0x4f, 'μ': 0x4c, '^': 0x1e };
    if (special[ch] !== undefined) return special[ch];
    const u = ch >= 'a' && ch <= 'e' ? ch : ch.toUpperCase();
    let i = T.indexOf(u);
    if (i < 0 || i >= 0x40) { const j = T.slice(0, 0x40).indexOf(u); i = j >= 0 ? j : (u >= 'a' && u <= 'e' ? T.indexOf(u) : 0x20); }
    return i < 0 ? 0x20 : i;
  };

  // ---------- keyboard ----------
  P.key = function (code) {
    try { this.key_(code); }
    catch (e) {
      if (typeof e === 'string') { this.msg = e; this.prompt = null; this.shift = false; }
      else throw e;
    }
  };
  P.key_ = function (code) {
    if (code === CODES.ON) { this.power = !this.power; this.msg = null; this.shift = false; return; }
    if (!this.power) return;
    if (this.msg !== null) {
      // any key clears a message; backarrow only clears
      const wasErr = /ERROR|RANGE|NONEXISTENT|NEEDS ROM/.test(this.msg);
      this.msg = null;
      if (code === CODES.BACK) return;
      if (!wasErr && this.alphaMode && code !== CODES.ALPHA) {}
    }
    if (code === CODES.SHIFT) { this.shift = !this.shift; return; }
    const shift = this.shift; this.shift = false;
    if (code === CODES.USER) { this.user = !this.user; return; }
    if (code === CODES.PRGM) { this.needRom('Programs'); return; }
    if (this.prompt) return this.promptKey(code, shift);
    if (code === CODES.ALPHA) { this.finishEntry(); this.alphaMode = !this.alphaMode; this.alphaEntry = false; return; }
    if (this.alphaMode) return this.alphaKey(code, shift);
    if (shift) return this.shiftedKey(code);
    // digit entry
    if (DIGIT_OF[code] !== undefined || code === CODES.DOT || code === CODES.EEX) return this.digitKey(code);
    if (code === CODES.CHS) {
      if (this.entry) { if (this.entry.exp !== null) this.entry.eneg = !this.entry.eneg; else this.entry.neg = !this.entry.neg; return; }
      return this.named('CHS')();
    }
    if (code === CODES.BACK) {
      if (this.entry) {
        const e = this.entry;
        if (e.exp !== null) { if (e.exp.length) e.exp = e.exp.slice(0, -1); else e.exp = null; }
        else if (e.mant.length) e.mant = e.mant.slice(0, -1);
        else { this.entry = null; this.x = 0; this.lift = false; }
        if (this.entry && this.entry.mant === '' && this.entry.exp === null) { this.entry = null; this.x = 0; this.lift = false; }
        return;
      }
      return this.named('CLX')();
    }
    const map = {
      [CODES.SPLUS]: 'Σ+', [CODES.INV]: '1/X', [CODES.SQRT]: 'SQRT', [CODES.LOG]: 'LOG', [CODES.LN]: 'LN',
      [CODES.XY]: 'X<>Y', [CODES.RDN]: 'RDN', [CODES.SIN]: 'SIN', [CODES.COS]: 'COS', [CODES.TAN]: 'TAN',
      [CODES.ENTER]: 'ENTER^', [CODES.MINUS]: '-', [CODES.PLUS]: '+', [CODES.TIMES]: '*', [CODES.DIV]: '/'
    };
    if (map[code]) return this.named(map[code])();
    if (code === CODES.XEQ) { this.finishEntry(); this.prompt = { kind: 'xeq' }; return; }
    if (code === CODES.STO) { this.finishEntry(); this.prompt = { kind: 'reg', name: 'STO', digits: 2, buf: '', op: null }; return; }
    if (code === CODES.RCL) { this.finishEntry(); this.prompt = { kind: 'reg', name: 'RCL', digits: 2, buf: '' }; return; }
    if (code === CODES.SST || code === CODES.RS) { this.finishEntry(); return; }   // no program to step or run
  };
  P.shiftedKey = function (code) {
    const map = {
      [CODES.SPLUS]: 'Σ-', [CODES.INV]: 'Y^X', [CODES.SQRT]: 'X^2', [CODES.LOG]: '10^X', [CODES.LN]: 'E^X',
      [CODES.XY]: 'CLΣ', [CODES.RDN]: '%', [CODES.SIN]: 'ASIN', [CODES.COS]: 'ACOS', [CODES.TAN]: 'ATAN',
      [CODES.MINUS]: 'X=Y?', [CODES.PLUS]: 'X<=Y?', [CODES.TIMES]: 'X>Y?', [CODES.DIV]: 'X=0?',
      [CODES.D4]: 'BEEP', [CODES.D5]: 'P-R', [CODES.D6]: 'R-P', [CODES.D0]: 'PI', [CODES.DOT]: 'LASTX'
    };
    if (map[code]) return this.named(map[code])();
    if (code === CODES.BACK) { if (this.alphaMode) this.alpha = ''; return this.named('CLX')(); }
    const pr = { [CODES.D7]: 'SF', [CODES.D8]: 'CF', [CODES.D9]: 'FS?', [CODES.D1]: 'FIX', [CODES.D2]: 'SCI', [CODES.D3]: 'ENG' };
    if (pr[code]) { this.finishEntry(); const nm = pr[code]; this.prompt = { kind: 'reg', name: nm, digits: /FIX|SCI|ENG/.test(nm) ? 1 : 2, buf: '' }; return; }
    if (code === CODES.RS) { this.finishEntry(); this.prompt = { kind: 'reg', name: 'VIEW', digits: 2, buf: '' }; return; }
    if (code === CODES.XEQ) return this.needRom('ASN (key assignments)');
    if (code === CODES.STO || code === CODES.RCL || code === CODES.SST || code === CODES.CHS || code === CODES.EEX) return this.needRom('Programs');
    if (code === CODES.ENTER) return this.needRom('CATALOG');
  };
  P.needRom = function (what) {
    this.finishEntry();
    this.msg = 'NEEDS ROM';
    this.emit('needRom', what);
  };
  P.digitKey = function (code) {
    if (!this.entry) {
      if (this.lift) this.push(0);
      this.entry = { mant: '', exp: null, neg: false, eneg: false };
      this.lift = true;
    }
    const e = this.entry;
    if (code === CODES.EEX) { if (e.exp === null) { if (e.mant === '') e.mant = '1'; e.exp = ''; } return; }
    if (e.exp !== null) { if (DIGIT_OF[code] !== undefined) e.exp = (e.exp + DIGIT_OF[code]).slice(-2); return; }
    if (code === CODES.DOT) { if (!e.mant.includes('.')) e.mant += e.mant === '' ? '0.' : '.'; return; }
    if (e.mant.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').length >= 10) return;
    if (e.mant === '0') e.mant = '';
    e.mant += DIGIT_OF[code];
  };
  P.alphaKey = function (code, shift) {
    if (code === CODES.BACK) {
      if (shift) { this.alpha = ''; this.alphaEntry = false; return; }
      if (this.alphaEntry && this.alpha.length) this.alpha = this.alpha.slice(0, -1); else this.alpha = '';
      return;
    }
    if (code === CODES.XEQ && shift) { this.alphaEntry = true; return; }   // APPEND
    const ch = shift ? ALPHA_SHIFT[code] : ALPHA_KEY[code];
    if (ch === undefined) return;
    if (!this.alphaEntry) { this.alpha = ''; this.alphaEntry = true; }
    if (this.alpha.length < 24) this.alpha += ch;
  };
  P.promptKey = function (code, shift) {
    const p = this.prompt;
    if (code === CODES.BACK) {
      if (p.kind === 'xeq' && p.alpha !== undefined && p.alpha.length) { p.alpha = p.alpha.slice(0, -1); return; }
      if (p.buf) { p.buf = p.buf.slice(0, -1); return; }
      if (p.dot) { p.dot = false; return; }
      this.prompt = null; return;
    }
    if (p.kind === 'xeq') {
      if (code === CODES.ALPHA) {
        if (p.alpha === undefined) { p.alpha = ''; return; }
        const name = p.alpha.toUpperCase().replace(/^ENTER$/, 'ENTER^');
        this.prompt = null;
        const fn = this.named(name);
        if (!fn) { if (['PSE', 'STOP', 'RTN', 'END', 'PROMPT', 'SIZE', 'CLP', 'GTO', 'LBL'].includes(name)) throw 'NEEDS ROM'; throw 'NONEXISTENT'; }
        fn(); return;
      }
      if (p.alpha !== undefined) {
        const ch = shift ? ALPHA_SHIFT[code] : ALPHA_KEY[code];
        if (ch !== undefined && p.alpha.length < 7) p.alpha += ch;
        return;
      }
      return;   // numeric labels need programs
    }
    // register / digit prompts
    if (p.name === 'STO' && !p.buf && !p.dot && !p.op) {
      const ops = { [CODES.PLUS]: 'ST+', [CODES.MINUS]: 'ST-', [CODES.TIMES]: 'ST*', [CODES.DIV]: 'ST/' };
      if (ops[code]) { p.op = ops[code]; p.name = ops[code]; return; }
    }
    if (code === CODES.SHIFT || shift) { if (!p.buf && !p.dot && !/FIX|SCI|ENG/.test(p.name)) p.ind = !p.ind; if (code === CODES.SHIFT) return; }
    if (code === CODES.DOT && !p.buf && /STO|RCL|ST|VIEW/.test(p.name)) { p.dot = true; return; }
    if (p.dot) { const L = STACK_LETTER[code]; if (L) { this.prompt = null; return this.doPrompt(p, L); } return; }
    if (!p.buf && TOPROW[code] && p.digits === 2) { this.prompt = null; return this.doPrompt(p, TOPROW[code]); }
    if (DIGIT_OF[code] !== undefined) {
      p.buf += DIGIT_OF[code];
      if (p.buf.length >= p.digits) { this.prompt = null; return this.doPrompt(p, parseInt(p.buf, 10)); }
    }
  };
  P.regIndex = function (arg, ind) {
    let r = arg;
    if (typeof arg === 'string') return arg;
    if (ind) { const v = this.regs[arg]; need(v !== undefined); r = Math.trunc(Math.abs(v)); }
    if (r < 0 || r > 99) throw 'NONEXISTENT';
    return r;
  };
  P.getReg = function (r) { return typeof r === 'string' ? { X: this.x, Y: this.y, Z: this.z, T: this.t, L: this.l }[r] : this.regs[r]; };
  P.setReg = function (r, v) { if (typeof r === 'string') { const k = r.toLowerCase(); this[k] = v; } else this.regs[r] = v; };
  P.doPrompt = function (p, arg) {
    const nm = p.name;
    if (/^(FIX|SCI|ENG)$/.test(nm)) { this.disp = nm; this.digits = arg; return; }
    if (nm === 'SF' || nm === 'CF') { const f = this.regIndex(arg, p.ind); if (f > 55) throw 'NONEXISTENT'; this.flags[f] = nm === 'SF'; return; }
    if (nm === 'FS?') { const f = this.regIndex(arg, p.ind); return this.test(!!this.flags[f]); }
    const r = this.regIndex(arg, p.ind);
    if (nm === 'RCL') { if (this.lift) this.push(0); this.x = this.getReg(r); this.lift = true; return; }
    if (nm === 'VIEW') { this.msg = this.format(this.getReg(r)); return; }
    if (nm === 'STO') { this.setReg(r, this.x); this.lift = true; return; }
    const cur = this.getReg(r), x = this.x;
    let v;
    if (nm === 'ST+') v = cur + x; else if (nm === 'ST-') v = cur - x; else if (nm === 'ST*') v = cur * x;
    else { if (x === 0) throw 'DATA ERROR'; v = cur / x; }
    this.setReg(r, this.result(v)); this.lift = true;
  };

  // ---------- state ----------
  // snapshot without disturbing number entry in progress
  P.saveState = function () {
    return {
      kind: 'basic', x: this.entry ? r10(this.entryValue()) : this.x, y: this.y, z: this.z, t: this.t, l: this.l, regs: this.regs.slice(), flags: this.flags.slice(),
      disp: this.disp, digits: this.digits, angle: this.angle, alpha: this.alpha, user: this.user, sreg: this.sreg, lift: this.lift
    };
  };
  P.loadState = function (s) {
    if (!s || s.kind !== 'basic') return false;
    for (const k of ['x', 'y', 'z', 't', 'l', 'disp', 'digits', 'angle', 'alpha', 'user', 'sreg', 'lift']) if (k in s) this[k] = s[k];
    if (s.regs) this.regs = s.regs.slice(0, 100).concat(new Array(Math.max(0, 100 - s.regs.length)).fill(0));
    if (s.flags) this.flags = s.flags.slice();
    return true;
  };
  P.stackRegs = function () {
    const f = (v) => { if (v === 0) return '0'; const a = Math.abs(v); let s = (a >= 1e10 || a < 1e-4) ? v.toExponential(9).replace(/\.?0+e/, 'E').replace('E+', 'E') : String(r10(v)); return s; };
    return { T: f(this.t), Z: f(this.z), Y: f(this.y), X: f(this.entry ? this.entryValue() : this.x), L: f(this.l), alpha: this.alpha };
  };

  Basic41.CODES = CODES;
  if (typeof module !== 'undefined' && module.exports) module.exports = Basic41;
  else root.Basic41 = Basic41;
})(typeof self !== 'undefined' ? self : this);
