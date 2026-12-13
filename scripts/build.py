#!/usr/bin/env python3
"""Build every distributable from the sources.

    python scripts/build.py            # build everything into dist/

Outputs (dist/):
  HP41CX.html                               single-file calculator
  extension/                                unpacked browser extension (pinned ID)
  HP41CX-Desktop-Calculator-v<ver>.zip      end-user download (extension + single file + guide)
  store/chrome-web-store-v<ver>.zip         upload for the Chrome Web Store (no "key" field)
  store/edge-addons-v<ver>.zip              upload for Microsoft Edge Add-ons (no "key" field)
  HP41CX User Guide.pdf                     rendered from docs/user-guide.html (needs Playwright)
"""
import argparse, base64, json, os, shutil, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, EXT, DOCS, DIST = (os.path.join(ROOT, d) for d in ('src', 'extension', 'docs', 'dist'))
SCRIPTS = ['charset.js', 'nut.js', 'programs.js', 'basic41.js', 'worker-main.js', 'app.js']


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def zipdir(zpath, items):
    """items: list of (path on disk, path in zip); directories are added recursively."""
    os.makedirs(os.path.dirname(zpath), exist_ok=True)
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED) as z:
        for disk, arc in items:
            if os.path.isdir(disk):
                for root, _, files in os.walk(disk):
                    for f in sorted(files):
                        p = os.path.join(root, f)
                        z.write(p, os.path.join(arc, os.path.relpath(p, disk)))
            else:
                z.write(disk, arc)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--with-rom', metavar='PATH', help='also build a PERSONAL package with this 41cx.mod built in (not for public release)')
    args = ap.parse_args()
    manifest = json.load(open(os.path.join(EXT, 'manifest.json'), encoding='utf-8'))
    ver = manifest['version']
    html = read('index.html')
    for f in SCRIPTS:
        assert '</script' not in read(f).lower(), f
    shutil.rmtree(DIST, ignore_errors=True)
    os.makedirs(DIST)

    # 1) single-file page: scripts inline; the worker is started from a Blob of its source
    single = html.replace('<!--CSS-->', '<style>\n' + read('style.css') + '\n</style>')
    single = single.replace('<!--SCRIPTS-->',
        '<script id="charset-src">\n' + read('charset.js') + '\n</script>\n'
        '<script id="nut-src">\n' + read('nut.js') + '\n</script>\n'
        '<script id="prog-src">\n' + read('programs.js') + '\n</script>\n'
        '<script id="basic-src">\n' + read('basic41.js') + '\n</script>\n'
        '<script id="worker-src" type="text/plain">\n' + read('worker-main.js') + '\n</script>\n'
        '<script>\n' + read('app.js') + '\n</script>')
    with open(os.path.join(DIST, 'HP41CX.html'), 'w', encoding='utf-8') as f:
        f.write(single)
    # the same page, published by GitHub Pages from /docs as "Try it online"
    os.makedirs(os.path.join(DOCS, 'try'), exist_ok=True)
    with open(os.path.join(DOCS, 'try', 'index.html'), 'w', encoding='utf-8') as f:
        f.write(single)

    # 2) unpacked extension (extension pages may not use inline scripts)
    ed = os.path.join(DIST, 'extension')
    os.makedirs(os.path.join(ed, 'icons'))
    for f in ['style.css'] + SCRIPTS:
        shutil.copy(os.path.join(SRC, f), ed)
    for f in ['manifest.json', 'background.js', 'ext.js', 'worker.js']:
        shutil.copy(os.path.join(EXT, f), ed)
    for f in os.listdir(os.path.join(ROOT, 'icons')):
        shutil.copy(os.path.join(ROOT, 'icons', f), os.path.join(ed, 'icons'))
    page = html.replace('<!--CSS-->', '<link rel="stylesheet" href="style.css">')
    page = page.replace('<!--SCRIPTS-->', '\n'.join(
        '<script src="%s"></script>' % s for s in ['ext.js', 'charset.js', 'nut.js', 'programs.js', 'app.js']))
    with open(os.path.join(ed, 'calc.html'), 'w', encoding='utf-8') as f:
        f.write(page)
    shutil.copy(os.path.join(DOCS, 'README-quickstart.txt'), os.path.join(ed, 'README.txt'))
    shutil.copy(os.path.join(ROOT, 'LICENSE'), os.path.join(ed, 'COPYING.txt'))

    # 3) store uploads: the stores assign their own ID, so the "key" field must be removed
    sd = os.path.join(DIST, 'store-build')
    shutil.copytree(ed, sd)
    m = dict(manifest); m.pop('key', None)
    # store listings avoid leading with HP's trademark (see docs/PUBLISHING.md)
    m['name'] = '41CX Desktop Calculator'
    m['short_name'] = '41CX'
    m['description'] = 'RPN calculator that runs your HP-41CX ROM: own window, always-on-top, stack view, copy/paste, program files.'
    with open(os.path.join(sd, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(m, f, indent=2, ensure_ascii=False)
    for name in ('chrome-web-store', 'edge-addons'):
        zipdir(os.path.join(DIST, 'store', '%s-v%s.zip' % (name, ver)), [(sd, '')])
    shutil.rmtree(sd)

    # 4) user guide PDF (optional: needs Playwright + Chromium)
    pdf = os.path.join(DIST, 'HP41CX User Guide.pdf')
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            br = pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None)
            p = br.new_page()
            p.goto('file://' + os.path.join(DOCS, 'user-guide.html'))
            p.wait_for_timeout(800)
            p.pdf(path=pdf, format='Letter', print_background=True, display_header_footer=True,
                  header_template='<span></span>',
                  footer_template='<div style="font-size:8px;color:#888;width:100%;text-align:center">'
                                  'HP-41CX Desktop Calculator · User guide · page <span class="pageNumber"></span>'
                                  ' of <span class="totalPages"></span></div>',
                  margin={'top': '16mm', 'bottom': '16mm', 'left': '16mm', 'right': '16mm'})
            br.close()
    except Exception as e:  # pragma: no cover
        print('note: PDF guide not built (%s)' % e, file=sys.stderr)
        pdf = None

    # 5) end-user download
    pk = 'HP41CX-Desktop-Calculator'
    items = [(ed, pk + '/HP41CX-extension'), (os.path.join(DIST, 'HP41CX.html'), pk + '/HP41CX.html'),
             (os.path.join(DOCS, 'README-quickstart.txt'), pk + '/README.txt'),
             (os.path.join(ROOT, 'LICENSE'), pk + '/COPYING.txt')]
    if pdf:
        items.append((pdf, pk + '/HP41CX User Guide.pdf'))
    zipdir(os.path.join(DIST, '%s-v%s.zip' % (pk, ver)), items)

    # 6) personal build: the ROM is packaged inside, so it starts as an HP-41CX offline.
    #    HP-41 ROMs are HP's copyrighted software: keep this build for your own use.
    if args.with_rom:
        rom = open(args.with_rom, 'rb').read()
        pd = os.path.join(DIST, 'personal')
        pe = os.path.join(pd, 'HP41CX-extension')
        shutil.copytree(ed, pe)
        os.makedirs(os.path.join(pe, 'rom'))
        with open(os.path.join(pe, 'rom', '41cx.mod'), 'wb') as f:
            f.write(rom)
        with open(os.path.join(pe, 'ext.js'), 'w') as f:
            f.write("self.HP41_WORKER_URL='worker.js';\nself.HP41_BUNDLED_ROM='rom/41cx.mod';\n")
        tag = '<script id="bundled-rom" type="application/octet-stream">' + base64.b64encode(rom).decode() + '</script>\n'
        with open(os.path.join(pd, 'HP41CX.html'), 'w', encoding='utf-8') as f:
            f.write(single.replace('<script id="charset-src">', tag + '<script id="charset-src">', 1))
        note = os.path.join(pd, 'PERSONAL-COPY.txt')
        with open(note, 'w') as f:
            f.write('Personal copy of the HP-41CX Desktop Calculator with the HP-41CX ROM built in.\n'
                    'It starts as a genuine HP-41CX with no download. The ROM is HP\'s copyrighted\n'
                    'software: keep this copy for your own use and do not publish it. For public\n'
                    'releases use the normal package, which installs the ROM on first start.\n')
        items = [(pe, pk + '/HP41CX-extension'), (os.path.join(pd, 'HP41CX.html'), pk + '/HP41CX.html'),
                 (os.path.join(DOCS, 'README-quickstart.txt'), pk + '/README.txt'), (note, pk + '/PERSONAL-COPY.txt'),
                 (os.path.join(ROOT, 'LICENSE'), pk + '/COPYING.txt')]
        if pdf:
            items.append((pdf, pk + '/HP41CX User Guide.pdf'))
        zipdir(os.path.join(DIST, '%s-PERSONAL-with-ROM-v%s.zip' % (pk, ver)), items)

    for root, _, files in os.walk(DIST):
        for f in files:
            if f.endswith(('.zip', '.pdf', '.html')) and 'extension' not in root:
                p = os.path.join(root, f)
                print('%-60s %9d bytes' % (os.path.relpath(p, ROOT), os.path.getsize(p)))


if __name__ == '__main__':
    main()
