'use strict';
/*
 * Score an extraction against the synthetic corpus's truth.
 *
 *   const { scoreCorpus } = require('./tools/corpus/score.js');
 *   const report = scoreCorpus(corpus, doc => engine(doc));
 *
 * WHAT AN ENGINE RETURNS, per document: a list of questions
 *   { n, stem, options: [text], ci, ex: text, figures: [image id] }
 * ci -1 (or absent) means the engine left the question ungraded. That is a
 * legitimate answer, and for a question the document never answers it is the
 * only right one. tools/corpus/engines.js adapts tools/older-acc.js to it.
 *
 * THE NUMBER THAT MATTERS FIRST is `wrongKeys`: questions an engine hands out
 * graded with a key that is not the document's. Three ways to get one:
 *   wrong     the document answers it, the engine keyed another option
 *   invented  the document answers it nowhere, the engine keyed one anyway
 *   spurious  the engine made a "question" the document does not have, and
 *             keyed it
 * Ungraded and missed questions cost coverage, never correctness, and are
 * reported apart from it.
 *
 * MATCHING. A returned question is paired with the truth question whose stem
 * shares the most words with it (Jaccard over words of three letters or
 * more), at 0.5 or above, greedily from the best pair down, one to one. The
 * number is not used to pair: a document that restarts its numbering per
 * chapter has many questions numbered 1, and an engine that misreads a
 * number should be charged for that field, not lose the whole question.
 *
 * PER MATCHED QUESTION:
 *   stem      exact, after collapsing whitespace
 *   options   the same count and each exact, in order
 *   number    the same n
 *   answer    correct / wrong / ungraded (answerable), abstained / invented
 *             (unanswered)
 *   ex        recall of the truth explanation's words in the engine's, at
 *             0.95 or above, and no contamination: another question's stem,
 *             or one of this question's own options, inside it
 *   figures   the same set of image ids
 */

const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const words = s => clean(s).toLowerCase().match(/[a-z]{3,}/g) || [];
const wordSet = s => new Set(words(s));
function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}
function recall(truthSet, gotSet) {
  if (!truthSet.size) return 1;
  let hit = 0;
  for (const w of truthSet) if (gotSet.has(w)) hit++;
  return hit / truthSet.size;
}

const MATCH_MIN = 0.5;
const EX_RECALL_MIN = 0.95;

/* Normalise one engine question; anything missing reads as empty. */
function normalise(q) {
  const ci = Number.isInteger(q && q.ci) ? q.ci : -1;
  return {
    n: q && q.n != null ? q.n : null,
    stem: clean(q && q.stem),
    options: Array.isArray(q && q.options) ? q.options.map(o => clean(typeof o === 'string' ? o : o && o.t)) : [],
    ci,
    ex: Array.isArray(q && q.ex) ? q.ex.map(clean).join('\n') : clean(q && q.ex),
    figures: Array.isArray(q && q.figures) ? q.figures.slice() : [],
  };
}

function matchDoc(truth, got) {
  const ts = truth.map(t => wordSet(t.stem)), gs = got.map(g => wordSet(g.stem));
  const pairs = [];
  for (let i = 0; i < truth.length; i++) for (let j = 0; j < got.length; j++) {
    const s = jaccard(ts[i], gs[j]);
    if (s >= MATCH_MIN) pairs.push([s, i, j]);
  }
  pairs.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
  const tOf = new Map(), gOf = new Map();
  for (const [, i, j] of pairs) if (!tOf.has(i) && !gOf.has(j)) { tOf.set(i, j); gOf.set(j, i); }
  return { tOf, gOf };
}

const zero = () => ({
  truth: 0, answerable: 0, unanswerable: 0, found: 0, missed: 0, spurious: 0,
  stemExact: 0, optionsExact: 0, numberExact: 0,
  correct: 0, wrong: 0, ungraded: 0, abstained: 0, invented: 0, spuriousGraded: 0, missedAnswerable: 0,
  exOk: 0, exContaminated: 0,
  figuresTruth: 0, figuresRight: 0, figureQuestions: 0, figureQuestionsExact: 0, figuresStray: 0,
});
function add(into, from) { for (const k of Object.keys(from)) into[k] += from[k]; }

