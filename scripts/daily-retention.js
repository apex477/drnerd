#!/usr/bin/env node
'use strict';
/*
 * How long the Worker's daily counter keeps a row: an experiment, with the interval left to the owner (roadmap T07).
 *
 *   node scripts/daily-retention.js --keep-days <whole days>     # a dry simulation on invented rows; no database is touched
 *
 * apex_daily (src/worker/apex.js) holds one row per identity and rewrites it when its UTC day passes. Nothing removes
 * a row, so an identity that stops calling is kept for good. A sweep would remove the rows dated before the first day
 * it keeps. That day is cutoff(today, keepDays): today when one day is kept, and keepDays - 1 days earlier in general.
 * A row for today, or dated ahead by another isolate's clock, is never before the cutoff, so a sweep cannot reset an
 * allowance that is still running; a removed identity starts again at one, exactly as its next day would have.
 *
 * NO RETENTION IS CHOSEN HERE. keepDays is required, a positive whole number, and anything else is refused rather
 * than replaced; nothing in the Worker calls this, and no D1 database or migration is touched. The sweep reports how
 * many rows it removed and whether it finished, never an identity or an error's text.
 */

/* The first UTC day a sweep keeps. today: an integer UTC day (Math.floor(Date.now() / 86400000)). */
function cutoff(today, keepDays) {
  if (!Number.isInteger(today) || today < 0) throw new Error('today must be a whole UTC day');
  if (!Number.isInteger(keepDays) || keepDays < 1) throw new Error('keepDays must be a whole number of days, one or more: no retention is assumed');
  return today - keepDays + 1;
}

/* One sweep, on a D1-shaped binding, with the Worker's own statement. → { ok, removed }. A failure removes nothing
   that SQL did not commit, and the next sweep is the retry: the statement is idempotent. */
async function sweep(db, today, keepDays, statements) {
  const first = cutoff(today, keepDays);
  const sql = (statements || await workerStatements()).sweep;
  try {
    const r = await db.prepare(sql).bind(first).run();
    const changes = r && r.meta && Number.isInteger(r.meta.changes) ? r.meta.changes : 0;
    return { ok: true, removed: changes };
  } catch (_) {
    return { ok: false, removed: 0 };
  }
}

async function workerStatements() {
  const path = require('path');
  return (await import('file://' + path.resolve(__dirname, '..', 'src', 'worker', 'apex.js'))).dailyStatements();
}

module.exports = { cutoff, sweep };

if (require.main === module) {
  (async () => {
    const argv = process.argv.slice(2), i = argv.indexOf('--keep-days');
    const asked = i < 0 ? NaN : Number(argv[i + 1]);
    try { cutoff(0, asked); } catch (e) {
      console.error('usage: node scripts/daily-retention.js --keep-days <whole days, one or more>\n' + e.message);
      process.exit(2);
    }
    /* Invented rows on local SQLite in memory: how many a sweep would remove for this retention, by age. */
    const { DatabaseSync } = require('node:sqlite');
    const S = await workerStatements();
    const sql = new DatabaseSync(':memory:');
    sql.exec(S.table);
    const today = Math.floor(Date.now() / 86400000);
    const ages = [-1, 0, 1, 2, 6, 7, 29, 30, 365];
    for (const a of ages) sql.prepare('INSERT INTO apex_daily (who, day, n) VALUES (?, ?, 1)').run('invented-' + a, today - a);
    const db = { prepare: q => { const st = sql.prepare(q); return { bind: (...b) => ({ run: async () => ({ meta: { changes: Number(st.run(...b).changes) } }) }) }; } };
    const r = await sweep(db, today, asked, S);
    const left = sql.prepare('SELECT day FROM apex_daily').all().map(x => today - x.day).sort((x, y) => x - y);
    console.log('Keeping ' + asked + ' UTC day(s): the first day kept is ' + (asked - 1) + ' day(s) ago.');
    console.log('Invented rows aged ' + ages.join(', ') + ' days (-1 is a clock ahead): removed ' + r.removed + ', kept ages ' + left.join(', ') + '.');
    console.log('Nothing in the Worker runs this; no retention is set.');
  })();
}
