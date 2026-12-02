// Run: node tests/processor.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../processor.js');

const mr = { lang: 'mr-IN' }, hi = { lang: 'hi-IN' }, en = { lang: 'en-IN' };
const cases = [
  // Acceptance checklist
  ['माझं नाव अमित आहे पूर्णविराम', mr, 'माझं नाव अमित आहे।'],
  ['मेरा नाम अमित है पूर्ण विराम', hi, 'मेरा नाम अमित है।'],
  // Recogniser auto-punctuation around a spoken command (Chrome / Gboard)
  ['माझं नाव अमित आहे. पूर्णविराम.', mr, 'माझं नाव अमित आहे।'],
  ['माझं नाव अमित आहे पूर्णविराम.', mr, 'माझं नाव अमित आहे।'],
  ['मेरा नाम अमित है। पूर्ण विराम।', hi, 'मेरा नाम अमित है।'],
  ['कसे आहात? प्रश्नचिन्ह', mr, 'कसे आहात?'],
  ['पहिली ओळ. नवी ओळ. दुसरी', mr, 'पहिली ओळ.\nदुसरी'],
  ['done. full stop.', en, 'done.'],
  // Marathi commands
  ['तुम्ही कसे आहात प्रश्नचिन्ह', mr, 'तुम्ही कसे आहात?'],
  ['नमस्कार स्वल्पविराम मित्रांनो', mr, 'नमस्कार, मित्रांनो'],
  ['पहिली ओळ नवी ओळ दुसरी ओळ', mr, 'पहिली ओळ\nदुसरी ओळ'],
  ['वा उद्गारचिन्ह', mr, 'वा!'],
  // Hindi commands
  ['आप कैसे हैं प्रश्नवाचक', hi, 'आप कैसे हैं?'],
  ['नमस्ते अल्पविराम दोस्तों', hi, 'नमस्ते, दोस्तों'],
  ['पहली लाइन नई लाइन दूसरी', hi, 'पहली लाइन\nदूसरी'],
  ['पहली नई पंक्ति दूसरी', hi, 'पहली\nदूसरी'],
  // English commands
  ['hello comma how are you question mark', en, 'hello, how are you?'],
  ['this is done full stop new line next', en, 'this is done.\nnext'],
  ['माझं नाव अमित आहे full stop', mr, 'माझं नाव अमित आहे।'],
  // Command on its own → bare punctuation / newline
  ['नवी ओळ', mr, '\n'],
  ['पूर्णविराम', mr, '।'],
  // Not a command (word boundary)
  ['पूर्णविरामाचा अर्थ', mr, 'पूर्णविरामाचा अर्थ'],
  // Digits
  ['माझा नंबर 123 आहे', { lang: 'mr-IN', digits: 'devanagari' }, 'माझा नंबर १२३ आहे'],
  ['१२३', { lang: 'mr-IN', digits: 'western' }, '123'],
  // Auto-end
  ['आज सोमवार आहे', { lang: 'mr-IN', autoEnd: true }, 'आज सोमवार आहे।'],
  ['today is Monday', { lang: 'en-IN', autoEnd: true }, 'today is Monday.'],
  ['ठीक आहे प्रश्नचिन्ह', { lang: 'mr-IN', autoEnd: true }, 'ठीक आहे?'],
];

let n = 0;
for (const [input, opts, want] of cases) {
  const got = P.process(input, opts);
  assert.equal(got.text, want, `process(${JSON.stringify(input)})`);
  assert.equal(got.clear, false);
  n++;
}

for (const [input, opts] of [['सगळं पुसा', mr], ['सब मिटाओ', hi], ['clear all', en]]) {
  const got = P.process(input, opts);
  assert.equal(got.clear, true, `clear: ${input}`);
  assert.equal(got.text, '');
  n++;
}

assert.equal(P.joinPhrase('', 'नमस्कार', true), 'नमस्कार');
assert.equal(P.joinPhrase('नमस्कार', 'मित्रांनो', true), ' मित्रांनो');
assert.equal(P.joinPhrase('नमस्कार', 'मित्रांनो', false), 'मित्रांनो');
assert.equal(P.joinPhrase('नमस्कार ', 'मित्रांनो', true), 'मित्रांनो');
assert.equal(P.joinPhrase('आहे', '।', true), '।');
assert.equal(P.joinPhrase('आहे।', '\nपुढे', true), '\nपुढे');
n += 6;

const a = fs.readFileSync(path.join(__dirname, '..', 'processor.js'), 'utf8');
const b = fs.readFileSync(path.join(__dirname, '..', 'extension', 'processor.js'), 'utf8');
assert.equal(a, b, 'extension/processor.js must be identical to processor.js');
n++;

console.log(`✓ ${n} checks passed`);
