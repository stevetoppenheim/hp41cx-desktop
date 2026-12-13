// Opens the calculator in its own compact window and brings it forward on the shortcut.
const PAGE = chrome.runtime.getURL('calc.html');
const DEFAULT = { width: 380, height: 690 };

async function findWindow() {
  try {
    if (chrome.runtime.getContexts) {
      const ctx = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [PAGE] });
      if (ctx.length && ctx[0].windowId >= 0) return ctx[0].windowId;
    }
  } catch (e) {}
  const { winId } = await chrome.storage.local.get('winId');
  if (winId != null) {
    try { await chrome.windows.get(winId); return winId; } catch (e) {}
  }
  return null;
}

async function openCalculator() {
  const existing = await findWindow();
  if (existing != null) {
    await chrome.windows.update(existing, { focused: true, state: 'normal' });
    return;
  }
  const { bounds } = await chrome.storage.local.get('bounds');
  const b = Object.assign({}, DEFAULT, bounds || {});
  const opts = { url: PAGE, type: 'popup', width: b.width, height: b.height, focused: true };
  if (b.left != null && b.top != null) { opts.left = b.left; opts.top = b.top; }
  let w;
  try { w = await chrome.windows.create(opts); }
  catch (e) { w = await chrome.windows.create({ url: PAGE, type: 'popup', width: DEFAULT.width, height: DEFAULT.height, focused: true }); }
  await chrome.storage.local.set({ winId: w.id });
}

chrome.action.onClicked.addListener(openCalculator);
chrome.commands.onCommand.addListener((cmd) => { if (cmd === 'open-calculator') openCalculator(); });

// remember size and position for next time
chrome.windows.onBoundsChanged.addListener(async (w) => {
  const { winId } = await chrome.storage.local.get('winId');
  if (w.id === winId && w.state === 'normal') {
    chrome.storage.local.set({ bounds: { left: w.left, top: w.top, width: w.width, height: w.height } });
  }
});
