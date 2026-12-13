"""Hand programming in Chrome: key in a program with a label, run it, save it from the
Programs panel, clear it with CLP, load the saved file back, run it again; and the
"ROM" display in PRGM mode with its explanation and the GTO . . way out.
Usage: python tests/keyin_test.py   (needs a personal build: build.py --with-rom)"""
import os, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = 'file://' + os.path.join(ROOT, 'dist', 'personal', 'HP41CX.html')
CHROME = os.environ.get('CHROME_PATH') or None
OUT = '/tmp/keyin_saved.txt'
ok = bad = 0
def check(name, cond, detail=''):
    global ok, bad
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  ' + str(detail))); ok += bool(cond); bad += (not cond)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, headless=False)
    ctx = b.new_context(viewport={'width': 760, 'height': 900}, accept_downloads=True)
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(PAGE)
    lcd = lambda: (p.evaluate("document.querySelector('#lcd').getAttribute('aria-label')") or '').strip()
    t0 = time.time()
    while time.time() - t0 < 25 and lcd() != '0.0000': time.sleep(0.2)
    time.sleep(2.5)
    focus = lambda: p.locator('#calc').click(position={'x': 5, 'y': 5})
    def keys(seq, w=0.45):
        for k in seq: p.keyboard.press(k); time.sleep(w)
    focus()
    keys(['F3']); check('PRGM on a fresh calculator shows program memory', lcd().startswith('00 REG'), lcd())
    keys(['Tab', 'l', 'F4', 'D', 'B', 'L', 'F4']); check('LBL "DBL" keyed in', 'LBL' in lcd() and 'DBL' in lcd(), lcd())
    keys(['2', '*', 'Tab', 'p']); check('RTN keyed in', lcd().endswith('RTN'), lcd())
    keys(['F3', 'Backspace', '2', '1', 'k', 'F4', 'D', 'B', 'L', 'F4'], 0.45); time.sleep(1.2)
    check('21 XEQ "DBL" = 42', lcd() == '42.0000', lcd())
    p.click('#bProgs'); time.sleep(1.5)
    check('Programs panel lists DBL', 'DBL' in p.locator('#proglist').inner_text())
    with p.expect_download() as d:
        p.locator('#proglist li').filter(has_text='DBL').get_by_text('.txt').click()
    d.value.save_as(OUT); txt = open(OUT).read()
    check('saved listing is exactly what was keyed in', txt.split() == ['01', 'LBL', '"DBL"', '02', '2', '03', '*', '04', 'RTN', '05', 'END'], txt)
    p.click('#progs [data-close]'); time.sleep(0.4); focus()
    keys(['k', 'F4', 'C', 'L', 'P', 'F4', 'F4', 'D', 'B', 'L', 'F4']); time.sleep(1.2)
    p.click('#bProgs'); time.sleep(1.5)
    check('CLP removed it', 'DBL' not in p.locator('#proglist').inner_text())
    p.click('#progs [data-close]'); time.sleep(0.4)
    p.set_input_files('#pfile', OUT); time.sleep(6); focus()
    keys(['Backspace', '5', 'k', 'F4', 'D', 'B', 'L', 'F4']); time.sleep(1.2)
    check('reloaded program runs: 5 XEQ "DBL" = 10', lcd() == '10.0000', lcd())
    # A plug-in module program stopped part-way (like the Advantage matrix editor), using an
    # original test module in HP's ROM format (tests/make_test_module.py builds it).
    import subprocess; subprocess.run(['python3', os.path.join(ROOT, 'tests', 'make_test_module.py')], check=True)
    p.set_input_files('#file', os.path.join(ROOT, 'tests', 'TESTMOD.ROM')); time.sleep(5); focus()
    keys(['Backspace', 'k', 'F4', 'P', 'A', 'U', 'S', 'E', 'F4'], 0.45); time.sleep(1.2)
    check('module program runs and stops part-way (X = 1)', lcd() == '1.0000', lcd())
    keys(['F3'], 1.5)
    hint = p.evaluate("document.querySelector('#toast').textContent")
    check('PRGM opens your own program memory straight away (00 REG)', lcd().startswith('00 REG'), lcd())
    check('it says what it did', 'GTO . .' in hint, hint)
    keys(['Tab', 'l', 'F4', 'M', 'I', 'N', 'E', 'F4', '3', '*', 'Tab', 'p', 'F3'], 0.45)
    keys(['Backspace', '7', 'k', 'F4', 'M', 'I', 'N', 'E', 'F4'], 0.45); time.sleep(1.2)
    check('a program keyed in there runs: 7 XEQ "MINE" = 21', lcd() == '21.0000', lcd())
    # the authentic HP-41 behaviour is still available (setting off)
    p.click('#bMenu'); time.sleep(0.4); p.click('#swPrgm'); time.sleep(0.3)
    check('setting can be switched off', p.get_attribute('#swPrgm', 'aria-checked') == 'false')
    p.click('#menu [data-close]'); time.sleep(0.4); focus()
    keys(['k', 'F4', 'P', 'A', 'U', 'S', 'E', 'F4'], 0.45); time.sleep(1.2)
    keys(['F3'], 0.7); check('setting off: PRGM shows the module program line, as on a real HP-41', lcd() == '04 2', lcd())
    keys(['Tab', 'l', '0', '1'], 0.5); time.sleep(0.3)
    toast = p.evaluate("document.querySelector('#toast').textContent")
    check('setting off: keying a step shows ROM, with an explanation', lcd() == 'ROM' and 'GTO . .' in toast, (lcd(), toast))
    keys(['F3', 'Tab', 'm', '.', '.'], 0.5); keys(['F3'], 0.8)
    check('GTO . . then PRGM opens your own program memory', lcd().startswith('00 REG'), lcd())
    keys(['F3'])
    p.click('#bMenu'); time.sleep(0.4); p.click('#swPrgm'); time.sleep(0.3); p.click('#menu [data-close]'); time.sleep(0.3)
    check('no page errors', not errs, errs)
    print(f'{ok} passed, {bad} failed')
    b.close()
