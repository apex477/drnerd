#!/usr/bin/env node
/*
 * One row of the review log — src/core/reviewlog.js.
 *
 *   node tests/verify-reviewlog-pure.js
 *
 * Pure Node, over an invented question and cards, loaded beside the real FSRS as the page loads it. Each expected row
 * is written out here from the rule it checks.
 *
 * What is measured, rather than assumed:
 *   - a row holds the time, the question and its chapter, the grade, ok as 1 or 0, and the mode as given;
 *   - ms and cf are the caller's when it gives them, even null, and otherwise the page's: the answer's time, and the
 *     confidence marked on screen, null where none is;
 *   - pick is the option chosen, a whole number from 0, and null for anything else (null is not option A);
 *   - d and s are the card's difficulty and stability to two places, null where the card has none or there is no card;
 *     ivl and reps are 0 with no card;
 *   - el counts calendar days from the card's last review to today, across a day the clocks change, and is null for a
 *     card never seen;
 *   - append adds the row and drops the oldest past the cap, in place;
 *   - log(), saveSoon() and flush(), moved from the page in E1 part 7e: the row written from the answer on screen and kept
 *     within the cap, a row that cannot be written throwing nothing, one save a moment after the last row, a flush that
 *     writes only what waits; the page's three names one line each over LOG_ENV, read from the page and run, and no row
 *     or save state of the page's own.
 *
 * Run it in a zone whose clocks change (CI's logic job runs it again under TZ=America/New_York): one card below was last
 * seen before 8 March 2026, when New York's clocks went forward.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['fsrs', 'reviewlog']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const L = ctx.ReviewLog;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };
process.on('exit', () => { if (passed + failed === 0) { console.log('no checks ran'); process.exitCode = 1; } });

const Q = { id: 'VAL_7', ch: 'Valves' };
const NOW = 1772000000000, TODAY = '2026-03-10';
const CARD = { difficulty: 5.4321, stability: 12.3456, ivl: 9, reps: 4, last: '2026-03-07' };
const at = over => Object.assign({ card: CARD, now: NOW, today: TODAY, ms: 4200, cf: 2 }, over || {});
const row = (extra, over, grade = 3, okv = true, mode = 'practice') => safely(() => L.row(Q, grade, okv, mode, extra, at(over)));

head('what a row holds');
{
  const r = row();
  ok('every field, in its order', J(Object.keys(r)) === J(['t', 'q', 'ch', 'g', 'ok', 'm', 'ms', 'cf', 'why', 'pick', 'd', 's', 'ivl', 'reps', 'el']), J(Object.keys(r)));
  ok('the time, the question and its chapter, the grade, the mode as given', r.t === NOW && r.q === 'VAL_7' && r.ch === 'Valves' && r.g === 3 && r.m === 'practice', J(r));
  ok('ok is 1 or 0, whatever it was given as', r.ok === 1 && row(undefined, undefined, 1, false).ok === 0 && row(undefined, undefined, 1, '').ok === 0 && row(undefined, undefined, 1, 'yes').ok === 1);
  ok('why starts null: a miss reason is added to the row later', r.why === null);
}

head('the answer\'s time and its confidence');
{
  ok('with no word from the caller, the page\'s: the answer\'s time and the confidence on screen', row().ms === 4200 && row().cf === 2);
  ok('the caller\'s when it gives them, even a null', row({ ms: 900, cf: 0 }).ms === 900 && row({ ms: 900, cf: 0 }).cf === 0 && row({ ms: null }).ms === null && row({ cf: null }).cf === null);
  ok('no confidence marked is null, not 0', row(undefined, { cf: undefined }).cf === null && row(undefined, { cf: null }).cf === null && row(undefined, { cf: 0 }).cf === 0);
}

head('the option chosen');
{
  ok('a whole number from 0 is the option', row({ pick: 0 }).pick === 0 && row({ pick: 3 }).pick === 3);
  ok('anything else is null, which is not option A', [undefined, null, -1, 1.5, '2', NaN].every(p => row({ pick: p }).pick === null) && row().pick === null,
     J([undefined, null, -1, 1.5, '2', NaN].map(p => row({ pick: p }).pick)));
}

head('the card');
{
  const r = row();
  ok('difficulty and stability to two places, and the interval and reviews as they are', r.d === 5.43 && r.s === 12.35 && r.ivl === 9 && r.reps === 4, J([r.d, r.s, r.ivl, r.reps]));
  const old = row(undefined, { card: { ivl: 3, reps: 2, last: '2026-03-09' } });
  ok('a card from before FSRS has no difficulty or stability: null, not 0', old.d === null && old.s === null && old.ivl === 3 && old.reps === 2, J([old.d, old.s]));
  const none = row(undefined, { card: undefined });
  ok('no card: d, s and el null, ivl and reps 0', none.d === null && none.s === null && none.el === null && none.ivl === 0 && none.reps === 0, J(none));
}

head('days since the card was last seen, on the calendar');
{
  /* Last seen the 7th, today the 10th: three days, though in New York only 71 hours pass, the clocks having gone forward on the 8th. */
  ok('from its last review to today, by the calendar, across the day the clocks change', row().el === 3, String(row().el));
  ok('seen today is 0, yesterday 1', row(undefined, { card: Object.assign({}, CARD, { last: TODAY }) }).el === 0 && row(undefined, { card: Object.assign({}, CARD, { last: '2026-03-09' }) }).el === 1);
  ok('a card never seen has none', row(undefined, { card: Object.assign({}, CARD, { last: undefined }) }).el === null);
}

