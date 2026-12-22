#!/usr/bin/env node
/**
 * The daily counter keeps seven UTC days, the owner's choice (December 2026, roadmap T07).
 *
 *   node tests/verify-dailyretention-pure.js
 *
 * apex_daily (src/worker/apex.js) keeps one row per identity: an email, or "ip:" and an address. The row is rewritten
 * when its day passes, and an identity that stops calling is removed once its row is older than the days kept. The
 * Worker sweeps once a UTC day per binding, after a request is counted. scripts/daily-retention.js runs the same
 * statement for any retention it is given, and has no default of its own.
 *
 * WHAT IT RUNS. The Worker's own statements (dailyStatements() in src/worker/apex.js, the ones handleApex runs), on
 * local SQLite in memory, for several retentions, the Worker's among them. And handleApex itself,
 * counting against the same database, so a sweep is shown never to reset an allowance it should not.
 *
 * WHAT IT HOLDS THE SWEEP TO, for every retention tried:
 *   · the cutoff: a row on the last kept day stays, the day before it goes;
 *   · today's row and a row dated ahead (another isolate's clock) are never removed, and still cap;
 *   · increments before and after a sweep count as they would with none; a repeated sweep removes nothing more;
 *   · at UTC midnight the day turns once, and the sweep removes the old day only when it is past the retention;
 *   · a sweep that fails removes nothing, says so, and a retry finishes it; counting is not affected either way;
 *   · it reports a count, never an identity; and it refuses to run without a retention, rather than assume one.
 */
'use strict';
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = x => JSON.stringify(x);
const DAY = 86400000;
const RETENTIONS = [1, 2, 7, 30];

/* A D1-shaped binding over node:sqlite: prepare().run(), .bind().first(), .bind().run(). fail makes the next
   statement matching it throw, once or always. */
function d1() {
  const sql = new DatabaseSync(':memory:');
  const faults = [];
  const db = {
    sql, faults,
    prepare(q) {
      const trip = () => { const f = faults.find(x => x.re.test(q)); if (f) { if (f.once) faults.splice(faults.indexOf(f), 1); throw new Error('D1_ERROR: injected'); } };
      const stmt = sql.prepare(q);
      return {
        run: async () => { trip(); return { meta: { changes: Number(stmt.run().changes) } }; },
        bind: (...a) => ({
          first: async () => { trip(); return stmt.get(...a) || null; },
          run: async () => { trip(); return { meta: { changes: Number(stmt.run(...a).changes) } }; },
        }),
      };
    },
  };
  return db;
}
const rows = db => db.sql.prepare('SELECT who, day, n FROM apex_daily ORDER BY who').all().map(r => ({ ...r }));

