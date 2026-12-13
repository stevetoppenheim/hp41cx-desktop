/*
 * HP-41 (Nut CPU) emulator core.
 * Runs genuine HP-41C/CV/CX ROM images supplied by the user.
 * CPU, LCD driver and Phineas timer behaviour follow the public Nut
 * documentation and Eric Smith's Nonpareil simulator (GPL-3.0), from which
 * this JavaScript port is derived.  This file is therefore GPL-3.0.
 */
(function (root) {
  'use strict';

  const WSIZE = 14, EXPSIZE = 3;
  const PAGE = 4096, MAXBANK = 4;
  const PF_LCD = 0xfd, PF_HALFNUT = 0x10, PF_TIMER = 0xfb;
  const EF_TIMER = 12, EF_SR = 13;
  const CYCLES_PER_SEC = 6700;           // real HP-41 instruction rate
  const KB_IDLE = 0, KB_PRESSED = 1, KB_RELEASED = 2, KB_WAIT_CHK = 3, KB_WAIT_CYC = 4;
  const S_NORMAL = 0, S_LONG = 1, S_CXISA = 2, S_LDI = 3, S_SELPF = 4;

  const tmap = [3, 4, 5, 10, 8, 6, 11, -1, 2, 9, 7, 13, 1, 12, 0, -1];

  // ---------- ROM image parsing ----------
  function unpackBin(bin, off) {
    const w = new Uint16Array(PAGE);
    let p = 0;
    for (let i = 0; i < 5120; i += 5) {
      const b0 = bin[off + i], b1 = bin[off + i + 1], b2 = bin[off + i + 2], b3 = bin[off + i + 3], b4 = bin[off + i + 4];
      w[p++] = ((b1 & 0x03) << 8) | b0;
      w[p++] = ((b2 & 0x0f) << 6) | ((b1 & 0xfc) >> 2);
      w[p++] = ((b3 & 0x3f) << 4) | ((b2 & 0xf0) >> 4);
      w[p++] = (b4 << 2) | ((b3 & 0xc0) >> 6);
    }
    return w;
  }

  function cstr(bytes, off, len) {
    let s = '';
    for (let i = 0; i < len && bytes[off + i]; i++) s += String.fromCharCode(bytes[off + i]);
    return s;
  }

  // Returns {kind, title, header, pages:[{name,id,page,bank,bankGroup,ram,words}]}
  function parseImage(name, bytes) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const lower = (name || '').toLowerCase();
    const fmt = cstr(bytes, 0, 5);
    if (fmt === 'MOD1' || fmt === 'MOD2') {
      const HDR = 729, PG = 5188;
      if (bytes.length < HDR || (bytes.length - HDR) % PG !== 0) throw new Error(name + ': not a valid MOD file');
      const h = 5 + 50 + 10 + 20 + 50 + 100 + 200 + 255;
      const header = {
        title: cstr(bytes, 5, 50), category: bytes[h], hardware: bytes[h + 1],
        memModules: bytes[h + 2], xmemModules: bytes[h + 3], numPages: bytes[h + 6]
      };
      const n = (bytes.length - HDR) / PG;
      const pages = [];
      for (let i = 0; i < n; i++) {
        const o = HDR + i * PG;
        pages.push({
          name: cstr(bytes, o, 20), id: cstr(bytes, o + 20, 9), page: bytes[o + 29],
          pageGroup: bytes[o + 30], bank: bytes[o + 31] || 1, bankGroup: bytes[o + 32],
          ram: bytes[o + 33], words: unpackBin(bytes, o + 36)
        });
      }
      return { kind: 'mod', title: header.title || name, header, pages };
    }
    let words;
    if (bytes.length === 8192) {           // .ROM: big-endian 16-bit words
      words = new Uint16Array(PAGE);
      for (let i = 0; i < PAGE; i++) words[i] = ((bytes[2 * i] << 8) | bytes[2 * i + 1]) & 0x3ff;
    } else if (bytes.length === 5120) {    // .BIN: packed
      words = unpackBin(bytes, 0);
    } else throw new Error(name + ': unrecognised file (expected .MOD, .ROM or .BIN)');
    // guess placement from the file name
    const base = lower.replace(/\.[a-z0-9]+$/, '');
    let page = 0x1f, bank = 1, bankGroup = 0;
    if (/nut-?0|^nut0/.test(base)) page = 0;
    else if (/nut-?1/.test(base)) page = 1;
    else if (/nut-?2/.test(base)) page = 2;
    else if (/cxfuns?-?0|xfuns?-?3|xfuns3|ext.*fun.*3/.test(base)) { page = 3; bankGroup = 0; }
    else if (/cxfuns?-?1|xfuns?-?5/.test(base)) { page = 5; bank = 2; bankGroup = 1; }
    else if (/time|cxtime|timer/.test(base)) { page = 5; bank = 1; bankGroup = 1; }
    return {
      kind: 'rom', title: name,
      // bare OS images carry no header: assume a fully expanded CV/CX
      header: { hardware: page === 5 ? 3 : 0, memModules: page < 8 ? 4 : 0, xmemModules: (page === 3 || page === 5) ? 1 : 0, category: page < 8 ? 1 : 0 },
      pages: [{ name: base, id: '', page, bank, bankGroup, ram: 0, words }]
    };
  }

  // ---------- Emulator ----------
  function HP41() {
    this.rom = [];            // rom[bank][page] -> Uint16Array | null
    for (let b = 0; b < MAXBANK; b++) this.rom.push(new Array(16).fill(null));
    this.bankGroup = new Int8Array(16);
    this.activeBank = new Uint8Array(16);
    this.ramExists = new Uint8Array(1024);
    this.ram = new Uint8Array(1024 * WSIZE);
    this.hasTimer = false;
    this.modules = [];
    this.cycle = 0;
    this.listeners = {};
    this.initCpu();
    this.initLcd();
    this.initTimer();
    this.buildOps();
  }

  const P = HP41.prototype;

  P.on = function (ev, fn) { this.listeners[ev] = fn; };
  P.emit = function (ev, a) { const f = this.listeners[ev]; if (f) f(a); };

  P.initCpu = function () {
    this.a = new Uint8Array(WSIZE); this.b = new Uint8Array(WSIZE); this.c = new Uint8Array(WSIZE);
    this.m = new Uint8Array(WSIZE); this.n = new Uint8Array(WSIZE);
    this.g = new Uint8Array(2);
    this.p = 0; this.q = 0; this.qSel = false;
    this.fo = 0; this.decimal = false;
    this.carry = 1; this.prevCarry = 0;
    this.s = new Uint8Array(WSIZE);
    this.pc = 0; this.prevPc = 0;
    this.stack = [0, 0, 0, 0];
    this.cxisaAddr = 0; this.state = S_NORMAL; this.firstWord = 0;
    this.keyDown = false; this.kbState = KB_IDLE; this.kbDebounce = 0; this.keyBuf = 0;
    this.awake = true;
    this.ramAddr = 0; this.pfAddr = 0;
    this.extFlag = new Uint8Array(WSIZE);
    this.selpf = 0;
    this.benderLast = 0; this.benderPulse = 0; this.toneOn = false;
    this.activeBank.fill(0);
  };

  P.initLcd = function () {
    this.lcdA = new Uint8Array(12); this.lcdB = new Uint8Array(12); this.lcdC = new Uint8Array(12);
    this.ann = 0; this.lcdEnable = false;
  };

  P.initTimer = function () {
    this.tm = {
      sel: 0, hold: false, status: new Uint8Array(4),
      clock: [new Uint8Array(WSIZE), new Uint8Array(WSIZE)],
      alarm: [new Uint8Array(WSIZE), new Uint8Array(WSIZE)],
      scratch: [new Uint8Array(WSIZE), new Uint8Array(WSIZE)],
      it: new Uint8Array(5), itTc: new Uint8Array(5), af: new Uint8Array(4),
      selected: false
    };
    this.tmSetBit(5, true); // power-up status
  };

  // ----- ROM / RAM configuration -----
  P.clearRoms = function () {
    for (let b = 0; b < MAXBANK; b++) this.rom[b].fill(null);
    this.bankGroup.fill(0); this.activeBank.fill(0);
    this.modules = []; this.hasTimer = false; this.ramExists.fill(0);
    this.mem = 0; this.xmem = 0;
  };

  // load a parsed image. port: 1..4 for plug-in modules (auto if omitted)
  P.loadImage = function (img, extraXmem) {
    const groupBase = (this.modules.length + 1) * 8;
    const placed = [];
    const isOs = img.pages.some(p => p.page <= 7);
    let port = -1;
    if (!isOs) {
      // first port whose two pages are free in bank 0
      for (let pt = 1; pt <= 4; pt++) {
        const lo = 8 + 2 * (pt - 1);
        if (!this.rom[0][lo] && !this.rom[0][lo + 1]) { port = pt; break; }
      }
      if (port < 0) throw new Error('All four ports are full');
    }
    for (const pg of img.pages) {
      const bank = Math.min(Math.max(pg.bank, 1), MAXBANK) - 1;
      let page;
      if (pg.page <= 0x0f) page = pg.page;
      else if (pg.page === 0x1f) { page = 8 + 2 * (port - 1); if (this.rom[bank][page]) page++; }
      else if (pg.page === 0x4f || pg.page === 0x2f) page = 8 + 2 * (port - 1);
      else if (pg.page === 0x5f || pg.page === 0x3f) page = 9 + 2 * (port - 1);
      else if (pg.page === 0x6f) { page = 8 + 2 * (port - 1) + placed.length; }
      else throw new Error('Unsupported page position in ' + img.title);
      if (page > 15) throw new Error('No room for ' + img.title);
      if (this.rom[bank][page]) throw new Error(img.title + ': page ' + page.toString(16).toUpperCase() + ' already in use');
      this.rom[bank][page] = pg.words;
      if (pg.bankGroup) this.bankGroup[page] = groupBase + pg.bankGroup;
      placed.push(page);
    }
    const h = img.header || {};
    if (h.hardware === 3) this.hasTimer = true;
    if (isOs) { this.mem = Math.max(this.mem || 0, h.memModules || 0); this.xmem = Math.max(this.xmem || 0, h.xmemModules || 0); }
    else if (h.xmemModules) this.xmem = Math.max(this.xmem || 0, h.xmemModules);
    this.modules.push({ title: img.title, pages: placed, port });
    this.configRam(extraXmem);
    return placed;
  };

  P.configRam = function (extraXmem) {
    const set = (a, n) => { for (let i = 0; i < n; i++) this.ramExists[a + i] = 1; };
    this.ramExists.fill(0);
    set(0x000, 0x10);                 // status registers
    set(0x0c0, 0x40);                 // base 64 registers
    for (let i = 0; i < Math.min(this.mem || 0, 4); i++) set(0x100 + 0x40 * i, 0x40);
    let xm = this.xmem || 0;
    if (extraXmem && xm >= 1) xm = 3;
    if (xm >= 1) set(0x040, 0x80);
    if (xm >= 2) set(0x201, 0xef);
    if (xm >= 3) set(0x301, 0xef);
    if (this.hasTimer) this.tmPresent = true;
  };

  P.hasOs = function () { return !!(this.rom[0][0] && this.rom[0][1] && this.rom[0][2]); };

  P.fetch = function (addr) {
    const page = addr >> 12;
    const pg = this.rom[this.activeBank[page]][page];
    return pg ? pg[addr & 0xfff] : 0;
  };

  P.selectBank = function (addr, bank) {
    const page = addr >> 12;
    const grp = this.bankGroup[page];
    if (grp) {
      for (let pg = 0; pg < 16; pg++)
        if (this.bankGroup[pg] === grp && this.rom[bank][pg]) this.activeBank[pg] = bank;
    } else if (this.rom[bank][page]) this.activeBank[page] = bank;
  };

  // ----- digit arithmetic -----
  P.field = function (f) {
    const pt = this.qSel ? this.q : this.p;
    switch (f) {
      case 0: return [pt, pt];
      case 1: return [0, EXPSIZE - 1];
      case 2: return [0, pt];
      case 3: return [0, WSIZE - 1];
      case 4: return [this.p, this.p > this.q ? WSIZE - 1 : this.q];
      case 5: return [EXPSIZE - 1, EXPSIZE - 1];
      case 6: return [EXPSIZE, WSIZE - 2];
      default: return [WSIZE - 1, WSIZE - 1];
    }
  };

  P.dadd = function (sub, x, y) {
    const base10 = this.decimal;
    let cy = this.carry ? 1 : 0;
    cy ^= sub;
    if (sub) y ^= 0xf;
    let s = x + y + cy;
    cy = s > 0xf ? 1 : 0;
    if (base10) {
      if (sub) { if (!cy) s += 10; }
      else { if (s > 9) cy = 1; if (cy) s += 6; }
    }
    cy ^= sub;
    this.carry = cy;
    return s & 0xf;
  };

  P.add = function (d, s1, s2, f, l) {
    for (let i = f; i <= l; i++) d[i] = this.dadd(0, s1[i], s2 ? s2[i] : 0);
  };
  P.sub = function (d, s1, s2, f, l) {
    for (let i = f; i <= l; i++) {
      const r = this.dadd(1, s1 ? s1[i] : 0, s2 ? s2[i] : 0);
      if (d) d[i] = r;
    }
  };
  P.neq = function (s1, s2, f, l) {
    let c = 0;
    for (let i = f; i <= l; i++) if (s1[i] !== (s2 ? s2[i] : 0)) c = 1;
    this.carry = c;
  };

  P.arith = function (op) {
    const o = op >> 5, fl = this.field((op >> 2) & 7), f = fl[0], l = fl[1];
    const A = this.a, B = this.b, C = this.c;
    let i, t;
    switch (o) {
      case 0x00: for (i = f; i <= l; i++) A[i] = 0; break;
      case 0x01: for (i = f; i <= l; i++) B[i] = 0; break;
      case 0x02: for (i = f; i <= l; i++) C[i] = 0; break;
      case 0x03: for (i = f; i <= l; i++) { t = A[i]; A[i] = B[i]; B[i] = t; } break;
      case 0x04: for (i = f; i <= l; i++) B[i] = A[i]; break;
      case 0x05: for (i = f; i <= l; i++) { t = A[i]; A[i] = C[i]; C[i] = t; } break;
      case 0x06: for (i = f; i <= l; i++) C[i] = B[i]; break;
      case 0x07: for (i = f; i <= l; i++) { t = B[i]; B[i] = C[i]; C[i] = t; } break;
      case 0x08: for (i = f; i <= l; i++) A[i] = C[i]; break;
      case 0x09: this.add(A, A, B, f, l); break;
      case 0x0a: this.add(A, A, C, f, l); break;
      case 0x0b: this.carry = 1; this.add(A, A, null, f, l); break;
      case 0x0c: this.sub(A, A, B, f, l); break;
      case 0x0d: this.carry = 1; this.sub(A, A, null, f, l); break;
      case 0x0e: this.sub(A, A, C, f, l); break;
      case 0x0f: this.add(C, C, C, f, l); break;
      case 0x10: this.add(C, A, C, f, l); break;
      case 0x11: this.carry = 1; this.add(C, C, null, f, l); break;
      case 0x12: this.sub(C, A, C, f, l); break;
      case 0x13: this.carry = 1; this.sub(C, C, null, f, l); break;
      case 0x14: this.sub(C, null, C, f, l); break;
      case 0x15: this.carry = 1; this.sub(C, null, C, f, l); break;
      case 0x16: this.neq(B, null, f, l); break;
      case 0x17: this.neq(C, null, f, l); break;
      case 0x18: this.sub(null, A, C, f, l); break;
      case 0x19: this.sub(null, A, B, f, l); break;
      case 0x1a: this.neq(A, null, f, l); break;
      case 0x1b: this.neq(A, C, f, l); break;
      case 0x1c: for (i = f; i <= l; i++) A[i] = i === l ? 0 : A[i + 1]; break;
      case 0x1d: for (i = f; i <= l; i++) B[i] = i === l ? 0 : B[i + 1]; break;
      case 0x1e: for (i = f; i <= l; i++) C[i] = i === l ? 0 : C[i + 1]; break;
      case 0x1f: for (i = l; i >= f; i--) A[i] = i === f ? 0 : A[i - 1]; break;
    }
  };

  P.pop = function () { const s = this.stack, r = s[0]; s[0] = s[1]; s[1] = s[2]; s[2] = s[3]; s[3] = 0; return r; };
  P.push = function (v) { const s = this.stack; s[3] = s[2]; s[2] = s[1]; s[1] = s[0]; s[0] = v & 0xffff; };
  P.cAddr = function () { const c = this.c; return (c[6] << 12) | (c[5] << 8) | (c[4] << 4) | c[3]; };

  P.getS = function (first, count) { let r = 0; for (let i = 0; i < count; i++) if (this.s[first + i]) r |= 1 << i; return r; };
  P.setS = function (first, count, v) { for (let i = 0; i < count; i++) this.s[first + i] = (v >> i) & 1; };

  P.setFo = function (v) {
    if (this.fo === v) return;
    if (this.benderLast) {
      const w = this.cycle - this.benderLast;
      if (w !== this.benderPulse) {
        this.benderPulse = w;
        if (w <= 20) { this.toneOn = true; this.emit('tone', 375200 / (112 * w)); }
      }
    }
    this.benderLast = this.cycle;
    this.fo = v;
  };

  // ----- RAM & peripherals -----
  P.ramRead = function (addr) { const o = addr * WSIZE; for (let i = 0; i < WSIZE; i++) this.c[i] = this.ram[o + i]; };
  P.ramWrite = function (addr) { const o = addr * WSIZE; for (let i = 0; i < WSIZE; i++) this.ram[o + i] = this.c[i]; };

  P.pfRead = function (n) {
    if (this.pfAddr === PF_LCD) { this.lcdRead(n); return true; }
    if (this.pfAddr === PF_HALFNUT) return true;
    if (this.pfAddr === PF_TIMER && this.tmPresent) return this.tmRead(n);
    return false;
  };
  P.pfWriteN = function (n) {
    if (this.pfAddr === PF_LCD) { this.lcdWrite(n); return true; }
    if (this.pfAddr === PF_HALFNUT) return true;
    if (this.pfAddr === PF_TIMER && this.tmPresent) return this.tmWrite(n);
    return false;
  };
  P.pfWrite = function () {
    if (this.pfAddr === PF_LCD) { const c = this.c; this.ann = (c[2] << 8) | (c[1] << 4) | c[0]; this.lcdDirty = true; return true; }
    if (this.pfAddr === PF_HALFNUT) return true;
    return false;
  };

  P.readRegN = function (op) {
    this.c.fill(0);
    if ((op >> 6) !== 0) this.ramAddr = (this.ramAddr & ~0x0f) | (op >> 6);
    const isPf = this.pfRead(op >> 6);
    if (this.ramExists[this.ramAddr]) this.ramRead(this.ramAddr);
    else if (!isPf) { /* stray read */ }
  };
  P.writeRegN = function (op) {
    this.ramAddr = (this.ramAddr & ~0x0f) | (op >> 6);
    this.pfWriteN(op >> 6);
    if (this.ramExists[this.ramAddr]) { this.ramWrite(this.ramAddr); this.ramDirty = true; }
  };
  P.cToData = function () {
    this.pfWrite();
    if (this.ramExists[this.ramAddr]) { this.ramWrite(this.ramAddr); this.ramDirty = true; }
  };

  // ----- LCD (coconut driver pair) -----
  function rot(r, left) {
    let t;
    if (left) { t = r[11]; for (let i = 11; i > 0; i--) r[i] = r[i - 1]; r[0] = t; }
    else { t = r[0]; for (let i = 0; i < 11; i++) r[i] = r[i + 1]; r[11] = t; }
  }
  P.lcdRd = function (regs, chars, dir) {
    let j = 0; const L = dir === 11, C = this.c;
    for (let i = 0; i < chars; i++) {
      if (regs & 1) { C[j++] = this.lcdA[dir]; rot(this.lcdA, L); }
      if (regs & 2) { C[j++] = this.lcdB[dir]; rot(this.lcdB, L); }
      if (regs & 4) { C[j++] = this.lcdC[dir]; rot(this.lcdC, L); }
    }
  };
  P.lcdWr = function (regs, chars, dir) {
    let j = 0; const L = dir !== 11, C = this.c; // rotate toward LEFT - dir
    for (let i = 0; i < chars; i++) {
      if (regs & 1) { rot(this.lcdA, L); this.lcdA[dir] = C[j++]; }
      if (regs & 2) { rot(this.lcdB, L); this.lcdB[dir] = C[j++]; }
      if (regs & 4) { rot(this.lcdC, L); this.lcdC[dir] = C[j++] & 1; }
    }
    this.lcdDirty = true;
  };
  P.lcdRead = function (n) {
    const LT = 11, RT = 0;
    switch (n) {
      case 0x0: this.lcdRd(1, 12, LT); break;
      case 0x1: this.lcdRd(2, 12, LT); break;
      case 0x2: this.lcdRd(4, 12, LT); break;
      case 0x3: this.lcdRd(3, 6, LT); break;
      case 0x4: this.lcdRd(7, 4, LT); break;
      case 0x5: { const c = this.c; c[2] = this.ann >> 8; c[1] = (this.ann >> 4) & 0xf; c[0] = this.ann & 0xf; } break;
      case 0x6: this.lcdRd(4, 1, LT); break;
      case 0x7: this.lcdRd(1, 1, RT); break;
      case 0x8: this.lcdRd(2, 1, RT); break;
      case 0x9: this.lcdRd(4, 1, RT); break;
      case 0xa: this.lcdRd(1, 1, LT); break;
      case 0xb: this.lcdRd(2, 1, LT); break;
      case 0xc: this.lcdRd(3, 1, RT); break;
      case 0xd: this.lcdRd(3, 1, LT); break;
      case 0xe: this.lcdRd(7, 1, RT); break;
      case 0xf: this.lcdRd(7, 1, LT); break;
    }
  };
  P.lcdWrite = function (n) {
    const LT = 11, RT = 0;
    switch (n) {
      case 0x0: this.lcdWr(1, 12, LT); break;
      case 0x1: this.lcdWr(2, 12, LT); break;
      case 0x2: this.lcdWr(4, 12, LT); break;
      case 0x3: this.lcdWr(3, 6, LT); break;
      case 0x4: this.lcdWr(7, 4, LT); break;
      case 0x5: this.lcdWr(3, 6, RT); break;
      case 0x6: this.lcdWr(7, 4, RT); break;
      case 0x7: this.lcdWr(1, 1, LT); break;
      case 0x8: this.lcdWr(2, 1, LT); break;
      case 0x9: this.lcdWr(4, 1, LT); break;
      case 0xa: this.lcdWr(1, 1, RT); break;
      case 0xb: this.lcdWr(2, 1, RT); break;
      case 0xc: this.lcdWr(4, 1, RT); break;
      case 0xd: this.lcdWr(3, 1, RT); break;
      case 0xe: this.lcdWr(7, 1, LT); break;
      case 0xf: this.lcdWr(7, 1, RT); break;
    }
  };

  // Snapshot of what the LCD shows: 12 cells left->right
  P.lcdSnapshot = function () {
    const chars = [], punct = [], ann = [];
    for (let i = 11; i >= 0; i--) {
      const b = this.lcdB[i];
      chars.push((this.lcdC[i] << 6) | ((b & 3) << 4) | this.lcdA[i]);
      punct.push(b >> 2);
      ann.push((this.ann >> i) & 1);
    }
    return { on: this.lcdEnable, chars, punct, ann };
  };

  // ----- Phineas timer chip -----
  P.tmGetBit = function (bit) { return (this.tm.status[bit >> 2] >> (bit & 3)) & 1; };
  P.tmSetBit = function (bit, v) {
    const s = this.tm.status, d = bit >> 2, m = 1 << (bit & 3);
    if (v) s[d] |= m; else s[d] &= ~m;
  };
  P.tmFlags = function () {
    if (!this.tmPresent) { this.extFlag[EF_SR] = 0; this.extFlag[EF_TIMER] = 0; return; }
    const f = !this.tmGetBit(5) && (this.tmGetBit(0) || this.tmGetBit(1) || this.tmGetBit(2) || this.tmGetBit(3) || this.tmGetBit(4));
    this.extFlag[EF_SR] = f ? 1 : 0;
    this.extFlag[EF_TIMER] = f && this.tm.selected ? 1 : 0;
    if (f && !this.awake) this.wake();
  };
  P.tmRead = function (n) {
    const t = this.tm, c = this.c;
    if (!t.selected) return false;
    c.fill(0);
    switch (n) {
      case 0: c.set(t.clock[t.sel]); break;
      case 1: c.set(t.clock[t.sel]); t.hold = true; break;
      case 2: c.set(t.alarm[t.sel]); break;
      case 3: if (t.sel) { for (let i = 0; i < 4; i++) c[1 + i] = t.af[i]; } else { for (let i = 0; i < 4; i++) c[i] = t.status[i]; } break;
      case 4: c.set(t.scratch[t.sel]); break;
      case 5: for (let i = 0; i < 5; i++) c[i] = t.it[i]; break;
    }
    return true;
  };
  P.tmWrite = function (n) {
    const t = this.tm, c = this.c;
    if (!t.selected) return false;
    switch (n) {
      case 0: t.clock[t.sel].set(c); break;
      case 1: t.clock[t.sel].set(c); t.hold = false; break;
      case 2: t.alarm[t.sel].set(c); break;
      case 3:
        if (t.sel) { for (let i = 0; i < 4; i++) t.af[i] = c[1 + i]; t.af[3] &= 1; }
        else {
          if (!(c[0] & 1)) this.tmSetBit(0, false);
          if (!(c[0] & 2)) this.tmSetBit(1, false);
          if (!(c[0] & 4)) this.tmSetBit(2, false);
          if (!(c[0] & 8)) this.tmSetBit(3, false);
          if (!(c[1] & 1)) this.tmSetBit(4, false);
          if (!(c[1] & 2)) this.tmSetBit(5, false);
          this.tmFlags();
        }
        break;
      case 4: t.scratch[t.sel].set(c); break;
      case 5: for (let i = 0; i < 5; i++) { t.itTc[i] = c[i]; t.it[i] = 0; } this.tmSetBit(10, true); break;
      case 7: this.tmSetBit(10, false); break;
      case 8: this.tmSetBit(11 + t.sel, false); break;
      case 9: this.tmSetBit(11 + t.sel, true); break;
      case 0xa: this.tmSetBit(8 + t.sel, false); break;
      case 0xb: this.tmSetBit(8 + t.sel, true); break;
      case 0xc: this.tmSetBit(6 + t.sel, false); break;
      case 0xd: this.tmSetBit(6 + t.sel, true); break;
      case 0xe: t.sel = 1; break;
      case 0xf: t.sel = 0; break;
    }
    return true;
  };
  function bcdToNum(r, n) { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 10 + r[i]; return v; }
  function numToBcd(v, r, n) { for (let i = 0; i < n; i++) { r[i] = v % 10; v = Math.floor(v / 10); } }
  const CLOCK_WRAP = 1e14;
  P.tmIncClock = function (sel, ticks) {
    const t = this.tm;
    if (!this.tmGetBit(6 + sel)) return;
    const old = bcdToNum(t.clock[sel], WSIZE);
    let nv = old + ticks; const of = nv >= CLOCK_WRAP;
    if (of) { nv -= CLOCK_WRAP; this.tmSetBit(1 + 2 * sel, true); }
    numToBcd(nv, t.clock[sel], WSIZE);
    if (!this.tmGetBit(8 + sel)) return;
    const al = bcdToNum(t.alarm[sel], WSIZE);
    const hit = of ? (al > old || al <= nv) : (al > old && al <= nv);
    if (hit) this.tmSetBit(2 * sel, true);
  };
  P.tmIncIt = function (ticks) {
    const t = this.tm;
    if (!this.tmGetBit(10)) return;
    let v = bcdToNum(t.it, 5) + ticks;
    const tc = bcdToNum(t.itTc, 5);
    if (v >= tc) { v = 0; this.tmSetBit(4, true); }
    numToBcd(v, t.it, 5);
  };
  // advance the timer by real elapsed hundredths of a second
  P.timerTick = function (ticks) {
    if (!this.tmPresent || ticks <= 0) return;
    this.tmIncClock(0, ticks); this.tmIncClock(1, ticks); this.tmIncIt(ticks);
    this.tmFlags();
  };
  // Set clock A to the host's local time (hundredths of a second since 1900-01-01)
  P.setClockToHost = function (date) {
    if (!this.tmPresent) return;
    const d = date || new Date();
    const local = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
    const cs = Math.floor((local - Date.UTC(1900, 0, 1)) / 10);
    numToBcd(cs, this.tm.clock[0], WSIZE);
  };

  // ----- keyboard -----
  P.press = function (code) {
    if (!this.awake && !this.lcdEnable && code !== 0x18) return false;
    this.keyBuf = code; this.keyDown = true;
    this.keyRead = false; this.releasePending = false; this.pressCycle = this.cycle;
    if (this.kbState === KB_IDLE) this.kbState = KB_PRESSED;
    this.wake();
    return true;
  };
  // A quick click can end before the busy ROM has looked at the keyboard;
  // keep the key down until the ROM has read it so the press is not lost.
  P.release = function (force) {
    if (!force && this.keyDown && !this.keyRead && this.awake) { this.releasePending = true; return; }
    this.releasePending = false;
    this.keyDown = false;
    if (this.kbState === KB_PRESSED) this.kbState = KB_RELEASED;
  };
  P.wake = function () {
    if (!this.awake) { this.awake = true; this.lcdDirty = true; }
  };
  P.goSleep = function () {
    // keyboard scanner
    if (this.kbState === KB_PRESSED) this.awake = true;
    else if (this.releasePending) this.release(true);
    if (this.kbState === KB_WAIT_CYC) {
      if (this.keyDown) { this.kbState = KB_PRESSED; this.awake = true; } else this.kbState = KB_IDLE;
    }
    if (!this.lcdEnable) this.carry = 1;    // deep sleep
    this.lcdDirty = true;
  };

  // ----- instruction table -----
  P.buildOps = function () {
    const T = new Array(1024);
    const self = this;
    const nop = () => {};
    for (let i = 0; i < 1024; i += 4) {
      T[i] = nop;
      T[i + 1] = op => { self.state = S_LONG; self.firstWord = op; self.carry = self.prevCarry; };
      T[i + 2] = op => self.arith(op);
      T[i + 3] = op => {
        let off = (op >> 3) & 0x3f; if (op & 0x200) off -= 64;
        if (((op >> 2) & 1) === self.prevCarry) self.pc = (self.pc + off - 1) & 0xffff;
      };
    }
    T[0x000] = nop;
    T[0x040] = nop; // write MLDL: no writable program memory here
    for (let i = 0; i < 4; i++) T[0x100 + i * 0x40] = op => {
      const bank = ((op >> 5) & 2) + ((op >> 7) & 1);
      self.selectBank(self.prevPc, bank);
    };
    const itmap = [0xe, 0xc, 0x8, 0x0, 0x1, 0x2, 0x5, 0xa, 0x4, 0x9, 0x3, 0x6, 0xd, 0xb];
    for (let i = 0; i < WSIZE; i++) {
      const hi = itmap[i] << 6;
      T[0x004 + hi] = op => { self.s[tmap[op >> 6]] = 0; };
      T[0x008 + hi] = op => { self.s[tmap[op >> 6]] = 1; };
      T[0x00c + hi] = op => { self.carry = self.s[tmap[op >> 6]]; };
      T[0x014 + hi] = op => { self.carry = ((self.qSel ? self.q : self.p) === tmap[op >> 6]) ? 1 : 0; };
      T[0x01c + hi] = op => { if (self.qSel) self.q = tmap[op >> 6]; else self.p = tmap[op >> 6]; };
      T[0x02c + hi] = op => { self.carry = self.extFlag[tmap[op >> 6]]; };
      T[0x03c + hi] = op => {
        let j = tmap[op >> 6]; const t = new Uint8Array(WSIZE);
        for (let k = 0; k < WSIZE; k++) { t[k] = self.c[j++]; if (j >= WSIZE) j = 0; }
        self.c.set(t);
      };
    }
    T[0x3c4] = () => self.setS(0, 8, 0);
    T[0x3c8] = () => { if (self.kbState === KB_RELEASED) self.kbState = KB_WAIT_CHK; };
    T[0x3cc] = () => {
      self.carry = (self.kbState === KB_PRESSED || self.kbState === KB_RELEASED) ? 1 : 0;
      if (self.kbState === KB_WAIT_CHK) { self.kbState = KB_WAIT_CYC; self.kbDebounce = 32; }
    };
    T[0x3d4] = () => { if (self.qSel) { self.q = self.q === 0 ? WSIZE - 1 : self.q - 1; } else { self.p = self.p === 0 ? WSIZE - 1 : self.p - 1; } };
    T[0x3dc] = () => { if (self.qSel) { self.q = self.q === WSIZE - 1 ? 0 : self.q + 1; } else { self.p = self.p === WSIZE - 1 ? 0 : self.p + 1; } };
    for (let i = 0; i < 16; i++) {
      const hi = i << 6;
      T[0x010 + hi] = op => {
        if (self.qSel) { self.c[self.q] = op >> 6; self.q = self.q === 0 ? WSIZE - 1 : self.q - 1; }
        else { self.c[self.p] = op >> 6; self.p = self.p === 0 ? WSIZE - 1 : self.p - 1; }
      };
      T[0x024 + hi] = op => { self.selpf = op >> 6; self.state = S_SELPF; };
      T[0x028 + hi] = op => self.writeRegN(op);
      T[0x038 + hi] = op => self.readRegN(op);
    }
    const gIdx = () => { const k = self.qSel ? self.q : self.p; return k < WSIZE - 1 ? [k, k + 1] : [0, WSIZE - 1]; };
    T[0x058] = () => { const [x, y] = gIdx(); self.g[0] = self.c[x]; self.g[1] = self.c[y]; };
    T[0x098] = () => { const [x, y] = gIdx(); self.c[x] = self.g[0]; self.c[y] = self.g[1]; };
    T[0x0d8] = () => { const [x, y] = gIdx(); let t = self.g[0]; self.g[0] = self.c[x]; self.c[x] = t; t = self.g[1]; self.g[1] = self.c[y]; self.c[y] = t; };
    T[0x158] = () => self.m.set(self.c);
    T[0x198] = () => self.c.set(self.m);
    T[0x1d8] = () => { const t = Uint8Array.from(self.c); self.c.set(self.m); self.m.set(t); };
    T[0x258] = () => self.setFo(self.getS(0, 8));
    T[0x298] = () => self.setS(0, 8, self.fo);
    T[0x2d8] = () => { const t = self.getS(0, 8); self.setS(0, 8, self.fo); self.setFo(t); };
    T[0x358] = () => { self.setS(0, 4, self.c[0]); self.setS(4, 4, self.c[1]); };
    T[0x398] = () => { self.c[0] = self.getS(0, 4); self.c[1] = self.getS(4, 4); };
    T[0x3d8] = () => {
      let t = self.getS(0, 4); self.setS(0, 4, self.c[0]); self.c[0] = t;
      t = self.getS(4, 4); self.setS(4, 4, self.c[1]); self.c[1] = t;
    };
    T[0x020] = () => self.pop();
    T[0x060] = () => { // POWOFF
      self.activeBank.fill(0); self.awake = false; self.pc = 0; self.sleepPending = true;
    };
    T[0x0a0] = () => { self.qSel = false; };
    T[0x0e0] = () => { self.qSel = true; };
    T[0x120] = () => { if (self.p === self.q) self.carry = 1; };
    T[0x160] = () => { self.carry = 0; };           // battery fine
    T[0x1a0] = () => { self.a.fill(0); self.b.fill(0); self.c.fill(0); };
    T[0x1e0] = () => { self.pc = self.cAddr(); };
    T[0x220] = () => { self.c[4] = self.keyBuf >> 4; self.c[3] = self.keyBuf & 0xf; self.keyRead = true; };
    T[0x260] = () => { self.decimal = false; };
    T[0x2a0] = () => { self.decimal = true; };
    T[0x2e0] = () => { self.lcdEnable = false; self.lcdDirty = true; };     // display off
    T[0x320] = () => { self.lcdEnable = !self.lcdEnable; self.lcdDirty = true; }; // display toggle
    T[0x360] = () => { if (self.prevCarry) self.pc = self.pop(); };
    T[0x3a0] = () => { if (!self.prevCarry) self.pc = self.pop(); };
    T[0x3e0] = () => { self.pc = self.pop(); };
    T[0x3fc] = nop; // LCD compensation
    T[0x070] = () => self.n.set(self.c);
    T[0x0b0] = () => self.c.set(self.n);
    T[0x0f0] = () => { const t = Uint8Array.from(self.c); self.c.set(self.n); self.n.set(t); };
    T[0x130] = () => { self.state = S_LDI; };
    T[0x170] = () => self.push(self.cAddr());
    T[0x1b0] = () => { const a = self.pop(); self.c[6] = a >> 12; self.c[5] = (a >> 8) & 0xf; self.c[4] = (a >> 4) & 0xf; self.c[3] = a & 0xf; };
    T[0x230] = () => { self.pc = (self.pc & 0xff00) | self.keyBuf; self.keyRead = true; };
    T[0x270] = () => {
      self.ramAddr = ((self.c[2] << 8) | (self.c[1] << 4) | self.c[0]) & 0x3ff;
      if (self.tm.selected) { self.tm.selected = false; self.tmFlags(); }
    };
    T[0x2f0] = () => self.cToData();
    T[0x330] = () => { self.cxisaAddr = self.cAddr(); self.state = S_CXISA; };
    T[0x370] = () => { for (let i = 0; i < WSIZE; i++) self.c[i] |= self.a[i]; };
    T[0x3b0] = () => { for (let i = 0; i < WSIZE; i++) self.c[i] &= self.a[i]; };
    T[0x3f0] = () => {
      self.pfAddr = (self.c[1] << 4) | self.c[0];
      const sel = self.pfAddr === PF_TIMER;
      if (sel !== self.tm.selected) { self.tm.selected = sel; self.tmFlags(); }
    };
    this.ops = T;
  };

  // execute one word cycle; returns false if asleep
  P.step = function () {
    // keyboard debounce scanner
    if (this.kbState === KB_WAIT_CYC && --this.kbDebounce === 0) {
      if (this.keyDown) { this.kbState = KB_PRESSED; this.awake = true; } else this.kbState = KB_IDLE;
    }
    if (!this.awake) return false;
    if (this.benderLast && this.cycle - this.benderLast > 20) {
      this.benderLast = 0; this.benderPulse = 0;
      if (this.toneOn) { this.toneOn = false; this.emit('tone', 0); }
    }
    this.prevPc = this.state === S_CXISA ? this.cxisaAddr : this.pc;
    const op = this.fetch(this.prevPc);
    this.prevCarry = this.carry; this.carry = 0;
    switch (this.state) {
      case S_NORMAL: this.pc = (this.pc + 1) & 0xffff; this.ops[op](op); break;
      case S_LONG: {
        this.pc = (this.pc + 1) & 0xffff; this.state = S_NORMAL;
        const target = (this.firstWord >> 2) | ((op & 0x3fc) << 6);
        if ((op & 1) === this.prevCarry) {
          if (op & 2) this.pc = target;
          else { this.push(this.pc); this.pc = target; if (this.fetch(this.pc) === 0) this.pc = this.pop(); }
        }
        break;
      }
      case S_CXISA: this.c[2] = op >> 8; this.c[1] = (op >> 4) & 0xf; this.c[0] = op & 0xf; this.state = S_NORMAL; break;
      case S_LDI: this.pc = (this.pc + 1) & 0xffff; this.c[2] = op >> 8; this.c[1] = (op >> 4) & 0xf; this.c[0] = op & 0xf; this.state = S_NORMAL; break;
      case S_SELPF: this.pc = (this.pc + 1) & 0xffff; if ((op & 0x3f) === 3) this.carry = 0; if (op & 1) this.state = S_NORMAL; break;
    }
    this.cycle++;
    if (this.releasePending && (this.keyRead || this.cycle - this.pressCycle > 1500)) this.release(true);
    if (this.sleepPending) { this.sleepPending = false; this.goSleep(); }
    return true;
  };

  // run up to n cycles; returns cycles executed
  P.run = function (n) {
    let i = 0;
    for (; i < n; i++) {
      if (!this.step()) break;
      while (this.state !== S_NORMAL && this.awake) { this.step(); i++; }
    }
    return i;
  };

  P.coldReset = function () {
    this.initCpu(); this.initLcd();
    this.ram.fill(0);
    this.initTimer(); this.configRam(this.extraXmem);
    this.lcdDirty = true; this.ramDirty = true;
  };

  // ----- reading the user-visible machine state (for the stack view) -----
  P.reg = function (addr) {
    const o = addr * WSIZE; return Array.from(this.ram.subarray(o, o + WSIZE));
  };

  // ----- persistence -----
  function b64(u8) {
    let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return typeof btoa === 'function' ? btoa(s) : Buffer.from(u8).toString('base64');
  }
  function unb64(str, len) {
    const bin = typeof atob === 'function' ? atob(str) : Buffer.from(str, 'base64').toString('binary');
    const u = new Uint8Array(len || bin.length); for (let i = 0; i < bin.length && i < u.length; i++) u[i] = bin.charCodeAt(i); return u;
  }
  const NUM_FIELDS = ['p', 'q', 'fo', 'carry', 'prevCarry', 'pc', 'prevPc', 'cxisaAddr', 'state', 'firstWord', 'kbState', 'kbDebounce', 'keyBuf', 'ramAddr', 'pfAddr', 'selpf', 'ann'];
  P.saveState = function () {
    const st = { v: 1, wall: Date.now() };
    for (const k of NUM_FIELDS) st[k] = this[k];
    st.qSel = this.qSel; st.decimal = this.decimal; st.awake = this.awake; st.lcdEnable = this.lcdEnable;
    st.keyDown = false;
    for (const k of ['a', 'b', 'c', 'm', 'n', 'g', 's', 'extFlag', 'lcdA', 'lcdB', 'lcdC', 'activeBank']) st[k] = Array.from(this[k]);
    st.stack = this.stack.slice();
    st.ram = b64(this.ram);
    const t = this.tm;
    st.tm = {
      sel: t.sel, hold: t.hold, selected: t.selected, status: Array.from(t.status),
      clock: t.clock.map(x => Array.from(x)), alarm: t.alarm.map(x => Array.from(x)), scratch: t.scratch.map(x => Array.from(x)),
      it: Array.from(t.it), itTc: Array.from(t.itTc), af: Array.from(t.af)
    };
    return st;
  };
  P.loadState = function (st) {
    if (!st || st.v !== 1) return false;
    for (const k of NUM_FIELDS) if (k in st) this[k] = st[k];
    this.qSel = st.qSel; this.decimal = st.decimal; this.awake = st.awake; this.lcdEnable = st.lcdEnable;
    this.keyDown = false;
    if (this.kbState !== KB_IDLE) this.kbState = KB_IDLE;
    for (const k of ['a', 'b', 'c', 'm', 'n', 'g', 's', 'extFlag', 'lcdA', 'lcdB', 'lcdC', 'activeBank']) if (st[k]) this[k].set(st[k]);
    this.stack = st.stack.slice();
    this.ram.set(unb64(st.ram, 1024 * WSIZE));
    const t = this.tm, s = st.tm;
    if (s) {
      t.sel = s.sel; t.hold = s.hold; t.selected = s.selected; t.status.set(s.status);
      s.clock.forEach((x, i) => t.clock[i].set(x)); s.alarm.forEach((x, i) => t.alarm[i].set(x)); s.scratch.forEach((x, i) => t.scratch[i].set(x));
      t.it.set(s.it); t.itTc.set(s.itTc); t.af.set(s.af);
      // catch the clocks up with the time that passed while closed
      const ticks = Math.floor((Date.now() - (st.wall || Date.now())) / 10);
      if (ticks > 0) { this.tmIncClock(0, ticks); this.tmIncClock(1, ticks); }
    }
    this.lcdDirty = true; this.ramDirty = true;
    return true;
  };

  // ----- number decoding for the stack view / clipboard -----
  // r: 14 nibbles, index 0 = least significant
  function decodeReg(r) {
    const sign = r[13];
    if (sign === 0 || sign === 9) {
      let valid = true;
      for (let i = 3; i <= 12; i++) if (r[i] > 9) valid = false;
      if (r[0] > 9 || r[1] > 9 || (r[2] !== 0 && r[2] !== 9)) valid = false;
      if (valid) {
        let mant = '';
        for (let i = 12; i >= 3; i--) mant += r[i];
        let e = r[1] * 10 + r[0];
        if (r[2] === 9) e = e - 100;
        return { type: 'num', neg: sign === 9, mant, exp: e };
      }
    }
    if (sign === 1) {
      let s = '';
      for (let i = 11; i >= 1; i -= 2) { const b = (r[i] << 4) | r[i - 1]; if (b) s += String.fromCharCode(b); }
      return { type: 'alpha', text: s };
    }
    return { type: 'raw', hex: r.slice().reverse().map(x => x.toString(16)).join('') };
  }

  function formatNum(d) {
    if (d.type === 'alpha') return '"' + d.text + '"';
    if (d.type === 'raw') return d.hex.toUpperCase();
    if (/^0+$/.test(d.mant)) return '0';
    const m = d.mant.replace(/0+$/, '');
    const e = d.exp;
    let s;
    if (e >= 0 && e < 10) {
      const ip = m.slice(0, e + 1).padEnd(e + 1, '0');
      const fp = m.slice(e + 1);
      s = ip + (fp ? '.' + fp : '');
    } else if (e < 0 && e >= -4) {
      s = '0.' + '0'.repeat(-e - 1) + m;
    } else {
      s = m[0] + (m.length > 1 ? '.' + m.slice(1) : '') + 'E' + e;
    }
    return (d.neg ? '-' : '') + s;
  }

  function alphaRegister(regs) {
    // regs: [M, N, O, P] each 14 nibbles. P holds 3 bytes (bytes 0..2)
    const bytes = [];
    const pushReg = (r, nbytes) => { for (let k = nbytes - 1; k >= 0; k--) bytes.push((r[2 * k + 1] << 4) | r[2 * k]); };
    pushReg(regs[3], 3); pushReg(regs[2], 7); pushReg(regs[1], 7); pushReg(regs[0], 7);
    let s = '';
    for (const b of bytes) if (b) s += HP41.charText(b);
    return s;
  }

  // text for an HP-41 character byte (rough mapping of the special characters)
  HP41.charText = function (b) {
    const special = { 0x0c: 'μ', 0x0d: '∠', 0x1d: '≠', 0x7e: 'Σ', 0x7f: '├', 0x00: '◆', 0x60: '⊤', 0x7b: 'π' };
    if (special[b] !== undefined) return special[b];
    if (b >= 0x20 && b < 0x7f) return String.fromCharCode(b);
    return '·';
  };

  HP41.decodeReg = decodeReg;
  HP41.formatNum = formatNum;
  HP41.alphaRegister = alphaRegister;
  HP41.parseImage = parseImage;
  HP41.CYCLES_PER_SEC = CYCLES_PER_SEC;

  if (typeof module !== 'undefined' && module.exports) module.exports = HP41;
  else root.HP41 = HP41;
})(typeof self !== 'undefined' ? self : this);
