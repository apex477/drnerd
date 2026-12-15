'use strict';
/*
 * Extraction engines, adapted to the one shape tools/corpus/score.js reads:
 * extract(doc) → [{ n, stem, options: [text], ci, ex, figures: [image id] }].
 *
 * doc is a corpus document: { pages, images } in the line-record form
 * tools/older-acc.js takes (see tools/corpus/generate.js).
 *
 * To score another engine, add it here by name, or pass a module path to
 * tools/corpus/run.js --engine: a module that exports extract(doc) in this
 * shape. The corpus and the scorer never change for a new engine; that is the
 * point of keeping them apart from it.
 */
const path = require('path');

const ENGINES = {
  /* The importer's rules as they are on master: parseDocument over the pages,
     then attachImages for the figures. */
  'older-acc': doc => {
    const A = require('../older-acc.js');
    const { questions } = A.parseDocument(doc.pages);
    A.attachImages(questions, doc.images.map(im => ({ ...im })));
    return questions.map(q => ({
      n: q.n,
      stem: q.stem,
      options: q.options.map(o => o.t),
      ci: q.ci,
      ex: q.ex.join('\n'),
      figures: (q.images || []).map(im => im.id),
    }));
  },
  /* Nothing: every question missed. The floor any engine must beat. */
  'none': () => [],
};

function loadEngine(name) {
  if (ENGINES[name]) return ENGINES[name];
  const mod = require(path.resolve(name));
  const fn = typeof mod === 'function' ? mod : mod && mod.extract;
  if (typeof fn !== 'function') throw new Error(`${name}: exports no extract(doc)`);
  return fn;
}

module.exports = { ENGINES, loadEngine };
