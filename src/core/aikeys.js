/* ═══════════════════════════════════════════════════════════════════════════
   aikeys.js — where a personal API key is kept (roadmap T05).

   The Apex settings (accsap12.ai) used to carry a pasted key in plain text in
   localStorage, for good, on every device it was ever typed on. Now:

     · BY DEFAULT A KEY IS KEPT FOR THIS SESSION ONLY, in sessionStorage
       (SESSION_KEY). localStorage gets the settings with the key blank. The
       key is gone when the app is closed, and is typed again next time.
     · A KEY IS REMEMBERED ONLY WHEN THE FELLOW ASKS: the provider's slot says
       remember: true, chosen when the key is connected. Only then does the
       key reach localStorage.
     · MIGRATION KEEPS WHAT WORKS. A key already in localStorage from before
       this file was put there by a build that offered no choice, so it is
       marked remember: true (and rememberedBy: 'migration', which the
       settings say) rather than dropped: an update must not quietly sign
       anyone out. The fellow can then choose this session only.
     · REMOVAL IS READ BACK. gone() says whether either store still holds the
       key, so the settings say it is removed only when it is.

   THE ONE WAY IN AND OUT. Every write of accsap12.ai, which the page makes
   with saveJSON(), is src/core/progress.js's Progress.write, and that hands
   the settings through keepSession() and forStorage(), refusing the write
   when this file is not in the page; load() is how they are read at launch.
   So every caller of saveJSON(AI_CFG, AI) is covered without being changed. Nothing here sends, logs or returns a key
   anywhere but to the two stores and the settings object.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const CFG_KEY = 'accsap12.ai';
const SESSION_KEY = 'systole.ai.session';

const slots = ai => ai && typeof ai === 'object' ? Object.keys(ai).filter(p => ai[p] && typeof ai[p] === 'object' && !Array.isArray(ai[p])) : [];
const hasKey = slot => typeof slot.key === 'string' && slot.key !== '';

/* As readSession, for a check that must not take what it could not read for
   empty: → { ok: false } when the store throws or holds what is not an object. */
function readSessionChecked(session) {
  if (session && session.unusable) return { ok: false, unreadable: true };
  let t;
  try { t = session.getItem(SESSION_KEY); } catch (_) { return { ok: false, unreadable: true }; }
  if (t == null) return { ok: true, held: {} };
  try {
    const v = JSON.parse(t);
    return v && typeof v === 'object' && !Array.isArray(v) ? { ok: true, held: v } : { ok: false };
  } catch (_) { return { ok: false }; }
}

/* THE FIRST HALF OF A WRITE (src/core/progress.js write()). Before the device
   copy changes, the session store takes every key that is to be kept for the
   session, and keeps what it already held: a key moving from the device to
   the session is therefore in the session before the device forgets it, and
   one moving the other way is still in the session if the device refuses it.
   keepSession() prunes to exactly the keys not remembered once the device
   copy has landed. → false when a key to keep could not be put in the session
   store, and then nothing is to be written. A copy that cannot be parsed holds
   no key anyone can use, and is written over; one that cannot be read is not. */
function stageSession(ai, session) {
  const add = {};
  for (const p of slots(ai)) if (ai[p].remember !== true && hasKey(ai[p])) add[p] = ai[p].key;
  if (!Object.keys(add).length) return true;
  const r = readSessionChecked(session);
  if (r.unreadable) return false;
  try { session.setItem(SESSION_KEY, JSON.stringify(Object.assign({}, r.ok ? r.held : {}, add))); return true; }
  catch (_) { return false; }
}

function readSession(session) {
  try { const t = session.getItem(SESSION_KEY); const v = t ? JSON.parse(t) : {}; return v && typeof v === 'object' ? v : {}; }
  catch (_) { return {}; }
}

/* This tab's sessionStorage, or, where it cannot be used, a store that
   holds nothing and refuses every write. */
function session() {
  try { const s = root.sessionStorage; s.getItem(SESSION_KEY); return s; }
  catch (_) { return { unusable: true, getItem: () => null, setItem: () => { throw new Error('no session storage'); }, removeItem: () => { throw new Error('no session storage'); } }; }
}

/* The settings as localStorage may hold them: a copy, every key not
   remembered blank. The object the page uses is not touched. */
function forStorage(ai) {
  const out = Object.assign({}, ai);
  for (const p of slots(ai)) {
    out[p] = Object.assign({}, ai[p]);
    if (out[p].remember !== true && 'key' in out[p]) out[p].key = '';
  }
  return out;
}

/* The keys not remembered, into sessionStorage; a provider with none taken
   out of it. → false when the session store refused (the key then lives in
   this page's memory alone, which is still never localStorage). */
function keepSession(ai, session) {
  const next = {};
  for (const p of slots(ai)) if (ai[p].remember !== true && hasKey(ai[p])) next[p] = ai[p].key;
  try {
    if (Object.keys(next).length) session.setItem(SESSION_KEY, JSON.stringify(next));
    else session.removeItem(SESSION_KEY);
    return true;
  } catch (_) { return false; }
}

/* The settings as stored, made into the settings the page runs on: an old
   key marked remembered, and this session's keys put back. → { ai, migrated } */
function load(stored, session) {
  const ai = stored && typeof stored === 'object' ? stored : {};
  let migrated = false;
  for (const p of slots(ai)) {
    if (hasKey(ai[p]) && ai[p].remember === undefined) { ai[p].remember = true; ai[p].rememberedBy = 'migration'; migrated = true; }
  }
  const held = readSession(session);
  for (const p of slots(ai)) {
    if (ai[p].remember !== true && !hasKey(ai[p]) && typeof held[p] === 'string' && held[p]) ai[p].key = held[p];
  }
  return { ai, migrated };
}

/* Where a provider's key is kept now: 'device', 'session' or 'none'. */
function where(ai, p) {
  const slot = ai && ai[p];
  if (!slot || !hasKey(slot)) return 'none';
  return slot.remember === true ? 'device' : 'session';
}

/* Is provider p's key in neither store? Read from the stores, not the object,
   and only a store that was read counts: one that throws, holds what cannot be
   parsed, or is the stand-in for a session store the browser denies is no
   confirmation (#748's review), so Settings says it could not confirm rather
   than that the key is removed. */
function gone(p, local, session) {
  try {
    const cfg = JSON.parse(local.getItem(CFG_KEY) || '{}') || {};
    if (cfg[p] && hasKey(cfg[p])) return false;
  } catch (_) { return false; }
  const r = readSessionChecked(session);
  if (!r.ok) return false;
  return !(typeof r.held[p] === 'string' && r.held[p]);
}

root.AiKeys = { CFG_KEY, SESSION_KEY, session, forStorage, stageSession, keepSession, load, where, gone };

})(typeof window !== 'undefined' ? window : this);
