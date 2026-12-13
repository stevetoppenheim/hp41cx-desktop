/* Runs the HP-41 in a Web Worker so it keeps real time even when the
   window is in the background or covered by other applications. */
(function () {
  'use strict';
  const HP41 = self.HP41, PR = self.HP41PROG, CH = self.HP41CHARS, Basic41 = self.Basic41;
  let basic = null;        // built-in engine used until a system ROM is loaded
  let calc = null;
  let speed = 1;                 // multiple of real speed, 0 = maximum
  let settings = {};
  let last = 0, budget = 0, tickAcc = 0;
  let lastLcd = '', lastRegs = '', lastRegsTime = 0;
  let saveDirty = false, lastSave = 0;
  const queue = []; let qPressed = false, qPressCycle = 0, qReleaseCycle = 0;
  let mouseDown = false;
  let pendingSync = false;
  let importing = false;   // set the clock once the ROM has finished starting up
  let timer = null;

  function post(m) { self.postMessage(m); }

  function bootBasic(msg, errors) {
    calc = null; if (timer) { clearTimeout(timer); timer = null; }
    basic = new Basic41(CH);
    if (msg.basicState) { try { basic.loadState(msg.basicState); } catch (e) {} }
    basic.on('needRom', (what) => post({ type: 'needRom', what }));
    basic.on('note', (n) => post({ type: 'note', note: n }));
    lastLcd = ''; lastRegs = '';
    post({ type: 'ready', ok: true, basic: true, errors: errors || [], model: 'Basic mode', modules: [] });
    publishBasic(true);
  }
  function publishBasic(force) {
    const s = basic.lcdSnapshot();
    const key = (s.on ? 1 : 0) + s.chars.join(',') + '|' + s.punct.join('') + '|' + s.ann.join('');
    if (force || key !== lastLcd) { lastLcd = key; post({ type: 'lcd', lcd: s }); }
    const regs = basic.stackRegs(); const k = JSON.stringify(regs);
    if (force || k !== lastRegs) { lastRegs = k; post({ type: 'regs', regs }); }
    post({ type: 'state', state: basic.saveState() });
  }

  function boot(msg) {
    basic = null;
    if (!msg.roms || !msg.roms.length) { bootBasic(msg, []); return; }
    calc = new HP41();
    calc.clearRoms();
    const errors = [];
    // system images first, then plug-ins
    const imgs = [];
    for (const r of msg.roms || []) {
      try { imgs.push(HP41.parseImage(r.name, new Uint8Array(r.bytes))); } catch (e) { errors.push(e.message); }
    }
    imgs.sort((a, b) => Math.min(...a.pages.map(p => p.page)) - Math.min(...b.pages.map(p => p.page)));
    for (const img of imgs) {
      try { calc.loadImage(img, settings.extraXmem); } catch (e) { errors.push(e.message); }
    }
    calc.extraXmem = settings.extraXmem;
    calc.configRam(settings.extraXmem);
    if (!calc.hasOs()) {
      bootBasic(msg, errors.concat(['The system ROM (NUT0, NUT1 and NUT2) is missing, so the calculator is in Basic mode.']));
      return;
    }
    let restored = false;
    if (msg.state) { try { restored = calc.loadState(msg.state); } catch (e) { restored = false; } }
    if (!restored) calc.coldReset();
    calc.on('tone', f => post({ type: 'tone', f }));
    pendingSync = !!settings.syncClock;
    lastLcd = ''; lastRegs = '';
    post({
      type: 'ready', ok: true, restored, errors,
      model: calc.hasTimer ? (calc.rom[0][3] ? 'HP-41CX' : 'HP-41CV + Time') : (calc.mem >= 4 ? 'HP-41CV' : 'HP-41C'),
      modules: calc.modules.map(m => ({ title: m.title, pages: m.pages, port: m.port }))
    });
    last = performance.now(); budget = 0;
    if (!timer) loop();
  }

  function publish(force) {
    const s = calc.lcdSnapshot();
    const key = (s.on ? 1 : 0) + s.chars.join(',') + '|' + s.punct.join('') + '|' + s.ann.join('');
    if (force || key !== lastLcd) { lastLcd = key; post({ type: 'lcd', lcd: s }); }
    const now = performance.now();
    if (force || (calc.ramDirty && now - lastRegsTime > 60)) {
      calc.ramDirty = false; lastRegsTime = now; saveDirty = true;
      const names = ['T', 'Z', 'Y', 'X', 'L'];
      const regs = {};
      names.forEach((n, i) => { regs[n] = HP41.formatNum(HP41.decodeReg(calc.reg(i))); });
      regs.alpha = HP41.alphaRegister([calc.reg(5), calc.reg(6), calc.reg(7), calc.reg(8)]);
      const k = JSON.stringify(regs);
      if (force || k !== lastRegs) { lastRegs = k; post({ type: 'regs', regs }); }
    }
    if (saveDirty && now - lastSave > 1000) { saveDirty = false; lastSave = now; post({ type: 'state', state: calc.saveState() }); }
  }

  function serviceQueue() {
    if (qPressed) {
      if (calc.cycle - qPressCycle >= 40) { calc.release(); if (!calc.releasePending) { qPressed = false; qReleaseCycle = calc.cycle; } }
      return;
    }
    if (!queue.length || mouseDown) return;
    // typed keys may interrupt a running program; keys from an import always wait
    // until the ROM has finished the previous key (packing memory can take a while)
    const strict = queue[0] & 0x100;
    const idle = calc.kbState === 0 && (!calc.awake || (!strict && calc.cycle - qReleaseCycle > 4000) || calc.cycle - qReleaseCycle > 3000000);
    if (!idle) return;
    const code = queue.shift() & 0xff;
    if (calc.press(code)) { qPressed = true; qPressCycle = calc.cycle; }
  }

  function loop() {
    timer = null;
    if (!calc) return;
    const now = performance.now();
    const dt = now - last; last = now;
    // real-time clock (hundredths of a second)
    tickAcc += dt / 10;
    const ticks = Math.floor(tickAcc); tickAcc -= ticks;
    if (ticks) calc.timerTick(ticks);

    const fastInput = queue.length > 0 || qPressed;
    const deadline = now + 12;
    if (fastInput || speed === 0) {
      // run flat out (typing/pasting, or "maximum" speed)
      do {
        serviceQueue();
        calc.run(qPressed ? 40 : 400);
        if (!calc.awake && !queue.length && !qPressed) break;
      } while (performance.now() < deadline);
      budget = 0;
    } else if (calc.awake) {
      budget += Math.min(dt, 250) * (HP41.CYCLES_PER_SEC / 1000) * speed;
      let n = Math.floor(budget);
      while (n > 0 && calc.awake) {
        const ran = calc.run(Math.min(n, 2000));
        n -= ran; budget -= ran;
        if (performance.now() > deadline) { budget = Math.min(budget, 2000); break; }
      }
      if (!calc.awake) budget = 0;
    }
    if (pendingSync && !calc.awake) { pendingSync = false; calc.setClockToHost(); }
    if (importing && !queue.length && !qPressed && !calc.awake) { importing = false; post({ type: 'importDone' }); }
    publish(false);
    timer = setTimeout(loop, calc.awake || queue.length ? 4 : 16);
  }

  // PRGM while a plug-in module's program is stopped part-way: a real HP-41 opens that
  // (unchangeable) module program. To let you program straight away, first do GTO . . so
  // PRGM opens your own memory. Setting "PRGM opens your own memory" (on by default).
  let skipUp = false;
  function pointerInModule() {
    const b = calc.reg(0x0c);                       // status register b: FOCAL program pointer
    const ptr = (b[3] << 12) | (b[2] << 8) | (b[1] << 4) | b[0];
    return ptr >= 0x7000;                           // RAM pointers are byte(0-6):register; ports start at page 7
  }
  function prgmHome() {
    if (settings.prgmHome === false || calc.awake || queue.length || qPressed || mouseDown) return false;
    const s = calc.lcdSnapshot();
    if (!s.on || s.ann[10] || !pointerInModule()) return false;   // already in PRGM, or pointer in RAM
    for (const c of [0x12, 0x82, 0x77, 0x77, 0xc5]) queue.push(c);   // gold, GTO, . , . , PRGM
    post({ type: 'hint', text: 'PRGM: a module program was stopped, so GTO . . moved you to your own program memory.' });
    return true;
  }
  function kick() { if (calc && !timer) loop(); else if (calc && timer && !calc.awake) { clearTimeout(timer); loop(); } }

  function basicMessage(m) {
    switch (m.cmd) {
      case 'key': if (m.down) basic.key(m.code); break;
      case 'tap': for (const c of m.codes) basic.key(c & 0xff); break;
      case 'reset': basic.reset(); break;
      case 'save': post({ type: 'state', state: basic.saveState(), reply: m.id }); return;
      case 'programs': post({ type: 'programs', list: [], basic: true, reply: m.id }); return;
      case 'import': post({ type: 'progError', msg: 'Programs need the HP-41CX ROM. Click "Load ROM" on the toolbar to add it.' }); return;
      case 'loadMemory':
        if (m.state && m.state.kind === 'basic') { basic.loadState(m.state); post({ type: 'memoryLoaded' }); }
        else post({ type: 'progError', msg: 'This backup was made with the HP-41CX ROM loaded. Load the ROM first, then restore it.' });
        break;
      case 'stop': basic = null; return;
      default: break;
    }
    if (basic) publishBasic(m.cmd === 'refresh');
  }

  self.onmessage = (e) => {
    const m = e.data;
    if (basic && m.cmd !== 'init') { basicMessage(m); return; }
    switch (m.cmd) {
      case 'init':
        settings = m.settings || {};
        speed = settings.speed === undefined ? 1 : settings.speed;
        boot(m);
        break;
      case 'key':
        if (!calc) return;
        if (m.down && m.code === 0xc5 && prgmHome()) { skipUp = true; kick(); break; }
        if (!m.down && skipUp) { skipUp = false; break; }
        if (m.down) { mouseDown = true; calc.press(m.code); } else { mouseDown = false; calc.release(); }
        kick();
        break;
      case 'tap':
        if (!calc) return;
        for (const c of m.codes) { if (c === 0xc5 && !queue.length && !qPressed && prgmHome()) continue; queue.push(c); }
        kick();
        break;
      case 'settings':
        settings = Object.assign(settings, m.settings);
        if ('speed' in m.settings) speed = m.settings.speed;
        if (calc && 'syncClock' in m.settings && m.settings.syncClock) pendingSync = true;
        break;
      case 'syncClock':
        if (calc) { pendingSync = true; kick(); }
        break;
      case 'reset':
        if (!calc) return;
        calc.coldReset(); calc.release(true); queue.length = 0; qPressed = false;
        pendingSync = !!settings.syncClock;
        publish(true); post({ type: 'state', state: calc.saveState() });
        kick();
        break;
      case 'save':
        if (calc) post({ type: 'state', state: calc.saveState(), reply: m.id });
        else post({ type: 'state', state: null, reply: m.id });
        break;
      case 'programs': {
        if (!calc) return;
        let list = [];
        try {
          list = PR.programs(calc, CH).map(p => ({ name: p.name, lines: p.lines.length, listing: PR.listing(p), raw: p.raw || [] }));
        } catch (e) { post({ type: 'progError', msg: 'Could not read program memory: ' + e.message }); }
        post({ type: 'programs', list, reply: m.id });
        break;
      }
      case 'import': {
        if (!calc) return;
        try {
          const text = m.raw ? PR.rawToListing(new Uint8Array(m.raw), calc, CH) : m.text;
          const names = Object.keys(PR.xromTable(calc, CH).byName);
          const r = PR.listingToKeys(text, names, PR.memoryLabels(calc, CH));
          const pre = [];
          const ann = calc.ann;
          if (!calc.lcdEnable) pre.push(0x18);           // switch on
          pre.push(0xc3);                                  // clear any message / pending entry
          if (ann & 1) pre.push(0xc4);                     // leave ALPHA
          if (ann & 2) pre.push(0xc5);                     // leave PRGM
          for (const c of pre.concat(r.keys)) queue.push(c | 0x100);
          importing = true;
          post({ type: 'importStarted', lines: r.lines, programs: r.programs, name: m.name });
          kick();
        } catch (e) { post({ type: 'progError', msg: e.message }); }
        break;
      }
      case 'loadMemory':
        if (!calc) return;
        try {
          if (!calc.loadState(m.state)) throw new Error('not an HP-41 memory file');
          queue.length = 0; qPressed = false; calc.release(true);
          calc.ramDirty = true; publish(true);
          post({ type: 'state', state: calc.saveState() });
          post({ type: 'memoryLoaded' });
          kick();
        } catch (e) { post({ type: 'progError', msg: e.message }); }
        break;
      case 'refresh':
        if (calc) { calc.ramDirty = true; publish(true); }
        break;
      case 'stop':
        if (timer) clearTimeout(timer); timer = null; calc = null;
        break;
    }
  };
})();
