#!/usr/bin/env node
'use strict';
/*
 * The synthetic extraction corpus (tools/corpus/) — is its truth the truth,
 * and does its scorer count each kind of error it claims to?
 *
 *   node tests/verify-corpus-pure.js
 *
 * Three parts:
 *   1. the generator: the same seed gives the same corpus; every question,
 *      option, explanation paragraph and answer the truth records is printed
 *      in the document's lines the way its layout says; every figure has one
 *      owner; every layout and every trap is present; a two-column page
 *      interleaves its columns and keeps each line inside one; a book-wide
 *      key follows the last question once, over one numbering; option rows
 *      hold several options to a line; a key grid several entries to a line;
 *      options wrap inside cells, a key grid reads down columns, and a key
 *      table rules its rows; a ruled table rules its columns too, a long
 *      table repeats its header on each page, and option rows hold three; a
 *      bare table has no header or rules, a merged Chapter cell spans its
 *      rows, and landscape pages are turned with their own running lines.
 *   2. the scorer: the truth handed back as an extraction scores perfectly,
 *      and each injected defect — a wrong key, an invented key, a dropped
 *      question, a spurious one, a changed option, a contaminated or short
 *      explanation, a misplaced figure, a wrong number, a crash — moves its
 *      own count by exactly one and no wrong-key count it should not.
 *   3. the engine on master runs over the whole corpus without throwing. Its
 *      scores are a report (tools/corpus/run.js), not asserted here: no
 *      threshold is set from a measurement no one has decided is good enough.
 *
 * Everything here is invented; nothing licensed is read.
 */