function scoreDoc(doc, rawGot) {
  const truth = doc.truth;
  const got = (rawGot || []).map(normalise);
  const { tOf, gOf } = matchDoc(truth, got);
  const t = zero();
  const errors = [];
  const err = (i, kind) => errors.push({ doc: doc.id, layout: doc.layout, n: truth[i].n, kind, traps: truth[i].traps });
  const stemKeys = truth.map(q => clean(q.stem).toLowerCase().slice(0, 60));
  const figOwner = new Map();
  truth.forEach((q, i) => q.figures.forEach(f => figOwner.set(f, i)));

  truth.forEach((q, i) => {
    t.truth++;
    const answerable = q.ci >= 0;
    answerable ? t.answerable++ : t.unanswerable++;
    t.figuresTruth += q.figures.length;
    if (q.figures.length) t.figureQuestions++;
    if (!tOf.has(i)) {
      t.missed++;
      if (answerable) t.missedAnswerable++;
      err(i, 'missed');
      return;
    }
    const g = got[tOf.get(i)];
    t.found++;
    if (g.stem === clean(q.stem)) t.stemExact++; else err(i, 'stem');
    const optsOk = g.options.length === q.options.length && g.options.every((o, k) => o === clean(q.options[k]));
    if (optsOk) t.optionsExact++; else err(i, 'options');
    if (g.n === q.n) t.numberExact++; else err(i, 'number');

    if (answerable) {
      if (g.ci === q.ci) t.correct++;
      else if (g.ci < 0) { t.ungraded++; err(i, 'ungraded'); }
      else { t.wrong++; err(i, 'wrong'); }
    } else if (g.ci < 0) t.abstained++;
    else { t.invented++; err(i, 'invented'); }

    const exLow = g.ex.toLowerCase();
    const contaminated = stemKeys.some((k, j) => j !== i && k.length >= 20 && exLow.includes(k)) ||
      q.options.some(o => clean(o).length >= 12 && exLow.includes(clean(o).toLowerCase()));
    if (contaminated) { t.exContaminated++; err(i, 'ex-contaminated'); }
    if (recall(wordSet(q.ex), wordSet(g.ex)) >= EX_RECALL_MIN && !contaminated) t.exOk++;
    else if (!contaminated) err(i, 'ex-short');

    const want = new Set(q.figures), have = new Set(g.figures);
    for (const f of have) if (want.has(f)) t.figuresRight++;
    if (q.figures.length && want.size === have.size && [...want].every(f => have.has(f))) t.figureQuestionsExact++;
    else if (q.figures.length) err(i, 'figures');
    for (const f of have) if (!want.has(f)) { t.figuresStray++; if (!q.figures.length) err(i, 'figure-stray'); }
  });
  got.forEach((g, j) => {
    if (gOf.has(j)) return;
    t.spurious++;
    if (g.ci >= 0) t.spuriousGraded++;
    errors.push({ doc: doc.id, layout: doc.layout, n: g.n, kind: g.ci >= 0 ? 'spurious-graded' : 'spurious', traps: [] });
  });
  return { tally: t, errors };
}

/* Derived rates, each with its denominator named, and null where that is 0
   so a layout that has none of something does not read as 100%. A rate never
   shares a name with a count: the report spreads both into one object. */
function rates(t) {
  const r = (a, b) => (b ? +(a / b).toFixed(4) : null);
  const graded = t.correct + t.wrong + t.invented + t.spuriousGraded;
  return {
    wrongKeys: t.wrong + t.invented + t.spuriousGraded,
    wrongKeyRate: r(t.wrong + t.invented + t.spuriousGraded, graded),       // of every key handed out
    answerCoverage: r(t.correct, t.answerable),                             // of questions the document answers
    abstainRate: r(t.abstained, t.unanswerable),                            // of questions it does not
    questionRecall: r(t.found, t.truth),
    questionPrecision: r(t.found, t.found + t.spurious),
    stemExactRate: r(t.stemExact, t.found),
    optionsExactRate: r(t.optionsExact, t.found),
    exOkRate: r(t.exOk, t.found),
    figureAccuracy: r(t.figureQuestionsExact, t.figureQuestions),
  };
}

