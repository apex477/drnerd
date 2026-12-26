#!/usr/bin/env node
'use strict';
/*
 * Which bank a device's study records belong to, after roadmap T13 (#745):
 * the review findings that remained, in bare Node.
 *
 *   node tests/verify-bankidentity-pure.js
 *
 * 1. THE IDENTITY CHECK IS BOUNDED. src/core/store.js reads the database's
 *    bank profile (identify()) in a read-write transaction before any managed
 *    write. Unbounded, a transaction WebKit never finishes held open() for ever,
 *    and every note, ink stroke and chat waited in memory, lost on reload. Here
 *    tests/_fakeidb.js hangs or wedges that one transaction or request, and the
 *    module's timers run their delays in a few milliseconds, so the bound is
 *    checked without being spent. A database whose identity is not confirmed is
 *    never used: the writes go to the bank's localStorage scope, stamped.
 *
 * 2. A BACKUP IS JUDGED AGAINST THE PROFILE'S ANCHOR (src/core/bankseal.js
 *    evidence() and restorable(), used by src/app/stats.js's export and import).
 *
 * 3. A TEST'S PROVIDER INTERCEPTION IS BY ORIGIN (tests/_origin.js).
 *
 * Every bank, question and identity here is invented.
 */
const fs = require('fs');
const path = require('path');
const { makeWeb } = require('./_fakeweb.js');
const { makeIDB } = require('./_fakeidb.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v);

/* BankSeal as the page has it, on a root of our own. */
function loadSeal(local, confirm) {
  const root = { localStorage: local, confirm: confirm || (() => false), crypto: require('crypto').webcrypto, document: { body: {} } };
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'bankseal.js'), 'utf8')
    .replace("(typeof window!=='undefined'?window:this)", '(root)');
  new Function('root', src)(root);
  return root.BankSeal;
}
/* store.js reads root.BankSession, root.BankSeal and root.confirm: the page's
   globals. _fakeweb.js's loadModule gives it an empty root, so this one fills it. */
function loadStore(web, root, timers) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'store.js'), 'utf8')
    .replace("(typeof window !== 'undefined' ? window : this)", '(root)');
  new Function('root', 'localStorage', 'indexedDB', 'setTimeout', 'clearTimeout', src)(
    root, web.localStorage, web.indexedDB, timers.setTimeout, timers.clearTimeout);
  return root.Store;
}
const qs = (n, tag = '') => Array.from({ length: n }, (_, i) => ({ id: 'Q' + String(i).padStart(3, '0'), s: 'Synthetic stem ' + i + tag, o: ['a', 'b', 'c', 'd'], ci: i % 4 }));
const KEY = 'accsap12.notes';
const within = (p, ms, tag) => Promise.race([p, new Promise(res => setTimeout(() => res(tag), ms))]);
const HUNG = 'still waiting after 2 s';

/* One launch: a bank session whose profile carries `seal`, a database seeded
   with `seed`, and the store's timers shortened. */
function openBank({ seed, onTransaction, onRequest, confirm, adopted = false, seal }) {
  const idb = makeIDB({ seed, onTransaction, onRequest });
  const web = makeWeb({});
  const BankSeal = loadSeal(web.localStorage);
  const own = seal || BankSeal.make({ id: 'bank-a' }, qs(64));
  const prompts = [];
  const session = { seal: own, profile: { scope: '', seal: own, adopted }, key: k => k, storage: web.localStorage };
  const asked = [];
  const timers = {
    setTimeout: (fn, ms) => { asked.push(ms); return setTimeout(fn, Math.min(ms, 30)); },
    clearTimeout: id => clearTimeout(id),
  };
  const root = { BankSession: session, BankSeal, confirm: m => { prompts.push(m); return confirm ? confirm(m) : false; } };
  const Store = loadStore({ localStorage: web.localStorage, indexedDB: idb.indexedDB }, root, timers);
  return { Store, idb, ls: web.ls, prompts, asked, seal: own, BankSeal };
}
const identityTx = t => t.mode === 'readwrite' && t.n === 0;

