"""The ROM installs itself: automatically online, from inside the personal build, and Basic mode offline."""
import os, sys, time, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = 'file://' + os.path.join(ROOT, 'dist', 'HP41CX.html')
PERSONAL = 'file://' + os.path.join(ROOT, 'dist', 'personal', 'HP41CX.html')
PEXT = os.path.join(ROOT, 'dist', 'personal', 'HP41CX-extension')
CHROME = os.environ.get('CHROME_PATH') or None
proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
res = []
def check(n, ok, info=''):
    res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else '  ' + str(info)), flush=True)
def waitfor(fn, t):
    t0 = time.time()
    while time.time() - t0 < t:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.1)
    return False
with sync_playwright() as pw:
    kw = {'executable_path': CHROME, 'headless': False}
    if proxy: kw['proxy'] = {'server': proxy}
    br = pw.chromium.launch(**kw)
    def page(url, offline=False):
        ctx = br.new_context(viewport={'width': 440, 'height': 900}, ignore_https_errors=True)
        p = ctx.new_page()
        if offline: ctx.route('**/*', lambda r: r.abort() if r.request.url.startswith('http') else r.continue_())
        p.goto(url)
        return ctx, p
    lcd = lambda p: (p.evaluate("() => document.querySelector('#lcd').getAttribute('aria-label')") or '').strip()
    # 1) public build, online: installs the ROM by itself
    ctx, p = page(PUBLIC)
    check('public build: first start installs the HP-41CX ROM and is ready (0.0000)', waitfor(lambda: not p.locator('#bLoadRom').is_visible() and lcd(p) == '0.0000', 30), lcd(p))
    check('public build: Load ROM button gone, real HP-41CX running', not p.locator('#bLoadRom').is_visible())
    p.keyboard.press('K'); p.keyboard.press('F4'); p.keyboard.type('TIME'); p.keyboard.press('Enter')
    check('public build: CX TIME works', waitfor(lambda: ':' in lcd(p), 8), lcd(p))
    p.keyboard.press('Backspace'); p.keyboard.type('5'); p.keyboard.press('Enter'); p.wait_for_timeout(1800)
    p.reload()
    check('public build: reload keeps ROM and memory (no second download)', waitfor(lambda: lcd(p).startswith('5.0000'), 8) and not p.locator('#bLoadRom').is_visible(), lcd(p))
    ctx.close()
    # 2) public build, offline: Basic mode, no error, Load ROM offered
    ctx, p = page(PUBLIC, offline=True)
    check('public build offline: works in Basic mode', waitfor(lambda: lcd(p) == '0.0000', 8), lcd(p))
    check('public build offline: says it is offline and offers Load ROM', waitfor(lambda: 'Offline' in (p.locator('#toast').text_content() or ''), 8) and p.locator('#bLoadRom').is_visible(), p.locator('#toast').text_content())
    p.keyboard.type('2'); p.keyboard.press('Enter'); p.keyboard.type('3*')
    check('public build offline: calculates', waitfor(lambda: lcd(p) == '6.0000', 5), lcd(p))
    ctx.close()
    # 3) personal single file, offline: genuine HP-41CX straight away
    ctx, p = page(PERSONAL, offline=True)
    check('personal file, no network: starts as the HP-41CX, ready', waitfor(lambda: not p.locator('#bLoadRom').is_visible() and lcd(p) == '0.0000', 15), lcd(p))
    p.keyboard.press('F3'); p.wait_for_timeout(500)
    check('personal file: PRGM mode works (no NEEDS ROM)', 'NEEDS' not in lcd(p) and p.evaluate("() => [...document.querySelectorAll('#ann span.on')].map(s=>s.textContent).includes('PRGM')"), lcd(p))
    p.keyboard.press('F3')
    ctx.close()
    br.close()
    # 4) personal extension, no network
    ctx = pw.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path=CHROME, headless=False,
        args=[f'--disable-extensions-except={PEXT}', f'--load-extension={PEXT}', '--disable-features=DisableLoadExtensionCommandLineSwitch'])
    ctx.route('**/*', lambda r: r.abort() if r.request.url.startswith('http') else r.continue_())
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker', timeout=20000)
    time.sleep(1.5)
    pg = None
    for attempt in range(3):
        sw.evaluate("openCalculator().then(()=>'ok')")
        for _ in range(60):
            c = [x for x in ctx.pages if 'calc.html' in x.url]
            if c: pg = c[0]; break
            time.sleep(0.25)
        if pg: break
    check('personal extension: window opens', pg is not None)
    if pg:
        check('personal extension, no network: starts as the HP-41CX, ready', waitfor(lambda: not pg.locator('#bLoadRom').is_visible() and lcd(pg) == '0.0000', 15), lcd(pg))
        pg.keyboard.type('6'); pg.keyboard.press('Enter'); pg.keyboard.type('7*')
        check('personal extension: 6x7 = 42', waitfor(lambda: lcd(pg).startswith('42'), 5), lcd(pg))
    ctx.close()
print(f'\n{sum(res)} passed, {len(res) - sum(res)} failed'); sys.exit(0 if all(res) else 1)
