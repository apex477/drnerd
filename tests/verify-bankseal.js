#!/usr/bin/env node
'use strict';
/*
 * Two unrelated question banks that share item ids, in the real public app:
 * records made with one must not be applied to the other (roadmap T13).
 *
 *   node tests/verify-bankseal.js [ignored]
 *
 * Builds the synthetic public app (scripts/build-public.js), serves it from a
 * routed origin, and imports banks through the app's own file picker. Each
 * bank is a JSON file of invented questions named questions.json, so the
 * import gives both the same bank id ('questions'): the id alone cannot tell
 * them apart, only what the questions say. Nothing licensed.
 *
 * WHAT IT HOLDS THE APP TO:
 *   · bank B, opened on a device holding bank A's records, does not show or
 *     schedule them: the app holds before the first screen and says so;
 *   · "set aside" leaves bank B with no records and keeps bank A's in the
 *     set-aside store, and the choice holds across a restart where the host
 *     serves only the app's own files, anything it lacks fails as with no
 *     network, and no other host is reached: the verdict needs no network.
 *     (A cold reopening with no network at all is the service worker's, and
 *     is checked where one is installed, verify-pwa. WebKit's offline mode
 *     stops routed responses too, so with workers blocked, as here, the page
 *     cannot open offline at all; Chromium's lets them through, so
 *     setOffline here measured nothing in either engine.)
 *   · going back to bank A offers bank A's records, and taking them back
 *     returns every record exactly once, with B's own set aside in turn;
 *   · a corrected re-import of the same bank (one stem of six changed) keeps
 *     the records with no question asked;
 *   · records from before the check (no seal at all) are kept, and marked as
 *     of unknown origin rather than verified.
 */
const fs = require('fs');
const path = require('path');
const { booted } = require('./_render.js');
const { launch } = require('./_engine.js');
const { onDeath, watch } = require('./_deathnote.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');

/* Six questions, ids q1..q6, every word invented. `tag` makes the stems of
   one bank unlike another's; `edit` changes one stem, as a correction does. */
function bank(tag, edit) {
  return [1, 2, 3, 4, 5, 6].map(n => ({
    id: 'q' + n, chapter: 'Synthetic ' + tag,
    stem: (edit === n ? 'Corrected ' : '') + `Synthetic ${tag} stem number ${n} about an invented finding ${tag.repeat(n)}`,
    options: [`${tag} option one`, `${tag} option two`, `${tag} option three`], answer: 'B',
    explanation: `Synthetic ${tag} commentary ${n}`,
  }));
}

const settle = (pg, fn, arg, ms) => pg.waitForFunction(fn, arg === undefined ? null : arg, { timeout: ms || 15000 }).then(() => true, () => false);

