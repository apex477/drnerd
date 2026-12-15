#!/usr/bin/env node
'use strict';
/*
 * Score an extraction engine on the synthetic corpus.
 *
 *   node tools/corpus/run.js [--engine older-acc|<module.js>] [--seed 1]
 *                            [--per-layout 2] [--questions 24]
 *                            [--json report.json] [--errors] [--write-corpus corpus.json]
 *
 * Prints a table per layout — counts and rates, the wrong-key count first —
 * and errors by trap. --errors lists every error as doc, number, kind and the
 * traps the question carried. --json writes the whole report; --write-corpus
 * the corpus itself, for an engine that runs outside Node.
 *
 * Exit status: 0 when the run completed, whatever it measured — this is a
 * report, and a threshold belongs in a suite with a reason beside it. 2 when
 * the engine threw on a document.
 */
const fs = require('fs');
const { generateCorpus } = require('./generate.js');
const { scoreCorpus, formatScore } = require('./score.js');
const { loadEngine } = require('./engines.js');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const engineName = opt('--engine', 'older-acc');
const corpus = generateCorpus({
  seed: +opt('--seed', 1),
  perLayout: +opt('--per-layout', 2),
  questions: +opt('--questions', 24),
});
if (opt('--write-corpus')) fs.writeFileSync(opt('--write-corpus'), JSON.stringify(corpus));
const report = scoreCorpus(corpus, loadEngine(engineName));
console.log(formatScore(report, { title: `${engineName} on corpus seed ${corpus.seed}, ${corpus.docs.length} documents` }));
if (args.includes('--errors')) for (const e of report.errors) console.log(`  ${e.doc}  #${e.n}  ${e.kind}  [${e.traps.join(',')}]`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(report, null, 2));
process.exit(report.crashed.length ? 2 : 0);
