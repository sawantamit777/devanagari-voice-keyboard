/* Devanagari Voice Keyboard — extension service worker.
 * Injects the content script on demand (activeTab + scripting), so the extension
 * needs no "read all sites" permission. */
const DEFAULTS = { lang: 'mr-IN', digits: 'western', autoSpace: true, autoEnd: false };
const FILES = ['processor.js', 'content.js'];

async function inject(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: FILES });
  } catch (e) {
    // Some cross-origin frames can't be injected — fall back to the top frame only.
    await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
  }
}

async function toggle(tab, fromPopup) {
  if (!tab) [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || !tab.id) return;
  try {
    await inject(tab.id);
  } catch (e) {
    // chrome:// pages, Chrome Web Store, PDF viewer, etc.
    console.warn('Devanagari Voice Keyboard cannot run on this page:', e && e.message);
    chrome.action.setBadgeBackgroundColor({ color: '#b91c1c', tabId: tab.id });
    chrome.action.setBadgeText({ text: '×', tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: '', tabId: tab.id }), 2500);
    return;
  }
  const settings = await chrome.storage.sync.get(DEFAULTS);
  chrome.tabs.sendMessage(tab.id, { type: 'dvk-toggle', settings, fromPopup: !!fromPopup }).catch(() => {});
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle-dictation') toggle(tab, false);
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'dvk-toggle-active') {
    // Give the popup time to close so the page gets focus back.
    setTimeout(() => toggle(null, true), 180);
  } else if (msg.type === 'dvk-ui-relay' && sender.tab) {
    // A sub-frame (e.g. Google Docs' hidden editing iframe) is listening: draw the overlay in the top frame.
    chrome.tabs.sendMessage(sender.tab.id, { type: 'dvk-ui', ui: msg.ui }, { frameId: 0 }).catch(() => {});
  } else if (msg.type === 'dvk-stop-all' && sender.tab) {
    chrome.tabs.sendMessage(sender.tab.id, { type: 'dvk-stop' }).catch(() => {});
  } else if (msg.type === 'dvk-badge' && sender.tab) {
    chrome.action.setBadgeBackgroundColor({ color: '#dc2626', tabId: sender.tab.id });
    chrome.action.setBadgeText({ text: msg.on ? 'ON' : '', tabId: sender.tab.id });
  }
});