(async () => {
  {
    const w=makeWeb({}), seal=loadSeal(w.localStorage,()=>true);
    const a=seal.start({id:'A'},qs(33,'a')), b=seal.start({id:'B'},qs(33,'b'));
    for(const key of ['log.base','ink.base','chat.base','notes.base','backupToken']){
      const k='accsap12.'+key;
      a.storage.setItem(k,'A'); b.storage.setItem(k,'B');
      b.storage.removeItem(k);
      ok('bank-local recovery metadata '+key,a.storage.getItem(k)==='A'&&b.storage.getItem(k)===null);
    }
  }
  head('a healthy identity check');
  {
    const L = openBank({});
    const r = await within(L.Store.ready(), 2000, HUNG);
    ok('an empty database is claimed for this bank, and used', r !== HUNG && r.available === true && show(L.idb.data.get('bankProfile')) === show(L.seal), show(r));
    L.Store.set(KEY, { n1: 'into the database' });
    const f = await within(L.Store.flush(), 2000, HUNG);
    ok('and a write lands in it, not in localStorage', f === true && !!L.idb.data.get(KEY) && L.ls.get(KEY) === undefined, `flush=${f} ls=${L.ls.get(KEY)}`);
    const seed = { bankProfile: L.seal, [KEY]: { kept: 1 } };
    const M = openBank({ seed, seal: L.seal });
    await within(M.Store.ready(), 2000, HUNG);
    ok('a database already this bank\'s is opened without a prompt', M.prompts.length === 0 && !!M.Store.get(KEY, {}).kept, show(M.Store.get(KEY, {})));
  }

  head('a foreign bank\'s database stays shut');
  {
    const L = openBank({});
    const other = L.BankSeal.make({ id: 'bank-b' }, qs(64, ' other'));
    const seed = { bankProfile: other, [KEY]: { foreign: 'bank B\'s note' } };
    const M = openBank({ seed, confirm: () => false });
    await within(M.Store.ready(), 2000, HUNG);
    ok('it is asked about, refused, and not read', M.prompts.length === 1 && M.Store.get(KEY, {}).foreign === undefined, show(M.Store.get(KEY, {})));
    M.Store.set(KEY, { mine: 1 });
    await within(M.Store.flush(), 2000, HUNG);
    ok('its profile and records are untouched, and this bank\'s write is in localStorage',
      show(M.idb.data.get('bankProfile')) === show(other) && show(M.idb.data.get(KEY)) === show({ foreign: 'bank B\'s note' }) && String(M.ls.get(KEY) || '').includes('mine'),
      `ls=${M.ls.get(KEY)}`);
  }

  for (const plan of ['hang', 'wedge']) {
    head(`the identity transaction never finishes (${plan === 'hang' ? 'until it is aborted' : 'abort() unanswered too'})`);
    {
      const L = openBank({ onTransaction: t => (identityTx(t) ? plan : undefined) });
      L.Store.set(KEY, { waiting: 'written while the identity was undecided' });
      const r = await within(L.Store.ready(), 2000, HUNG);
      ok('ready() settles instead of waiting for ever, the database not used', r !== HUNG && r.available === false, show(r));
      const f = await within(L.Store.flush(), 2000, HUNG);
      ok('the write that waited on the decision is kept in localStorage, stamped', f !== HUNG &&
        String(L.ls.get(KEY) || '').includes('undecided') && JSON.parse(L.ls.get('accsap12.store.fellback') || '[]').includes(KEY), `flush=${f} ls=${L.ls.get(KEY)}`);
      ok('the stuck transaction was asked to abort', L.idb.transactions[0] && L.idb.transactions[0].abortCalls > 0, show(L.idb.transactions.map(t => [t.mode, t.state, t.abortCalls])));
      ok('after a bound, not for ever', L.asked.some(ms => ms >= 1000 && ms <= 60000), L.asked.join(','));
    }
  }

  head('the read of the profile is never answered');
  {
    const L = openBank({ onRequest: r => (r.key === 'bankProfile' && r.kind === 'get' ? 'hang' : null) });
    L.Store.set(KEY, { waiting: 'kept' });
    const r = await within(L.Store.ready(), 2000, HUNG);
    ok('ready() settles', r !== HUNG, String(r));
    await within(L.Store.flush(), 2000, HUNG);
    ok('and the write is in localStorage', String(L.ls.get(KEY) || '').includes('kept'), String(L.ls.get(KEY)));
  }

  head('abort() throws');
  {
    const L = openBank({ onTransaction: t => (identityTx(t) ? 'throw' : undefined) });
    L.Store.set(KEY, { x: 'kept though abort threw' });
    const r = await within(L.Store.ready(), 2000, HUNG);
    ok('the check still answers', r !== HUNG, String(r));
    await within(L.Store.flush(), 2000, HUNG);
    ok('and, the database not used, the write is in localStorage', String(L.ls.get(KEY) || '').includes('abort threw'), String(L.ls.get(KEY)));
  }

  head('a late answer after the bound changes nothing');
  {
    /* The transaction is held past the bound and then let go: its read of an
       unknown profile arrives after the decision. It must not prompt, adopt or
       write a profile then. */
    let release; const held = new Promise(res => { release = res; });
    const L0 = openBank({});
    const other = L0.BankSeal.make({ id: 'bank-b' }, qs(64, ' other'));
    const L = openBank({ seed: { bankProfile: other, [KEY]: { foreign: 1 } }, confirm: () => true, onTransaction: t => (identityTx(t) ? { late: held } : undefined) });
    const r = await within(L.Store.ready(), 2000, HUNG);
    release();
    await new Promise(res => setTimeout(res, 120));
    ok('the decision was made without it', r !== HUNG, String(r));
    ok('no prompt came late, and the foreign profile was not adopted', L.prompts.length === 0 && show(L.idb.data.get('bankProfile')) === show(other), `prompts=${L.prompts.length}`);
    ok('nor are its records read into the session', L.Store.get(KEY, {}).foreign === undefined);
    ok('(the late answers did arrive: the profile was read after the decision)', L.idb.transactions[0].state === 'finished' && !L.idb.transactions[0].aborted, show(L.idb.transactions.map(t => [t.state, t.aborted])));
  }

  head('a fallback write survives the next launch');
  {
    const L = openBank({ onTransaction: t => (identityTx(t) ? 'wedge' : undefined) });
    L.Store.set(KEY, { n: 'written while the database would not say whose it was' });
    await within(L.Store.ready(), 2000, HUNG);
    await within(L.Store.flush(), 2000, HUNG);
    const next = makeIDB({ seed: Object.fromEntries(L.idb.data) });
    const web = makeWeb({});
    for (const [k, v] of L.ls) web.ls.set(k, v);
    const session = { seal: L.seal, profile: { scope: '', seal: L.seal }, key: k => k, storage: web.localStorage };
    const S = loadStore({ localStorage: web.localStorage, indexedDB: next.indexedDB }, { BankSession: session, BankSeal: L.BankSeal, confirm: () => false },
      { setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 30)), clearTimeout });
    await within(S.ready(), 2000, HUNG);
    ok('the next launch, its database healthy, has the note', String((S.get(KEY, {}) || {}).n || '').includes('would not say'), show(S.get(KEY, {})));
  }

  /* 2. A BACKUP IS JUDGED AGAINST THE PROFILE'S ANCHOR. Compatibility is not
     transitive: two revisions that each change three different samples of 32
     both match the original (29/32) and open the same records, yet compare as
     a mismatch with each other (26/32). A profile keeps the seal it was made
     with (its anchor), and a backup now carries that anchor, so a backup from
     one revision restores into the other. The 90% rule is unchanged, and no two
     weak matches are chained: the backup's own revision must be one hop from
     ours or from our anchor, or its anchor must be exactly ours. */
  head('backup compatibility, against the anchor');
  {
    const BankSeal = loadSeal(makeWeb({}).localStorage);
    const bank = { id: 'bank-a' };
    const edit = (ids, tag, from = qs(64)) => from.map(q => ids.includes(q.id) ? { ...q, s: q.s + ' ' + tag } : q);
    const orig = BankSeal.make(bank, qs(64));
    const A = BankSeal.make(bank, edit(['Q000', 'Q002', 'Q004'], 'rev A'));
    const B = BankSeal.make(bank, edit(['Q006', 'Q008', 'Q010'], 'rev B'));
    const C = BankSeal.make(bank, edit(['Q012', 'Q014', 'Q016'], 'rev C', edit(['Q000', 'Q002', 'Q004'], 'rev A')));
    const same = (a, b) => a.samples.filter((x, i) => x[1] === b.samples[i][1]).length;
    ok('(the premise: 32 samples, original~A 29, original~B 29, A~B 26; C, three more edits on A: A~C 29, original~C 26)', orig.samples.length === 32 && same(orig, A) === 29 && same(orig, B) === 29 && same(A, B) === 26 && same(A, C) === 29 && same(orig, C) === 26,
      [same(orig, A), same(orig, B), same(A, B), same(A, C), same(orig, C)].join(' '));
    ok('(and so A and B each match the original, and not each other)', BankSeal.compare(orig, A) === 'match' && BankSeal.compare(orig, B) === 'match' && BankSeal.compare(A, B) === 'mismatch');
    const session = (current, anchor, extra = {}) => ({ seal: current, profile: { scope: '', seal: anchor, ...extra } });
    const backupOf = s => JSON.parse(JSON.stringify(BankSeal.evidence(s)));
    const judge = (d, s) => BankSeal.restorable(d, s);
    ok('a backup made at A restores into B under the same anchor', judge(backupOf(session(A, orig)), session(B, orig)) === 'match');
    ok('and one made at B into A', judge(backupOf(session(B, orig)), session(A, orig)) === 'match');
    ok('a backup carries the anchor and the revision, and no question text', (() => { const e = backupOf(session(A, orig)); return show(e.bankAnchor) === show(orig) && show(e.bankSeal) === show(A) && !show(e).includes('Synthetic stem'); })(), show(Object.keys(backupOf(session(A, orig)))));
    ok('a backup sealed before anchors (a v6 file, revision A only) restores into B', judge({ bankSeal: A }, session(B, orig)) === 'match');
    ok('the same revision, as before', judge({ bankSeal: A }, session(A, orig)) === 'match');
    const renamed = BankSeal.make({ id: 'renamed-bank' }, qs(64));
    ok('an identical bank under another name', judge(backupOf(session(orig, orig)), session(renamed, orig)) === 'match');
    ok('a backup with no seal is unknown, as before (its preview says so)', judge({}, session(B, orig)) === 'unknown');
    const other = BankSeal.make({ id: 'bank-a' }, qs(64, ' another bank sharing its ids'));
    ok('a different bank sharing its ids is refused', judge(backupOf(session(other, other)), session(B, orig)) === 'mismatch');
    ok('a chain is not followed: C (two steps from the original) anchored at A, into a profile anchored at the original', judge(backupOf(session(C, A)), session(orig, orig)) === 'mismatch');
    ok('nor is a backup whose revision does not match its own anchor', judge({ bankSeal: other, bankAnchor: orig }, session(B, orig)) === 'mismatch');
    ok('a fresh device anchored at B refuses a v6 backup from A: nothing connects them in one step', judge({ bankSeal: A }, session(B, B)) === 'mismatch');
    ok('nor one from A anchored at the original: an anchor that is not this profile\'s is no evidence', judge(backupOf(session(A, orig)), session(B, B)) === 'mismatch');
    const adopted = session(A, orig, { adopted: true });
    ok('an adopted profile\'s seal is no evidence: B\'s v6 backup is refused there', judge({ bankSeal: B }, adopted) === 'mismatch');
    ok('and a backup made from it carries no anchor', backupOf(adopted).bankAnchor === undefined && show(backupOf(adopted).bankSeal) === show(A));
    ok('a temporary session carries none either', backupOf(session(A, orig, { temporary: true })).bankAnchor === undefined);
    ok('no session: unknown, as before', judge({ bankSeal: A }, null) === 'unknown');
  }

  /* 3. THE TEST'S PROVIDER INTERCEPTION, by origin (tests/_origin.js; CodeQL
     alert 97 on tests/verify-backup.js, where it stubs Gemini). */
  head('a request is the provider\'s only at the provider\'s origin');
  {
    const { atOrigin } = require('./_origin.js');
    const G = 'https://generativelanguage.googleapis.com';
    const cases = [
      ['the origin itself, with a path and query', G + '/v1beta/models/x:streamGenerateContent?alt=sse', true],
      ['the default port written out', G + ':443/v1beta', true],
      ['a lookalike host that starts with the name', 'https://generativelanguage.googleapis.com.example.invalid/v1beta', false],
      ['a host that ends with it', 'https://evilgenerativelanguage.googleapis.com/v1beta', false],
      ['the name in a path', 'https://example.invalid/generativelanguage.googleapis.com/v1beta', false],
      ['the name in a query', 'https://example.invalid/?u=https://generativelanguage.googleapis.com/', false],
      ['another port', 'https://generativelanguage.googleapis.com:8443/v1beta', false],
      ['plain http', 'http://generativelanguage.googleapis.com/v1beta', false],
      ['not a URL', 'generativelanguage.googleapis.com/v1beta', false],
      ['nothing at all', undefined, false],
    ];
    for (const [label, u, want] of cases) ok(`${label}: ${want ? 'is' : 'is not'} the provider's`, atOrigin(u, G) === want);
    ok('a Request and a URL are read by their address', atOrigin(new Request(G + '/v1beta'), G) && atOrigin(new URL(G + '/x'), G) && !atOrigin(new Request('https://example.invalid/' + G), G));
    ok('and it carries no outside name, so a page can be handed its source', new Function('return ' + atOrigin.toString())()(G + '/a', G) === true);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${passed} passed, ${failed + 1} failed`); process.exit(1); });
