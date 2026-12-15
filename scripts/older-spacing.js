'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// The PDF importer sometimes preserved only line breaks between words.
// Keep the private corrections beside the export. Match the exact original
// field, never its question number (shared across editions and chapters).
function readSpacing() {
  const file = path.join(__dirname, '..', 'source', 'older-spacing.json');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

function applyOlderSpacing(questions, spacing = readSpacing()) {
  if (!spacing) return;
  function restore(text) {
    if (typeof text !== 'string' || !text) return text;
    const key = crypto.createHash('sha256').update(text).digest('hex');
    if (!Object.hasOwn(spacing, key)) return text;
    const lengths = spacing[key];
    // Slice the original code points. Only ordinary spaces can change,
    // so paragraphs, units, punctuation and all digits survive exactly.
    const chars = Array.from(text.replace(/ /g, ''));
    if (!Array.isArray(lengths) || !lengths.every(n => Number.isSafeInteger(n) && n > 0) ||
        lengths.reduce((sum, n) => sum + n, 0) !== chars.length)
      throw new Error('Invalid older-spacing word lengths for ' + key);
    let i = 0;
    return lengths.map(n => {
      const word = chars.slice(i, i + n).join('');
      i += n;
      return word;
    }).join(' ');
  }

  for (const q of questions) {
    if (!/^OAB_/.test(q.id)) continue;
    if (typeof q.s === 'string') q.s = restore(q.s);
    if (typeof q.ex === 'string') q.ex = restore(q.ex);
    for (const o of q.o || []) if (o && typeof o.t === 'string') o.t = restore(o.t);
  }
}
module.exports = { applyOlderSpacing };
