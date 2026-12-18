/* ═══════════════════════════════════════════════════════════════════════════
   parkstore.js — study records set aside when another bank is opened.

   When the bank open now is not the one the records were made with
   (src/core/bankseal.js), the fellow can set those records aside and start
   this bank fresh, or bring back records set aside for it earlier
   (src/app/bankhold.js). Set aside, never deleted: this is where they wait.

   ITS OWN DATABASE, as the bank has its own (src/core/bankstore.js). store.js
   holds the live records and must not grow a second meaning; and a bank
   import or a bank clear() must never reach these.

   EACH SNAPSHOT UNDER A KEY OF ITS OWN, never overwritten. Setting aside
   twice keeps two; a crash in the middle of a switch that is then run again
   cannot write an empty snapshot over a full one. The index of what is kept
   is written in the same transaction as the snapshot, so the two cannot
   disagree, and park() reads the snapshot back before it says it is kept:
   the caller removes the live records only after that.

   drop() removes one snapshot, and is called only once its records are back
   in the live stores and confirmed there.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const DB = 'systole.parked', STORE = 'kv', VERSION = 1, INDEX = 'index', OPEN_TIMEOUT_MS = 4000;

function open(idb, openMs) {
  return new Promise((resolve, reject) => {
    let r, settled = false;
    const fail = err => { if (settled) return; settled = true; clearTimeout(timer); reject(err); };
    const timer = setTimeout(() => fail(new Error('opening the set-aside records timed out')), openMs > 0 ? openMs : OPEN_TIMEOUT_MS);
    try { r = (idb || root.indexedDB).open(DB, VERSION); }
    catch (e) { return fail(e || new Error('could not open the set-aside records')); }
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE); };
    r.onsuccess = () => {
      const d = r.result;
      if (settled) { try { d.close(); } catch (_) {} return; }
      settled = true; clearTimeout(timer);
      d.onversionchange = () => { try { d.close(); } catch (_) {} };
      resolve(d);
    };
    r.onerror = () => fail(r.error || new Error('could not open the set-aside records'));
    r.onblocked = () => fail(new Error('the set-aside records are blocked by another tab'));
  });
}
const done = t => new Promise((resolve, reject) => {
  t.oncomplete = () => resolve();
  t.onerror = () => reject(t.error || new Error('the records were not set aside'));
  t.onabort = () => reject(t.error || new Error('setting the records aside was stopped'));
});
/* One transaction; fn(store, set) asks its requests and set(v) names the
   result. NO await INSIDE: each request after the first is asked from the
   last one's onsuccess, so the transaction is never without a request in
   flight. A transaction with none outstanding at the end of a task commits,
   and a promise's continuation came after that on the Safari of the floor. */
async function run(o, mode, fn) {
  const db = await open(o.idb, o.openMs);
  try {
    const t = db.transaction(STORE, mode);
    const finished = done(t);
    finished.catch(() => {});
    let out;
    fn(t.objectStore(STORE), v => { out = v; });
    await finished;
    return out;
  } finally { try { db.close(); } catch (_) {} }
}
const list0 = v => Array.isArray(v) ? v.filter(e => e && typeof e.key === 'string') : [];

/* snap: { seal, stats, ink, notes, log, chat, local }; meta: { counts }. → key.
   The key is free in the index, read in the same transaction that writes it:
   readwrite transactions on one store never overlap, here or in another tab. */
async function park(snap, meta, opts) {
  const o = opts || {}, now = o.now || Date.now();
  const key = await run(o, 'readwrite', (s, set) => {
    const g = s.get(INDEX);
    g.onsuccess = () => {
      const index = list0(g.result);
      let key = 'p' + now;
      for (let n = 1; index.some(e => e.key === key); n++) key = 'p' + now + '-' + n;
      const seal = snap && snap.seal;
      s.put(snap, key);
      s.put(index.concat([{ key, at: now, bank: seal ? { id: seal.id, name: seal.name, n: seal.n } : null, seal: seal || null,
        counts: (meta && meta.counts) || null }]), INDEX);
      set(key);
    };
  });
  /* Read back before anything is removed from the live stores. */
  const back = await get(key, o);
  if (!back || JSON.stringify(back) !== JSON.stringify(snap)) throw new Error('the set-aside records did not read back');
  return key;
}
function list(opts) {
  return run(opts || {}, 'readonly', (s, set) => { const g = s.get(INDEX); g.onsuccess = () => set(list0(g.result)); });
}
function get(key, opts) {
  return run(opts || {}, 'readonly', (s, set) => { const g = s.get(key); g.onsuccess = () => set(g.result); });
}
function drop(key, opts) {
  return run(opts || {}, 'readwrite', (s, set) => {
    const g = s.get(INDEX);
    g.onsuccess = () => {
      s.put(list0(g.result).filter(e => e.key !== key), INDEX);
      s.delete(key);
      set(true);
    };
  });
}

root.ParkStore = { park, list, get, drop, DB, OPEN_TIMEOUT_MS };

})(typeof window !== 'undefined' ? window : this);
