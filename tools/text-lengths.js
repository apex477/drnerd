#!/usr/bin/env node
/*
 * F2 (docs/DESIGN-PLAN.md), the laptop's half: real lengths, no real text.
 *
 *   node tools/text-lengths.js <export.html | bank folder | bank .zip>      (writes tests/fixtures/text-lengths.json)
 *   node tools/text-lengths.js <source> --out <file>
 *
 * Reads a bank and writes how long its texts are, never a word of them: for stems, options, commentaries and chapter
 * names, how many there are and the 50th, 90th and 99th percentile lengths in characters (Unicode code points,
 * nearest rank). scripts/synthetic-export.js draws its placeholder lengths from that file, so the public build lays out
 * text as long as the bank's. The file holds numbers and the date only; tests/verify-synthetic-pure.js holds measure()
 * to that.
 *
 * It refuses a synthetic build (scripts/synthetic-export.js's mark): numbers measured on invented text, recorded as
 * the bank's, would be the prose-about-the-wrong-thing AGENTS.md warns of. --allow-synthetic is for the tests.
 *
 * Run it where the export is (the owner's laptop). It prints the numbers it wrote, which are the only thing to commit.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const FIXTURE = path.join(__dirname, '..', 'tests', 'fixtures', 'text-lengths.json');
const FIELDS = ['stem', 'option', 'explanation', 'chapter'];

const chars = s => [...String(s == null ? '' : s)].length;
function percentiles(values) {
  const v = values.slice().sort((a, b) => a - b), n = v.length;
  const at = p => n ? v[Math.max(0, Math.ceil(p * n) - 1)] : 0;
  return { n, p50: at(.5), p90: at(.9), p99: at(.99) };
}

/* The lengths of a bank's texts, as numbers only. Options may be {l, t} or plain strings (docs/CONTENT-SCHEMA.md). An
   empty commentary is not a commentary; it is left out rather than counted as length 0. */
function measure(questions) {
  const options = [], ex = [];
  for (const q of questions) {
    for (const o of q.o || []) options.push(chars(typeof o === 'string' ? o : o && o.t));
    if (q.ex != null && String(q.ex).trim()) ex.push(chars(q.ex));
  }
  return {
    stem: percentiles(questions.map(q => chars(q.s))),
    option: percentiles(options),
    explanation: percentiles(ex),
    chapter: percentiles([...new Set(questions.map(q => q.ch))].map(chars)),
  };
}

/* ALL_Q from the export or a single-file build, as scripts/extract-content.js finds it: one line, `const ALL_Q=[…];`. */
function questionsOfHtml(html) {
  const m = html.match(/\nconst ALL_Q=(\[[\s\S]*?\]);\n/);
  if (!m) throw new Error('no "const ALL_Q=" line: not an export or a single-file build');
  return JSON.parse(m[1]);
}

async function questionsOf(source) {
  if (fs.statSync(source).isDirectory() || /\.zip$/i.test(source))
    return (await require('../scripts/assemble-app.js').readBank(source)).questions;
  return questionsOfHtml(fs.readFileSync(source, 'utf8'));
}

if (require.main === module) (async () => {
  const args = process.argv.slice(2);
  const o = args.indexOf('--out'), out = o >= 0 ? args[o + 1] : FIXTURE;
  const source = args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--out');
  if (!source) { console.error('usage: node tools/text-lengths.js <export.html | bank folder | bank .zip> [--out <file>]'); process.exit(2); }
  const { isSyntheticBuild } = require('../scripts/synthetic-export.js');
  const marked = fs.statSync(source).isDirectory() ? path.join(source, 'questions.json') : source;
  if (!args.includes('--allow-synthetic') && isSyntheticBuild(marked)) {
    console.error('text-lengths: this is a synthetic build; its lengths are not the bank\'s. Point it at the export.');
    process.exit(1);
  }
  const lengths = { measured: new Date().toISOString().slice(0, 10), ...measure(await questionsOf(source)) };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(lengths, null, 2) + '\n');
  console.log(JSON.stringify(lengths, null, 2));
  console.log(`→ ${path.relative(process.cwd(), out)}`);
})().catch(e => { console.error('text-lengths: ' + e.message); process.exit(1); });

module.exports = { measure, percentiles, FIELDS, FIXTURE };
