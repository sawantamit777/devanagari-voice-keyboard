/* Devanagari Voice Keyboard — content script (injected on demand into every frame of the tab).
 * Only the frame that owns the focused text field starts recognition. */
(function () {
  'use strict';
  if (window.__dvkContent) return;   // already injected in this frame
  window.__dvkContent = true;

  var P = globalThis.DVKProcessor;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var isTop = window.top === window;
  var LABEL = { 'mr-IN': 'मराठी', 'hi-IN': 'हिंदी', 'en-IN': 'English' };
  var LISTEN = { 'mr-IN': 'ऐकत आहे…', 'hi-IN': 'सुन रहा है…', 'en-IN': 'Listening…' };
  var ERR = {
    'not-allowed': 'माइक परवानगी नाकारली · Microphone blocked for this site (🔒 → Microphone → Allow)',
    'service-not-allowed': 'माइक परवानगी नाकारली · Microphone blocked for this site',
    'audio-capture': 'माइक सापडला नाही · No microphone found',
    network: 'नेटवर्क त्रुटी · Network error — dictation needs internet',
    'language-not-supported': 'ही भाषा उपलब्ध नाही · Language not supported'
  };

  var st = {
    on: false, running: false, fatal: false, rec: null, target: null,
    settings: null, finalsSeen: {}, lastFinal: '', restarts: []
  };

  /* ---------- messaging ---------- */
  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'dvk-toggle') onToggle(msg);
    else if (msg.type === 'dvk-stop') stop();
    else if (msg.type === 'dvk-ui' && isTop) renderUI(msg.ui);
  });

  function send(m) { try { chrome.runtime.sendMessage(m).catch(function () {}); } catch (e) { /* extension reloaded */ } }
  function ui(obj) { if (isTop) renderUI(obj); else send({ type: 'dvk-ui-relay', ui: obj }); }

  /* ---------- targeting ---------- */
  function isField(el) { return el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT'); }
  function editableTarget(el) {
    if (!el) return null;
    if (el.tagName === 'TEXTAREA' && !el.readOnly && !el.disabled) return el;
    if (el.tagName === 'INPUT' && !el.readOnly && !el.disabled && /^(text|search|)$/i.test(el.getAttribute('type') || '')) return el;
    if (el.isContentEditable) return el;
    return null;
  }

  function onToggle(msg) {
    if (st.on) { stop(); return; }
    var active = document.activeElement;
    if (active && /^(IFRAME|FRAME)$/.test(active.tagName)) return;   // the focused child frame handles it
    if (!msg.fromPopup && !document.hasFocus()) return;
    var target = editableTarget(active);
    if (!target) {
      if (isTop) ui({ state: 'hint', text: 'आधी टेक्स्ट बॉक्समध्ये क्लिक करा · Click into a text field first' });
      return;
    }
    if (!SR) { ui({ state: 'error', text: 'Speech recognition is not available on this page' }); return; }
    st.settings = msg.settings || {};
    st.target = target;
    st.on = true;
    st.fatal = false;
    st.restarts = [];
    startRec();
  }

  /* ---------- recognition ---------- */
  function buildRec() {
    var r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onstart = function () {
      st.running = true; st.finalsSeen = {}; st.lastFinal = '';
      ui({ state: 'listening', lang: st.settings.lang, text: '' });
      send({ type: 'dvk-badge', on: true });
    };
    r.onresult = onResult;
    r.onerror = onError;
    r.onend = onEnd;
    return r;
  }
  function startRec() {
    if (!st.rec) st.rec = buildRec();
    st.rec.lang = st.settings.lang || 'mr-IN';
    try { st.rec.start(); } catch (e) { /* already started */ }
  }
  function stop() {
    if (!st.on && !st.running) return;
    st.on = false;
    if (st.rec) { try { st.rec.stop(); } catch (e) {} }
    ui({ state: 'off' });
    send({ type: 'dvk-badge', on: false });
  }

  function onResult(e) {
    var interim = '';
    for (var i = e.resultIndex; i < e.results.length; i++) {
      var res = e.results[i];
      var txt = res[0] ? res[0].transcript : '';
      if (!res.isFinal) { interim += txt; continue; }
      if (st.finalsSeen[i]) continue;
      st.finalsSeen[i] = true;
      var clean = txt.trim();
      if (st.lastFinal && clean.indexOf(st.lastFinal) === 0 && /Android/i.test(navigator.userAgent)) {
        var rest = clean.slice(st.lastFinal.length).trim();
        st.lastFinal = clean; clean = rest;
      } else {
        st.lastFinal = clean;
      }
      if (clean) handleFinal(clean);
    }
    ui({ state: 'listening', lang: st.settings.lang, text: interim });
  }

  function handleFinal(raw) {
    var out = P.process(raw, { lang: st.settings.lang, digits: st.settings.digits, autoEnd: st.settings.autoEnd });
    if (out.clear) {
      if (window.confirm('हे फील्ड रिकामे करायचे? · Clear this text field?')) clearField(st.target);
      return;
    }
    if (out.text) insert(st.target, out.text);
  }

  function onError(e) {
    if (e.error === 'aborted' || e.error === 'no-speech') return;
    if (ERR[e.error]) {
      st.fatal = true; st.on = false;
      ui({ state: 'error', text: ERR[e.error] });
      send({ type: 'dvk-badge', on: false });
    }
  }

  function onEnd() {
    st.running = false;
    if (st.on && !st.fatal) {
      var now = Date.now();
      st.restarts = st.restarts.filter(function (t) { return now - t < 10000; });
      st.restarts.push(now);
      if (st.restarts.length > 8) { st.on = false; ui({ state: 'error', text: 'Recognition keeps stopping — press the shortcut again' }); send({ type: 'dvk-badge', on: false }); return; }
      setTimeout(function () { if (st.on && !st.running) startRec(); }, 250);
    } else if (!st.fatal) {
      ui({ state: 'off' });
      send({ type: 'dvk-badge', on: false });
    }
  }

  /* ---------- typing into the page ---------- */
  function charBefore(el) {
    if (isField(el)) {
      var i = el.selectionStart;
      return i ? el.value.slice(i - 1, i) : '';
    }
    var sel = document.getSelection();
    if (!sel || !sel.rangeCount) return '';
    try {
      var r = sel.getRangeAt(0), pre = document.createRange();
      pre.selectNodeContents(el);
      pre.setEnd(r.startContainer, r.startOffset);
      return pre.toString().slice(-1);
    } catch (e) { return ''; }
  }

  function typeText(el, s) {
    var ok = false;
    try { ok = document.execCommand('insertText', false, s); } catch (e) {}
    if (!ok && isField(el)) {
      var a = el.selectionStart, b = el.selectionEnd;
      el.setRangeText(s, a, b, 'end');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: s }));
    }
  }

  function lineBreak(el) {
    if (el.tagName === 'INPUT') { typeText(el, ' '); return; }
    if (el.tagName === 'TEXTAREA') { typeText(el, '\n'); return; }
    var ok = false;
    try { ok = document.execCommand('insertLineBreak'); } catch (e) {}
    if (!ok) { try { document.execCommand('insertParagraph'); } catch (e) {} }
  }

  function insert(el, text) {
    if (!el || !el.isConnected) { stop(); ui({ state: 'error', text: 'The text field is gone — click into one and start again' }); return; }
    if (document.activeElement !== el) el.focus();
    var piece = P.joinPhrase(charBefore(el), text, st.settings.autoSpace !== false);
    piece.split('\n').forEach(function (line, idx) {
      if (idx > 0) lineBreak(el);
      if (line) typeText(el, line);
    });
  }

  function clearField(el) {
    if (!el || !el.isConnected) return;
    el.focus();
    if (isField(el)) el.select(); else document.getSelection().selectAllChildren(el);
    var ok = false;
    try { ok = document.execCommand('delete'); } catch (e) {}
    if (!ok && isField(el)) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }
  }

  document.addEventListener('keydown', function (e) {
    if (st.on && e.key === 'Escape') { e.stopPropagation(); stop(); }
  }, true);

  /* ---------- overlay (top frame only, Shadow DOM so page CSS can't touch it) ---------- */
  var host, box, label, textEl, hideTimer;
  function ensureOverlay() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;';
    var root = host.attachShadow({ mode: 'open' });
    root.innerHTML =
      '<style>' +
      '.b{font:15px/1.5 "Noto Sans Devanagari","Mukta",system-ui,sans-serif;display:flex;align-items:center;gap:10px;' +
      'max-width:min(460px,80vw);padding:10px 12px 10px 14px;border-radius:16px;background:#1c1b19;color:#f6f5f2;' +
      'box-shadow:0 8px 28px rgba(0,0,0,.35)}' +
      '.d{width:12px;height:12px;border-radius:50%;background:#dc2626;flex:0 0 auto;animation:p 1.2s infinite}' +
      '.b.err .d,.b.hint .d{background:#f59e0b;animation:none}' +
      '@keyframes p{0%{box-shadow:0 0 0 0 rgba(220,38,38,.6)}70%{box-shadow:0 0 0 10px rgba(220,38,38,0)}100%{box-shadow:0 0 0 0 rgba(220,38,38,0)}}' +
      '.l{font-weight:700;white-space:nowrap}.t{opacity:.75;font-style:italic;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}' +
      'button{all:unset;cursor:pointer;width:28px;height:28px;border-radius:8px;text-align:center;line-height:28px;font-size:16px;color:#f6f5f2}' +
      'button:hover{background:rgba(255,255,255,.12)}' +
      '</style><div class="b" role="status"><span class="d"></span><span class="l"></span><span class="t"></span>' +
      '<button title="Stop (Esc)" aria-label="Stop dictation">✕</button></div>';
    box = root.querySelector('.b');
    label = root.querySelector('.l');
    textEl = root.querySelector('.t');
    root.querySelector('button').addEventListener('click', function () {
      stop();
      send({ type: 'dvk-stop-all' });
      hideOverlay();
    });
    (document.body || document.documentElement).appendChild(host);
  }
  function hideOverlay() { if (host) host.remove(); }
  function renderUI(o) {
    clearTimeout(hideTimer);
    if (!o || o.state === 'off') { hideOverlay(); return; }
    ensureOverlay();
    box.className = 'b' + (o.state === 'error' ? ' err' : o.state === 'hint' ? ' hint' : '');
    if (o.state === 'listening') {
      label.textContent = '🎙 ' + (LABEL[o.lang] || o.lang) + ' · ' + (LISTEN[o.lang] || 'Listening…');
      textEl.textContent = o.text || '';
    } else {
      label.textContent = o.state === 'error' ? '⚠' : 'ℹ';
      textEl.textContent = o.text || '';
      textEl.style.whiteSpace = 'normal';
      hideTimer = setTimeout(hideOverlay, 5000);
    }
  }
})();
