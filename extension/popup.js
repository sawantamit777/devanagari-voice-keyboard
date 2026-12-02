const DEFAULTS = { lang: 'mr-IN', digits: 'western', autoSpace: true, autoEnd: false };
const $ = (id) => document.getElementById(id);

chrome.storage.sync.get(DEFAULTS).then((s) => {
  const chips = document.querySelectorAll('[data-lang]');
  const paint = () => chips.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === s.lang)));
  paint();
  chips.forEach((b) => b.addEventListener('click', () => { s.lang = b.dataset.lang; paint(); chrome.storage.sync.set({ lang: s.lang }); }));

  $('digits').value = s.digits;
  $('autoSpace').checked = s.autoSpace;
  $('autoEnd').checked = s.autoEnd;
  $('digits').addEventListener('change', (e) => chrome.storage.sync.set({ digits: e.target.value }));
  $('autoSpace').addEventListener('change', (e) => chrome.storage.sync.set({ autoSpace: e.target.checked }));
  $('autoEnd').addEventListener('change', (e) => chrome.storage.sync.set({ autoEnd: e.target.checked }));
});

chrome.commands.getAll().then((cmds) => {
  const c = cmds.find((x) => x.name === 'toggle-dictation');
  $('sc').textContent = (c && c.shortcut) || 'not set';
});
$('change').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

$('go').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'dvk-toggle-active' });
  window.close();
});
