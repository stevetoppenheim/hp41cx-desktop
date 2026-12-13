import time
from playwright.sync_api import sync_playwright
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROM = os.environ.get('HP41_ROM', os.path.join(ROOT, 'roms', '41cx.mod'))
CHROME = os.environ.get('CHROME_PATH') or None
PAGE='file://'+os.path.join(ROOT,'dist','HP41CX.html'); IMG=os.path.join(ROOT,'docs','img')+'/'
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path=CHROME,headless=False)
    p=br.new_page(viewport={'width':420,'height':820}, device_scale_factor=2)
    p.goto(PAGE); p.wait_for_timeout(800)
    p.keyboard.type('12'); p.keyboard.press('Enter'); p.keyboard.type('3+'); p.wait_for_timeout(300)
    p.screenshot(path=IMG+'basic_mode.png')
    p.click('#bLoadRom'); p.wait_for_timeout(300)
    p.screenshot(path=IMG+'rom_prompt.png')
    p.click('#bNotNow')
    p.set_input_files('#file',ROM); p.wait_for_timeout(4000)
    p.keyboard.press('Backspace'); p.wait_for_timeout(400)
    p.screenshot(path=IMG+'calculator.png')
    # a little work on the stack
    for k in ['1','2','Enter','3','4','Enter','5','6','Enter','7','8','9','.','1','2','3']: p.keyboard.press(k)
    p.keyboard.press('F4'); p.keyboard.type('TOTAL'); p.keyboard.press('Enter'); p.wait_for_timeout(1200)
    p.set_viewport_size({'width':700,'height':820}); p.click('#bStack'); p.wait_for_timeout(800)
    p.screenshot(path=IMG+'stack.png')
    p.set_viewport_size({'width':420,'height':820}); p.click('#bStack'); p.wait_for_timeout(400)
    p.click('#bProgs'); p.fill('#progText','01 LBL "HYP"\n02 X^2\n03 X<>Y\n04 X^2\n05 +\n06 SQRT\n07 END\n'); p.click('#bKeyIn'); p.wait_for_timeout(5000)
    p.click('#progs [data-close]'); p.click('#bProgs'); p.wait_for_timeout(800); p.fill('#progText','')
    p.screenshot(path=IMG+'programs.png'); p.click('#progs [data-close]')
    p.click('#bMenu'); p.wait_for_timeout(400); p.screenshot(path=IMG+'settings.png'); p.click('#menu [data-close]')
    p.click('#bHelp'); p.wait_for_timeout(400); p.screenshot(path=IMG+'keyboard.png'); p.click('#help [data-close]')
    # program in PRGM mode display
    p.keyboard.press('Tab'); p.keyboard.press('M'); p.keyboard.press('F4'); p.keyboard.type('HYP'); p.keyboard.press('Enter'); p.keyboard.press('F3'); p.wait_for_timeout(800)
    p.locator('#lcdwrap').screenshot(path=IMG+'lcd_prgm.png'); p.keyboard.press('F3')
    br.close()
