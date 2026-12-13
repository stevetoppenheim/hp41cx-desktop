"""First-run experience: the calculator works without a ROM, and the ROM is optional."""
import os, sys, time, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = 'file://' + os.path.join(ROOT, 'dist', 'HP41CX.html') + '?noautorom'
CHROME = os.environ.get('CHROME_PATH') or None
res = []
def check(n, ok, info=''):
    res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else '  ' + str(info)), flush=True)
proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
with sync_playwright() as pw:
    kw = {'executable_path': CHROME, 'headless': False}
    if proxy: kw['proxy'] = {'server': proxy}
    br = pw.chromium.launch(**kw)
    ctx = br.new_context(viewport={'width': 440, 'height': 900}, ignore_https_errors=True)
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    lcd = lambda: (p.evaluate("() => document.querySelector('#lcd').getAttribute('aria-label')") or '').strip()
    X = lambda: p.evaluate("() => document.querySelector('#rX').textContent")
    def wait(fn, t=8):
        t0 = time.time()
        while time.time() - t0 < t:
            if fn(): return True
            time.sleep(0.1)
        return False
    p.goto(PAGE); p.wait_for_timeout(1200)
    check('opens straight to a working calculator (0.0000)', lcd() == '0.0000', lcd())
    check('no ROM panel in the way', not p.locator('#drop').is_visible())
    check('"Load ROM" offered on the toolbar', p.locator('#bLoadRom').is_visible())
    p.keyboard.type('12'); p.keyboard.press('Enter'); p.keyboard.type('3+')
    check('keyboard arithmetic: 12 ENTER 3 + = 15', wait(lambda: lcd() == '15.0000'), lcd())
    for c in [0x36, 0x76, 0x16]:   # 1 2 x  (mouse)
        el = p.locator(f'.key[data-code="{c}"]'); el.hover(); p.mouse.down(); p.mouse.up(); p.wait_for_timeout(80)
    check('mouse: x12 = 180', wait(lambda: lcd() == '180.0000'), lcd())
    p.keyboard.press('Tab'); p.keyboard.press('C')
    check('shifted function x^2 = 32,400', wait(lambda: lcd() == '32,400.0000'), lcd())
    p.keyboard.type('30'); p.keyboard.press('H')
    check('SIN 30 = 0.5', wait(lambda: lcd() == '0.5000'), lcd())
    p.click('#bStack'); p.wait_for_timeout(400)
    check('stack view works', X() == '0.5', X())
    p.keyboard.press('Enter')
    p.evaluate("t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true})); }", '1,234.5')
    check('paste from Excel', wait(lambda: X() == '1234.5'), X())
    p.keyboard.press('F3'); p.wait_for_timeout(300)
    check('PRGM explains it needs the ROM', 'NEEDS ROM' in lcd() and 'ROM' in (p.locator('#toast').text_content() or ''), (lcd(), p.locator('#toast').text_content()))
    p.keyboard.press('Backspace')
    p.keyboard.type('777'); p.keyboard.press('Enter'); p.wait_for_timeout(1200)
    p.reload(); p.wait_for_timeout(1200)
    check('Basic mode memory survives reload', lcd().startswith('777'), lcd())
    # the ROM panel is optional
    p.click('#bLoadRom'); p.wait_for_timeout(300)
    check('Load ROM opens the panel', p.locator('#drop').is_visible())
    p.click('#bNotNow'); p.wait_for_timeout(300)
    check('"Not now" closes it', not p.locator('#drop').is_visible())
    # a saved web page instead of the ROM gets a clear message
    bad = os.path.join(tempfile.gettempdir(), '41cx.mod'); open(bad, 'w').write('<!DOCTYPE html><html><head><title>41cx.mod - GitHub</title></head></html>')
    p.click('#bLoadRom'); p.set_input_files('#file', bad); p.wait_for_timeout(800)
    msg = p.locator('#dropErr').text_content()
    check('saved web page is explained', 'web page' in msg, msg)
    check('calculator still usable after a bad file', lcd().startswith('777'), lcd())
    # one click: Get the ROM for me
    p.click('#bFetch')
    check('"Get the ROM for me" downloads and starts the HP-41CX', wait(lambda: lcd() == '0.0000' and not p.locator('#bLoadRom').is_visible(), 30), (lcd(), p.locator('#dropErr').text_content()))
    p.wait_for_timeout(2500); p.keyboard.press('Backspace')
    check('Load ROM button hidden once the ROM is in', not p.locator('#bLoadRom').is_visible())
    p.keyboard.type('6'); p.keyboard.press('Enter'); p.keyboard.type('7*')
    check('ROM mode calculates', wait(lambda: lcd().startswith('42')), lcd())
    p.keyboard.press('K'); p.keyboard.press('F4'); p.keyboard.type('DATE'); p.keyboard.press('Enter')
    check('CX DATE works (ROM functions available)', wait(lambda: X() not in ('42', '0')), X())
    # back to Basic mode
    p.click('#bMenu'); p.click('#bForget'); p.wait_for_timeout(1500)
    check('Remove ROMs returns to Basic mode with its memory', lcd().startswith('777') and p.locator('#bLoadRom').is_visible(), lcd())
    check('no page errors', not errs, errs[:3])
    p.screenshot(path=os.path.join(ROOT, 'tests', 'shots', 'norom.png'))
    br.close()
print(f'\n{sum(res)} passed, {len(res) - sum(res)} failed'); sys.exit(0 if all(res) else 1)