const path = require('path');
const { spawnSync } = require('child_process');
const G = require('../tools/corpus/generate.js');
const S = require('../tools/corpus/score.js');
const { ENGINES, loadEngine } = require('../tools/corpus/engines.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const clone = x => JSON.parse(JSON.stringify(x));

const corpus = G.generateCorpus({ seed: 1 });

/* ── 1. the generator ──────────────────────────────────────────────────── */
head('the same seed, the same corpus');
const again = G.generateCorpus({ seed: 1 });
ok('seed 1 twice is byte-identical', JSON.stringify(again) === JSON.stringify(corpus));
const other = G.generateCorpus({ seed: 2 });
ok('seed 2 differs from seed 1', JSON.stringify(other.docs.map(d => d.truth)) !== JSON.stringify(corpus.docs.map(d => d.truth)));
ok('every layout has its documents', G.LAYOUTS.every(l => corpus.docs.filter(d => d.layout === l).length === corpus.perLayout),
  G.LAYOUTS.filter(l => !corpus.docs.some(d => d.layout === l)).join(','));
ok('every document has its questions', corpus.docs.every(d => d.truth.length === corpus.questions));

head('the truth is well formed');
const allTruth = corpus.docs.flatMap(d => d.truth.map(q => ({ d, q })));
const badOpts = allTruth.filter(({ q }) => q.options.length < 2 || new Set(q.options).size !== q.options.length);
ok('every question has two or more distinct options', badOpts.length === 0, `${badOpts.length} not`);
const badCi = allTruth.filter(({ d, q }) => !(Number.isInteger(q.ci) && q.ci >= -1 && q.ci < q.options.length) ||
  ((d.layout === 'unanswered') !== (q.ci === -1)));
ok('every key is an option, and only the unanswered layout has none', badCi.length === 0, `${badCi.length} not`);
let figProblems = 0;
for (const d of corpus.docs) {
  const owned = d.truth.flatMap(q => q.figures);
  const ids = d.images.map(i => i.id);
  if (new Set(owned).size !== owned.length) figProblems++;
  if (owned.length !== ids.length || !owned.every(f => ids.includes(f))) figProblems++;
}
ok('every figure belongs to exactly one question, and every question\'s figure exists', figProblems === 0, `${figProblems} documents not`);
ok('the corpus has figures to place', allTruth.some(({ q }) => q.figures.length));
const ak = corpus.docs.find(d => d.layout === 'answer-key');
ok('the answer-key layout restarts its numbering per chapter', ak.truth.filter(q => q.n === 1).length >= 2);
const RUNNING = l => l.size === 9 && l.font === 'Helvetica';
const colOf = l => (l.x0 >= G.PAGE.w / 2 ? 1 : 0);
const twoCol = corpus.docs.filter(d => d.layout === 'two-column');
const interleaved = twoCol.every(d => d.pages.some(pg => {
  const ls = (pg.lines || []).filter(l => !RUNNING(l));
  let switches = 0;
  for (let i = 1; i < ls.length; i++) if (colOf(ls[i]) !== colOf(ls[i - 1])) switches++;
  return switches >= 4;
}));
ok('a two-column page hands its lines over by height, the columns interleaved', twoCol.length > 0 && interleaved);
ok('every two-column line sits inside one column', twoCol.every(d => d.pages.every(pg => (pg.lines || []).filter(l => !RUNNING(l))
  .every(l => (l.x0 >= 72 && l.x1 <= 300 + 2) || (l.x0 >= 312 && l.x1 <= 540 + 2) || /^Synthetic practice set/.test(l.text)))));
const bk = corpus.docs.filter(d => d.layout === 'book-key');
ok('the book-key layout numbers its questions once, 1 to the end', bk.length > 0 && bk.every(d => d.truth.every((q, i) => q.n === i + 1)));
ok('the book-key layout has one key, after its last question', bk.every(d => {
  const ls = stream(d);
  const heads = ls.map((l, i) => (l.text === 'Answer key' ? i : -1)).filter(i => i >= 0);
  const last = d.truth[d.truth.length - 1];
  const lastAt = ls.findIndex(l => l.text.startsWith(`${last.n}. ${last.stem.slice(0, 12)}`));
  return heads.length === 1 && lastAt >= 0 && heads[0] > lastAt && d.pages.some(pg => (pg.lines || []).some(l => /^Chapter 2$/.test(l.text)));
}));
const rowDocs = corpus.docs.filter(d => d.layout === 'option-row');
ok('the option-row layout sets several options to a line, three or more spaces apart', rowDocs.length > 0 && rowDocs.every(d =>
  d.truth.some(q => stream(d).some(l => l.text.startsWith(`A. ${q.options[0]}`) && /\S {3,}B\. /.test(l.text)))));
ok('every option-row question has a line holding two of its options, and carries the trap', rowDocs.every(d => d.truth.every(q => {
  const ls = stream(d);
  const shared = ls.some(l => q.options.filter((o, i) => l.text.includes(`${'ABCDEFGH'[i]}. ${o}`)).length >= 2);
  return shared && q.traps.includes('option-row');
})));
const gridDocs = corpus.docs.filter(d => d.layout === 'key-grid');
ok('the key-grid layout sets five or more key entries to a line, and prints no explanation', gridDocs.length > 0 && gridDocs.every(d =>
  stream(d).some(l => (l.text.match(/\d+\. [a-h](?=\s|$)/g) || []).length >= 5) && d.truth.every(q => q.ex === '' && q.traps.includes('key-grid'))));
const rw = corpus.docs.filter(d => d.layout === 'row-wrap');
ok('row-wrap puts two cells\' continuations on one line, and a right cell\'s alone at its own x0', rw.length > 0 && rw.every(d => {
  const ls = stream(d);
  const both = ls.some(l => { const m = /\s{3,}/.exec(l.text); return m && !/^[A-H]\. /.test(l.text) && !/^[A-H]\. /.test(l.text.slice(m.index + m[0].length)); });
  return both && ls.some(l => l.x0 > 200);
}));
const gc = corpus.docs.filter(d => d.layout === 'grid-columns');
ok('grid-columns reads down its columns: a key line jumps in number', gc.length > 0 && gc.every(d => stream(d).some(l => {
  const ns = [...l.text.matchAll(/(\d+)\. [a-h](?=\s|$)/g)].map(m => +m[1]);
  return ns.length >= 3 && ns.every((n, i) => !i || n - ns[i - 1] > 1);
})));
const kt = corpus.docs.filter(d => d.layout === 'key-table');
ok('key-table rules its header and every row, as graphics, and no row reads as a numbered line', kt.length > 0 && kt.every(d => {
  const rows = d.pages.flatMap(pg => (pg.lines || []).filter(l => /^\d+\s{3,}[A-H]\s{3,}/.test(l.text)).map(l => ({ pg, l })));
  const rules = d.pages.reduce((n, pg) => n + (pg.rules || []).length, 0);
  const under = rows.every(({ pg, l }) => pg.rules.some(r => r.y < l.y && l.y - r.y < 11));
  return rows.length === d.truth.length && rules === rows.length + 1 && under && rows.every(({ l }) => !/^\d{1,4}\s?[.):]/.test(l.text));
}));
ok('every row-wrap, grid-columns and key-table question carries its layout\'s trap', [...rw, ...gc, ...kt].every(d => d.truth.every(q => q.traps.includes(d.layout))));
const tr = corpus.docs.filter(d => d.layout === 'table-ruled');
ok('table-ruled sets its columns two spaces apart and rules them on every side, over every row', tr.length > 0 && tr.every(d =>
  d.pages.filter(pg => (pg.lines || []).some(l => /^Question {2}Answer {2}Topic$/.test(l.text))).every(pg => {
    const rows = pg.lines.filter(l => /^\d+ {2,}[A-H] {2,}\S/.test(l.text));
    const v = (pg.rules || []).filter(r => 'x' in r), h = (pg.rules || []).filter(r => 'y' in r);
    return rows.length > 0 && v.length >= 4 && h.length === rows.length + 1 && v.every(r => rows.every(l => l.y > r.y0 && l.y < r.y1));
  }) && d.pages.some(pg => (pg.lines || []).some(l => /^Question {2}Answer {2}Topic$/.test(l.text)))));