(async () => {
  const apex = await import('file://' + path.resolve(__dirname, '..', 'src', 'worker', 'apex.js'));
  let R = null;
  try { R = require('../scripts/daily-retention.js'); } catch (_) {}
  const S = typeof apex.dailyStatements === 'function' ? apex.dailyStatements() : null;

  head('the experiment uses the Worker\'s own statements');
  ok('apex.js hands out the table, the count and the sweep it holds', !!S && /CREATE TABLE IF NOT EXISTS apex_daily/.test(S.table) && /INSERT INTO apex_daily/.test(S.count) && /^DELETE FROM apex_daily WHERE day < \?1$/.test(S.sweep || ''), J(S && Object.keys(S)));
  if (!S || !R) { ok('scripts/daily-retention.js exists and exports a sweep', !!R && typeof R.sweep === 'function'); console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); }
  const src = require('fs').readFileSync(path.resolve(__dirname, '..', 'src', 'worker', 'apex.js'), 'utf8');
  ok('handleApex runs those same statements, not copies', src.includes('db.prepare(DAILY_TABLE)') && src.includes('db.prepare(DAILY_COUNT)'));
  ok('and the Worker keeps seven days, by the sweep it hands out', S.keepDays === 7 && RETENTIONS.includes(S.keepDays) && src.includes('db.prepare(DAILY_SWEEP)'), String(S.keepDays));

  const fresh = async () => { const db = d1(); await db.prepare(S.table).run(); return db; };
  const count = (db, who, day, limit) => db.prepare(S.count).bind(who, day, limit).first();

  head('it refuses to run without a retention it is given');
  for (const bad of [undefined, null, 0, -1, 1.5, '7', NaN, Infinity]) {
    let threw = false;
    try { R.cutoff(20000, bad); } catch (_) { threw = true; }
    ok('a retention of ' + String(bad) + ' is refused, not defaulted', threw);
  }
  ok('there is no default anywhere in the module', !/DEFAULT|default\s*[:=]|keepDays\s*=(?!=)|\|\|\s*\d|\?\?\s*\d/.test(blankComments(require('fs').readFileSync(path.resolve(__dirname, '..', 'scripts', 'daily-retention.js'), 'utf8'))));

  for (const keep of RETENTIONS) {
    head('kept for ' + keep + ' UTC day' + (keep === 1 ? '' : 's'));
    const today = 20450;
    const cut = R.cutoff(today, keep);
    ok('the cutoff is the first kept day: today when one day is kept', cut === today - keep + 1, String(cut - today));
    {
      const db = await fresh();
      for (const [who, day, n] of [['edge-kept', cut, 3], ['edge-gone', cut - 1, 3], ['today', today, 2], ['ahead', today + 1, 50], ['old', today - 400, 9]])
        db.sql.prepare('INSERT INTO apex_daily (who, day, n) VALUES (?, ?, ?)').run(who, day, n);
      const r = await R.sweep(db, today, keep);
      const left = rows(db).map(x => x.who);
      ok('a row on the last kept day stays, and the day before it goes', left.includes('edge-kept') && !left.includes('edge-gone'), J(left));
      ok('today\'s row and a row dated ahead are never removed', left.includes('today') && left.includes('ahead'));
      ok('it says how many it removed, and nothing else', r.ok === true && r.removed === (keep === 1 ? 2 : 2) && J(Object.keys(r).sort()) === J(['ok', 'removed']), J(r));
      const again = await R.sweep(db, today, keep);
      ok('a repeated sweep removes nothing more', again.ok && again.removed === 0 && rows(db).length === left.length);
      ok('a counter at its limit today still refuses after the sweep', await count(db, 'today', today, 2) === null);
      ok('a counter dated ahead still refuses: a skewed clock cannot open it', await count(db, 'ahead', today, 50) === null && rows(db).find(x => x.who === 'ahead').n === 50);
      ok('a swept identity starts again at one, as a new day would have', (await count(db, 'edge-gone', today, 5)).n === 1);
    }
    {
      /* Increments and a sweep, in every order of three: the sweep is never seen in today's counts. */
      const orders = [['a', 'a', 's'], ['a', 's', 'a'], ['s', 'a', 'a']];
      const seen = [];
      for (const order of orders) {
        const db = await fresh();
        db.sql.prepare('INSERT INTO apex_daily (who, day, n) VALUES (?, ?, ?)').run('stale', today - keep - 3, 4);
        await Promise.all(order.map(step => step === 's' ? R.sweep(db, today, keep) : count(db, 'live', today, 10)));
        seen.push(rows(db).find(x => x.who === 'live').n + ':' + rows(db).some(x => x.who === 'stale'));
      }
      ok('two increments and a sweep, in any order, count two and remove the stale row', seen.every(s => s === '2:false'), J(seen));
    }
  }

  head('at UTC midnight');
  {
    const db = await fresh();
    const before = Date.UTC(2026, 11, 31, 23, 59, 59, 999), after = before + 1;
    const dBefore = Math.floor(before / DAY), dAfter = Math.floor(after / DAY);
    ok('the integer UTC day turns once, at midnight', dAfter === dBefore + 1);
    await count(db, 'who', dBefore, 3); await count(db, 'who', dBefore, 3); await count(db, 'who', dBefore, 3);
    ok('at the limit before midnight', await count(db, 'who', dBefore, 3) === null);
    const kept = await R.sweep(db, dAfter, 2);
    ok('a sweep just after midnight keeping two days leaves yesterday\'s row', kept.removed === 0 && rows(db).length === 1);
    const gone = await R.sweep(db, dAfter, 1);
    ok('keeping one day, it removes it: yesterday is past', gone.removed === 1 && rows(db).length === 0);
    ok('and the new day begins at one, as it would have without the sweep', (await count(db, 'who', dAfter, 3)).n === 1);
  }

  head('a sweep that fails');
  {
    const db = await fresh();
    db.sql.prepare('INSERT INTO apex_daily (who, day, n) VALUES (?, ?, ?)').run('stale', 100, 4);
    db.sql.prepare('INSERT INTO apex_daily (who, day, n) VALUES (?, ?, ?)').run('live', 20450, 4);
    db.faults.push({ re: /^DELETE FROM apex_daily/, once: true });
    const r = await R.sweep(db, 20450, 7);
    ok('removes nothing and says it failed, without an identity or the error text', r.ok === false && r.removed === 0 && rows(db).length === 2 && J(Object.keys(r).sort()) === J(['ok', 'removed']), J(r));
    ok('the counter is untouched by it, and still refuses at its limit', await count(db, 'live', 20450, 4) === null);
    const retry = await R.sweep(db, 20450, 7);
    ok('a retry finishes it', retry.ok && retry.removed === 1 && rows(db).map(x => x.who).join() === 'live');
  }

  head('the Worker counting against a swept table');
  {
    const db = await fresh();
    const calls = [];
    const fetchImpl = async () => { calls.push(1); return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }); };
    /* Local development's explicit escape hatch (no Access in front), so the caller is counted by address. */
    const env = { GEMINI_API_KEY: 'test-key-not-real', APEX_ALLOW_UNAUTHENTICATED: 'yes', APEX_DAILY_LIMIT: '2', APEX_DB: db, APEX_RPM: '1000' };
    const ask = () => apex.handleApex(new Request('https://systole.test/api/apex/gemini/generate?model=gemini-3-flash-preview', {
      method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.7' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: 'invented' }] }, generationConfig: { maxOutputTokens: 200 },
        contents: [{ role: 'user', parts: [{ text: 'invented' }] }] }) }), env, fetchImpl);
    const a = await ask(), b = await ask();
    const today = Math.floor(Date.now() / DAY);
    for (const keep of RETENTIONS) await R.sweep(db, today, keep);
    const c = await ask();
    ok('two allowed, a sweep at every retention, and the third is still refused', a.status === 200 && b.status === 200 && c.status === 429 && calls.length === 2, [a.status, b.status, c.status].join(','));
    db.faults.push({ re: /^INSERT INTO apex_daily/, once: false });
    const down = await ask();
    ok('a counter that fails refuses, and never opens: 503, no provider call', down.status === 503 && calls.length === 2, String(down.status));
  }

  head('the Worker\'s own sweep');
  {
    const db = await fresh(), asked = [];
    const prepare = db.prepare; db.prepare = q => { if (/^DELETE FROM apex_daily/.test(q)) asked.push(q); return prepare(q); };
    const env = { GEMINI_API_KEY: 'test-key-not-real', APEX_ALLOW_UNAUTHENTICATED: 'yes', APEX_DAILY_LIMIT: '3', APEX_DB: db, APEX_RPM: '0' };
    const ask = ip => apex.handleApex(new Request('https://systole.test/api/apex/gemini/generate?model=gemini-3-flash-preview', {
      method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: 'invented' }] }, generationConfig: { maxOutputTokens: 200 },
        contents: [{ role: 'user', parts: [{ text: 'invented' }] }] }) }), env, async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    const put = (who, day, n) => db.sql.prepare('INSERT INTO apex_daily (who, day, n) VALUES (?, ?, ?)').run(who, day, n);
    const has = who => rows(db).some(r => r.who === who);
    const now = Date.now, noon = 20450 * DAY + DAY / 2;
    let at = noon; Date.now = () => at;
    try {
      put('sixth', 20444, 2); put('seventh', 20443, 2); put('ahead', 20451, 3);
      db.faults.push({ re: /^DELETE FROM apex_daily/, once: true });
      const first = await ask('192.0.2.1');
      ok('a sweep that fails does not refuse the request it follows, and removes nothing', first.status === 200 && has('seventh') && asked.length === 1, first.status + ', asked ' + asked.length);
      const second = await ask('192.0.2.1');
      ok('the next request tries again: today and the six days before it stay, the seventh day back goes, and a row dated ahead stays',
         second.status === 200 && has('sixth') && !has('seventh') && has('ahead') && asked.length === 2, J(rows(db).map(r => r.who)));
      const third = await ask('192.0.2.1'), fourth = await ask('192.0.2.1');
      ok('the allowance is counted through both, and still refuses at its limit', third.status === 200 && fourth.status === 429, [third.status, fourth.status].join());
      ok('once swept, not again that day', asked.length === 2, String(asked.length));
      at = noon + DAY;
      const next = await ask('192.0.2.2');
      ok('and once more the next UTC day, which the row then past its seven days leaves by', next.status === 200 && asked.length === 3 && !has('sixth') && has('ip:192.0.2.1'), J(rows(db).map(r => r.who)));
    } finally { Date.now = now; }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('  FAIL  the suite threw: ' + String(e && e.message || e).split('\n')[0]); process.exit(1); });
