/* ═══════════════════════════════════════════════════════════════════════════
   bankhold.js — the app opened on a bank its records were not made with.

   src/core/bankseal.js says which bank the study records were made with, and
   whether the bank open now is that one. This is what the page does with the
   answer, before the first screen can show or schedule a single record:

     check(env)    at launch, synchronously. A match refreshes the seal; no
                   seal at all seals the bank open now, marked 'legacy' when
                   records were already here (their origin is unknown) and
                   'sealed' when there were none. A mismatch, or a switch left
                   unfinished, is returned for the hold.
     show(c, env)  the hold: a screen over the app that names both banks and
                   offers what can be done. Saves of the progress record stop
                   while it is up (PROGRESS_ENV.halted in app/systole.html).

   WHAT THE HOLD OFFERS, every way keeping the records:
     · set aside: the records go to the set-aside store (src/core/parkstore.js)
       and this bank starts with none;
     · bring back: when records were set aside for THIS bank before, they come
       back, and the ones here are set aside in their place;
     · same bank: the fellow says it is the same bank (a heavily corrected
       re-import, say); the records stay and the seal says 'adopted', never
       'sealed';
     · export: a backup first, as the Progress screen makes it.

   A SWITCH IS JOURNALED, SO A CLOSED TAB CANNOT LEAVE IT HALF DONE. In order:
     1. the records here are set aside and read back (unless there are none);
     2. the journal (JOURNAL_KEY) is written: the seal to end with, and the
        set-aside snapshot to bring back, if any;
     3. the live records are replaced, by the Progress screen's own restore
        (src/app/stats.js restoreRecords: confirmed by the store, undone on a
        refusal);
     4. the seal is written; 5. the snapshot brought back is dropped;
     6. the journal is cleared, and the page reloads.
   A launch that finds a journal finishes it from step 3: replacing the records
   again from the same snapshot is the same result, and a snapshot already
   dropped means steps 3 and 4 were done. The seal is never written before the
   records it describes are in place, and no snapshot is dropped before its
   records are, so each record is in exactly one place when the switch ends.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const JOURNAL_KEY = 'systole.bankswitch';
const PROGRESS_KEY = 'accsap12.v2';
/* Kept in localStorage and holding question ids: a mock block in progress, the
   one last handed in, and the question of the day. */
const LOCAL_KEYS = ['accsap12.mock', 'accsap12.mocklast', 'accsap12.dailyq'];
/* What is the fellow's and not the bank's, kept across a switch. */
const PREFS = ['theme', 'homeLayout', 'focusMode', 'examDate'];

const BankSeal = () => root.BankSeal;
const readJSON = (storage, key) => { try { const t = storage.getItem(key); return t == null ? null : JSON.parse(t); } catch (_) { return null; } };

function check(env) {
  /* No storage at all (refused, as a locked-down browser can): no records here to protect, and nothing to hold on. */
  let storage;
  try { storage = env.storage(); storage.getItem(JOURNAL_KEY); } catch (_) { return { kind: 'unavailable' }; }
  const bank = env.bank(), qs = env.questions();
  const journal = readJSON(storage, JOURNAL_KEY);
  if (journal && journal.v === 1 && journal.to) return { kind: 'resume', journal };
  const seal = BankSeal().read(storage);
  const v = BankSeal().verdict(seal, bank, qs);
  if (v.kind === 'legacy') {
    let had = false; try { had = storage.getItem(PROGRESS_KEY) != null; } catch (_) {}
    const next = BankSeal().of(bank, qs, had ? 'legacy' : 'sealed', env.now());
    BankSeal().write(storage, next);
    return Object.assign({}, v, { seal: next });
  }
  if (v.kind === 'match') {
    const origin = seal.origin === 'legacy' || seal.origin === 'adopted' ? seal.origin : 'sealed';
    const next = BankSeal().of(bank, qs, origin, env.now());
    if (!BankSeal().same(seal, next)) BankSeal().write(storage, next);
    return Object.assign({}, v, { seal: BankSeal().same(seal, next) ? seal : next });
  }
  return Object.assign({}, v, { seal, current: BankSeal().of(bank, qs, 'sealed', env.now()) });
}
const held = c => !!c && (c.kind === 'mismatch' || c.kind === 'resume');

/* The live records, as a backup holds them, with the seal of the bank they
   were made with. env.snapshot() is the page's: the progress record as stored,
   and the store's ink, notes, chats and log. */
