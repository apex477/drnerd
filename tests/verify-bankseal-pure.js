#!/usr/bin/env node
'use strict';
/*
 * Which bank the study records were made with (roadmap T13), in bare Node.
 *
 *   node tests/verify-bankseal-pure.js
 *
 * src/core/bankseal.js decides; src/core/parkstore.js keeps what is set aside;
 * src/app/bankhold.js runs a switch of banks, journaled; src/app/stats.js
 * refuses a backup made with another bank. tests/verify-bankseal.js drives the
 * same in the public app in a browser; this file reaches the paths a browser
 * run cannot choose: a verdict at its threshold, a set-aside write refused, a
 * switch stopped between any two of its steps and then finished.
 *
 * Every question here is invented.
 */
const fs = require('fs');
const path = require('path');
const { makeIDB } = require('./_fakeidb.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');

/* The page's modules share one global, as the shell's script does. */
const G = {};
for (const f of ['src/core/bankseal.js', 'src/core/parkstore.js', 'src/app/bankhold.js'])
  new Function(fs.readFileSync(path.join(ROOT, f), 'utf8')).call(G);
const { BankSeal, ParkStore, BankHold } = G;
const Stats = require('../src/app/stats.js').StatsScreen;

const bank = (tag, n, edits) => Array.from({ length: n }, (_, i) => ({
  id: 'q' + (i + 1), ch: 'C', s: ((edits || []).includes(i + 1) ? 'Corrected ' : '') + `Invented ${tag} stem ${i + 1}`,
  o: [`${tag} a`, { l: 'B', t: `${tag} b` }], ci: 1,
}));
const memStorage = () => {
  const m = new Map();
  return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

(async () => {
  head('the seal and its verdict');
  {
    const A = bank('alpha', 80), info = { id: 'questions', name: 'questions' };
    const seal = BankSeal.of(info, A, 'sealed', 5);
    ok('the sample is at most SAMPLE questions of the bank', Object.keys(seal.s).length === BankSeal.SAMPLE && seal.n === 80);
    ok('and the same whatever order the bank is in', JSON.stringify(BankSeal.of(info, A.slice().reverse(), 'sealed', 5)) === JSON.stringify(seal));
    ok('a seal holds digests, no question text', !JSON.stringify(seal).includes('Invented'));
    ok('no seal: legacy', BankSeal.verdict(null, info, A).kind === 'legacy');
    ok('the same bank: match', BankSeal.verdict(seal, info, A).kind === 'match' && BankSeal.verdict(seal, info, A).reason === 'same');
    ok('another bank id: mismatch', BankSeal.verdict(seal, { id: 'other', name: 'x' }, A).kind === 'mismatch');
    const B = bank('bravo', 80);
    const vb = BankSeal.verdict(seal, info, B);
    ok('same id and ids, other questions: mismatch', vb.kind === 'mismatch' && vb.reason === 'content' && vb.agree === 0, JSON.stringify(vb));
    ok('none of the sample left: mismatch', BankSeal.verdict(seal, info, bank('alpha', 80).map(q => Object.assign({}, q, { id: 'z' + q.id }))).reason === 'disjoint');
    /* At the threshold: half the sample still agreeing is the same bank, one fewer is not. */
    const ids = Object.keys(seal.s).map(id => +id.slice(1));
    const half = ids.slice(0, ids.length / 2), more = ids.slice(0, ids.length / 2 + 1);
    ok('half the sample corrected: still a match', BankSeal.verdict(seal, info, bank('alpha', 80, half)).kind === 'match');
    ok('more than half corrected: a mismatch', BankSeal.verdict(seal, info, bank('alpha', 80, more)).kind === 'mismatch');
    ok('whitespace reflowed is the same question', BankSeal.digest({ s: 'a  b\n c', o: ['x'] }) === BankSeal.digest({ s: ' a b c ', o: ['x'] }));
    ok('a seal that is not one: mismatch, unreadable', BankSeal.verdict({ unreadable: true }, info, A).reason === 'unreadable');
    const st = memStorage(); st.setItem(BankSeal.SEAL_KEY, '{not json');
    ok('and a stored seal that is not JSON reads as unreadable, not as absent', BankSeal.verdict(BankSeal.read(st), info, A).reason === 'unreadable');
  }

  head('the launch check');
  {
    const info = { id: 'questions', name: 'questions' }, A = bank('alpha', 10), B = bank('bravo', 10);
    const env = (storage, qs) => ({ storage: () => storage, bank: () => info, questions: () => qs, now: () => 7 });
    const fresh = memStorage();
    const c0 = BankHold.check(env(fresh, A));
    ok('a device with nothing: sealed, verified', c0.kind === 'legacy' && JSON.parse(fresh.getItem(BankSeal.SEAL_KEY)).origin === 'sealed');
    const old = memStorage(); old.setItem('accsap12.v2', '{"srs":{"q1":{}}}');
    BankHold.check(env(old, A));
    ok('records with no seal: kept, sealed as legacy', JSON.parse(old.getItem(BankSeal.SEAL_KEY)).origin === 'legacy');
    BankHold.check(env(old, A));
    ok('and a later match keeps them legacy, never verified', JSON.parse(old.getItem(BankSeal.SEAL_KEY)).origin === 'legacy');
    const c1 = BankHold.check(env(old, B));
    ok('another bank: held', BankHold.held(c1) && c1.kind === 'mismatch' && c1.seal.origin === 'legacy');
    old.setItem(BankHold.JOURNAL_KEY, JSON.stringify({ v: 1, to: BankSeal.of(info, B), bring: null, prefs: {} }));
    ok('a switch left unfinished: held, to finish it', BankHold.check(env(old, B)).kind === 'resume');
    /* localStorage that throws on access, as with storage refused: the launch goes on, unheld. */
    const refused = { storage: () => { throw new Error('SecurityError'); }, bank: () => info, questions: () => A, now: () => 7 };
    let c5; try { c5 = BankHold.check(refused); } catch (_) { c5 = 'threw'; }
    ok('storage refused: the check neither throws nor holds', c5 !== 'threw' && !BankHold.held(c5), String(c5 && c5.kind || c5));
  }

  head('the set-aside store');
  {
    const web = makeIDB();
    const o = { idb: web.indexedDB, now: 1000 };
    const snap = { v: 1, seal: { id: 'questions', name: 'questions', n: 2 }, stats: { srs: { q1: {} } }, ink: { 'q1:0': [1] }, notes: {}, log: [], chat: {}, local: {} };
    const k1 = await ParkStore.park(snap, { counts: { srs: 1 } }, o);
    const k2 = await ParkStore.park(Object.assign({}, snap, { ink: {} }), { counts: { srs: 1 } }, o);
    const l = await ParkStore.list(o);
    ok('two set asides at one moment are two, neither written over', k1 !== k2 && l.length === 2 && (await ParkStore.get(k1, o)).ink['q1:0'][0] === 1, `${k1} ${k2}`);
    await ParkStore.drop(k1, o);
    ok('drop removes one, and its index entry', (await ParkStore.list(o)).map(e => e.key).join() === k2 && (await ParkStore.get(k1, o)) === undefined);
    const refusing = makeIDB({ onRequest: r => r.kind === 'put' ? new Error('QuotaExceededError') : null });
    let threw = false;
    try { await ParkStore.park(snap, {}, { idb: refusing.indexedDB }); } catch (_) { threw = true; }
    ok('a refused write throws, and nothing is listed', threw && (await ParkStore.list({ idb: refusing.indexedDB })).length === 0);
  }

  head('a switch, stopped between any two steps, then finished');
  {
    const info = { id: 'questions', name: 'questions' }, A = bank('alpha', 10), B = bank('bravo', 10);
    /* The live records, as the page holds them, and the restore that replaces them. */
    function device(qs) {
      const storage = memStorage(), web = makeIDB(), fail = {};
      let live = { stats: { srs: { q1: { reps: 1 } }, theme: 'dark', flagged: ['q1'] }, ink: { 'q1:0': ['A'] }, notes: { q1: ['A'] }, log: [{ id: 'q1' }], chat: { q1: ['A'] } };
      storage.setItem('accsap12.v2', JSON.stringify(live.stats));
      storage.setItem('accsap12.dailyq', '{"id":"q1"}');
      const P = Object.assign({}, ParkStore, {
        drop: (k, o) => { if (fail.drop) { fail.drop = false; return Promise.reject(new Error('tab closed')); } return ParkStore.drop(k, o); } });
      const env = {
        storage: () => storage, bank: () => info, questions: () => qs, now: () => 9, park: () => P, parkOpts: () => ({ idb: web.indexedDB }),
        storeReady: async () => true, snapshot: () => JSON.parse(JSON.stringify(live)),
        restore: async d => { if (fail.restore) { fail.restore = false; return false; } live = { stats: d.stats, ink: d.ink, notes: d.notes, log: d.log, chat: d.chat }; return true; },
      };
      return { storage, web, env, fail, live: () => live, setQs: q => { qs = q; } };
    }
    const dev = device(B);
    BankSeal.write(dev.storage, BankSeal.of(info, A));
    const c = BankHold.check(dev.env);
    ok('bank B on bank A\'s records is a mismatch', c.kind === 'mismatch');

    dev.fail.restore = true;
    let stopped = false;
    try { await BankHold.switchTo(c, null, dev.env); } catch (_) { stopped = true; }
    ok('a restore that storage did not confirm stops the switch', stopped);
    ok('and leaves the records where they were, set aside as well', dev.live().ink['q1:0'][0] === 'A' && (await ParkStore.list({ idb: dev.web.indexedDB })).length === 1);
    ok('with the seal still bank A\'s', BankSeal.verdict(BankSeal.read(dev.storage), info, A).kind === 'match');
    const c2 = BankHold.check(dev.env);
    ok('the next launch finishes it', c2.kind === 'resume');
    await BankHold.finish(c2.journal, dev.env);
    ok('bank B then has no records of bank A', !Object.keys(dev.live().stats.srs || {}).length && !Object.keys(dev.live().ink).length && !dev.live().log.length && !dev.live().stats.flagged.length);
    ok('the fellow\'s own settings came across', dev.live().stats.theme === 'dark');
    ok('the question of the day went with bank A\'s records', dev.storage.getItem('accsap12.dailyq') === null);
    ok('the seal is bank B\'s, verified, and the journal gone', BankSeal.verdict(BankSeal.read(dev.storage), info, B).kind === 'match' &&
      BankSeal.read(dev.storage).origin === 'sealed' && dev.storage.getItem(BankHold.JOURNAL_KEY) === null);
    ok('bank A\'s records were set aside once', (await ParkStore.list({ idb: dev.web.indexedDB })).length === 1);

    /* Bank B makes a record, then bank A opens again and its records come back. */
    dev.live().srs = undefined;
    dev.live().stats.srs = { q5: { reps: 2 } };
    dev.live().ink['q5:0'] = ['B'];
    dev.setQs(A);
    const c3 = BankHold.check(dev.env);
    const found = await BankHold.forThisBank(dev.env);
    ok('bank A again: mismatch, with bank A\'s records offered', c3.kind === 'mismatch' && found.length === 1);
    dev.fail.drop = true;
    stopped = false;
    try { await BankHold.switchTo(c3, found[0], dev.env); } catch (_) { stopped = true; }
    ok('stopped after the records and seal, before the drop', stopped && dev.live().ink['q1:0'][0] === 'A' &&
      BankSeal.verdict(BankSeal.read(dev.storage), info, A).kind === 'match');
    const c4 = BankHold.check(dev.env);
    ok('the next launch finishes that too', c4.kind === 'resume');
    await BankHold.finish(c4.journal, dev.env);
    const left = await ParkStore.list({ idb: dev.web.indexedDB });
    ok('each record in exactly one place: bank A\'s live, bank B\'s set aside', left.length === 1 && left[0].counts.ink === 1 &&
      Object.keys(dev.live().ink).join() === 'q1:0' && Object.keys(dev.live().stats.srs).join() === 'q1' && dev.storage.getItem('accsap12.dailyq') === '{"id":"q1"}', JSON.stringify(left.map(e => e.counts)));
    ok('a journal whose snapshot is gone ends, changing nothing', await BankHold.finish({ v: 1, to: BankSeal.of(info, A), bring: 'p404', prefs: {} }, dev.env) === true &&
      Object.keys(dev.live().ink).join() === 'q1:0');
    /* A set-aside record the restore would refuse: refused before any journal, so no launch is left finishing what cannot finish. */
    const dev2 = device(A);
    BankSeal.write(dev2.storage, BankSeal.of(info, B));
    const bad = await ParkStore.park({ v: 1, seal: BankSeal.of(info, A), stats: { srs: 'not a map' }, ink: {}, notes: {}, log: [], chat: {}, local: {} }, {}, { idb: dev2.web.indexedDB });
    dev2.env.accept = d => { if (d.stats.srs != null && typeof d.stats.srs !== 'object') throw new Error('Invalid statistics.'); };
    stopped = false;
    try { await BankHold.switchTo(BankHold.check(dev2.env), { key: bad }, dev2.env); } catch (_) { stopped = true; }
    ok('a set-aside record the restore would refuse stops the switch before its journal', stopped && dev2.storage.getItem(BankHold.JOURNAL_KEY) === null &&
      dev2.live().ink['q1:0'][0] === 'A' && BankHold.check(dev2.env).kind === 'mismatch');
    ok('same bank, said by the fellow: kept, and the seal says adopted', BankHold.keep(c3, dev.env) && BankSeal.read(dev.storage).origin === 'adopted');
  }

  head('a backup made with another bank');
  {
    const info = { id: 'questions', name: 'questions' }, A = bank('alpha', 10), B = bank('bravo', 10);
    const sealA = BankSeal.of(info, A);
    ok('the preview says a backup of unknown bank is unchecked', /does not say which question bank/.test(Stats.restorePreview({ stats: {} }, { kind: 'legacy' })));
    ok('and says nothing of it for a checked one', !/question bank/.test(Stats.restorePreview({ stats: {} }, { kind: 'match' })));
    /* importBackup, its file picker and reader stood in for. */
    async function importing(d) {
      const said = [], calls = { ready: 0, confirm: 0 };
      let input;
      const doc = { createElement: () => (input = { click() {} }), defaultView: { confirm: () => { calls.confirm++; return false; } } };
      const env = {
        backup: () => ({}), toast: m => said.push(m), crypto: () => ({ isEncrypted: () => false }), validate: () => null,
        storeReady: async () => { calls.ready++; return true; }, render() {},
        bankOrigin: x => x.bank == null ? { kind: 'legacy' } : BankSeal.verdict(x.bank, info, B),
        reader: () => { const r = { readAsText() { r.result = JSON.stringify(d); r.onload(); } }; return r; },
      };
      Stats.importBackup(null, doc, env);
      input.files = [{}];
      input.onchange();
      await new Promise(r => setTimeout(r, 20));
      return { said, calls };
    }
    const other = await importing({ v: 5, stats: {}, bank: sealA });
    ok('bank A\'s backup onto bank B is refused before storage is asked', other.calls.ready === 0 && other.calls.confirm === 0 && /made with questions, not the bank open now/.test(other.said.join()), other.said.join());
    const unknown = await importing({ v: 5, stats: {} });
    ok('a backup with no bank goes on to the dialog', unknown.calls.confirm === 1);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('  FAIL  the suite threw: ' + (e && e.stack || e)); process.exit(1); });
