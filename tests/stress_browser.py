"""Stress test: backup/restore, program save/load and ROM loading, repeated in a real Chrome window."""
import sys, time, os, json, random, struct
from playwright.sync_api import sync_playwright
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROM = os.environ.get('HP41_ROM', os.path.join(ROOT, 'roms', '41cx.mod'))
CHROME = os.environ.get('CHROME_PATH') or None
sys.path.insert(0, os.path.dirname(__file__))

PAGE = 'file://'+os.path.join(ROOT,'dist','HP41CX.html')+'?noautorom'
MOD = ROM
PRINTER = os.environ.get('HP41_PRINTER_MOD','')
import tempfile
TMP = os.path.join(tempfile.gettempdir(), 'hp41-stress'); os.makedirs(TMP, exist_ok=True)
CYCLES = int(sys.argv[1]) if len(sys.argv) > 1 else 6
res = []
def check(name, ok, info=''):
    res.append(ok); print(('PASS ' if ok else 'FAIL ') + name + ('  ' + str(info) if (info != '' and not ok) else ''), flush=True)

# a pool of programs: (listing, inputs, expected X)
POOL = [
    ('LBL "HYP"\nX^2\nX<>Y\nX^2\n+\nSQRT\nEND\n', ['3', 'Enter', '4'], '5'),
    ('LBL "CUBE"\nENTER^\nENTER^\n*\n*\nEND\n', ['7'], '343'),
    ('LBL "FAC"\nFACT\nEND\n', ['10'], '3628800'),
    ('LBL "AVG"\n+\n2\n/\nEND\n', ['10', 'Enter', '20'], '15'),
    ('LBL "SUMN"\nSTO 01\n0\nSTO 02\nLBL 01\nRCL 01\nST+ 02\nDSE 01\nGTO 01\nRCL 02\nEND\n', ['10'], '55'),
    ('LBL "CIRC"\nX^2\nPI\n*\nEND\n', ['2'], '12.56637062'),
    ('LBL "TXT"\n"HELLO"\n├" WORLD"\nALENG\nEND\n', [], '11'),
]