function snapshot(c, env) {
  const live = env.snapshot();
  const local = {};
  const storage = env.storage();
  for (const k of LOCAL_KEYS) { try { const t = storage.getItem(k); if (t != null) local[k] = t; } catch (_) {} }
  return { v: 1, seal: c.seal && c.seal.unreadable ? null : c.seal, stats: live.stats || {}, ink: live.ink || {}, notes: live.notes || {},
    log: Array.isArray(live.log) ? live.log : [], chat: live.chat || {}, local };
}
function prefsOf(stats) {
  const out = {};
  for (const k of PREFS) if (stats && stats[k] != null) out[k] = stats[k];
  return out;
}
/* The records a switch ends with: a set-aside snapshot, or none at all, with
   the fellow's own settings from the record here laid over either. */
function target(snap, prefs) {
  const base = snap || { stats: {}, ink: {}, notes: {}, log: [], chat: {}, local: {} };
  const stats = Object.assign({ schemaVersion: 1 }, base.stats || {}, prefs || {});
  if (!Array.isArray(stats.flagged)) stats.flagged = [];
  return { v: 1, stats, ink: base.ink || {}, notes: base.notes || {}, log: Array.isArray(base.log) ? base.log : [], chat: base.chat || {},
    local: base.local || {} };
}

/* Steps 3 to 6. → true, or throws with what stopped it; nothing is lost either way. */
async function finish(journal, env) {
  const P = env.park(), storage = env.storage();
  let snap = null;
  if (journal.bring) {
    snap = await P.get(journal.bring, env.parkOpts && env.parkOpts());
    if (!snap) {
      /* Dropped already: the records were in place and the seal written. */
      storage.removeItem(JOURNAL_KEY);
      return true;
    }
  }
  const d = target(snap, journal.prefs);
  if (!(await env.restore(d))) throw new Error('storage did not confirm the records');
  for (const k of LOCAL_KEYS) {
    if (d.local[k] != null) storage.setItem(k, d.local[k]);
    else storage.removeItem(k);
  }
  if (!BankSeal().write(storage, journal.to)) throw new Error('the seal could not be written');
  if (journal.bring) await P.drop(journal.bring, env.parkOpts && env.parkOpts());
  storage.removeItem(JOURNAL_KEY);
  return true;
}

/* Steps 1 and 2, then finish(). entry: a set-aside snapshot to bring back. */
async function switchTo(c, entry, env) {
  if (!(await env.storeReady())) throw new Error('storage is not responding');
  const P = env.park(), storage = env.storage();
  const here = snapshot(c, env);
  const counts = BankSeal().counts(here);
  if (!BankSeal().empty(counts)) await P.park(here, { counts }, env.parkOpts && env.parkOpts());
  let origin = 'sealed', parked = null;
  if (entry) {
    parked = await P.get(entry.key, env.parkOpts && env.parkOpts());
    if (!parked) throw new Error('the set-aside records are no longer there');
    if (parked.seal && parked.seal.origin === 'legacy') origin = 'legacy';
    if (parked.seal && parked.seal.origin === 'adopted') origin = 'adopted';
  }
  const prefs = prefsOf(here.stats);
  /* Records the restore would refuse are refused here, before the journal: a
     journal names a switch every launch will finish, and it must be one that can. */
  if (env.accept) env.accept(target(parked, prefs));
  const to = BankSeal().of(env.bank(), env.questions(), origin, env.now());
  const journal = { v: 1, to, bring: entry ? entry.key : null, prefs };
  storage.setItem(JOURNAL_KEY, JSON.stringify(journal));
  return finish(journal, env);
}

/* The fellow says it is the same bank: the records stay, the seal says so. */
function keep(c, env) {
  return BankSeal().write(env.storage(), BankSeal().of(env.bank(), env.questions(), 'adopted', env.now()));
}

/* Set-aside snapshots made with the bank open now, newest first. */
async function forThisBank(env) {
  const all = await env.park().list(env.parkOpts && env.parkOpts());
  return all.filter(e => e.seal && BankSeal().verdict(e.seal, env.bank(), env.questions()).kind === 'match')
    .sort((a, b) => b.at - a.at);
}

function day(t) { try { return new Date(t).toLocaleDateString(); } catch (_) { return ''; } }

