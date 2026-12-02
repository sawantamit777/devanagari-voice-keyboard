/* Devanagari Voice Keyboard — app logic (no build step; needs processor.js loaded first) */
(function () {
  'use strict';

  var P = window.DVKProcessor;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var isAndroid = /Android/i.test(navigator.userAgent);

  var LANGS = {
    'mr-IN': { tag: 'mr', listening: 'ऐकत आहे… बोला · Listening (Marathi)' },
    'hi-IN': { tag: 'hi', listening: 'सुन रहा है… बोलिए · Listening (Hindi)' },
    'en-IN': { tag: 'en-IN', listening: 'Listening… speak now · ऐकत आहे' }
  };
  var DEFAULT_SETTINGS = { digits: 'western', autoSpace: true, autoEnd: false, showExtension: false };

  var MSG = {
    idle: 'माइक दाबा आणि बोला · Tap the mic and speak',
    unsupported: 'हा ब्राउझर व्हॉइस टायपिंगला सपोर्ट करत नाही.<br><b>Use Chrome or Edge on Android/desktop</b> — this browser has no speech recognition (Firefox and some iOS browsers don’t).',
    insecure: 'माइकसाठी HTTPS आवश्यक आहे. · The microphone only works over <b>https://</b> (or localhost). Open the GitHub Pages link.',
    'not-allowed': 'माइकची परवानगी नाकारली आहे. ॲड्रेस बारमधील 🔒 → Microphone → Allow करा.<br><b>Microphone permission is blocked.</b> Allow it from the 🔒 icon in the address bar (Android: Site settings → Microphone), then tap the mic again.',
    'audio-capture': 'माइक सापडला नाही. · <b>No microphone found</b> — check that one is connected and not used by another app.',
    network: 'नेटवर्क त्रुटी — इंटरनेट कनेक्शन तपासा. · <b>Network error</b> — speech recognition needs an internet connection.',
    'language-not-supported': 'ही भाषा या ब्राउझरमध्ये उपलब्ध नाही. · <b>This language isn’t supported</b> by this browser’s speech service.',
    'no-speech': 'काहीच ऐकू आले नाही — अजूनही ऐकत आहे. · No speech heard — still listening.',
    offline: 'तुम्ही ऑफलाइन आहात — व्हॉइस टायपिंगसाठी इंटरनेट लागते. · You’re offline — dictation needs internet.',
    flapping: 'ओळख वारंवार थांबत आहे — पुन्हा माइक दाबा. · Recognition keeps stopping — tap the mic to try again.'
  };
  MSG['service-not-allowed'] = MSG['not-allowed'];

  /* ---------- storage ---------- */
  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('dvk.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('dvk.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- elements ---------- */
  function $(id) { return document.getElementById(id); }
  var ta = $('text'), interimEl = $('interim'), micBtn = $('mic'), micLabel = $('micLabel');
  var statusEl = $('status'), banner = $('banner'), toastEl = $('toast');
  var dlg = $('settings'), form = dlg.querySelector('form');

  var state = {
    lang: LANGS[store.get('lang')] ? store.get('lang') : 'mr-IN',
    settings: Object.assign({}, DEFAULT_SETTINGS, store.get('settings', {})),
    wantOn: false,      // user has switched dictation on
    running: false,     // recogniser session currently active
    fatal: false,
    rec: null,
    history: [],        // [{inserted:string|null, before:string}]
    sel: null,          // last known textarea selection
    finalsSeen: {},
    lastFinal: '',
    restarts: []
  };

  /* ---------- small UI helpers ---------- */
  function setStatus(text, isError) {
    statusEl.textContent = text || '';
    statusEl.classList.toggle('error', !!isError);
  }
  function showBanner(html) { banner.innerHTML = html; banner.hidden = false; }
  function hideBanner() { banner.hidden = true; banner.innerHTML = ''; }
  var toastTimer;
  function toast(text) {
    toastEl.textContent = text; toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 1800);
  }
  function showInterim(t) { interimEl.textContent = t ? t.trim() : ''; }

  function renderMic() {
    micBtn.classList.toggle('on', state.wantOn);
    micBtn.setAttribute('aria-pressed', String(state.wantOn));
    micBtn.setAttribute('aria-label', state.wantOn ? 'Stop dictation' : 'Start dictation');
    micLabel.textContent = state.wantOn ? 'थांबवा · Stop' : 'बोला · Speak';
  }

  /* ---------- text + history ---------- */
  var saveTimer;
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { store.set('draft', ta.value); }, 300);
  }
  function pushHistory(entry) {
    state.history.push(entry);
    if (state.history.length > 100) state.history.shift();
  }

  function appendPhrase(text) {
    var before = ta.value;
    var piece = P.joinPhrase(before, text, state.settings.autoSpace);
    if (!piece) return;
    ta.value = before + piece;
    pushHistory({ inserted: piece, before: before });
    state.sel = { start: ta.value.length, end: ta.value.length };
    ta.scrollTop = ta.scrollHeight;
    saveDraft();
  }

  function undo() {
    var h = state.history.pop();
    if (!h) { toast('पूर्ववत करण्यासारखे काही नाही · Nothing to undo'); return; }
    if (h.inserted && ta.value.slice(-h.inserted.length) === h.inserted) {
      ta.value = ta.value.slice(0, -h.inserted.length);   // keeps any manual edits made earlier in the text
    } else {
      ta.value = h.before;
    }
    state.sel = { start: ta.value.length, end: ta.value.length };
    saveDraft();
    toast('↶ पूर्ववत · Undone');
  }

  function requestClear() {
    if (!ta.value) return;
    if (!window.confirm('सगळा मजकूर पुसायचा? · Clear all text?')) return;
    pushHistory({ inserted: null, before: ta.value });
    ta.value = '';
    state.sel = { start: 0, end: 0 };
    saveDraft();
    toast('पुसले · Cleared (Undo restores it)');
  }

  function insertAtCursor(ch, refocus) {
    var len = ta.value.length;
    var s = state.sel ? Math.min(state.sel.start, len) : len;
    var e = state.sel ? Math.min(state.sel.end, len) : len;
    pushHistory({ inserted: null, before: ta.value });
    ta.setRangeText(ch, s, e, 'end');
    state.sel = { start: s + ch.length, end: s + ch.length };
    if (refocus) { ta.focus(); ta.setSelectionRange(state.sel.start, state.sel.end); }
    saveDraft();
  }

  /* ---------- speech recognition ---------- */
  function buildRec() {
    var r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onstart = function () {
      state.running = true;
      state.finalsSeen = {};
      state.lastFinal = '';
      setStatus(LANGS[state.lang].listening);
    };
    r.onresult = onResult;
    r.onerror = onError;
    r.onend = onEnd;
    return r;
  }

  function startRec() {
    if (!state.rec) state.rec = buildRec();
    state.rec.lang = state.lang;
    try { state.rec.start(); } catch (e) { /* InvalidStateError — already running */ }
  }

  function startListening() {
    if (!SR) { showBanner(MSG.unsupported); return; }
    hideBanner();
    if (!navigator.onLine) setStatus(MSG.offline, true);
    state.wantOn = true;
    state.fatal = false;
    state.restarts = [];
    renderMic();
    startRec();
  }

  function stopListening() {
    state.wantOn = false;
    renderMic();
    if (state.rec) { try { state.rec.stop(); } catch (e) {} }   // stop() (not abort) flushes the last phrase
  }

  function onResult(e) {
    var interim = '';
    for (var i = e.resultIndex; i < e.results.length; i++) {
      var res = e.results[i];
      var txt = res[0] ? res[0].transcript : '';
      if (!res.isFinal) { interim += txt; continue; }
      if (state.finalsSeen[i]) continue;
      state.finalsSeen[i] = true;

      var clean = txt.trim();
      // Chrome on Android (continuous mode) often repeats the whole utterance in each new final result.
      if (isAndroid && state.lastFinal) {
        if (clean === state.lastFinal) continue;
        if (clean.indexOf(state.lastFinal) === 0) {
          var rest = clean.slice(state.lastFinal.length).trim();
          state.lastFinal = clean;
          clean = rest;
        } else {
          state.lastFinal = clean;
        }
      } else {
        state.lastFinal = clean;
      }
      if (clean) handleFinal(clean);
    }
    showInterim(interim);
  }

  function handleFinal(raw) {
    var out = P.process(raw, {
      lang: state.lang,
      digits: state.settings.digits,
      autoEnd: state.settings.autoEnd
    });
    if (out.clear) { requestClear(); return; }
    if (out.text) appendPhrase(out.text);
  }

  function onError(e) {
    var code = e.error;
    if (code === 'aborted') return;
    if (code === 'no-speech') { setStatus(MSG['no-speech']); return; }   // onend → auto-restart
    if (MSG[code]) {
      state.fatal = true;
      state.wantOn = false;
      renderMic();
      showBanner(MSG[code]);
      setStatus(MSG[code].replace(/<[^>]+>/g, '').split('·')[0].split('.')[0], true);
      return;
    }
    setStatus('त्रुटी · Error: ' + code, true);
  }

  function onEnd() {
    state.running = false;
    showInterim('');
    if (state.wantOn && !state.fatal) {
      // Chrome ends sessions on its own after silence — restart, but don't loop forever.
      var now = Date.now();
      state.restarts = state.restarts.filter(function (t) { return now - t < 10000; });
      state.restarts.push(now);
      if (state.restarts.length > 8) {
        state.wantOn = false;
        renderMic();
        setStatus(MSG.flapping, true);
        return;
      }
      setTimeout(function () { if (state.wantOn && !state.running) startRec(); }, 250);
    } else {
      state.wantOn = false;
      renderMic();
      if (!state.fatal) setStatus(MSG.idle);
    }
  }

  /* ---------- language ---------- */
  function applyLang() {
    document.querySelectorAll('.chip').forEach(function (b) {
      b.setAttribute('aria-checked', String(b.dataset.lang === state.lang));
    });
    ta.lang = LANGS[state.lang].tag;
    document.documentElement.lang = LANGS[state.lang].tag === 'en-IN' ? 'en' : LANGS[state.lang].tag;
  }
  function setLang(lang) {
    if (!LANGS[lang] || lang === state.lang) return;
    state.lang = lang;
    store.set('lang', lang);
    applyLang();
    // Restart with the new language; onend will start again because wantOn stays true.
    if (state.running && state.rec) { try { state.rec.stop(); } catch (e) {} }
  }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'dark' ? '#121214' : '#3346c4';
    $('themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
  }

  /* ---------- settings ---------- */
  function syncSettingsForm() {
    var s = state.settings;
    form.querySelectorAll('input[name="digits"]').forEach(function (r) { r.checked = r.value === s.digits; });
    form.elements.autoSpace.checked = !!s.autoSpace;
    form.elements.autoEnd.checked = !!s.autoEnd;
    form.elements.showExtension.checked = !!s.showExtension;
    $('extInfo').hidden = !s.showExtension;
  }
  form.addEventListener('change', function () {
    var digitEl = form.querySelector('input[name="digits"]:checked');
    state.settings = {
      digits: digitEl ? digitEl.value : 'western',
      autoSpace: form.elements.autoSpace.checked,
      autoEnd: form.elements.autoEnd.checked,
      showExtension: form.elements.showExtension.checked
    };
    store.set('settings', state.settings);
    $('extInfo').hidden = !state.settings.showExtension;
  });

  /* ---------- actions ---------- */
  function fileStamp() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function copyText() {
    var t = ta.value;
    if (!t) { toast('मजकूर नाही · Nothing to copy'); return Promise.resolve(false); }
    var fallback = function () {
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.setSelectionRange(ta.value.length, ta.value.length);
      return ok;
    };
    var done = function (ok) { toast(ok ? '✓ कॉपी झाले · Copied' : 'Copy failed — select & copy manually'); return ok; };
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(t).then(function () { return done(true); }, function () { return done(fallback()); });
    }
    return Promise.resolve(done(fallback()));
  }

  var ACTIONS = {
    copy: copyText,
    clear: requestClear,
    undo: undo,
    share: function () {
      var t = ta.value;
      if (!t) { toast('मजकूर नाही · Nothing to share'); return; }
      if (navigator.share) {
        navigator.share({ title: 'Devanagari Voice Keyboard', text: t }).catch(function (err) {
          if (err && err.name !== 'AbortError') copyText();
        });
      } else {
        copyText();
      }
    },
    download: function () {
      var t = ta.value;
      if (!t) { toast('मजकूर नाही · Nothing to download'); return; }
      // BOM so Windows Notepad / Excel open the Devanagari as UTF-8.
      var blob = new Blob(['﻿' + t], { type: 'text/plain;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dictation-' + fileStamp() + '.txt';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    },
    whatsapp: function () {
      var t = ta.value;
      if (!t) { toast('मजकूर नाही · Nothing to send'); return; }
      window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
    }
  };

  /* ---------- wiring ---------- */
  micBtn.addEventListener('click', function () { state.wantOn ? stopListening() : startListening(); });

  document.querySelectorAll('.chip').forEach(function (b) {
    b.addEventListener('click', function () { setLang(b.dataset.lang); });
  });

  document.querySelectorAll('.act').forEach(function (b) {
    b.addEventListener('click', function () { ACTIONS[b.dataset.act](); });
  });

  // Helper keys: keep the textarea's caret. mousedown→preventDefault stops desktop blur;
  // on touch we only refocus if the keyboard was already open.
  var taWasFocused = false;
  document.querySelectorAll('.key').forEach(function (b) {
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('pointerdown', function () { taWasFocused = document.activeElement === ta; });
    b.addEventListener('click', function () { insertAtCursor(b.dataset.ins, taWasFocused); });
  });

  function trackSel() { state.sel = { start: ta.selectionStart, end: ta.selectionEnd }; }
  ['select', 'keyup', 'click', 'input', 'focus'].forEach(function (ev) { ta.addEventListener(ev, trackSel); });
  document.addEventListener('selectionchange', function () { if (document.activeElement === ta) trackSel(); });
  ta.addEventListener('input', saveDraft);

  $('themeBtn').addEventListener('click', function () {
    var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(t);
    store.set('theme', t);
  });
  $('settingsBtn').addEventListener('click', function () {
    syncSettingsForm();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  });

  // Alt+M toggles the mic on desktop (Ctrl+Shift+M is reserved for the extension).
  document.addEventListener('keydown', function (e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyM') {
      e.preventDefault();
      micBtn.click();
    }
  });

  window.addEventListener('offline', function () { setStatus(MSG.offline, true); });
  window.addEventListener('online', function () { if (!state.wantOn) setStatus(MSG.idle); });

  // PWA install button (Chrome / Edge)
  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstall = e;
    $('installBtn').hidden = false;
  });
  $('installBtn').addEventListener('click', function () {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.finally(function () { deferredInstall = null; $('installBtn').hidden = true; });
  });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function (err) { console.warn('SW registration failed', err); });
    });
  }

  /* ---------- init ---------- */
  ta.value = store.get('draft', '') || '';
  applyLang();
  applyTheme(document.documentElement.dataset.theme || 'light');
  renderMic();
  setStatus(navigator.onLine ? MSG.idle : MSG.offline, !navigator.onLine);

  if (!SR) {
    micBtn.disabled = true;
    showBanner(MSG.unsupported);
  } else if (!window.isSecureContext) {
    showBanner(MSG.insecure);
  }
})();
