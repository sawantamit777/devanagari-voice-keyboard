# Devanagari Voice Keyboard · देवनागरी व्हॉइस कीबोर्ड

Speak **Marathi** or **Hindi** (or Indian English). The app types what you say in **Devanagari script** as you talk. You can then copy it, share it, download it as `.txt` or send it straight to WhatsApp.

- No build step and no backend: plain HTML, CSS and JS hosted on GitHub Pages.
- Installable as a **PWA** on Android and desktop (Chrome / Edge).
- Uses the browser **Web Speech API** (`continuous = true`, `interimResults = true`) with `mr-IN`, `hi-IN` and `en-IN`.
- Phase 2: a **Chrome extension** (Manifest V3) that dictates into whatever text box has focus on any site (`Ctrl+Shift+M`).

---

## 1. Project layout

```
.
├── index.html               UI (language chips, mic, editor, actions, helper keys, settings)
├── style.css                Mobile-first styles, light/dark theme
├── app.js                   Speech recognition, auto-restart, undo, actions, settings
├── processor.js             Spoken-command post-processing (shared with the extension)
├── manifest.webmanifest     PWA manifest
├── sw.js                    Service worker (offline app shell + font cache)
├── icons/                   App icons (SVG + PNG 192/512 + maskable)
├── extension/               Phase 2 Chrome extension (MV3), load unpacked
│   ├── manifest.json
│   ├── background.js        Ctrl+Shift+M command → injects the content script on demand
│   ├── content.js           Recognition + typing into the focused field + on-page overlay
│   ├── processor.js         IDENTICAL copy of ../processor.js
│   ├── popup.html / popup.js  Language + settings + start button
│   └── icons/
└── tests/processor.test.js  Command-processing tests (node)
```

`processor.js` is a separate file so the web app and the extension use **the same** command rules. If you edit it, copy it over `extension/processor.js` afterwards. `node tests/processor.test.js` fails if the two copies differ.

---

## 2. Deploy to GitHub Pages

1. **Create the repo.** On GitHub, click **New repository**, name it e.g. `devanagari-voice-keyboard`, make it Public, then **Create**.
2. **Upload the files.** On the repo page, click **Add file → Upload files**, drag in *everything* from this folder (keep the `icons/` and `extension/` folders), then **Commit changes**.
   *Using git instead:*
   ```bash
   cd devanagari-voice-keyboard
   git init && git add . && git commit -m "Devanagari Voice Keyboard v1"
   git branch -M main
   git remote add origin https://github.com/<your-user>/devanagari-voice-keyboard.git
   git push -u origin main
   ```
3. **Turn on Pages.** Go to **Settings → Pages → Build and deployment**. Set Source to **Deploy from a branch**, Branch to **main**, folder **/ (root)**, then **Save**.
4. After about a minute the app is live at
   `https://<your-user>.github.io/devanagari-voice-keyboard/`
   GitHub Pages serves over HTTPS, which the microphone and service worker both require.

All paths are relative (`./`), so the app works under the `/<repo>/` sub-path without changes.

### Install it as an app
- **Android (Chrome):** open the URL, then **⋮ → Install app** (or *Add to Home screen*). It opens full-screen like a native app.
- **Laptop (Chrome / Edge):** click the install icon in the address bar, or the **⤓** button in the app header.

### Publishing an update
Edit the files, then **bump `VERSION` in `sw.js`** (e.g. `dvk-v1.0.1`) and push. Installed copies pick up the new version on their next launch.

### Run locally
```bash
python3 -m http.server 8000     # then open http://localhost:8000
node tests/processor.test.js    # command rules
```
`localhost` counts as a secure origin, so the mic works there. Opening `index.html` via `file://` does **not** give you mic access.

---

## 3. Using it

