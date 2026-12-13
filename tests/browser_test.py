import sys, time, json, os
from playwright.sync_api import sync_playwright

import os, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROM = os.environ.get('HP41_ROM', os.path.join(ROOT, 'roms', '41cx.mod'))
CHROME = os.environ.get('CHROME_PATH') or None
PAGE = 'file://'+os.path.join(ROOT,'dist','HP41CX.html')+'?noautorom'
ROM = ROM
OUT = os.path.join(ROOT,'tests','shots')
os.makedirs(OUT, exist_ok=True)
results = []

def check(name, ok, info=''):
    results.append(ok)
    print(('PASS ' if ok else 'FAIL ') + name + ('  ' + str(info) if info else ''))

LCD_JS = "() => document.querySelector('#lcd').getAttribute('aria-label')"

def lcd(p):
    return (p.evaluate(LCD_JS) or '').strip()

def wait_lcd(p, pred, timeout=8):
    t = time.time()
    while time.time() - t < timeout:
        v = lcd(p)
        if pred(v): return v
        time.sleep(0.05)
    return lcd(p)

def reg(p, n):
    return p.evaluate(f"() => document.querySelector('#r{n}').textContent")

def click(p, code, hold=0.06):
    el = p.locator(f'.key[data-code="{code}"]')
    el.hover(); p.mouse.down(); time.sleep(hold); p.mouse.up()

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=CHROME, headless=False, args=['--autoplay-policy=no-user-gesture-required'])
    ctx = br.new_context(viewport={'width': 420, 'height': 720}, accept_downloads=True)
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    p.goto(PAGE)
    p.wait_for_timeout(500)
    check('opens in Basic mode with Load ROM offered', p.locator('#bLoadRom').is_visible() and not p.locator('#drop').is_visible())
    p.screenshot(path=f'{OUT}/01_first_start.png')

    # load the ROM through the file chooser
    p.set_input_files('#file', ROM)
    v = wait_lcd(p, lambda s: s == '0.0000' and not p.locator('#bLoadRom').is_visible(), 15)
    check('ROM loads and is ready (MEMORY LOST cleared automatically)', v == '0.0000', v)
    check('drop panel closed', not p.locator('#drop').is_visible())

    # mouse clicks (let the cold start finish first, as on the real machine)
    p.wait_for_timeout(2500)
    click(p, 0xc3)  # <-
    v = wait_lcd(p, lambda s: s.startswith('0.0000'))
    check('backarrow click', v.startswith('0.0000'), v)
    for c in [0x36, 0x76, 0x13, 0x86, 0x15]:  # 1 2 ENTER 3 +
        click(p, c); p.wait_for_timeout(250)
    v = wait_lcd(p, lambda s: s.startswith('15'))
    check('12 ENTER 3 + by mouse', v.startswith('15.0000'), v)

    # PC keyboard typing
    p.keyboard.type('7*')
    v = wait_lcd(p, lambda s: s.startswith('105'))
    check('typed 7*', v.startswith('105.0000'), v)
    p.keyboard.press('Tab'); p.keyboard.press('C')     # shift sqrt = x^2
    v = wait_lcd(p, lambda s: s.startswith('11,025'))
    check('Tab C = x^2', v.startswith('11,025.0000'), v)
    p.keyboard.type('2'); p.keyboard.press('^')        # 11025^2
    v = wait_lcd(p, lambda s: s.startswith('121'))
    check('^ key = y^x', v.startswith('121,550,625'), v)

    # stack panel
    p.click('#bStack'); p.wait_for_timeout(400)
    check('stack panel visible', p.locator('#stack').is_visible())
    check('stack X full precision', reg(p, 'X') == '121550625', reg(p, 'X'))
    p.screenshot(path=f'{OUT}/02_stack.png')

    # copy X to clipboard
    p.keyboard.press('Control+c'); p.wait_for_timeout(300)
    toast = p.locator('#toast').text_content()
    check('Ctrl+C copies X', '121550625' in toast, toast)

    # paste a number (like copying a cell from Excel)
    for text, want in [('1,234.5', '1234.5'), ('-0.000123', '-0.000123'), ('6.02E23', '6.02E23'), ('(42)', '-42'), ('3,5', '3.5')]:
        p.keyboard.press('Enter')
        p.evaluate("t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true})); }", text)
        t0 = time.time()
        while time.time() - t0 < 6 and reg(p, 'X') != want: time.sleep(0.05)
        check(f'paste {text!r}', reg(p, 'X') == want, reg(p, 'X'))
    p.keyboard.press('Enter')

    # alpha typing + XEQ by name
    p.keyboard.press('F4'); p.keyboard.type('HI THERE 41'); p.keyboard.press('Enter')
    p.wait_for_timeout(600)
    al = p.evaluate("() => document.querySelector('#rA').textContent")
    check('alpha typed into Alpha register', al == 'HI THERE 41', al)

    # hold a key: preview name, then NULL
    el = p.locator('.key[data-code="113"]')  # SIN
    el.hover(); p.mouse.down()
    v1 = wait_lcd(p, lambda s: 'SIN' in s, 3)
    v2 = wait_lcd(p, lambda s: 'NULL' in s, 5)
    p.mouse.up(); p.wait_for_timeout(400)
    check('holding SIN previews name then NULL', 'SIN' in v1 and 'NULL' in v2, (v1, v2))

    # program: count to 2000 then stop; check it keeps running in a background tab
    # LBL "CNT" 0 STO 00 LBL 01 1 ST+ 00 RCL 00 2000 X>Y? GTO 01 RCL 00 RTN  (keyed via PC keyboard)
    p.keyboard.press('F3')
    seq = [('Tab',), ('L',), ('F4',), 'CNT', ('Enter',), '0', ('L',), '00', ('Tab',), ('L',), '01', '1', ('L',), '+', '00',
           ('M',), '00', '200', ('Tab',), '*', ('Tab',), ('M',), '01', ('M',), '00', ('Tab',), ('P',)]
    # note: X>Y? leaves 2000 vs counter; keep it simple: loop while 2000 > counter
    for s in seq:
        if isinstance(s, tuple): p.keyboard.press(s[0])
        else: p.keyboard.type(s)
        p.wait_for_timeout(120)
    p.keyboard.press('F3'); p.wait_for_timeout(500)
    # run at real speed
    p.keyboard.press('K'); p.keyboard.press('F4'); p.keyboard.type('CNT'); p.keyboard.press('Enter')
    p.wait_for_timeout(1500)
    r1 = reg(p, 'Y') + reg(p, 'Z') + reg(p, 'X')
    # cover it with another tab (page becomes hidden, timers throttled)
    cdp = ctx.new_cdp_session(p)
    wid = cdp.send('Browser.getWindowForTarget')['windowId']
    def minimize(on):
        cdp.send('Browser.setWindowBounds', {'windowId': wid, 'bounds': {'windowState': 'minimized' if on else 'normal'}})
    minimize(True); time.sleep(0.5)
    time.sleep(6)
    minimize(False); p.wait_for_timeout(800)
    r2 = reg(p, 'Y') + reg(p, 'Z') + reg(p, 'X')
    check('program keeps running while window is in the background', r1 != r2, (r1, r2))
    v = wait_lcd(p, lambda s: s.startswith('200.0000'), 90)
    check('loop program finished (200)', v.startswith('200.0000'), v)

    # clock keeps time: TIME twice, 3 s apart, while hidden
    def xeq(name):
        p.keyboard.press('K'); p.keyboard.press('F4'); p.keyboard.type(name); p.keyboard.press('Enter'); p.wait_for_timeout(700)
    xeq('TIME'); t1 = float(reg(p, 'X'))
    other = ctx.new_page(); other.goto('about:blank'); other.bring_to_front(); time.sleep(4); other.close(); p.bring_to_front(); p.wait_for_timeout(300)
    xeq('TIME'); t2 = float(reg(p, 'X'))
    def secs(t):
        h = int(t); m = int(round((t - h) * 100, 6)); s = round(((t - h) * 100 - m) * 100, 2); return h * 3600 + m * 60 + s
    d = secs(t2) - secs(t1)
    check('clock advances in real time while another window is in front', 3.5 <= d <= 7, d)
    lt = time.localtime()
    check('clock matches PC time', abs(secs(t2) - (lt.tm_hour*3600+lt.tm_min*60+lt.tm_sec)) < 5, (t2, time.strftime('%H:%M:%S')))

    # persistence: reload, values still there
    p.keyboard.type('314'); p.keyboard.press('Enter'); p.wait_for_timeout(1600)
    p.reload(); p.wait_for_timeout(1500)
    v = wait_lcd(p, lambda s: '314' in s, 6)
    check('continuous memory across reload', '314' in v, v)
    check('ROM not asked for again', not p.locator('#drop').is_visible())
    p.keyboard.press('Backspace'); xeq('CNT')
    v = wait_lcd(p, lambda s: s.startswith('200.0000'), 90)
    check('program survived reload', v.startswith('200.0000'), v)

    # turbo
    p.click('#bMenu'); p.click('#speed button[data-v="0"]'); p.click('[data-close]')
    p.keyboard.press('Backspace'); p.wait_for_timeout(300)
    t0 = time.time(); xeq('CNT')
    wait_lcd(p, lambda s: s.startswith('200.0000'), 30)
    check('Max speed runs the loop quickly', time.time() - t0 < 6, round(time.time() - t0, 2))
    p.click('#bMenu'); p.click('#speed button[data-v="1"]'); p.click('[data-close]')

    # second window takes over, first steps aside (no double-writing of memory)
    p2 = ctx.new_page(); p2.goto(PAGE); p2.wait_for_timeout(1500)
    check('second window becomes live', '200' in (p2.evaluate(LCD_JS) or '') or len((p2.evaluate(LCD_JS) or '')) > 0)
    check('first window shows "open in another window"', p.locator('#away').is_visible())
    p2.close()
    p.click('#bUseHere'); p.wait_for_timeout(1200)
    check('take it back', not p.locator('#away').is_visible() and len(lcd(p)) > 0, lcd(p))

    # resize: scales to tiny and large windows
    for w, h in [(300, 520), (900, 700), (1200, 400)]:
        p.set_viewport_size({'width': w, 'height': h}); p.wait_for_timeout(250)
        bb = p.locator('#calc').bounding_box()
        fits = bb['x'] >= 0 and bb['y'] >= 30 and bb['x'] + bb['width'] <= w + 1 and bb['y'] + bb['height'] <= h + 1
        check(f'fits {w}x{h}', fits, bb)
        p.screenshot(path=f'{OUT}/03_size_{w}x{h}.png')
    p.set_viewport_size({'width': 420, 'height': 720})

    # stress: 400 fast random key taps from the PC keyboard, then check it still works
    import random
    random.seed(7)
    keys = list('0123456789.+-*/') + ['Enter', 'Backspace', 'Tab', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'Q', 'R', 'S']
    for i in range(400): p.keyboard.press(random.choice(keys))
    p.wait_for_timeout(4000)
    p.wait_for_timeout(500)
    ann = lambda: p.evaluate("() => [...document.querySelectorAll('#ann span.on')].map(s => s.textContent)")
    for _ in range(3):
        for k in ['Backspace'] * 3: p.keyboard.press(k)
        p.wait_for_timeout(400)
        a = ann()
        for mode, key in [('PRGM', 'F3'), ('ALPHA', 'F4'), ('USER', 'F2')]:
            if mode in a: p.keyboard.press(key); p.wait_for_timeout(400)
    p.keyboard.press('Backspace'); p.wait_for_timeout(400)
    print('   state after random keys:', lcd(p), ann())
    p.keyboard.type('6'); p.keyboard.press('Enter'); p.keyboard.type('7*'); p.wait_for_timeout(1500)
    check('after 400 rapid random keys, 6x7 works', reg(p, 'X') == '42', reg(p, 'X'))

    # ---- programs: key in a listing, list it, save .txt/.raw/backup, restore ----
    p.click('#bProgs'); p.wait_for_timeout(500)
    p.fill('#progText', '01 LBL "HYP"\n02 X^2\n03 X<>Y\n04 X^2\n05 +\n06 SQRT\n07 END\n')
    p.click('#bKeyIn')
    t0 = time.time()
    while time.time() - t0 < 30 and 'HYP' not in (p.locator('#proglist').text_content() or ''): time.sleep(0.2)
    lst = p.locator('#proglist').text_content()
    check('listing keyed in and listed', 'HYP' in lst and 'CNT' in lst, lst)
    with p.expect_download() as d: p.locator('#proglist li', has_text='HYP').locator('button', has_text='.txt').click()
    txt = open(d.value.path()).read()
    check('save .txt', 'LBL "HYP"' in txt and 'SQRT' in txt, txt.replace('\n', ' | '))
    with p.expect_download() as d: p.locator('#proglist li', has_text='HYP').locator('button', has_text='.raw').click()
    raw = open(d.value.path(), 'rb').read()
    check('save .raw', raw[-3:] == bytes([0xc0, 0, 0x2f]) and b'HYP' in raw, raw.hex())
    with p.expect_download() as d: p.click('#bSaveMem')
    backup = d.value.path(); bname = d.value.suggested_filename
    check('save memory backup', bname.endswith('.h41') and os.path.getsize(backup) > 1000, bname)
    p.click('#progs [data-close]')
    p.keyboard.type('3'); p.keyboard.press('Enter'); p.keyboard.type('4')
    xeq('HYP'); t0 = time.time()
    while time.time() - t0 < 10 and reg(p, 'X') != '5': time.sleep(0.1)
    check('keyed-in program runs: HYP(3,4)=5', reg(p, 'X') == '5', reg(p, 'X'))
    # wipe memory, then restore the backup and load the .raw into a clean machine
    p.click('#bMenu'); p.click('#bReset'); p.click('#bResetYes'); p.wait_for_timeout(3000)
    p.keyboard.press('Backspace'); p.wait_for_timeout(300)
    p.click('#bProgs'); p.wait_for_timeout(600)
    check('memory cleared', 'HYP' not in p.locator('#proglist').text_content(), p.locator('#proglist').text_content())
    p.set_input_files('#pfile', backup); p.wait_for_timeout(1500)
    p.click('#progs [data-close]'); p.click('#bProgs'); p.wait_for_timeout(600)
    check('backup restored (programs back)', 'HYP' in p.locator('#proglist').text_content() and 'CNT' in p.locator('#proglist').text_content(), p.locator('#proglist').text_content())
    p.click('#progs [data-close]')
    p.click('#bMenu'); p.click('#bReset'); p.click('#bResetYes'); p.wait_for_timeout(3000)
    p.keyboard.press('Backspace'); p.wait_for_timeout(300)
    rawfile = os.path.join(tempfile.gettempdir(),'HYP.raw'); open(rawfile, 'wb').write(raw)
    p.set_input_files('#pfile', rawfile)
    t0 = time.time(); p.wait_for_timeout(3000)
    p.keyboard.type('5'); p.keyboard.press('Enter'); p.keyboard.type('12')
    xeq('HYP'); t0 = time.time()
    while time.time() - t0 < 10 and reg(p, 'X') != '13': time.sleep(0.1)
    check('.raw file loads and runs: HYP(5,12)=13', reg(p, 'X') == '13', reg(p, 'X'))
    p.click('#bProgs'); p.wait_for_timeout(500)
    p.screenshot(path=f'{OUT}/05_programs.png')
    p.click('#progs [data-close]')

    p.screenshot(path=f'{OUT}/04_final.png')
    check('no page errors', not errors, errors[:5])
    br.close()

print(f"\n{sum(results)} passed, {len(results)-sum(results)} failed")
sys.exit(0 if all(results) else 1)
