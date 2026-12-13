/* HP-41CX emulator front end: faceplate, LCD, stack view, ROM loading,
   keyboard/clipboard, always-on-top window, persistence. */
{
  'use strict';
  const CH = window.HP41CHARS;
  const appRoot = document.getElementById('app');
  const $ = (s) => appRoot.querySelector(s) || document.querySelector(s);
  const $$ = (s) => appRoot.querySelectorAll(s);
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const K_ROMS = 'hp41.roms', K_STATE = 'hp41.state', K_BSTATE = 'hp41.basicstate', K_SET = 'hp41.settings';
  const ROM_URL = 'https://raw.githubusercontent.com/brouhaha/nonpareil/main/ncd/41c/41cx.mod';
  let basicMode = false;
  let clearMemoryLost = false;   // set when a fresh ROM is installed
  const stateKey = (st) => (st && st.kind === 'basic') ? K_BSTATE : K_STATE;
  const settings = Object.assign({ speed: 1, sound: true, syncClock: true, extraXmem: false, stack: false, prgmHome: true }, LS.get(K_SET, {}));
  const saveSettings = () => LS.set(K_SET, settings);

  // ---------------- key table ----------------
  // [main label, hw keycode, gold label, alpha letter, class]
  const TOP = [['ON', 0x18], ['USER', 0xc6], ['PRGM', 0xc5], ['ALPHA', 0xc4]];
  const UPPER = [
    [['Σ+', 0x10, 'Σ−', 'A'], ['<i>1</i>/<i>x</i>', 0x30, '<i>y</i><sup>x</sup>', 'B'], ['√<i>x</i>', 0x70, '<i>x</i><sup>2</sup>', 'C'], ['LOG', 0x80, '10<sup>x</sup>', 'D'], ['LN', 0xc0, '<i>e</i><sup>x</sup>', 'E']],
    [['<i>x</i>≷<i>y</i>', 0x11, 'CLΣ', 'F'], ['R↓', 0x31, '%', 'G'], ['SIN', 0x71, 'SIN<sup>-1</sup>', 'H'], ['COS', 0x81, 'COS<sup>-1</sup>', 'I'], ['TAN', 0xc1, 'TAN<sup>-1</sup>', 'J']],
    [['', 0x12, '', '', 'shift'], ['XEQ', 0x32, 'ASN', 'K'], ['STO', 0x72, 'LBL', 'L'], ['RCL', 0x82, 'GTO', 'M'], ['SST', 0xc2, 'BST', '']],
    [['ENTER ⬆', 0x13, 'CATALOG', 'N', 'wide'], ['CHS', 0x73, 'ISG', 'O'], ['EEX', 0x83, 'RTN', 'P'], ['⬅', 0xc3, 'CL<i>X</i>/A', '']]
  ];
  const LOWER = [
    [['−', 0x14, '<i>x</i>=<i>y</i> ?', 'Q', 'op'], ['7', 0x34, 'SF', 'R', 'num'], ['8', 0x74, 'CF', 'S', 'num'], ['9', 0x84, 'FS?', 'T', 'num']],
    [['+', 0x15, '<i>x</i>≤<i>y</i> ?', 'U', 'op'], ['4', 0x35, 'BEEP', 'V', 'num'], ['5', 0x75, 'P→R', 'W', 'num'], ['6', 0x85, 'R→P', 'X', 'num']],
    [['×', 0x16, '<i>x</i>&gt;<i>y</i> ?', 'Y', 'op'], ['1', 0x36, 'FIX', 'Z', 'num'], ['2', 0x76, 'SCI', '=', 'num'], ['3', 0x86, 'ENG', '?', 'num']],
    [['÷', 0x17, '<i>x</i>=0 ?', ':', 'op'], ['0', 0x37, 'π', '␣', 'num'], ['•', 0x77, 'LAST <i>X</i>', ',', 'num'], ['R/S', 0x87, 'VIEW', '', 'num']]
  ];
  const K = {};       // name -> code helpers
  [...TOP, ...UPPER.flat(), ...LOWER.flat()].forEach(k => { K[k[0].replace(/<[^>]+>/g, '')] = k[1]; });
  const SHIFT = 0x12, ENTER = 0x13, BACK = 0xc3, CHS = 0x73, EEX = 0x83, DOT = 0x77, RS = 0x87;
  const DIGIT = { 0: 0x37, 1: 0x36, 2: 0x76, 3: 0x86, 4: 0x35, 5: 0x75, 6: 0x85, 7: 0x34, 8: 0x74, 9: 0x84 };
  const LETTER = {};  // alpha letter -> code
  [...UPPER.flat(), ...LOWER.flat()].forEach(k => { if (k[3]) LETTER[k[3] === '␣' ? ' ' : k[3]] = k[1]; });

  // ---------------- DOM ----------------
  const app = appRoot;
  const fit = $('#fit');
  const keyEls = new Map();

  function buildKeys() {
    const top = $('#toprow');
    TOP.forEach(([label, code], i) => {
      if (i === 2) { const tab = document.createElement('span'); tab.className = 'tab'; top.appendChild(tab); }
      const b = document.createElement('button');
      b.className = 'key tk'; b.textContent = label; b.dataset.code = code; b.setAttribute('aria-label', label);
      top.appendChild(b); keyEls.set(code, b);
    });
    const mk = (parent, k) => {
      const [label, code, gold, alpha, cls] = k;
      const wrap = document.createElement('div'); wrap.className = 'kc' + (cls === 'wide' ? ' wide' : '') + (cls === 'num' ? ' n' : '');
      const g = document.createElement('div'); g.className = 'gold'; g.innerHTML = gold || '&nbsp;';
      const b = document.createElement('button');
      b.className = 'key' + (cls ? ' ' + cls : ''); b.dataset.code = code;
      b.setAttribute('aria-label', (label || 'shift') + (gold ? ', shifted ' + gold.replace(/<[^>]+>/g, '') : ''));
      const face = document.createElement('span'); face.className = 'face'; face.innerHTML = label;
      const front = document.createElement('span'); front.className = 'front'; front.textContent = alpha === '␣' ? 'SPACE' : (alpha || '');
      if (cls !== 'shift') b.append(face, front);
      wrap.append(g, b); parent.appendChild(wrap); keyEls.set(code, b);
    };
    const up = $('#upper'); UPPER.forEach(r => r.forEach(k => mk(up, k)));
    const lo = $('#lower'); LOWER.forEach(r => r.forEach(k => mk(lo, k)));
  }

  // ---------------- LCD ----------------
  const SEGS = {
    a: [3, 2, 15, 2], b: [16, 3.2, 16, 13.8], c: [16, 16.2, 16, 26.8], d: [3, 28, 15, 28],
    e: [2, 16.2, 2, 26.8], f: [2, 3.2, 2, 13.8], g: [3.2, 15, 8.4, 15], h: [9.6, 15, 14.8, 15],
    i: [9, 3.6, 9, 13.6], j: [9, 16.4, 9, 26.4], k: [10.2, 13.4, 14.6, 3.8], l: [7.8, 13.4, 3.4, 3.8],
    m: [10.2, 16.6, 14.6, 26.2], n: [7.8, 16.6, 3.4, 26.2]
  };
  const cells = [];
  function buildLcd() {
    const svg = $('#cells');
    const NS = 'http://www.w3.org/2000/svg';
    const W = 23.4;
    svg.setAttribute('viewBox', '0 0 ' + (12 * W + 2) + ' 33');
    for (let c = 0; c < 12; c++) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', 'translate(' + (c * W + 3.5) + ',1.5) skewX(-7)');
      const cell = { segs: {}, dot: null, comma: null, colon: null };
      for (const [name, p] of Object.entries(SEGS)) {
        const l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', p[0]); l.setAttribute('y1', p[1]); l.setAttribute('x2', p[2]); l.setAttribute('y2', p[3]);
        l.setAttribute('stroke-width', '2.3'); l.setAttribute('stroke-linecap', 'round'); l.setAttribute('class', 'off');
        g.appendChild(l); cell.segs[name] = l;
      }
      const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', 19.4); dot.setAttribute('cy', 27.6); dot.setAttribute('r', 1.45); dot.setAttribute('class', 'off');
      const colon = document.createElementNS(NS, 'circle'); colon.setAttribute('cx', 19.9); colon.setAttribute('cy', 10); colon.setAttribute('r', 1.45); colon.setAttribute('class', 'off');
      const comma = document.createElementNS(NS, 'line'); comma.setAttribute('x1', 19.4); comma.setAttribute('y1', 28.4); comma.setAttribute('x2', 17.6); comma.setAttribute('y2', 31.4);
      comma.setAttribute('stroke-width', '1.6'); comma.setAttribute('stroke-linecap', 'round'); comma.setAttribute('class', 'off');
      g.append(dot, colon, comma); Object.assign(cell, { dot, colon, comma, last: -1 });
      svg.appendChild(g); cells.push(cell);
    }
    const names = ['BAT', 'USER', 'G', 'RAD', 'SHIFT', '0', '1', '2', '3', '4', 'PRGM', 'ALPHA'];
    const ann = $('#ann');
    names.forEach(n => { const s = document.createElement('span'); s.textContent = n; ann.appendChild(s); });
  }
  let lcdState = null;
  function setCls(el, on) { const v = on ? '' : 'off'; if (el.getAttribute('class') !== v) el.setAttribute('class', v); }
  function renderLcd(s) {
    lcdState = s;
    $('#lcd').classList.toggle('dark', !s.on);
    for (let i = 0; i < 12; i++) {
      const c = cells[i], code = s.chars[i] & 0x7f, p = s.punct[i];
      const key = code * 4 + p;
      if (key === c.last) continue;
      c.last = key;
      const on = CH.SEG[code] || '';
      for (const n in c.segs) setCls(c.segs[n], on.indexOf(n) >= 0);
      setCls(c.dot, p !== 0); setCls(c.colon, p === 2); setCls(c.comma, p === 3);
    }
    const spans = $('#ann').children;
    for (let i = 0; i < 12; i++) spans[i].classList.toggle('on', !!s.ann[i]);
    const tops = { 0xc6: 1, 0xc5: 10, 0xc4: 11 };
    for (const code in tops) { const el = keyEls.get(+code); if (el) el.dataset.on = s.on && s.ann[tops[code]] ? 'true' : 'false'; }
    const txt = s.on ? CH.text(s.chars, s.punct).trim() : 'off';
    $('#lcd').setAttribute('aria-label', txt);
    // "ROM": a step was keyed while the program pointer is in a plug-in module's program
    // (for example the Advantage matrix editor stopped part-way). A real HP-41 shows the same.
    if (txt === 'ROM' && s.ann[10]) {
      if (!romHintShown) { romHintShown = true; toast('ROM: you are inside a program stored in a plug-in module, which can\'t be changed (a real HP-41 says the same). Press PRGM, then GTO . . (gold key, RCL, . twice), then PRGM to write your own program.', 10000); }
    } else if (txt !== 'ROM') romHintShown = false;
  }
  let romHintShown = false;
  // ALPHA mode as the display shows it, or as predicted from keys still queued
  let alphaPred = null, lastTap = 0;
  const alphaShown = () => !!(lcdState && lcdState.on && lcdState.ann[11]);
  const alphaMode = () => (alphaPred !== null && performance.now() - lastTap < 1500) ? alphaPred : alphaShown();
  function noteKeys(codes) {
    let a = alphaMode();
    for (const c of codes) if (c === 0xc4) a = !a;
    alphaPred = a; lastTap = performance.now();
  }

  // ---------------- sound ----------------
  let actx = null, osc = null, gain = null;
  function audio() {
    if (!settings.sound) return null;
    try {
      if (!actx) { actx = new (window.AudioContext || window.webkitAudioContext)(); }
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
    return actx;
  }
  function note(n) {
    if (!settings.sound || !audio()) return;
    const t0 = actx.currentTime + n.at;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'square'; o.frequency.value = n.f; g.gain.value = 0.06;
    o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + n.dur);
  }
  function tone(f) {
    const ctx = actx;
    if (!f) { if (osc) { try { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.004); osc.stop(ctx.currentTime + 0.03); } catch (e) {} osc = null; } return; }
    if (!settings.sound || !audio()) return;
    if (osc) { osc.frequency.setValueAtTime(f, actx.currentTime); return; }
    osc = actx.createOscillator(); gain = actx.createGain();
    osc.type = 'square'; osc.frequency.value = f; gain.gain.value = 0.06;
    osc.connect(gain).connect(actx.destination); osc.start();
  }

  // ---------------- worker ----------------
  let worker = null, ready = false, latestState = null, regs = null;
  const saveWaiters = new Map(); let saveId = 0;
  let workerUrl = null;   // one Blob URL for the engine, reused on every restart (no leak on ROM swaps)
  function makeWorker() {
    if (window.HP41_WORKER_URL) return new Worker(window.HP41_WORKER_URL);
    if (!workerUrl) {
      const src = ['charset-src', 'nut-src', 'prog-src', 'basic-src', 'worker-src'].map(id => document.getElementById(id).textContent).join('\n');
      workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    }
    return new Worker(workerUrl);
  }
  // memory is saved automatically; if the browser's storage is full, say so once so nothing is lost silently
  let storageWarned = false;
  function saveState(st) {
    if (LS.set(stateKey(st), st)) { storageWarned = false; return; }
    if (!storageWarned) { storageWarned = true; toast('Browser storage is full: use Programs → Save backup to keep your memory'); }
  }
  function startEngine() {
    const roms = LS.get(K_ROMS, []);
    if (worker) { worker.terminate(); worker = null; }
    ready = false;
    worker = makeWorker();
    worker.onmessage = onWorker;
    worker.onerror = (e) => { toast('Engine error: ' + (e.message || 'unknown')); };
    const payload = roms.map(r => ({ name: r.name, bytes: b64ToBytes(r.b64).buffer }));
    worker.postMessage({ cmd: 'init', roms: payload, state: LS.get(K_STATE, null), basicState: LS.get(K_BSTATE, null), settings: engineSettings() }, payload.map(p => p.bytes));
  }
  const engineSettings = () => ({ speed: settings.speed, syncClock: settings.syncClock, extraXmem: settings.extraXmem, prgmHome: settings.prgmHome });
  function onWorker(e) {
    const m = e.data;
    switch (m.type) {
      case 'ready':
        if (!m.ok) { ready = false; showDrop((m.errors || []).join('\n')); return; }
        ready = true; hideDrop();
        basicMode = !!m.basic;
        $('#bLoadRom').hidden = !basicMode;
        $('#model').textContent = m.model === 'HP-41CX' ? '' : m.model; $('#bar .title').title = m.model + ' · ' + (m.modules || []).map(x => x.title).join(', ');
        modules = m.modules;
        if (m.errors && m.errors.length) { if (basicMode) showDrop(m.errors.join('\n')); else toast(m.errors[0]); }
        // a fresh HP-41CX starts with MEMORY LOST; clear it (the key waits until start-up has finished)
        if (!basicMode && clearMemoryLost && !m.restored) { clearMemoryLost = false; worker.postMessage({ cmd: 'tap', codes: [0xc3 | 0x100] }); }
        worker.postMessage({ cmd: 'refresh' });
        break;
      case 'lcd': renderLcd(m.lcd); break;
      case 'regs': regs = m.regs; renderStack(); break;
      case 'tone': tone(m.f); break;
      case 'note': note(m.note); break;
      case 'hint': toast(m.text, 5000); break;
      case 'needRom': toast(m.what + ' need the HP-41CX ROM: click "Load ROM"'); pulseLoad(); break;
      case 'programs': renderPrograms(m.list); break;
      case 'importStarted': toast('Keying in ' + m.lines + ' lines…'); $('#progErr').textContent = ''; break;
      case 'importDone': toast('Program loaded'); if ($('#progs').classList.contains('open')) send({ cmd: 'programs' }); break;
      case 'progError': $('#progErr').textContent = m.msg; toast(m.msg); break;
      case 'memoryLoaded': toast('Memory restored'); break;
      case 'state':
        if (m.state) { latestState = m.state; if (!away) saveState(m.state); }
        if (m.reply && saveWaiters.has(m.reply)) { saveWaiters.get(m.reply)(); saveWaiters.delete(m.reply); }
        break;
    }
  }
  function requestSave() {
    return new Promise(res => {
      if (!worker || !ready) return res();
      const id = ++saveId; saveWaiters.set(id, res);
      worker.postMessage({ cmd: 'save', id });
      setTimeout(() => { if (saveWaiters.has(id)) { saveWaiters.delete(id); res(); } }, 600);
    });
  }
  const send = (m) => { if (worker && ready) worker.postMessage(m); };
  const tap = (codes) => { audio(); noteKeys(codes); if (window.__HP41_DEBUG) window.__HP41_DEBUG.push(codes.map(c => c.toString(16)).join('+')); send({ cmd: 'tap', codes }); };

  // ---------------- pointer input on the faceplate ----------------
  let held = null;
  function bindPointer(root) {
    root.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.key'); if (!b) return;
      e.preventDefault(); audio();
      if (held) release();
      held = b; b.classList.add('down');
      try { b.setPointerCapture(e.pointerId); } catch (x) {}
      noteKeys([+b.dataset.code]);
      send({ cmd: 'key', code: +b.dataset.code, down: true });
    });
    const release = () => { if (!held) return; held.classList.remove('down'); held = null; send({ cmd: 'key', down: false }); };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);
    root.addEventListener('lostpointercapture', release);
    root.addEventListener('contextmenu', (e) => { if (e.target.closest('.key')) e.preventDefault(); });
    // keyboard activation of focused faceplate buttons (Space/Enter) is handled by the global map instead
  }

  // ---------------- PC keyboard ----------------
  function flash(code) { const el = keyEls.get(code); if (!el) return; el.classList.add('down'); setTimeout(() => el.classList.remove('down'), 110); }
  function mapKey(e) {
    const k = e.key;
    const alpha = alphaMode();
    if (k === 'Tab') return [SHIFT];
    if (k === 'F2') return [K.USER];
    if (k === 'F3') return [K.PRGM];
    if (k === 'F4') return [K.ALPHA];
    if (k === 'Backspace' || k === 'Delete' || k === 'Escape') return [BACK];
    if (k === 'ArrowDown') return [K.SST];
    if (k === 'ArrowUp') return [SHIFT, K.SST];
    if (alpha) {
      if (k === 'Enter') return [K.ALPHA];
      if (/^[0-9]$/.test(k)) return [SHIFT, DIGIT[k]];
      const ops = { '-': 0x14, '+': 0x15, '*': 0x16, '/': 0x17 };
      if (ops[k]) return [SHIFT, ops[k]];
      if (k === ' ') return [DIGIT[0]];
      if (k === ',' || k === '.') return [DOT];
      const u = k.length === 1 ? k.toUpperCase() : '';
      if (LETTER[u]) return [LETTER[u]];
      return null;
    }
    if (/^[0-9]$/.test(k)) return [DIGIT[k]];
    switch (k) {
      case '.': case ',': case 'Decimal': return [DOT];
      case 'Enter': return [ENTER];
      case '+': return [0x15]; case '-': return [0x14];
      case '*': return [0x16]; case '/': return [0x17];
      case '^': return [SHIFT, 0x30];
      case '%': return [SHIFT, 0x31];
      case '_': case '~': case '±': return [CHS];
      case ' ': return [RS];
    }
    const u = k.length === 1 ? k.toUpperCase() : '';
    if (LETTER[u] && /[A-Z]/.test(u)) return [LETTER[u]];
    return null;
  }
  function onKeyDown(e) {
    if (e.target && e.target.closest && e.target.closest('input,textarea,[contenteditable]')) return;
    if (sheetOpen()) { if (e.key === 'Escape') closeSheets(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'c') { e.preventDefault(); copyText(regs ? regs.X : ''); return; }
      return; // let Ctrl+V reach the paste handler, keep other browser shortcuts
    }
    if (e.altKey) return;
    if (!ready) return;
    const codes = mapKey(e);
    if (!codes) return;
    e.preventDefault();
    if (e.repeat && codes.length === 1 && codes[0] !== BACK && codes[0] !== K.SST) return;
    codes.forEach(flash);
    tap(codes);
  }
  function onPaste(e) {
    if (!ready) return;
    const text = (e.clipboardData || window.clipboardData).getData('text');
    if (!text) return;
    e.preventDefault();
    pasteText(text);
  }
  function pasteText(text) {
    text = text.trim();
    if (alphaMode()) {
      const codes = [];
      for (const ch of text.toUpperCase().slice(0, 24)) {
        if (/[0-9]/.test(ch)) codes.push(SHIFT, DIGIT[ch]);
        else if (ch === ' ') codes.push(DIGIT[0]);
        else if (LETTER[ch]) codes.push(LETTER[ch]);
        else if ('-+*/'.includes(ch)) codes.push(SHIFT, { '-': 0x14, '+': 0x15, '*': 0x16, '/': 0x17 }[ch]);
      }
      tap(codes); return;
    }
    if (/\n/.test(text) && /\b(LBL|END|RTN|STO|RCL|GTO|XEQ)\b/i.test(text)) { send({ cmd: 'import', text }); return; }
    const v = parseNumber(text);
    if (v === null) { toast('Clipboard does not hold a number'); return; }
    tap(numberKeys(v));
    toast('Pasted ' + text.slice(0, 24));
  }
  function parseNumber(t) {
    t = t.replace(/[\s '’$€£¥]/g, '');
    if (/^\(.*\)$/.test(t)) t = '-' + t.slice(1, -1);
    if (t.includes('.') && t.includes(',')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = /,\d{3}(,\d{3})*$/.test(t) && !/^0,/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return null;
    const v = Number(t);
    return isFinite(v) ? v : null;
  }
  function numberKeys(v) {
    const codes = [];
    const neg = v < 0; v = Math.abs(v);
    let [m, e] = v.toExponential(9).split('e');
    let exp = parseInt(e, 10);
    m = m.replace(/\.?0+$/, '');
    const digits = m.replace('.', '');
    const pushDigits = (s) => { for (const ch of s) codes.push(ch === '.' ? DOT : DIGIT[ch]); };
    if (v === 0) pushDigits('0');
    else if (exp >= 0 && exp <= 9 && digits.length <= 10) {
      const ip = digits.slice(0, exp + 1).padEnd(exp + 1, '0');
      const fp = digits.slice(exp + 1);
      pushDigits(ip + (fp ? '.' + fp : ''));
    } else if (exp < 0 && exp >= -3 && digits.length - exp - 1 <= 10) {
      pushDigits('.' + '0'.repeat(-exp - 1) + digits);
    } else {
      pushDigits(m); codes.push(EEX);
      pushDigits(String(Math.abs(exp)));
      if (exp < 0) codes.push(CHS);
    }
    if (neg) {
      // CHS during mantissa entry: place it before EEX so the exponent sign is untouched
      const ei = codes.indexOf(EEX);
      if (ei >= 0) codes.splice(ei, 0, CHS); else codes.push(CHS);
    }
    return codes;
  }

  // ---------------- clipboard ----------------
  async function copyText(t) {
    if (!t) return;
    const plain = t.replace(/^"|"$/g, '');
    try { await navigator.clipboard.writeText(plain); toast('Copied ' + plain); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = plain; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) {}
      ta.remove(); toast(ok ? 'Copied ' + plain : 'Copy blocked here: ' + plain);
    }
  }

  // ---------------- stack panel ----------------
  function renderStack() {
    if (!regs) return;
    for (const n of ['T', 'Z', 'Y', 'X', 'L']) { const el = $('#r' + n); if (el && el.textContent !== regs[n]) { el.textContent = regs[n]; el.title = regs[n]; } }
    const al = $('#rA'); if (al) al.textContent = regs.alpha || ' ';
  }
  function setStack(on) {
    settings.stack = on; saveSettings();
    fit.classList.toggle('with-stack', on);
    $('#bStack').setAttribute('aria-pressed', on);
    layout();
    if (on) send({ cmd: 'refresh' });
    growWindow(on);
  }
  // in the extension's own window, widen or narrow it to match
  function growWindow(on) {
    try {
      if (window.chrome && chrome.windows && chrome.windows.getCurrent && !pipWin) {
        chrome.windows.getCurrent(w => {
          if (!w || w.type !== 'popup' || w.state !== 'normal') return;
          const delta = on ? 244 : -244;
          chrome.windows.update(w.id, { width: Math.max(300, w.width + delta) });
        });
      }
    } catch (e) {}
  }

  // ---------------- layout: scale to fit the window ----------------
  function layout() {
    const doc = fit.ownerDocument;
    const stage = fit.parentElement;
    const W = stage.clientWidth, H = stage.clientHeight;
    const nw = fit.scrollWidth || 356, nh = 730;
    const s = Math.max(0.3, Math.min((W - 12) / nw, (H - 12) / nh));
    fit.style.transform = 'translate(' + (-nw * s / 2) + 'px,' + (-nh * s / 2) + 'px) scale(' + s + ')';
    void doc;
  }

  // ---------------- toast ----------------
  let toastT = null;
  function toast(t, ms) {
    const el = $('#toast'); el.textContent = t; el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms || Math.max(1800, t.length * 45));
  }

  // ---------------- sheets ----------------
  const sheetOpen = () => !!appRoot.querySelector('.sheet.open');
  function closeSheets() { $$('.sheet.open').forEach(s => s.classList.remove('open')); }
  function openSheet(id) {
    closeSheets(); $(id).classList.add('open');
    if (id === '#menu') renderMenu();
    if (id === '#progs') { $('#proglist').innerHTML = '<li>Reading memory…</li>'; send({ cmd: 'programs' }); }
  }

  let modules = [];
  function renderMenu() {
    $$('#speed button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === settings.speed)));
    $('#swSound').setAttribute('aria-checked', settings.sound);
    $('#swClock').setAttribute('aria-checked', settings.syncClock);
    $('#swXmem').setAttribute('aria-checked', settings.extraXmem);
    $('#swPrgm').setAttribute('aria-checked', settings.prgmHome);
    const ul = $('#modlist'); ul.textContent = '';
    const roms = LS.get(K_ROMS, []);
    roms.forEach((r, i) => {
      const li = document.createElement('li');
      const s = document.createElement('span'); s.textContent = r.name;
      li.appendChild(s);
      if (i > 0 || roms.length > 1) {
        const rm = document.createElement('button'); rm.className = 'btn'; rm.textContent = 'Remove'; rm.style.padding = '2px 8px';
        rm.onclick = () => { const all = LS.get(K_ROMS, []); all.splice(i, 1); LS.set(K_ROMS, all); renderMenu(); restartSoon(); };
        li.appendChild(rm);
      }
      ul.appendChild(li);
    });
    $('#confirmReset').hidden = true;
  }
  let restartT = null;
  function restartSoon() { clearTimeout(restartT); restartT = setTimeout(async () => { await requestSave(); startEngine(); }, 150); }

  function bindMenu() {
    $('#bMenu').onclick = () => openSheet('#menu');
    $('#bHelp').onclick = () => openSheet('#help');
    $$('[data-close]').forEach(b => b.onclick = closeSheets);
    $$('.sheet').forEach(s => s.addEventListener('pointerdown', e => { if (e.target === s) closeSheets(); }));
    $$('#speed button').forEach(b => b.onclick = () => {
      settings.speed = +b.dataset.v; saveSettings(); send({ cmd: 'settings', settings: { speed: settings.speed } }); renderMenu();
    });
    const sw = (id, key, after) => { $(id).onclick = () => { settings[key] = !settings[key]; saveSettings(); renderMenu(); if (after) after(); }; };
    sw('#swSound', 'sound', () => { if (!settings.sound) tone(0); else audio(); });
    sw('#swClock', 'syncClock', () => send({ cmd: 'settings', settings: { syncClock: settings.syncClock } }));
    sw('#swXmem', 'extraXmem', () => restartSoon());
    sw('#swPrgm', 'prgmHome', () => send({ cmd: 'settings', settings: { prgmHome: settings.prgmHome } }));
    $('#bAddMod').onclick = () => $('#file').click();
    $('#bSync').onclick = () => { send({ cmd: 'syncClock' }); toast('Clock set to this computer\'s time'); };
    $('#bReset').onclick = () => { $('#confirmReset').hidden = false; };
    $('#bResetNo').onclick = () => { $('#confirmReset').hidden = true; };
    $('#bResetYes').onclick = () => { send({ cmd: 'reset' }); closeSheets(); toast('Memory cleared'); };
    $('#bForget').onclick = () => { LS.del(K_ROMS); LS.del(K_STATE); LS.set('hp41.autorom', 'removed'); if (worker) worker.terminate(); worker = null; ready = false; closeSheets(); startEngine(); toast('ROMs removed: back in Basic mode'); };
    $('#bCopyX').onclick = () => copyText(regs && regs.X);
    $('#bStack').onclick = () => setStack(!settings.stack);
    $('#bPin').onclick = togglePip;
    $$('#stack .cp').forEach(b => b.onclick = () => copyText(b.dataset.r === 'A' ? (regs && regs.alpha) : (regs && regs[b.dataset.r])));
    $('#bPasteX').onclick = async () => {
      try { const t = await navigator.clipboard.readText(); if (t) pasteText(t); }
      catch (e) { toast('Press Ctrl+V to paste'); }
    };
  }

  // ---------------- programs & memory files ----------------
  let progList = [];
  const safeName = (n) => (n || 'program').replace(/[^A-Za-z0-9 _.-]+/g, '_').trim() || 'program';
  const inFrame = (() => { try { return window.top !== window; } catch (e) { return true; } })();
  function download(name, data, type) {
    if (inFrame && typeof data === 'string') { copyText(data); toast('Downloads are blocked here, so it was copied instead'); return; }
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none';
    appRoot.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast('Saved ' + name);
  }
  function renderPrograms(list) {
    progList = list || [];
    const ul = $('#proglist'); ul.textContent = '';
    if (!progList.length) { const li = document.createElement('li'); li.textContent = basicMode ? 'Programs need the HP-41CX ROM. Click "Load ROM" on the toolbar to add it.' : 'No programs yet.'; ul.appendChild(li); return; }
    progList.forEach((p) => {
      const li = document.createElement('li');
      const s = document.createElement('span'); s.textContent = p.name + ' · ' + p.lines + ' lines';
      const b = document.createElement('span');
      const mk = (label, fn) => { const x = document.createElement('button'); x.className = 'btn'; x.style.padding = '2px 8px'; x.textContent = label; x.onclick = fn; b.append(x, ' '); };
      mk('.txt', () => download(safeName(p.name) + '.txt', p.listing, 'text/plain'));
      mk('.raw', () => download(safeName(p.name) + '.raw', new Uint8Array(p.raw), 'application/octet-stream'));
      mk('Copy', () => copyText(p.listing));
      li.append(s, b); ul.appendChild(li);
    });
  }
  const allListing = () => progList.map(p => p.listing).join('\n');
  async function loadProgramFile(f) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const head = new Uint8Array(await f.slice(0, 64).arrayBuffer());
    const headText = String.fromCharCode.apply(null, head);
    if (ext === 'h41' || ext === 'json' || /^\s*\{[\s\S]*"format"\s*:\s*"HP41CX-memory"/.test(headText)) {
      try {
        const j = JSON.parse(await f.text());
        if (j.format !== 'HP41CX-memory' || !j.state) throw new Error('not an HP-41CX memory backup');
        send({ cmd: 'loadMemory', state: j.state });
      } catch (e) { toast(f.name + ': ' + e.message); }
      return;
    }
    const binary = head.some(b => b === 0 || b >= 0xc0 && b !== 0xe2 && b !== 0xc3);
    if (ext === 'raw' || (ext !== 'txt' && ext !== 'lst' && binary)) { const buf = await f.arrayBuffer(); send({ cmd: 'import', raw: buf, name: f.name }); return; }
    send({ cmd: 'import', text: await f.text(), name: f.name });
  }
  function bindPrograms() {
    $('#bProgs').onclick = () => openSheet('#progs');
    $('#bSaveAll').onclick = () => { if (progList.length) download('HP41 programs.txt', allListing(), 'text/plain'); else toast('No programs to save'); };
    $('#bCopyAll').onclick = () => { if (progList.length) copyText(allListing()); };
    $('#bLoadProg').onclick = () => $('#pfile').click();
    $('#bLoadMem').onclick = () => $('#pfile').click();
    $('#bKeyIn').onclick = () => { const t = $('#progText').value; if (t.trim()) send({ cmd: 'import', text: t }); };
    $('#bSaveMem').onclick = async () => {
      await requestSave();
      if (!latestState) { toast('Nothing to save yet'); return; }
      const d = new Date(), pad = (n) => String(n).padStart(2, '0');
      const name = 'HP41CX memory ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.h41';
      download(name, JSON.stringify({ format: 'HP41CX-memory', version: 1, saved: d.toISOString(), state: latestState }), 'application/json');
    };
    $('#pfile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadProgramFile(f); };
  }

  // ---------------- ROM loading ----------------
  function bytesToB64(u8) { let s = ''; const CH_ = 0x8000; for (let i = 0; i < u8.length; i += CH_) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH_)); return btoa(s); }
  function b64ToBytes(b) { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function showDrop(err) {
    $('#drop').classList.add('open');
    $('#dropErr').textContent = err || '';
  }
  function pulseLoad() { const b = $('#bLoadRom'); if (!b || b.hidden) return; b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); }
  async function fetchRom() {
    const btn = $('#bFetch'); const old = btn.textContent;
    btn.disabled = true; btn.textContent = 'Downloading…'; $('#dropErr').textContent = '';
    try {
      const r = await fetch(ROM_URL, { cache: 'no-store' });
      if (!r.ok) throw new Error('the server answered ' + r.status);
      const buf = await r.arrayBuffer();
      await addFiles([new File([buf], '41cx.mod')]);
    } catch (e) {
      $('#dropErr').textContent = 'Could not download the ROM (' + (e.message || e) + '). Check the internet connection, or download 41cx.mod yourself and click "Choose ROM file…".';
    } finally { btn.disabled = false; btn.textContent = old; }
  }
  function hideDrop() { $('#drop').classList.remove('open', 'hover'); }

  async function addFiles(files, auto) {
    const progFiles = Array.from(files || []).filter(f => /\.(txt|lst|raw|h41|json)$/i.test(f.name));
    if (progFiles.length && ready) { for (const f of progFiles) await loadProgramFile(f); }
    files = Array.from(files || []).filter(f => /\.(mod|rom|bin)$/i.test(f.name) || f.size === 8192 || f.size === 5120);
    if (!files.length) { if (!progFiles.length || !ready) toast('Drop .MOD/.ROM files, or programs (.txt/.raw)'); return; }
    const parsed = [];
    const errs = [];
    for (const f of files) {
      try {
        const u8 = new Uint8Array(await f.arrayBuffer());
        const head = String.fromCharCode.apply(null, u8.subarray(0, 200)).toLowerCase();
        if (/<(!doctype|html|head|meta|script)/.test(head)) throw new Error(f.name + ' is a saved web page, not the ROM. Use "Get the ROM for me", or on GitHub open the file and click the download (raw) button.');
        const img = window.HP41.parseImage(f.name, u8);
        parsed.push({ name: f.name, b64: bytesToB64(u8), os: img.pages.some(p => p.page <= 2) });
      } catch (e) { errs.push(e.message); }
    }
    if (!parsed.length) { if ($('#drop').classList.contains('open')) $('#dropErr').textContent = errs.join('\n'); else toast(errs[0]); return; }
    let roms = LS.get(K_ROMS, []);
    const newOs = parsed.some(p => p.os && /mod$/i.test(p.name)) || parsed.filter(p => p.os).length >= 3;
    if (newOs) { roms = roms.filter(r => !r.os); LS.del(K_STATE); clearMemoryLost = true; }
    for (const p of parsed) { roms = roms.filter(r => r.name !== p.name); roms.push(p); }
    roms.sort((a, b) => (b.os ? 1 : 0) - (a.os ? 1 : 0));
    if (!LS.set(K_ROMS, roms)) { toast('Could not store the ROM in this browser'); }
    if (errs.length) toast(errs[0]);
    else toast(auto ? 'HP-41CX ROM installed' : parsed.length === 1 ? 'Loaded ' + parsed[0].name : 'Loaded ' + parsed.length + ' files');
    closeSheets();
    if (worker && ready && !newOs) { await requestSave(); }
    startEngine();
  }
  function bindDrop(doc) {
    let depth = 0;
    doc.addEventListener('dragenter', (e) => { if (hasFiles(e)) { e.preventDefault(); depth++; $('#drop').classList.add('open', 'hover'); } });
    doc.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    doc.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth && ready) hideDrop(); else if (!depth) $('#drop').classList.remove('hover'); });
    doc.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('#drop').classList.remove('hover'); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); else if (ready) hideDrop(); });
  }
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');

  // ---------------- always on top (Document Picture-in-Picture) ----------------
  let pipWin = null;
  async function togglePip() {
    if (pipWin) { pipWin.close(); return; }
    if (!('documentPictureInPicture' in window)) {
      toast(window.top !== window ? 'Open the app in its own window to pin it on top' : 'This browser cannot pin windows on top');
      return;
    }
    try {
      const r = app.getBoundingClientRect();
      pipWin = await window.documentPictureInPicture.requestWindow({ width: Math.round(Math.max(260, r.width)), height: Math.round(Math.max(420, r.height)) });
    } catch (e) { toast('Could not open a floating window here'); pipWin = null; return; }
    // copy styles
    for (const s of document.querySelectorAll('style,link[rel=stylesheet]')) pipWin.document.head.appendChild(s.cloneNode(true));
    pipWin.document.documentElement.dataset.theme = document.documentElement.dataset.theme || '';
    pipWin.document.title = document.title;
    pipWin.document.body.appendChild(app);
    $('#away').classList.remove('open');
    $('#pinned').hidden = false;
    $('#bPin').setAttribute('aria-pressed', 'true');
    bindDoc(pipWin);
    new pipWin.ResizeObserver(layout).observe(app);
    pipWin.addEventListener('pagehide', () => {
      document.body.prepend(app);
      $('#pinned').hidden = true;
      $('#bPin').setAttribute('aria-pressed', 'false');
      pipWin = null; setTimeout(layout, 0);
    });
    setTimeout(layout, 30);
  }

  // ---------------- one live copy across windows ----------------
  let away = false;
  const bc = ('BroadcastChannel' in window) ? new BroadcastChannel('hp41cx') : null;
  const myId = Math.random().toString(36).slice(2);
  async function claim() {
    if (!bc) return;
    bc.postMessage({ t: 'takeover', id: myId });
    await new Promise(r => setTimeout(r, 350));   // let another copy save first
  }
  if (bc) bc.onmessage = async (e) => {
    const m = e.data;
    if (m.t === 'takeover' && m.id !== myId && worker) {
      await requestSave();
      if (latestState) saveState(latestState);
      away = true;
      if (worker) { worker.terminate(); worker = null; ready = false; }
      $('#away').classList.add('open');
    }
  };

  // ---------------- wiring ----------------
  function bindDoc(win) {
    win.document.addEventListener('keydown', onKeyDown);
    win.document.addEventListener('paste', onPaste);
    bindDrop(win.document);
    win.addEventListener('resize', layout);
  }

  async function main() {
    buildLcd(); buildKeys();
    bindPointer($('#calc'));
    bindMenu();
    bindPrograms();
    bindDoc(window);
    $('#file').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
    $('#bChoose').onclick = () => $('#file').click();
    $('#bFetch').onclick = fetchRom;
    $('#bNotNow').onclick = () => { if (ready) hideDrop(); };
    $('#bLoadRom').onclick = () => showDrop();
    $('#bMenuRom').onclick = () => { closeSheets(); showDrop(); };
    $('#bUseHere').onclick = async () => { away = false; $('#away').classList.remove('open'); await claim(); startEngine(); };
    new ResizeObserver(layout).observe($('#stage'));
    fit.classList.toggle('with-stack', !!settings.stack);
    $('#bStack').setAttribute('aria-pressed', !!settings.stack);
    if ('documentPictureInPicture' in window && window.top === window) $('#bPin').hidden = false;
    layout();
    // persist the latest snapshot when the window goes away
    const flush = () => { if (latestState && !away) saveState(latestState); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { requestSave().then(flush); } });
    await claim();
    startEngine();
    autoInstallRom();
  }

  // ---------------- built-in / automatic ROM ----------------
  // A personal build ships the ROM inside the package (extension: rom/41cx.mod;
  // single file: a base64 <script id="bundled-rom">). Otherwise the first start
  // downloads 41cx.mod once. Either way the calculator is usable meanwhile in Basic mode.
  const K_AUTO = 'hp41.autorom';
  async function bundledRom() {
    const tag = document.getElementById('bundled-rom');
    if (tag && tag.textContent.trim()) return b64ToBytes(tag.textContent.trim()).buffer;
    if (window.HP41_BUNDLED_ROM) {
      try { const r = await fetch(window.HP41_BUNDLED_ROM); if (r.ok) return await r.arrayBuffer(); } catch (e) {}
    }
    return null;
  }
  async function autoInstallRom() {
    if (LS.get(K_ROMS, []).length) return;
    if (/[?&]noautorom\b/.test(location.search)) return;
    const local = await bundledRom();
    if (local) { await addFiles([new File([local], '41cx.mod')], true); return; }
    if (LS.get(K_AUTO, null)) return;              // tried before or ROM removed on purpose: don't keep downloading
    LS.set(K_AUTO, 'tried');
    try {
      toast('Installing the HP-41CX ROM…');
      const r = await fetch(ROM_URL, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      await addFiles([new File([await r.arrayBuffer()], '41cx.mod')], true);
    } catch (e) {
      toast('Offline: using Basic mode. Click "Load ROM" when you are online.');
    }
  }
  main();
}