head('appending, under a cap');
{
  const log = [{ n: 1 }, { n: 2 }, { n: 3 }];
  const back = safely(() => L.append(log, { n: 4 }, 3));
  ok('the row added and the oldest dropped past the cap, in the same array', back === log && J(log) === J([{ n: 2 }, { n: 3 }, { n: 4 }]), J(log));
  const roomy = [{ n: 1 }];
  L.append(roomy, { n: 2 }, 5);
  ok('under the cap, nothing is dropped', J(roomy) === J([{ n: 1 }, { n: 2 }]));
}

head('writing a row for an answer, and saving the log (moved from the page, E1 part 7e)');
{
  /* Timers held by hand; the clock as the row's own tests hold it. */
  const c = {}; vm.createContext(c);
  c.timers = []; c.setTimeout = (f, ms) => { c.timers.push({ f, ms, live: true }); return c.timers.length; }; c.clearTimeout = id => { if (c.timers[id - 1]) c.timers[id - 1].live = false; };
  for (const m of ['fsrs', 'reviewlog']) vm.runInContext(read('src/core/' + m + '.js'), c);
  const R = c.ReviewLog;
  const live = () => c.timers.filter(x => x.live);
  const run = x => { x.live = false; x.f(); };
  const saves = [], LOG = [], calls = [];
  const S = { answers: [{ cf: 2 }], qIdx: 0, srs: { q1: { reps: 1, last: '2026-11-10', difficulty: 5, stability: 3, due: '2026-11-15' } } };
  const env = { saveJSON: (k, v) => saves.push(k + ' ' + v.length), key: () => 'LK', log: () => LOG, cap: () => 2, S: () => S, today: () => '2026-11-16', answerMs: () => 4321,
    saveSoon: () => { calls.push('saveSoon'); R.saveSoon(env); } };
  R.log({ id: 'q1', ch: 'Rhythm' }, null, true, 'practice', undefined, env);
  const row = LOG[0] || {};
  ok('log() writes the row: the card, today, the answer\'s time and the confidence marked on screen, then asks for a save', LOG.length === 1 && row.q === 'q1' && row.ms === 4321 && row.cf === 2 && row.el === 6 && J(calls) === J(['saveSoon']),
     J({ q: row.q, ms: row.ms, cf: row.cf, el: row.el, calls }));
  R.log({ id: 'q2' }, null, false, 'practice', undefined, env); R.log({ id: 'q3' }, null, false, 'practice', undefined, env);
  ok('it keeps the log within the cap, dropping the oldest, in the same list', LOG.length === 2 && LOG[0].q === 'q2' && LOG[1].q === 'q3', J(LOG.map(x => x.q)));
  const bad = { ...env, S: () => { throw new Error('no state'); } };
  let thrown = null; try { R.log({ id: 'q4' }, null, true, 'practice', undefined, bad); } catch (err) { thrown = err.message; }
  ok('a row that cannot be written throws nothing at the answer', thrown === null, String(thrown));
  ok('the saves asked for are one timer, of a second and a half, and nothing written yet', live().length === 1 && live()[0].ms === 1500 && saves.length === 0, J(live().map(x => x.ms)));
  run(live()[0]);
  ok('when it runs the log is written once, under its key', J(saves) === J(['LK 2']) && live().length === 0, J(saves));
  saves.length = 0; R.flush(env);
  ok('a flush with nothing new writes nothing', saves.length === 0, J(saves));
  R.saveSoon(env); R.flush(env);
  ok('a flush with a save waiting clears the timer and writes at once', J(saves) === J(['LK 2']) && live().length === 0, J(saves) + ' ' + live().length);
  saves.length = 0; c.timers.length = 0; R.saveSoon(env); R.saveSoon(env);
  ok('a save asked while one waits sets no second timer, and the one writes once', c.timers.length === 1 && (run(c.timers[0]), J(saves) === J(['LK 2'])), c.timers.length + ' ' + J(saves));

  /* Before the store has hydrated a row waiting on the timer is in no store, and the page then takes the log up from the
     store (app/systole.html, Store.ready()). So it is written at once, as the ink is. */
  let hydrated = false;
  const envS = Object.assign({}, env, { store: () => ({ isHydrated: () => hydrated }) });
  saves.length = 0; c.timers.length = 0; R.saveSoon(envS);
  ok('before the store has hydrated, a save is written at once and sets no timer', J(saves) === J(['LK 2']) && c.timers.length === 0, J(saves) + ' timers ' + c.timers.length);
  hydrated = true; saves.length = 0; R.saveSoon(envS);
  ok('once it has, the save waits on the timer as before', saves.length === 0 && live().length === 1, J(saves) + ' timers ' + live().length);

  const page = blankComments(read('app/systole.html'));
  const LINES = ['function saveLogSoon(){ ReviewLog.saveSoon(LOG_ENV); }', 'function flushLog(){ ReviewLog.flush(LOG_ENV); }',
    'function logReview(q,grade,ok,mode,extra){ ReviewLog.log(q,grade,ok,mode,extra,LOG_ENV); }'];
  ok('the page keeps saveLogSoon(), flushLog() and logReview() as one line each, declared once', LINES.every(l => page.split(l).length === 2) && ['saveLogSoon', 'flushLog', 'logReview'].every(n => page.split('function ' + n + '(').length === 2), LINES.map(l => page.split(l).length - 1).join(' '));
  const OWN = /\bLOG\.push\(|\bLOG\[[^\]]*\]\.\w+\s*=|ReviewLog\.row\(|ReviewLog\.append\(|\blogDirty\b|\blogTimer\b/;
  ok('and writes no row itself, nor keeps whether a save waits', !OWN.test(page), (page.match(OWN) || [''])[0]);
  const envText = (page.match(/const LOG_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  const pc = { calls: [] }; vm.createContext(pc);
  const ran = (() => { try { vm.runInContext("var LOG_KEY='LK', LOG=['l'], LOG_CAP=20000, S={s:1};\nfunction saveJSON(k,v){ calls.push('saveJSON '+k); return 'W'; }\nfunction todayISO(){ return 'T'; }\nfunction answerMs(){ return 7; }\nfunction saveLogSoon(){ calls.push('saveLogSoon'); }\n" + envText.replace(/^const /, 'var '), pc);
    const E = pc.LOG_ENV; return J([E.saveJSON('k', 1), E.key(), E.log(), E.cap(), E.S(), E.today(), E.answerMs(), E.saveSoon(), pc.calls]); } catch (err) { return 'THREW ' + err.message; } })();
  ok('LOG_ENV, read from the page and run, reaches the page\'s saveJSON, LOG_KEY, LOG, LOG_CAP, S, todayISO, answerMs and saveLogSoon', ran === J(['W', 'LK', ['l'], 20000, { s: 1 }, 'T', 7, null, ['saveJSON k', 'saveLogSoon']]), ran);
  const MOD = read('src/core/reviewlog.js');
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...envText.matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]).sort();
  ok('every part the module asks of env, LOG_ENV gives, and nothing more', asked.length > 0 && J(asked) === J(given), J(asked) + ' / ' + J(given));
  const slot = page.indexOf('@@SLOT[src:src/core/reviewlog.js]@@');
  ok('the module is written into the page once', slot >= 0 && page.indexOf('@@SLOT[src:src/core/reviewlog.js]@@', slot + 1) < 0, slot < 0 ? 'no slot' : 'slot at ' + slot);
}

head('independent review log tails');
{
  /* mergeTails(stored, local, anchor, hasAnchor, cap): the anchor is the last row of the snapshot both windows grew from. */
  const common={q:'shared',t:1,why:null}, row={q:'same',t:2};
  const disk=[common,row],local=[{...common},{...row}];
  const m=L.mergeTails(disk,local,local[0],true,3);
  ok('matching question, time and answers in two tabs still count twice',
     m&&J(m.value)===J([common,row,row])&&m.upto===local[1]);
  const keptRow={...row};
  ok('a row changed before the anchor defers the write',
     L.mergeTails(disk,[{...common,ok:0},keptRow,{q:'mine'}],keptRow,true,4)===null);
  ok('a row changed on the anchor itself defers the write',
     L.mergeTails(disk,[{...common,ok:0},row],{...common,ok:0},true,3)===null);
  /* A miss reason is written after its row, so it alone is no conflict: refusing for it blocked the log for the session. */
  const reasons=(here,there)=>{ const a={q:'m',t:1,...here}, r=L.mergeTails([{q:'m',t:1,...there},{q:'b',t:3}],[a,{q:'a',t:2}],a,true,9);
    return r&&J(r.value.map(x=>[x.q,x.why===undefined?null:x.why,x.wa===undefined?null:x.wa])); };
  ok('a miss reason chosen here is kept, and both windows\' rows are put together',
     reasons({why:'misread',wa:0},{why:null})===J([['m','misread',0],['b',null,null],['a',null,null]]), reasons({why:'misread',wa:0},{why:null}));
  ok('one chosen in the other window is taken when this one has none, or only a suggestion',
     reasons({why:null},{why:'gap',wa:0})===J([['m','gap',0],['b',null,null],['a',null,null]])&&
     reasons({why:'guess',wa:1},{why:'gap',wa:0})===J([['m','gap',0],['b',null,null],['a',null,null]]));
  ok('and of two chosen, or one cleared here, this window\'s stands',
     reasons({why:'misread',wa:0},{why:'gap',wa:0})===J([['m','misread',0],['b',null,null],['a',null,null]])&&
     reasons({why:null,wa:0},{why:'gap',wa:0})===J([['m',null,0],['b',null,null],['a',null,null]]));
  const none=L.mergeTails(disk,[common],common,true,3);
  ok('a snapshot without a new local row cannot replace the longer log', none&&J(none.value)===J(disk));
  ok('with no snapshot known, nothing is put together', L.mergeTails(disk,local,common,false,3)===null);

  /* AT THE CAP. Both windows read r1..r5 with a cap of 5; each appended one row, and append() took r1 off the front of
     each. concurrentTail matched by position and refused this every time, so the second window to save blocked its log. */
  const r=[1,2,3,4,5].map(n=>({q:'r'+n,t:n}));
  const stored=[r[1],r[2],r[3],r[4],{q:'b1',t:7}];           // window B committed first
  const mine=L.append(r.map(x=>({...x})),{q:'a1',t:6},5);   // window A: r2..r5, a1
  const anchorA=mine[3];                                     // r5 as A holds it
  const atCap=L.mergeTails(stored,mine,anchorA,true,5);
  ok('at the cap, two windows\' rows are put together, and trimmed to the cap from the front',
     atCap&&J(atCap.value)===J([r[2],r[3],r[4],{q:'b1',t:7},{q:'a1',t:6}])&&atCap.upto===mine[4], J(atCap&&atCap.value));
  ok('the rows the two share are this window\'s own objects, so an edit it makes in place while the write is in flight is kept',
     atCap&&atCap.value[0]===mine[1]&&atCap.value[1]===mine[2]&&atCap.value[2]===mine[3]);
  const longer=L.mergeTails([{q:'old',t:0},...stored],[r[2],r[3],{...r[4]},{q:'a1',t:6}],r[4],true,9);
  ok('and the database\'s rows this window had trimmed away stay the database\'s, in front of them',
     longer&&J(longer.value.map(x=>x.q))===J(['old','r2','r3','r4','r5','b1','a1']), J(longer&&longer.value.map(x=>x.q)));
  const far=L.mergeTails([{q:'x',t:9}],mine,anchorA,true,5);
  ok('when the other window has trimmed the anchor away, nothing is put together', far===null);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
