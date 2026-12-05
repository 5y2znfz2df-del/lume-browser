// Lume AI - MV3 service worker.
// Keeps the side panel wiring, the selection context menu and the
// "open floating panel" bridge from internal pages.
// API keys are never touched here.

const MENU_ID = 'lume-ai-explain-selection';

async function configurePanel() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch {
    // Older component builds may not expose setPanelBehavior. The panel is
    // still reachable from the side panel picker.
  }
}

// 通知标签页里的悬浮按钮打开面板；页面没有注入时返回 false。
async function askTabToOpenPanel(tabId, selection) {
  if (!tabId) return false;
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'lume-open-panel', selection: selection || '' });
    return true;
  } catch {
    return false;
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await configurePanel();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: '用 Lume AI 解释选中内容',
      contexts: ['selection']
    });
  });
});

chrome.runtime.onStartup.addListener(configurePanel);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'lume-open-fab') return;

  (async () => {
    let ok = false;
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      ok = await askTabToOpenPanel(tab?.id, message.selection);
    } catch {
      ok = false;
    }
    sendResponse({ ok });
  })();

  return true;
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;
  const text = (info.selectionText || '').trim();
  if (!text) return;

  // 优先让页面里的悬浮面板接管，视觉上与右下角光球一致。
  if (await askTabToOpenPanel(tab.id, text)) return;

  // 回退：页面里没有悬浮按钮（例如受限页面）时打开原生侧边面板。
  try {
    await chrome.storage.session.set({
      pendingSelection: { text, tabId: tab.id, createdAt: Date.now() }
    });
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch {
    // The side panel API requires a user gesture and a recent Chromium.
    // Failing here should never break normal browsing.
  }
});