/* The hold itself. A layer over the app, which is made inert under it. */
function show(c, env) {
  const doc = env.doc(), e = env.e, bank = env.bank(), n = env.questions().length;
  const box = doc.createElement('div');
  box.id = 'bankHold';
  box.className = 'bank-hold';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'bankHoldTitle');
  const status = '<p class="bank-hold-status" id="bankHoldStatus" role="status" aria-live="polite"></p>';
  if (c.kind === 'resume') {
    box.innerHTML = '<div class="bank-hold-card"><h1 id="bankHoldTitle">Finishing the switch of banks</h1>' +
      '<p>The last switch to ' + e(bank.name) + ' stopped before it was finished. It is being finished now; nothing has been lost.</p>' +
      '<div class="bank-hold-actions"><button type="button" class="bank-hold-btn" data-hold="retry" hidden>Try again</button></div>' + status + '</div>';
  } else {
    /* Two imports of files with one name share a bank name too: then it is said that they are two banks of one name. */
    const was = c.seal && c.seal.name ? (c.seal.name === bank.name ? 'another bank, also called ' : '') + '<b>' + e(c.seal.name) + '</b>' + (c.seal.n ? ' (' + e(String(c.seal.n)) + ' questions)' : '') : 'a bank this copy cannot name';
    box.innerHTML = '<div class="bank-hold-card"><h1 id="bankHoldTitle">These study records belong to another bank</h1>' +
      '<p>The records on this device were made with ' + was + '. The bank open now is <b>' + e(bank.name) + '</b> (' + n + ' questions). ' +
      'They use the same question numbers, so the schedule, ink, notes and chats would land on questions they were not written for.</p>' +
      '<div class="bank-hold-actions">' +
      '<button type="button" class="bank-hold-btn primary" data-hold="aside">Set these records aside and start ' + e(bank.name) + ' fresh</button>' +
      '<button type="button" class="bank-hold-btn" data-hold="same">It is the same bank: keep the records</button>' +
      '<button type="button" class="bank-hold-btn" data-hold="export">Export a backup first</button></div>' +
      '<p class="bank-hold-note">Records set aside stay on this device, and are offered back when their bank is opened again.</p>' + status + '</div>';
  }
  doc.body.appendChild(box);
  env.inert(true);
  const say = m => { const s = doc.getElementById('bankHoldStatus'); if (s) s.textContent = m; };
  let busy = false;
  const act = async (fn, doing) => {
    if (busy) return;
    busy = true;
    box.querySelectorAll('button').forEach(b => { b.disabled = true; });
    say(doing);
    try { await fn(); say('Done. Opening…'); env.reload(); }
    catch (err) {
      say('Stopped: ' + (err && err.message ? err.message : 'storage refused') + '. Nothing has been lost; try again.');
      box.querySelectorAll('button').forEach(b => { b.disabled = false; b.hidden = false; });
      busy = false;
    }
  };
  if (c.kind === 'resume') {
    const run = () => act(async () => { if (!(await env.storeReady())) throw new Error('storage is not responding'); await finish(c.journal, env); }, 'Finishing…');
    box.querySelector('[data-hold="retry"]').onclick = run;
    run();
    return box;
  }
  box.querySelector('[data-hold="aside"]').onclick = () => act(() => switchTo(c, null, env), 'Setting the records aside…');
  box.querySelector('[data-hold="same"]').onclick = () => act(async () => { if (!keep(c, env)) throw new Error('the seal could not be written'); }, 'Keeping the records…');
  box.querySelector('[data-hold="export"]').onclick = () => { try { env.exportBackup(); } catch (_) {} };
  forThisBank(env).then(found => {
    if (!found.length || busy) return;
    const entry = found[0];
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'bank-hold-btn primary';
    b.setAttribute('data-hold', 'bring');
    b.textContent = 'Set these aside and bring back your ' + bank.name + ' records (set aside ' + day(entry.at) + ')';
    b.onclick = () => act(() => switchTo(c, entry, env), 'Bringing your records back…');
    const actions = box.querySelector('.bank-hold-actions');
    actions.insertBefore(b, actions.firstChild);
    const aside = box.querySelector('[data-hold="aside"]');
    if (aside) aside.classList.remove('primary');
  }).catch(() => {});
  return box;
}

root.BankHold = { JOURNAL_KEY, LOCAL_KEYS, PREFS, check, held, snapshot, target, finish, switchTo, keep, forThisBank, show };

})(typeof window !== 'undefined' ? window : this);