const tp = corpus.docs.filter(d => d.layout === 'table-pages');
ok('table-pages runs its table over pages, each later page repeating the heading and the header row', tp.length > 0 && tp.every(d => {
  const pgs = d.pages.filter(pg => (pg.lines || []).some(l => /^\d+ {3,}[A-H] {3,}\S/.test(l.text)));
  return pgs.length >= 2 && pgs.every((pg, k) => {
    const t = pg.lines.filter(l => !RUNNING(l)).map(l => l.text);
    return t[0] === (k ? 'Answer key (continued)' : 'Answer key') && /^Question {3}Answer {3}Topic$/.test(t[1]);
  });
}));
ok('a table-pages topic wraps onto a line of its own at the topic column', tp.every(d => d.pages.some(pg => (pg.lines || []).some(l => Math.abs(l.x0 - (72 + 20 * 5.5)) < 0.5))));
const r3 = corpus.docs.filter(d => d.layout === 'option-row3');
ok('option-row3 sets three options to a line, and starts a line at a later cell\'s x0', r3.length > 0 && r3.every(d => {
  const ls = stream(d);
  return ls.some(l => (l.text.match(/(?:^|\s{3,})[A-H]\. /g) || []).length === 3) && ls.some(l => l.x0 > 72 && Math.round((l.x0 - 72) / 5.5) % 27 === 0);
}));
ok('every table-ruled, table-pages and option-row3 question carries its layout\'s trap', [...tr, ...tp, ...r3].every(d => d.truth.every(q => q.traps.includes(d.layout))));
const keyRows = (d, re) => {
  const ls = stream(d);
  const at = ls.findIndex(l => l.text === 'Answer key');
  return at < 0 ? [] : ls.slice(at + 1).filter(l => re.test(l.text));
};
const tb = corpus.docs.filter(d => d.layout === 'table-bare');
ok('table-bare has a row per question, no header row and no rules', tb.length > 0 && tb.every(d => {
  const ls = stream(d), at = ls.findIndex(l => l.text === 'Answer key');
  return keyRows(d, /^\d+\s{3,}[A-H]\s{3,}\S/).length === d.truth.length && !ls.slice(at + 1).some(l => /^Question\b/.test(l.text)) &&
    d.pages.every(pg => !pg.rules || !pg.rules.length);
}));
const tm = corpus.docs.filter(d => d.layout === 'table-merged');
ok('table-merged opens each chapter with its merged Chapter cell and starts the chapter\'s other rows at the Question column', tm.length > 0 && tm.every(d => {
  const rows = keyRows(d, /^(?:Chapter \d+\s{3,})?\d+\s{3,}[A-H]\s{3,}\S/);
  const heads = rows.filter(l => /^Chapter \d+/.test(l.text));
  const chapters = new Set(heads.map(l => l.text.match(/^Chapter (\d+)/)[1]));
  return rows.length === d.truth.length && heads.length >= 2 && chapters.size === heads.length &&
    heads.every(l => l.x0 === 72) && rows.filter(l => !/^Chapter/.test(l.text)).every(l => l.x0 === 72 + 13 * 5.5);
}));
ok('table-merged rules a chapter\'s inner rows from the Question column and its last row, and the header, full width', tm.every(d => {
  const rules = d.pages.flatMap(pg => pg.rules || []);
  const rows = keyRows(d, /^(?:Chapter \d+\s{3,})?\d+\s{3,}[A-H]\s{3,}\S/);
  const chapters = rows.filter(l => /^Chapter \d+/.test(l.text)).length;
  return rules.filter(r => r.x0 === 72).length === chapters + 1 && rules.filter(r => r.x0 === 72 + 13 * 5.5).length === rows.length - chapters;
}));
const ls = corpus.docs.filter(d => d.layout === 'landscape');
ok('landscape pages are 792 by 612, turned 90, with lines longer than a portrait page holds', ls.length > 0 && ls.every(d =>
  d.pages.every(pg => pg.w === 792 && pg.h === 612 && pg.rotate === 90) && d.pages.some(pg => pg.lines.some(l => l.text.length > G.perLine(11)))));