(async () => {
  const { buildPublic } = require('../scripts/build-public.js');
  fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
  const scratch = fs.mkdtempSync(path.join(ROOT, 'build', 'bankseal-'));
  const files = {};
  for (const [name, qs] of Object.entries({ A: bank('Alpha'), B: bank('Bravo'), A2: bank('Alpha', 3) })) {
    fs.mkdirSync(path.join(scratch, name));
    files[name] = path.join(scratch, name, 'questions.json');
    fs.writeFileSync(files[name], JSON.stringify(qs));
  }
  let section = 'build';
  const events = [], errors = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const out = path.join(scratch, 'public');
  buildPublic(out, []);
  const dist = path.join(out, 'dist');
  const browser = await launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const requests = [], stray = [], missing = [];
  let shellOnly = false;
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://host.test') { stray.push(url.href); return route.abort(); }
    requests.push(url.pathname);
    const file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      if (shellOnly) { missing.push(url.pathname); return route.abort(); }   // unreachable, as with no network
      return route.fulfill({ status: 404 });
    }
    return route.fulfill({ path: file });
  });
  let pg = watch(await ctx.newPage(), events, 'bankseal', errors);

  /* What the app holds now: the schedule, the ink, the notes, the chats and
     the review log, by question id. Read from the page's own variables. */
  const records = () => pg.evaluate(async () => (await Store.ready(), {
    srs: Object.keys(S.srs).sort(), ink: Object.keys(INK).sort(), notes: Object.keys(NOTES).sort(),
    chat: Object.keys(CHATS).sort(), log: LOG.map(r => r.id || r.q).sort(), flagged: [...S.flagged].sort(),
  }));
  /* Records made through the page's own saves, for the bank on screen. */
  const make = (id, tag) => pg.evaluate(async ([id, tag]) => {
    await Store.ready();
    S.srs[id] = { reps: 1, lapses: 0, ivl: 3, stability: 3, difficulty: 5, due: '2030-01-01', last: '2026-12-01' };
    S.flagged.add(id);
    save();
    INK[id + ':0'] = [{ t: 'pen', c: '#EF4444', w: 2, p: [[0.1, 0.1], [0.2, 0.2]] }];
    saveInkNow();
    NOTES[id] = [{ id: tag + id, x: 0.1, y: 0.1, text: 'synthetic note ' + tag, color: '#FDE047' }];
    saveJSON(NOTE_KEY, NOTES);
    CHATS[id] = [{ role: 'user', content: 'synthetic ' + tag }, { role: 'assistant', content: 'synthetic reply' }];
    saveJSON(AI_CHAT, CHATS);
    LOG.push({ id, q: id, g: 3, ok: true, d: '2026-12-01', tag });
    saveJSON(LOG_KEY, LOG);
    await Store.flush();
  }, [id, tag]);
  /* The bank changed under the records: the stored bank cleared, the page
     reopened, a new file imported through the picker. */
  async function importBank(file, fresh) {
    if (fresh) await pg.evaluate(() => BankStore.clear());
    await pg.goto('https://host.test/');
    await settle(pg, () => !!document.getElementById('bankFile'));
    await pg.setInputFiles('#bankFile', file);
    await settle(pg, () => !!(window.S || document.getElementById('bankHold')) && !document.getElementById('bankImport'));
  }
  /* A hold button ends in a reload into the app. */
  async function choose(which) {
    await Promise.all([pg.waitForEvent('load', { timeout: 20000 }).catch(() => null), pg.click('#bankHold [data-hold="' + which + '"]').catch(() => null)]);
    await booted(pg).catch(() => {});
  }
  const holding = () => pg.evaluate(() => !!document.getElementById('bankHold'));

  try {
    section = 'bank A';
    head('bank A: records made');
    await pg.goto('https://host.test/');
    await settle(pg, () => !!document.getElementById('bankFile'));
    await pg.setInputFiles('#bankFile', files.A);
    await booted(pg);
    await make('q1', 'A');
    await make('q2', 'A');
    const a = await records();
    ok('bank A holds its records before the switch', a.srs.join() === 'q1,q2' && a.ink.join() === 'q1:0,q2:0' && a.chat.join() === 'q1,q2', JSON.stringify(a));

    section = 'bank B';
    head('bank B, same ids, other questions');
    await importBank(files.B, true);
    ok('bank B opens on a hold, not on bank A\'s records', await holding());
    const shown = await pg.evaluate(() => (document.getElementById('bankHold') || {}).textContent || '');
    ok('the hold says the records are another bank\'s, of the same name', /made with another bank, also called questions \(6 questions\)/.test(shown), shown.slice(0, 200));
    const inert = await pg.evaluate(() => { const sh = document.getElementById('shell'); return !!sh && (sh.inert === true || sh.hasAttribute('inert')); });
    ok('the app under the hold takes no taps', inert);
    const saveHeld = await pg.evaluate(() => { const was = localStorage.getItem('accsap12.v2'); S.sessionTotal = (S.sessionTotal || 0) + 1; save(); return localStorage.getItem('accsap12.v2') === was; });
    ok('a save during the hold writes nothing', saveHeld);

    await choose('aside');
    const b = await records().catch(e => ({ error: String(e) }));
    ok('set aside: bank B starts with no records of bank A',
      b.srs && !b.srs.length && !b.ink.length && !b.notes.length && !b.chat.length && !b.log.length && !b.flagged.length, JSON.stringify(b));
    const parked = await pg.evaluate(() => ParkStore.list().then(l => l.map(x => ({ bank: x.bank, n: x.counts }))).catch(e => 'error ' + e));
    ok('bank A\'s records are kept in the set-aside store', Array.isArray(parked) && parked.length === 1 && parked[0].n.srs === 2 && parked[0].n.ink === 2 && parked[0].n.log === 2, JSON.stringify(parked));

    section = 'restart, shell only';
    head('restart with the host serving only the app\'s own files');
    await pg.close();
    shellOnly = true;
    stray.length = 0;
    requests.length = 0;
    pg = watch(await ctx.newPage(), events, 'bankseal-restart', errors);
    await pg.goto('https://host.test/').catch(() => {});
    await booted(pg).catch(() => {});
    ok('the restart opens bank B with no hold', !(await holding()) && await pg.evaluate(() => typeof S !== 'undefined' && !Object.keys(S.srs).length));
    ok('and reached no other host, with every file the host lacks unreachable', requests.length > 0 && stray.length === 0,
      (stray.slice(0, 5).join(' ') || 'none') + '; unreachable: ' + (missing.join(' ') || 'none'));
    const seal = await pg.evaluate(() => JSON.parse(localStorage.getItem('systole.bankseal') || 'null'));
    ok('the seal names bank B, verified', !!seal && seal.id === 'questions' && seal.origin === 'sealed', JSON.stringify(seal && { id: seal.id, origin: seal.origin }));
    shellOnly = false;
    await make('q3', 'B');

    section = 'back to A';
    head('bank A again: its records come back, once');
    await importBank(files.A, true);
    ok('bank A opens on a hold too, since the records are bank B\'s', await holding());
    const offer = await settle(pg, () => !!document.querySelector('#bankHold [data-hold="bring"]'), undefined, 8000);
    ok('the hold offers bank A\'s records back', offer);
    await choose('bring');
    const back = await records().catch(e => ({ error: String(e) }));
    ok('bank A\'s records are back, each once', back.srs && back.srs.join() === 'q1,q2' && back.ink.join() === 'q1:0,q2:0' &&
      back.notes.join() === 'q1,q2' && back.chat.join() === 'q1,q2' && back.log.join() === 'q1,q2' && back.flagged.join() === 'q1,q2', JSON.stringify(back));
    const left = await pg.evaluate(() => ParkStore.list().then(l => l.map(x => x.counts)));
    ok('bank B\'s record is set aside, bank A\'s taken out of the store', left.length === 1 && left[0].srs === 1 && left[0].ink === 1 && left[0].log === 1, JSON.stringify(left));

    section = 'correction';
    head('a corrected re-import of bank A');
    await importBank(files.A2, true);
    await booted(pg).catch(() => {});
    ok('one stem of six changed: no hold', !(await holding()));
    const kept = await records();
    ok('and the records stay', kept.srs.join() === 'q1,q2' && kept.ink.join() === 'q1:0,q2:0', JSON.stringify(kept));

    section = 'legacy';
    head('records from before the check');
    await pg.evaluate(() => localStorage.removeItem('systole.bankseal'));
    await pg.goto('https://host.test/');
    await booted(pg).catch(() => {});
    ok('no seal: no hold, the records kept', !(await holding()) && (await records()).srs.join() === 'q1,q2');
    const legacy = await pg.evaluate(() => JSON.parse(localStorage.getItem('systole.bankseal') || 'null'));
    ok('and sealed as of unknown origin, not verified', !!legacy && legacy.origin === 'legacy', JSON.stringify(legacy && legacy.origin));
  } finally {
    await browser.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
