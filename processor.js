/*!
 * Devanagari Voice Keyboard — shared text post-processor.
 * Used by the web app (index.html → processor.js) and the Chrome extension
 * (extension/processor.js). Keep the two copies IDENTICAL —
 * tests/processor.test.js fails if they drift.
 */
(function (root) {
  'use strict';

  var PUNCT = '।॥,.?!:;';
  // JS \b does not understand Devanagari, so a spoken command must be bounded by
  // start/end of phrase, whitespace or punctuation. ("पूर्णविरामाचा" is NOT a command.)
  var B_START = '(?<=^|[\\s' + PUNCT + '])';
  var B_END = '(?=$|[\\s' + PUNCT + '])';
  var MARK = 'चि(?:न्ह|ह्न)';          // चिन्ह / चिह्न — recogniser returns both spellings
  // Commands first become private-use placeholders, so the punctuation the recogniser
  // adds on its own (Chrome/Gboard auto-punctuation: "आहे. पूर्णविराम.") can be told
  // apart from what the user dictated, and dropped next to it.
  var FULLSTOP = '';             // → "।" (mr/hi) or "." (en)
  var PH = { '?': '', '!': '', ',': '', '\n': '' };
  var AUTO = '[.।,!?]';                // punctuation the recogniser may insert itself

  var RULES = [
    { name: 'question',
      re: 'प्रश्न\\s?' + MARK + '|प्रश्नवाचक(?:\\s?' + MARK + ')?|question\\s+mark|क्वेश्चन\\s+मार्क',
      out: '?' },
    { name: 'exclamation',
      re: 'उद्गार\\s?' + MARK + '|उद्गारवाचक(?:\\s?' + MARK + ')?|विस्मयादिबोधक(?:\\s?' + MARK + ')?|exclamation\\s+(?:mark|point)',
      out: '!' },
    { name: 'comma',
      re: 'स्वल्प\\s?विराम|अल्प\\s?विराम|comma|कॉमा',
      out: ',' },
    { name: 'fullstop',
      re: 'पूर्ण\\s?विराम|full\\s?stop|फुल\\s+स्टॉप',
      out: FULLSTOP },
    { name: 'newline',
      re: 'नवी\\s+ओळ|नवीन\\s+ओळ|नई\\s+(?:लाइन|लाईन|पंक्ति|पंक्ती)|नयी\\s+(?:लाइन|लाईन|पंक्ति)|new\\s?line|न्यू\\s+लाइन',
      out: '\n' }
  ];
  var COMPILED = RULES.map(function (r) {
    return { name: r.name, out: r.out, re: new RegExp(B_START + '(?:' + r.re + ')' + B_END, 'giu') };
  });

  var CLEAR_SRC = B_START + '(?:सगळ[ंेा]?\\s?पुसा|सगळं\\s?खोडा|सब\\s+मिटाओ|सब\\s+मिटा\\s+दो|clear\\s+all)' + B_END;
  var CLEAR_TEST = new RegExp(CLEAR_SRC, 'iu');
  var CLEAR_ALL = new RegExp(CLEAR_SRC, 'giu');

  var DEV = '०१२३४५६७८९';
  function toDevanagariDigits(s) {
    return String(s).replace(/[0-9]/g, function (d) { return DEV[+d]; });
  }
  function toWesternDigits(s) {
    return String(s).replace(/[०-९]/g, function (d) { return String(DEV.indexOf(d)); });
  }

  /**
   * Post-process one FINAL phrase from the recogniser.
   * @param {string} raw
   * @param {{lang?:string, digits?:'western'|'devanagari', autoEnd?:boolean}} opts
   * @returns {{text:string, clear:boolean}}
   */
  function process(raw, opts) {
    opts = opts || {};
    var en = /^en/i.test(opts.lang || 'mr-IN');
    var text = String(raw || '').replace(/\s+/g, ' ').trim();

    var clear = CLEAR_TEST.test(text);
    if (clear) text = text.replace(CLEAR_ALL, ' ').trim();

    COMPILED.forEach(function (r) {
      text = text.replace(r.re, ' ' + (PH[r.out] || r.out) + ' ');
    });
    // Drop recogniser punctuation touching a dictated mark: "आहे. ।." → "आहे ।"
    text = text
      .replace(new RegExp(AUTO + '+\\s*(?=[\\uE000-\\uE003])', 'g'), '')
      .replace(new RegExp('([\\uE000-\\uE004])\\s*' + AUTO + '+', 'g'), '$1');
    text = text.split(FULLSTOP).join(en ? '.' : '।');
    Object.keys(PH).forEach(function (k) { text = text.split(PH[k]).join(k); });

    text = text
      .replace(/[ \t]+([।॥,.?!:;])/g, '$1')   // no space before punctuation
      .replace(/([।,])\1+/g, '$1')              // "।।" from recogniser + command
      .replace(/[ \t]*\n[ \t]*/g, '\n')         // no spaces around line breaks
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+|[ \t]+$/g, '');         // trim spaces but KEEP newlines

    if (opts.digits === 'devanagari') text = toDevanagariDigits(text);
    else if (opts.digits === 'western') text = toWesternDigits(text);

    if (opts.autoEnd && text && !/[।॥.?!,:;\n]$/.test(text)) text += en ? '.' : '।';

    return { text: text, clear: clear };
  }

  /** Text to insert after `before` (auto-space between phrases). */
  function joinPhrase(before, piece, autoSpace) {
    if (!piece) return '';
    if (autoSpace === false || !before) return piece;
    if (/\s$/.test(before) || /^[\s।॥,.?!:;]/.test(piece)) return piece;
    return ' ' + piece;
  }

  var api = {
    process: process,
    joinPhrase: joinPhrase,
    toDevanagariDigits: toDevanagariDigits,
    toWesternDigits: toWesternDigits,
    RULES: RULES
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DVKProcessor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