ok('landscape running lines sit at the landscape page\'s own top and bottom', ls.every(d => d.pages.every(pg => {
  const run = pg.lines.filter(RUNNING);
  return run.length === 2 && run.some(l => l.y > pg.h * 0.9 && l.y < pg.h) && run.some(l => l.y < pg.h * 0.1);
})));
ok('no portrait page is marked turned', corpus.docs.filter(d => d.layout !== 'landscape').every(d => d.pages.every(pg => pg.rotate === undefined && pg.w === 612)));
ok('every table-bare, table-merged and landscape question carries its layout\'s trap', [...tb, ...tm, ...ls].every(d => d.truth.every(q => q.traps.includes(d.layout))));
const outside = [];
for (const d of corpus.docs) for (const pg of d.pages) for (const l of (pg.lines || [])) {
  if (!(l.y > 0 && l.y < pg.h && l.x0 >= 0 && l.x1 <= pg.w + 1)) outside.push(`${d.id} p${pg.p}`);
}
ok('every line sits on its page', outside.length === 0, outside.slice(0, 3).join(' '));
const scanned = corpus.docs.filter(d => d.layout === 'scanned');
ok('a scanned document has no text layer on any page', scanned.length > 0 && scanned.every(d => d.pages.every(pg => pg.noText && !pg.lines)));
const trapsSeen = new Set(allTruth.flatMap(({ q }) => q.traps));
const missingTraps = G.TRAPS.filter(t => !trapsSeen.has(t));
ok('every trap is carried by some question at seed 1', missingTraps.length === 0, missingTraps.join(','));

/* What the pages print, as one stream per document: running lines dropped,
   wrapped lines joined back the way a typesetter broke them. If the truth
   says a stem, option or explanation paragraph exists, it must be in here;
   if the truth says a key, the page must state that key in its layout's way. */
/* Reading order. A two-column page's records come by height, the columns
   interleaved (that is its trap), so read it left column then right. */
function stream(doc) {
  const out = [];
  for (const pg of doc.pages) {
    const ls = (pg.lines || []).filter(l => !RUNNING(l));
    if (doc.layout === 'two-column') ls.sort((a, b) => colOf(a) - colOf(b) || b.y - a.y);
    out.push(...ls);
  }
  return out;
}
function joined(lines) {
  let s = '';
  for (const l of lines) {
    if (!s) { s = l.text; continue; }
    s = /[a-z]-$/.test(s) && /^[a-z]/.test(l.text) ? s.slice(0, -1) + l.text : s + ' ' + l.text;
  }
  return s;
}
head('what the truth says is what the pages print');
let textMissing = 0, keyMissing = 0, keyExtra = 0;
const PREFIX = { spaced: n => `${n} . `, default: n => `${n}. ` };
/* Options set in cells, two to a row (row-wrap), read back cell by cell: a
   line split at its run of three or more spaces, a line that starts at the
   right cell's x0 continuing the right cell, a short line the left. */