| Control | What it does |
|---|---|
| **मराठी / हिंदी / English** | Recognition language (`mr-IN`, `hi-IN`, `en-IN`). The last choice is remembered. Switching mid-dictation restarts the recogniser in the new language. |
| **Mic** | Tap to start, tap to stop. It pulses red while listening. If Chrome stops on its own after a silence, the app restarts it automatically. A safety stop kicks in if it restarts more than 8 times in 10 s. Desktop shortcut: **Alt+M**. |
| **Text box** | Final phrases are appended here. You can edit freely, and the draft is autosaved in the browser. Interim (not yet final) words show in grey italics below. |
| **Copy · Clear · Undo · Share · .txt · WhatsApp** | Clear asks first. Undo removes the last phrase, and also reverses Clear and helper-key inserts. Share uses the Android share sheet (falls back to copy). `.txt` is UTF-8 with BOM so Windows Notepad shows Devanagari correctly. WhatsApp opens `wa.me/?text=…`. |
| **Helper keys** | `। ॥ ं ः ँ ् ़ ऱ ळ ॲ ऑ`: each inserts at the cursor position. |
| **⚙ Settings** | Digits 123 / १२३ · auto-space between phrases · end each phrase with “।” · show Phase 2 extension info · spoken-command reference. |
| **🌙 / ☀️** | Dark / light mode (remembered). |

### Spoken commands
Each final phrase is post-processed before it's inserted. A command only matches as a whole word, so “पूर्णविरामाचा” is left alone.

| Say | Inserts |
|---|---|
| पूर्णविराम · पूर्ण विराम · full stop | `।` (in English mode: `.`) |
| स्वल्पविराम · अल्पविराम · comma | `,` |
| प्रश्नचिन्ह · प्रश्नवाचक · question mark | `?` |
| उद्गारचिन्ह · exclamation mark | `!` |
| नवी ओळ · नवीन ओळ · नई लाइन · नई पंक्ति · new line | line break |
| सगळं पुसा · सब मिटाओ · clear all | clears the text (asks to confirm; Undo restores it) |

Spaces before punctuation are removed automatically (`आहे पूर्णविराम` → `आहे।`). Common spelling variants the recogniser returns (`चिन्ह/चिह्न`, `लाइन/लाईन`) are also accepted.

### Fonts
**Noto Sans Devanagari** (fallback **Mukta**) loads from Google Fonts. It is cached by the service worker, so conjuncts and matras (क्ष, ज्ञ, श्र, र्‍य) still render offline.

---

## 4. Browser support & privacy