with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=CHROME, headless=False)
    ctx = br.new_context(viewport={'width': 440, 'height': 900}, accept_downloads=True)
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    lcd = lambda: (p.evaluate("() => document.querySelector('#lcd').getAttribute('aria-label')") or '').strip()
    X = lambda: p.evaluate("() => document.querySelector('#rX').textContent")
    ann = lambda: p.evaluate("() => [...document.querySelectorAll('#ann span.on')].map(s => s.textContent)")
    def wait(fn, t=10):
        t0 = time.time()
        while time.time() - t0 < t:
            if fn(): return True
            time.sleep(0.1)
        return False
    def idle():
        for _ in range(3):
            a = ann()
            if 'PRGM' in a: p.keyboard.press('F3'); p.wait_for_timeout(300)
            if 'ALPHA' in a: p.keyboard.press('F4'); p.wait_for_timeout(300)
        p.keyboard.press('Backspace'); p.wait_for_timeout(300)
    def xeq(name):
        p.keyboard.press('K'); p.keyboard.press('F4'); p.keyboard.type(name); p.keyboard.press('Enter')
    def run(prog):
        lst, inputs, want = prog
        name = lst.split('"')[1]
        idle()
        for k in inputs:
            if k == 'Enter': p.keyboard.press('Enter')
            else: p.keyboard.type(k)
        xeq(name)
        ok = wait(lambda: X() == want, 20)
        return ok, X()
    def programs():
        p.click('#bProgs'); p.wait_for_timeout(200)
        wait(lambda: 'Reading' not in p.locator('#proglist').text_content(), 5)
        t = p.locator('#proglist').text_content(); p.click('#progs [data-close]'); return t
    def clear_toast():
        p.evaluate("() => { document.querySelector('#toast').textContent = '' }")
    def clear_memory():
        p.click('#bMenu'); p.click('#bReset'); p.click('#bResetYes')
        wait(lambda: 'MEMORY' in lcd(), 6); p.wait_for_timeout(2500); idle()
    def import_text(text):
        clear_toast(); p.click('#bProgs'); p.fill('#progText', text); p.click('#bKeyIn')
        wait(lambda: 'Program loaded' in (p.locator('#toast').text_content() or ''), 30)
        p.wait_for_timeout(300); p.click('#progs [data-close]')

    p.goto(PAGE)
    p.set_input_files('#file', MOD)
    check('ROM load', wait(lambda: lcd() == '0.0000' and not p.locator('#bLoadRom').is_visible(), 15), lcd())
    p.wait_for_timeout(2500); idle()

    random.seed(41)
    for cyc in range(1, CYCLES + 1):
        chosen = random.sample(POOL, 3)
        for prog in chosen: import_text(prog[0])
        names = [c[0].split('"')[1] for c in chosen]
        lst = programs()
        check(f'[{cyc}] imported {names}', all(n in lst for n in names), lst)
        for prog in chosen:
            ok, got = run(prog); check(f'[{cyc}] run {prog[0].split(chr(34))[1]} = {prog[2]}', ok, got)
        # store data registers too
        idle(); p.keyboard.type(str(1000 + cyc)); p.keyboard.press('L'); p.keyboard.type('07'); p.wait_for_timeout(400)
        # save: backup, every .raw and the full listing
        p.click('#bProgs'); p.wait_for_timeout(500)
        with p.expect_download() as d: p.click('#bSaveMem')
        bk = f'{TMP}/backup{cyc}.h41'; d.value.save_as(bk)
        raws = {}
        for n in names:
            with p.expect_download() as d: p.locator('#proglist li', has_text=n + ' ·').locator('button', has_text='.raw').click()
            f = f'{TMP}/{n}_{cyc}.raw'; d.value.save_as(f); raws[n] = f
        with p.expect_download() as d: p.click('#bSaveAll')
        alltxt = f'{TMP}/all{cyc}.txt'; d.value.save_as(alltxt)
        p.click('#progs [data-close]')
        check(f'[{cyc}] backup is valid JSON', json.load(open(bk)).get('format') == 'HP41CX-memory')
        # wipe, restore backup, verify everything came back
        clear_memory()
        check(f'[{cyc}] memory wiped', not any(n in programs() for n in names))
        clear_toast(); p.set_input_files('#pfile', bk)
        wait(lambda: 'Memory restored' in (p.locator('#toast').text_content() or ''), 8); p.wait_for_timeout(500)
        lst = programs()
        check(f'[{cyc}] backup restored programs', all(n in lst for n in names), lst)
        idle(); p.keyboard.press('M'); p.keyboard.type('07'); p.wait_for_timeout(500)
        check(f'[{cyc}] backup restored R07', X() == str(1000 + cyc), X())
        ok, got = run(chosen[0]); check(f'[{cyc}] restored program runs', ok, got)
        # wipe, load each .raw, run
        clear_memory()
        for n, f in raws.items():
            clear_toast(); p.set_input_files('#pfile', f)
            wait(lambda: 'Program loaded' in (p.locator('#toast').text_content() or ''), 30); p.wait_for_timeout(300)
        lst = programs()
        check(f'[{cyc}] .raw files reloaded', all(n in lst for n in names), lst)
        for prog in chosen:
            ok, got = run(prog); check(f'[{cyc}] .raw program runs {prog[0].split(chr(34))[1]}', ok, got)
        # wipe, load the combined .txt listing
        clear_memory()
        clear_toast(); p.set_input_files('#pfile', alltxt)
        wait(lambda: 'Program loaded' in (p.locator('#toast').text_content() or ''), 40); p.wait_for_timeout(400)
        lst = programs()
        check(f'[{cyc}] combined listing reloaded', all(n in lst for n in names), lst)
        clear_memory()

    # ---- ROM loading stress ----
    # separate .ROM files (V41 style)
    import subprocess
    js = ("const HP41=require(process.argv[1]+'/src/nut.js');const fs=require('fs');"
          "const img=HP41.parseImage('cx.mod',fs.readFileSync(process.argv[2]));"
          "const nm={0:'NUT0.ROM',1:'NUT1.ROM',2:'NUT2.ROM',3:'XFUNS3.ROM'};"
          "for(const pg of img.pages){const n=pg.page===5?(pg.bank===1?'TIME.ROM':'XFUNS5.ROM'):nm[pg.page];"
          "const b=Buffer.alloc(8192);pg.words.forEach((w,i)=>b.writeUInt16BE(w,2*i));fs.writeFileSync(process.argv[3]+'/'+n,b);}")
    subprocess.run(['node', '-e', js, ROOT, ROM, TMP], check=True)
    roms = [f'{TMP}/{n}' for n in ['NUT0.ROM', 'NUT1.ROM', 'NUT2.ROM', 'XFUNS3.ROM', 'TIME.ROM', 'XFUNS5.ROM']]
    for rnd in range(3):
        p.click('#bMenu'); p.click('#bForget'); p.wait_for_timeout(500)
        check(f'[rom {rnd}] back in Basic mode after removing', p.locator('#bLoadRom').is_visible())
        files = roms if rnd % 2 == 0 else [MOD]
        p.set_input_files('#file', files)
        check(f'[rom {rnd}] boots from {"six .ROM files" if rnd % 2 == 0 else ".MOD"}', wait(lambda: lcd() == '0.0000' and not p.locator('#bLoadRom').is_visible(), 15), lcd())
        p.wait_for_timeout(2500); idle()
        xeq('DATE'); check(f'[rom {rnd}] CX DATE works', wait(lambda: X() not in ('0', ''), 5), X())
        import_text(POOL[0][0]); ok, got = run(POOL[0]); check(f'[rom {rnd}] program runs', ok, got)
    # plug-in module into a port, then remove it (optional: HP41_PRINTER_MOD)
    if PRINTER:
      p.set_input_files('#file', PRINTER); p.wait_for_timeout(3500)
      p.click('#bMenu'); mods = p.locator('#modlist').text_content(); p.click('#menu [data-close]')
      check('plug-in module listed', '82143a' in mods.lower(), mods)
      ok, got = run(POOL[0]); check('memory kept and works with module plugged in', ok, got)
      p.click('#bMenu'); p.locator('#modlist li', has_text='82143a').locator('button').click(); p.wait_for_timeout(2500)
      mods = p.locator('#modlist').text_content(); p.click('#menu [data-close]')
      check('plug-in module removed', '82143a' not in mods.lower(), mods)
      ok, got = run(POOL[0]); check('works after module removed', ok, got)
    # reload persistence 5x
    for i in range(5):
        idle(); p.keyboard.type(str(77 + i)); p.keyboard.press('Enter'); p.wait_for_timeout(1500)
        p.reload(); ok = wait(lambda: lcd().startswith(str(77 + i)), 8)
        check(f'reload {i + 1}: X kept', ok, lcd())
    ok, got = run(POOL[0]); check('program still there after 5 reloads', ok, got)
    # corrupt / wrong files are rejected cleanly
    open(f'{TMP}/junk.raw', 'wb').write(os.urandom(200))
    open(f'{TMP}/bad.txt', 'w').write('LBL "X"\nNOTAFUNCTION\nEND\n')
    open(f'{TMP}/bad.h41', 'w').write('{"format":"HP41CX-memory","state":{"v":9}}')
    for f in ['junk.raw', 'bad.txt', 'bad.h41']:
        p.click('#bProgs'); p.set_input_files('#pfile', f'{TMP}/{f}'); p.wait_for_timeout(1500)
        msg = p.locator('#progErr').text_content() or p.locator('#toast').text_content()
        p.click('#progs [data-close]')
        check(f'bad file {f} rejected with a message', bool(msg.strip()), msg)
        ok, got = run(POOL[0]); check(f'calculator fine after {f}', ok, got)
    check('no page errors', not errors, errors[:3])
    br.close()
print(f'\n{sum(res)} passed, {len(res) - sum(res)} failed')
sys.exit(0 if all(res) else 1)