/* Each fragment's cell comes from where it starts: the line's x0 in
   characters plus its offset in the line, over the cell pitch. row-wrap has
   two cells of 38 characters, option-row3 three of 24, three spaces apart. */
const CELLS = { 'row-wrap': 38, 'option-row3': 24 };
function cellOptions(own, layout) {
  const CELL = CELLS[layout], pitch = CELL + 3, CH = 5.5;
  const start = own.findIndex(l => /^A\. /.test(l.text));
  if (start < 0) return [];
  const cols = [[], [], []];
  const push = (c, frag) => {
    if (/^[A-H]\. /.test(frag)) cols[c].push(frag);
    else if (cols[c].length) cols[c][cols[c].length - 1] += ' ' + frag;
  };
  for (const l of own.slice(start)) {
    const base = Math.round((l.x0 - 72) / CH);
    const plain = base === 0 && !/\s{3,}/.test(l.text) && !/^[A-H]\. /.test(l.text) && l.text.length > CELL;
    if (plain) break;                                   // the explanation
    for (const m of l.text.matchAll(/\S+(?: \S+)*/g)) push(Math.floor((base + m.index) / pitch), m[0]);
  }
  return cols.flat().sort().map(c => c.slice(3));
}
for (const d of corpus.docs) {
  if (d.layout === 'scanned') continue;
  const lines = stream(d);
  const all = joined(lines);
  const stemAt = d.truth.map(q => lines.findIndex(l => l.text.startsWith((PREFIX[d.layout] || PREFIX.default)(q.n) + q.stem.slice(0, 12))));
  const ownOf = i => lines.slice(stemAt[i], i + 1 < stemAt.length ? stemAt[i + 1] : lines.length);
  d.truth.forEach((q, i) => {
    const pre = (PREFIX[d.layout] || PREFIX.default)(q.n);
    if (!all.includes(pre + q.stem)) textMissing++;
    if (CELLS[d.layout]) { if (cellOptions(ownOf(i), d.layout).join('|') !== q.options.join('|')) textMissing++; }
    else for (const o of q.options) if (!all.includes(o)) textMissing++;
    for (const p of q.ex.split('\n')) if (!all.includes(p)) textMissing++;
  });
  /* The key, per layout. Questions in order, each owning the lines from its
     stem to the next stem; the answer-key layout's keys sit in its ANSWERS
     sections. */
  const L = 'ABCDEFGH';
  d.truth.forEach((q, i) => {
    const own = ownOf(i);
    const optLines = own.filter(l => /^\(?[A-Ha-h]\s?\.\s/.test(l.text) && q.options.some(o => l.text.endsWith(o.slice(0, 1)) || l.text.includes(o.slice(0, 10))));
    const has = t => own.some(l => l.text === t);
    switch (d.layout) {
      case 'heading': case 'inline': case 'two-column': case 'option-row': case 'row-wrap': case 'option-row3': case 'landscape': if (!has(`Answer: ${L[q.ci]}`)) keyMissing++; break;
      case 'large': if (!has(`Answer: ${L[q.ci].toLowerCase()}`)) keyMissing++; break;
      case 'spaced': if (!has(`(${L[q.ci].toLowerCase()})`)) keyMissing++; break;
      case 'ink': {
        const blue = optLines.filter(l => l.ink !== 'rgb~0,0,0');
        if (blue.length !== 1 || !blue[0].text.startsWith(`${L[q.ci]}. `)) keyMissing++;
        break;
      }
      case 'bold': {
        const bold = optLines.filter(l => l.bf >= 0.6);
        if (bold.length !== 1 || !bold[0].text.startsWith(`${L[q.ci]}. `)) keyMissing++;
        break;
      }
      case 'answer-key': case 'book-key': case 'key-grid': case 'grid-columns': case 'key-table': case 'table-ruled': case 'table-pages': case 'table-bare': case 'table-merged': break;
      case 'unanswered':
        if (own.some(l => /^Answer\b/.test(l.text) || /^\(?[a-h]\)?$/i.test(l.text) || l.ink !== 'rgb~0,0,0' || l.bf >= 0.6)) keyExtra++;
        break;
    }
  });
  if (d.layout === 'answer-key' || d.layout === 'book-key') {
    /* Each ANSWERS section lists its questions in order: lower-case letters
       per chapter in answer-key, upper-case for the book in book-key. */
    const keyL = i => (d.layout === 'answer-key' ? L[i].toLowerCase() : L[i]);
    let k = 0;
    for (let i = 0; i < lines.length && k < d.truth.length; i++) {
      const q = d.truth[k];
      if (lines[i].text.startsWith(`${q.n}. ${keyL(q.ci)}. `)) k++;
    }
    if (k !== d.truth.length) keyMissing += d.truth.length - k;
  }
  if (d.layout === 'key-grid') {
    /* Every "n. x" entry after the key heading, in reading order, is the
       truth's numbers and keys in order. */
    const at = lines.findIndex(l => l.text === 'Answer key');
    const got = lines.slice(at + 1).flatMap(l => [...l.text.matchAll(/(\d+)\. ([a-h])(?=\s|$)/g)].map(m => `${m[1]}${m[2]}`));
    const want = d.truth.map(q => `${q.n}${L[q.ci].toLowerCase()}`);
    if (at < 0 || got.join() !== want.join()) keyMissing += d.truth.length;
  }
  if (d.layout === 'grid-columns') {
    /* The same entries as the truth, read in any order. */
    const at = lines.findIndex(l => l.text === 'Answer key');
    const got = lines.slice(at + 1).flatMap(l => [...l.text.matchAll(/(\d+)\. ([a-h])(?=\s|$)/g)].map(m => [+m[1], m[2]]));
    const want = d.truth.map(q => `${q.n}${L[q.ci].toLowerCase()}`).join();
    if (at < 0 || got.sort((a, b) => a[0] - b[0]).map(([n, c]) => `${n}${c}`).join() !== want) keyMissing += d.truth.length;
  }
  if (d.layout === 'key-table') {
    /* A row per question, in order: number, letter, topic. */
    const at = lines.findIndex(l => /^Question\s{3,}Answer\s{3,}Topic$/.test(l.text));
    const got = lines.slice(at + 1).map(l => /^(\d+)\s{3,}([A-H])\s{3,}\S/.exec(l.text)).filter(Boolean).map(m => `${m[1]}${m[2]}`);
    const want = d.truth.map(q => `${q.n}${L[q.ci]}`);
    if (at < 0 || got.join() !== want.join()) keyMissing += d.truth.length;
  }
  if (d.layout === 'table-bare' || d.layout === 'table-merged') {
    /* Every row in order; a merged table's first row of a chapter opens with
       its Chapter cell. */
    const row = /^(?:Chapter \d+\s{3,})?(\d+)\s{3,}([A-H])\s{3,}\S/;
    const at = lines.findIndex(l => l.text === 'Answer key');
    const got = lines.slice(at + 1).map(l => row.exec(l.text)).filter(Boolean).map(m => `${m[1]}${m[2]}`);
    const want = d.truth.map(q => `${q.n}${L[q.ci]}`);
    if (at < 0 || got.join() !== want.join()) keyMissing += d.truth.length;
  }
  if (d.layout === 'table-ruled' || d.layout === 'table-pages') {
    /* Every row, over every page, in order: number, letter, topic; columns
       two spaces apart when ruled, three otherwise. */
    const g = d.layout === 'table-ruled' ? 2 : 3;
    const row = new RegExp(`^(\\d+)\\s{${g},}([A-H])\\s{${g},}\\S`);
    const at = lines.findIndex(l => l.text === 'Answer key');
    const got = lines.slice(at + 1).map(l => row.exec(l.text)).filter(Boolean).map(m => `${m[1]}${m[2]}`);
    const want = d.truth.map(q => `${q.n}${L[q.ci]}`);
    if (at < 0 || got.join() !== want.join()) keyMissing += d.truth.length;
  }
}
ok('every stem, option and explanation paragraph is printed', textMissing === 0, `${textMissing} missing`);
ok('every key is printed in its layout\'s way', keyMissing === 0, `${keyMissing} missing`);
ok('an unanswered question prints no key of any kind', keyExtra === 0, `${keyExtra} do`);

head('the corpus can be written and read back');
ok('JSON round trip keeps every record', JSON.stringify(JSON.parse(JSON.stringify(corpus))) === JSON.stringify(corpus));

/* ── 2. the scorer ─────────────────────────────────────────────────────── */
/* The truth handed back as an engine's answer: the perfect extraction. */
const perfect = doc => doc.truth.map(q => ({ n: q.n, stem: q.stem, options: q.options.slice(), ci: q.ci, ex: q.ex, figures: q.figures.slice() }));
const base = S.scoreCorpus(corpus, perfect);
const T = base.total;
head('the truth, handed back, scores perfectly');
ok('no wrong keys', T.wrongKeys === 0);
ok('every answerable question correct', T.correct === T.answerable && T.answerCoverage === 1);
ok('every unanswered question abstained', T.abstained === T.unanswerable && T.unanswerable > 0);
ok('stems, options, numbers, explanations and figures all exact',
  T.stemExact === T.truth && T.optionsExact === T.truth && T.numberExact === T.truth && T.exOk === T.truth && T.figureAccuracy === 1);
ok('no error recorded', base.errors.length === 0, `${base.errors.length}`);

/* One defect in one question of one document: `mutate(got, doc)` changes the
   perfect extraction of the document `docId`. */
function withDefect(docId, mutate) {
  return S.scoreCorpus(corpus, doc => { const got = perfect(doc); return doc.id === docId ? (mutate(got, doc) || got) : got; }).total;
}
const delta = (t, k) => t[k] - T[k];
head('each defect moves its own count');
let t;
t = withDefect('heading-1', g => { g[3].ci = (g[3].ci + 1) % g[3].options.length; });
ok('a key moved to another option is wrong, and a wrong key', delta(t, 'wrong') === 1 && t.wrongKeys === 1 && delta(t, 'correct') === -1);
t = withDefect('heading-1', g => { g[3].ci = -1; });
ok('a key dropped is ungraded, not a wrong key', delta(t, 'ungraded') === 1 && t.wrongKeys === 0 && delta(t, 'correct') === -1);
t = withDefect('unanswered-1', g => { g[0].ci = 0; });
ok('a key given to an unanswered question is invented, and a wrong key', delta(t, 'invented') === 1 && t.wrongKeys === 1 && delta(t, 'abstained') === -1);
t = withDefect('inline-1', g => { g.splice(5, 1); });
ok('a question dropped is missed', delta(t, 'missed') === 1 && delta(t, 'found') === -1 && t.wrongKeys === 0);
t = withDefect('inline-1', g => { g.push({ n: 99, stem: 'Zzqx qqzv vzzq something no truth has at all', options: ['Aa', 'Bb'], ci: 1, ex: '', figures: [] }); });
ok('a question invented and keyed is spurious, and a wrong key', delta(t, 'spurious') === 1 && delta(t, 'spuriousGraded') === 1 && t.wrongKeys === 1);
t = withDefect('inline-1', g => { g.push({ n: 99, stem: 'Zzqx qqzv vzzq something no truth has at all', options: ['Aa', 'Bb'], ci: -1, ex: '', figures: [] }); });
ok('a spurious question left ungraded costs precision, not a wrong key', delta(t, 'spurious') === 1 && t.wrongKeys === 0);
t = withDefect('bold-1', g => { g[2].options[1] += ' extra'; });
ok('an option changed loses that question\'s options', delta(t, 'optionsExact') === -1);
t = withDefect('bold-1', g => { g[2].options.pop(); });
ok('an option dropped loses that question\'s options', delta(t, 'optionsExact') === -1);
t = withDefect('bold-1', g => { g[2].stem = '  ' + g[2].stem.replace(/ /g, '   ') + '\n'; });
ok('whitespace alone does not change a stem', delta(t, 'stemExact') === 0);
t = withDefect('bold-1', g => { g[2].stem = g[2].stem.replace(/\?$/, '.'); });
ok('one character changes a stem', delta(t, 'stemExact') === -1 && delta(t, 'found') === 0);
t = withDefect('inline-2', (g, d) => { g[4].ex += '\n' + d.truth[5].stem; });
ok('another question\'s stem inside an explanation is contamination', delta(t, 'exContaminated') === 1 && delta(t, 'exOk') === -1);
t = withDefect('inline-2', (g, d) => { const o = d.truth[4].options.find(x => x.length >= 12); g[4].ex += '\n' + (o || 'x'); });
ok('an option of its own inside an explanation is contamination', delta(t, 'exContaminated') === 1);
t = withDefect('inline-2', g => { g[4].ex = g[4].ex.slice(0, Math.floor(g[4].ex.length / 2)); });
ok('an explanation cut in half is short', delta(t, 'exOk') === -1 && delta(t, 'exContaminated') === 0);
/* A question with figures followed by one without, so only one question
   loses its exact set. */
const hasNext = (d, q, i) => q.figures.length && d.truth[i + 1] && !d.truth[i + 1].figures.length;
const figDoc = corpus.docs.find(d => d.layout !== 'scanned' && d.truth.some((q, i) => hasNext(d, q, i)));
const fi = figDoc.truth.findIndex((q, i) => hasNext(figDoc, q, i));
t = withDefect(figDoc.id, g => { g[fi + 1].figures.push(...g[fi].figures); g[fi].figures = []; });
ok('a figure given to the next question is misplaced and stray', delta(t, 'figureQuestionsExact') === -1 && delta(t, 'figuresStray') === figDoc.truth[fi].figures.length);
t = withDefect('heading-2', g => { g[7].n = 700; });
ok('a wrong number still matches by stem, and costs the number', delta(t, 'numberExact') === -1 && delta(t, 'found') === 0);
t = withDefect('answer-key-1', g => g.slice().reverse());
ok('order does not matter, even where numbers repeat', t.found === T.found && t.correct === T.correct);
const crash = S.scoreCorpus(corpus, doc => { if (doc.id === 'ink-1') throw new Error('boom'); return perfect(doc); });
ok('an engine that throws is recorded, and that document\'s questions are missed', crash.crashed.length === 1 && crash.total.missed - T.missed === corpus.questions);
const none = S.scoreCorpus(corpus, ENGINES.none).total;
ok('the empty engine finds nothing, keys nothing, and its precision is no number', none.found === 0 && none.wrongKeys === 0 && none.questionPrecision === null && none.answerCoverage === 0);

head('the report');
const txt = S.formatScore(base);
ok('the table has a row per layout and a total', G.LAYOUTS.every(l => txt.includes('\n' + l.padEnd(12))) && /\nALL /.test(txt));
ok('the wrong-key line leads with the count', /wrong keys handed out: 0 /.test(txt));
const bad = S.formatScore(S.scoreCorpus(corpus, doc => {
  const got = perfect(doc); if (doc.id === 'heading-1') got[3].ci = (got[3].ci + 1) % got[3].options.length; return got;
}));
ok('a wrong key shows in the table', /wrong keys handed out: 1 \(wrong 1,/.test(bad));

/* ── 3. the engine on master ───────────────────────────────────────────── */
head('the engine runs over the corpus');
const eng = S.scoreCorpus(corpus, ENGINES['older-acc']);
ok('older-acc throws on no document', eng.crashed.length === 0, eng.crashed.map(c => c.doc).join(','));
ok('loadEngine finds an engine by name', typeof loadEngine('older-acc') === 'function');
ok('loadEngine refuses a module that exports no extract(), naming why', (() => {
  try { loadEngine(path.join(__dirname, '..', 'tools', 'corpus', 'engines.js')); return false; } catch (e) { return /exports no extract/.test(e.message); }
})());
const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'corpus', 'run.js'), '--engine', 'none'], { encoding: 'utf8' });
ok('run.js scores an engine by name and exits 0', run.status === 0 && /\nALL /.test(run.stdout), `status ${run.status}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