/* The whole corpus: totals, per layout, and per trap (how many of the
   questions carrying that trap came out with each kind of error). */
function scoreCorpus(corpus, extract) {
  const total = zero(), byLayout = {}, byTrap = {}, trapSeen = {};
  const errors = [], crashed = [];
  for (const doc of corpus.docs) {
    let got;
    try { got = extract(doc); } catch (e) { crashed.push({ doc: doc.id, error: String(e && e.message || e) }); got = []; }
    const { tally, errors: es } = scoreDoc(doc, got);
    add(total, tally);
    add(byLayout[doc.layout] = byLayout[doc.layout] || zero(), tally);
    for (const q of doc.truth) for (const tr of q.traps) trapSeen[tr] = (trapSeen[tr] || 0) + 1;
    for (const e of es) {
      errors.push(e);
      for (const tr of e.traps) {
        const b = byTrap[tr] = byTrap[tr] || {};
        b[e.kind] = (b[e.kind] || 0) + 1;
      }
    }
  }
  const layouts = {};
  for (const [k, v] of Object.entries(byLayout)) layouts[k] = { ...v, ...rates(v) };
  const traps = {};
  for (const [k, n] of Object.entries(trapSeen)) traps[k] = { questions: n, errors: byTrap[k] || {} };
  return { total: { ...total, ...rates(total) }, layouts, traps, errors, crashed };
}

/* A table for a terminal: counts and rates, never text. */
function formatScore(report, { title = 'extraction score' } = {}) {
  const pct = x => (x == null ? '   —  ' : (x * 100).toFixed(1).padStart(5) + '%');
  const cols = ['truth', 'found', 'spurious', 'correct', 'wrong', 'invented', 'ungraded', 'abstained'];
  const head = 'layout'.padEnd(12) + cols.map(c => c.padStart(10)).join('') + '  wrongKeys  coverage  stem    options  ex      figures';
  const row = (name, s) => name.padEnd(12) + cols.map(c => String(s[c]).padStart(10)).join('') +
    String(s.wrongKeys).padStart(11) + '  ' + pct(s.answerCoverage) + '  ' + pct(s.stemExactRate) + '  ' + pct(s.optionsExactRate) +
    '  ' + pct(s.exOkRate) + '  ' + pct(s.figureAccuracy);
  const out = [`── ${title} ──`, head];
  for (const k of Object.keys(report.layouts)) out.push(row(k, report.layouts[k]));
  out.push(row('ALL', report.total));
  out.push('');
  out.push(`wrong keys handed out: ${report.total.wrongKeys} (wrong ${report.total.wrong}, invented ${report.total.invented}, ` +
    `spurious graded ${report.total.spuriousGraded}); wrong-key rate ${pct(report.total.wrongKeyRate).trim()} of keys handed out`);
  out.push('errors by trap (questions carrying it: error kinds):');
  for (const [k, v] of Object.entries(report.traps)) {
    const kinds = Object.entries(v.errors).sort((a, b) => b[1] - a[1]).map(([e, n]) => `${e}×${n}`).join('  ') || 'none';
    out.push(`  ${k.padEnd(14)} ${String(v.questions).padStart(5)}  ${kinds}`);
  }
  if (report.crashed.length) out.push(`engine threw on ${report.crashed.length} document(s): ${report.crashed.map(c => c.doc).join(', ')}`);
  return out.join('\n');
}

module.exports = { scoreCorpus, scoreDoc, formatScore, rates, normalise, matchDoc, MATCH_MIN, EX_RECALL_MIN };
