import time, sys, tempfile
from playwright.sync_api import sync_playwright
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROM = os.environ.get('HP41_ROM', os.path.join(ROOT, 'roms', '41cx.mod'))
CHROME = os.environ.get('CHROME_PATH') or None
EXT=os.path.join(ROOT,'dist','extension'); WANT='ominghhogmeiambaanmfafpchcjioemk'
res=[]
def check(n, ok, info=''):
    res.append(ok); print(('PASS ' if ok else 'FAIL ')+n+('  '+str(info) if not ok else ''), flush=True)
with sync_playwright() as pw:
    ctx=pw.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path=CHROME, headless=False,
        args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--disable-features=DisableLoadExtensionCommandLineSwitch'])
    sw=None
    for _ in range(50):
        if ctx.service_workers: sw=ctx.service_workers[0]; break
        time.sleep(0.2)
    if sw is None:
        try: sw=ctx.wait_for_event('serviceworker', timeout=20000)
        except Exception: sw=None
    check('extension loads (service worker running)', sw is not None)
    if not sw: sys.exit(1)
    eid=sw.url.split('/')[2]
    check('extension ID is pinned', eid==WANT, eid)
    errs=[]
    time.sleep(1.5)
    r=sw.evaluate("openCalculator().then(()=>'ok').catch(e=>'ERR '+e.message)")
    if r!='ok': print('openCalculator:', r)
    time.sleep(1); print('windows:', sw.evaluate("chrome.windows.getAll({populate:true}).then(ws=>JSON.stringify(ws.map(w=>[w.id,w.type,w.state,w.tabs.map(t=>t.url)])))"), 'stored:', sw.evaluate("chrome.storage.local.get(null).then(JSON.stringify)"))
    pages=[]
    for _ in range(50):
        pages=[pg for pg in ctx.pages if 'calc.html' in pg.url]
        if pages: break
        time.sleep(0.2)
    check('icon/shortcut handler opens the calculator window', len(pages)==1, [pg.url for pg in ctx.pages])
    p=pages[0]; p.on('pageerror', lambda e: errs.append(str(e)))
    sw.evaluate('openCalculator()'); time.sleep(1.5)
    check('second press focuses the same window (no duplicate)', len([pg for pg in ctx.pages if 'calc.html' in pg.url])==1)
    info=sw.evaluate("chrome.windows.getAll({populate:true}).then(ws=>ws.map(w=>({type:w.type,width:w.width,height:w.height,tabs:w.tabs.map(t=>t.url)})))")
    win=[w for w in info if any('calc.html' in (u or '') for u in w['tabs'])][0]
    check('opens as its own compact popup window', win['type']=='popup', win)
    cmds=sw.evaluate("chrome.commands.getAll()")
    check('Ctrl+Shift+4 shortcut registered', any(c['name']=='open-calculator' for c in cmds), cmds)
    lcd=lambda: (p.evaluate("() => document.querySelector('#lcd').getAttribute('aria-label')") or '').strip()
    t0=time.time()
    while time.time()-t0<20 and not (p.locator('#bLoadRom').is_visible() or lcd()=='0.0000'): time.sleep(0.2)
    print('  first-open state:', lcd(), 'LoadRom visible:', p.locator('#bLoadRom').is_visible(), 'drop:', p.locator('#drop').is_visible())
    check('opens ready to use (no blocking panel; Basic mode offline or ROM auto-installed)', not p.locator('#drop').is_visible() and lcd()!='')
    p.set_input_files('#file',ROM)
    t0=time.time()
    while time.time()-t0<15 and not (lcd()=='0.0000' and not p.locator('#bLoadRom').is_visible()): time.sleep(0.1)
    check('ROM boots inside the extension (worker.js engine)', lcd()=='0.0000', lcd())
    time.sleep(2.5); p.keyboard.press('Backspace'); p.keyboard.type('6'); p.keyboard.press('Enter'); p.keyboard.type('7*'); time.sleep(1.5)
    check('6 x 7 = 42 in the extension', lcd().startswith('42'), lcd())
    check('"On top" button offered', p.locator('#bPin').is_visible())
    p.click('#bStack'); time.sleep(1)
    w2=[w for w in sw.evaluate("chrome.windows.getAll({populate:true}).then(ws=>ws.map(w=>({width:w.width,tabs:w.tabs.map(t=>t.url)})))") if any('calc.html' in (u or '') for u in w['tabs'])][0]
    check('Stack button widens the window', w2['width']>win['width'], (win['width'], w2['width']))
    # close and reopen: memory and ROM persist
    p.close(); time.sleep(1)
    reopened=None
    for attempt in range(2):
        sw.evaluate("openCalculator().then(()=>'ok')")
        for _ in range(100):
            pg_=[pg for pg in ctx.pages if 'calc.html' in pg.url and not pg.is_closed()]
            if pg_: reopened=pg_[0]; break
            time.sleep(0.2)
        if reopened: break
    check('reopens after closing', reopened is not None)
    p=reopened
    time.sleep(2)
    t0=time.time()
    while time.time()-t0<8 and not lcd().startswith('42'): time.sleep(0.1)
    check('close and reopen keeps memory and ROM', lcd().startswith('42') and not p.locator('#drop').is_visible(), lcd())
    p.screenshot(path=''+os.path.join(ROOT,'tests','shots')+'/ext_window.png')
    check('no page errors', not errs, errs[:3])
    ctx.close()
print(f'\n{sum(res)} passed, {len(res)-sum(res)} failed')