| Browser | Works? |
|---|---|
| Chrome — Android / Windows / macOS / Linux | ✅ best |
| Edge — desktop | ✅ (uses Microsoft's speech service) |
| Samsung Internet, other Chromium browsers | ⚠️ varies |
| Firefox (all), some iOS browsers | ❌ the app shows a banner: *“Use Chrome or Edge on Android/desktop”* |

**Privacy:** the Web Speech API is **not** on-device in Chrome. Your audio is sent to Google's speech service, so an **internet connection is required**. The app shows this note on screen. The text itself stays in your browser (localStorage) until you copy, share or send it.

### Error messages (Marathi + English)
- `not-allowed` / `service-not-allowed`: mic permission blocked. Fix it via 🔒 → *Microphone → Allow* (Android: *Site settings → Microphone*).
- `no-speech`: shows a soft notice and keeps listening.
- `network`: no internet, or the speech service is unreachable.
- `audio-capture`: no microphone found.
- Unsupported browser or non-HTTPS page: a banner explains what to do.

---

## 5. Phase 2: Chrome extension (behind a setting)

In the web app, tick **⚙ Settings → Phase 2 → Show Chrome extension** to see these steps in-app.

**Install (developer mode):**
1. Download the repo (**Code → Download ZIP**) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the `extension/` folder.
3. Pin the 🎙 icon. Its popup sets the language and settings, which sync across your Chrome profile.

**Use:** click into a text box (Gmail compose, WhatsApp Web, a Google Doc, any form field), press **Ctrl+Shift+M** (Mac: **⌘+Shift+M**) and speak. A small overlay shows the language and your interim words. Final text is typed at the cursor with the same command processing. **Esc**, the ✕ on the overlay, or the shortcut again stops it.

**How it works:** the extension asks only for `activeTab`, `scripting` and `storage`. It never reads sites in the background. Pressing the shortcut grants temporary access to the current tab, and the script is then injected into each frame. Only the frame that owns the focused field listens. Text goes in via `execCommand('insertText')`, which rich editors (Gmail, WhatsApp Web) handle like typing and which keeps their own undo working. Plain inputs fall back to `setRangeText`.

**Known limits:**
- Chrome asks for **microphone permission once per website** (e.g. once for mail.google.com), because recognition runs in the page.
- Ctrl+Shift+M is also Chrome's own *profile switcher* shortcut on Windows/Linux. If the shortcut does nothing, set another one (e.g. **Alt+Shift+M**) at `chrome://extensions/shortcuts`.
- **Google Docs** is best-effort. Docs types through a hidden editing frame, and if Docs changes that frame, insertion can break. Gmail, WhatsApp Web and normal text boxes are the reliable targets.
- It can't run on `chrome://` pages, the Chrome Web Store or the built-in PDF viewer (the icon flashes a red ×).
- After reloading the extension, refresh any tab where it was in use.

---

## 6. Test checklist

**Automated:** `node tests/processor.test.js` should print `✓ 31 checks passed`.

**Manual (Chrome on Android + a laptop):**

| # | Step | Expected |
|---|---|---|
| 1 | Select **मराठी**, tap mic, say **“माझं नाव अमित आहे पूर्णविराम”** | `माझं नाव अमित आहे।` |
| 2 | Select **हिंदी**, say **“मेरा नाम अमित है पूर्ण विराम”** | `मेरा नाम अमित है।` (on the same line, after a space) |
| 3 | Marathi: “तुम्ही कसे आहात प्रश्नचिन्ह” | `तुम्ही कसे आहात?` |
| 4 | Marathi: “नमस्कार स्वल्पविराम मित्रांनो” | `नमस्कार, मित्रांनो` |
| 5 | Marathi: “नवी ओळ दुसरी ओळ” · Hindi: “नई लाइन दूसरी लाइन” | the text continues on a new line |
| 6 | Marathi: “वा उद्गारचिन्ह” | `वा!` |
| 7 | English: “hello comma how are you question mark” | `hello, how are you?` |
| 8 | Say “सगळं पुसा” (or “सब मिटाओ”) | confirm dialog → text cleared → **Undo** brings it back |
| 9 | While speaking, watch below the text box | grey italic interim words, replaced by the final text |
| 10 | Stay silent ~10 s with the mic on | mic stays red, then resumes typing when you speak again (auto-restart) |
| 11 | Switch language chip while listening | continues in the new language without tapping the mic |
| 12 | **Undo** twice | removes the last two phrases |
| 13 | Place the cursor mid-text, tap `ं`, `्`, `ळ` | each inserted at the cursor |
| 14 | Settings → Digits **१२३**, say “माझा नंबर 9 8 7” | digits appear as `९ ८ ७` |
| 15 | Settings → **End each phrase with “।”** on, say “आज सोमवार आहे” | `आज सोमवार आहे।` |
| 16 | Copy → paste into Notes · Share → pick an app · WhatsApp → chat picker opens with the text · .txt → file opens in Notepad with correct Devanagari | ✓ |
| 17 | Rendering check: type/say क्ष, ज्ञ, श्र, and tap `र` `्` + ZWJ … `य` (र्‍य) | conjuncts form correctly, no broken boxes |
| 18 | Block mic in site settings, tap mic | Marathi + English “permission blocked” banner |
| 19 | Airplane mode, tap mic | “network / offline” message. App still opens offline from the home screen |
| 20 | Open the URL in Firefox | “Use Chrome or Edge on Android/desktop” banner, mic disabled |
| 21 | Toggle 🌙 / ☀️, reload | theme and last language remembered |
| 22 | Android Chrome: ⋮ → Install app | icon on home screen, opens standalone |
| 23 | **Extension:** Gmail compose → Ctrl+Shift+M → say the Marathi sentence from #1 | text typed into the email body, overlay shows “🎙 मराठी · ऐकत आहे…” |
| 24 | **Extension:** WhatsApp Web message box, Hindi sentence from #2 | typed into the box (not sent), Esc stops |
