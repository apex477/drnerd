/* ═══════════════════════════════════════════════════════════════════════════
   bankseal.js — which bank the study records on this device were made with.

   Every record the app keeps is keyed by question id: the FSRS cards and
   statistics (accsap12.v2), the ink, the sticky notes, the chats, the review
   log. Ids are only unique within a bank. Two unrelated banks can both call
   their first item q1 (an import names a bank after its file, so two files
   called questions.csv even share the bank id), and before this file a bank
   opened on a device that held another's records took them all: a schedule,
   a note and a chat that were written about a different question.

   THE SEAL is what the records were made with, kept beside them under
   SEAL_KEY: the bank's id and name, its size, and a digest of what a small,
   fixed sample of its questions say (the stem and the options). The sample
   is chosen by a hash of the id, so any copy of the same bank picks the same
   items; digests, not text, so nothing of a question is stored twice.

   THE VERDICT compares a seal with the bank open now:
     · 'match'     the same bank id, and at least half the sampled questions
                   the open bank still holds say what they said. A corrected
                   re-import (a typo fixed in a stem) is still the same bank;
     · 'mismatch'  another bank id, or none of the sample left, or most of it
                   saying something else: the records are another bank's;
     · 'legacy'    no seal at all: records from before this check, or none.
                   Their origin cannot be known, so they are kept and the seal
                   says so (origin 'legacy'), never 'sealed'.
   A seal written by a match carries its origin forward: records adopted as
   legacy stay legacy however often the same bank opens again.

   PURE: questions and a bank block in, a verdict out. The page reads and
   writes SEAL_KEY (src/app/bankhold.js); tests/verify-bankseal-pure.js drives
   every branch in Node.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

const SEAL_KEY = 'systole.bankseal';
const VERSION = 1;
const SAMPLE = 32;

/* FNV-1a, 32 bits, over UTF-16 code units, in base 36. A fingerprint, not a
   defence: a seal guards against accident, not against someone forging one. */
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
const optionText = o => typeof o === 'string' ? o : o && typeof o === 'object' ? String(o.t != null ? o.t : '') : '';
/* What one question says, whitespace folded so a reflowed export is the same. */
const fold = t => String(t).replace(/\s+/g, ' ').trim();
function digest(q) {
  const opts = Array.isArray(q && q.o) ? q.o.map(o => fold(optionText(o))).join('\u0001') : '';
  return fnv(fold((q && q.s) || '') + '\u0002' + opts);
}

/* The seal of a bank: bank is the bank block (BANK in app/systole.html),
   questions the list the app runs on. */
function of(bank, questions, origin, now) {
  const qs = Array.isArray(questions) ? questions.filter(q => q && typeof q.id === 'string') : [];
  const picked = qs.map(q => [fnv('id:' + q.id), q]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1].id < b[1].id ? -1 : 1)).slice(0, SAMPLE);
  const s = {};
  for (const [, q] of picked) s[q.id] = digest(q);
  return { v: VERSION, id: String((bank && bank.id) || ''), name: String((bank && bank.name) || ''), n: qs.length, s,
    origin: origin || 'sealed', at: typeof now === 'number' ? now : 0 };
}

function valid(seal) {
  return !!seal && typeof seal === 'object' && !Array.isArray(seal) && seal.v === VERSION && typeof seal.id === 'string' &&
    !!seal.s && typeof seal.s === 'object' && !Array.isArray(seal.s) && Object.keys(seal.s).every(k => typeof seal.s[k] === 'string');
}

/* → { kind: 'match' | 'mismatch' | 'legacy', reason, shared, agree } */
function verdict(seal, bank, questions) {
  if (seal == null) return { kind: 'legacy', reason: 'none', shared: 0, agree: 0 };
  if (!valid(seal)) return { kind: 'mismatch', reason: 'unreadable', shared: 0, agree: 0 };
  if (seal.id !== String((bank && bank.id) || '')) return { kind: 'mismatch', reason: 'id', shared: 0, agree: 0 };
  const byId = Object.create(null);
  for (const q of (Array.isArray(questions) ? questions : [])) if (q && typeof q.id === 'string') byId[q.id] = q;
  let shared = 0, agree = 0;
  for (const id of Object.keys(seal.s)) {
    const q = byId[id];
    if (!q) continue;
    shared++;
    if (digest(q) === seal.s[id]) agree++;
  }
  if (!shared) return { kind: 'mismatch', reason: 'disjoint', shared, agree };
  if (agree * 2 < shared) return { kind: 'mismatch', reason: 'content', shared, agree };
  return { kind: 'match', reason: agree === shared ? 'same' : 'corrected', shared, agree };
}

/* A seal as stored, or null for none and for one that is not JSON (which the
   verdict then calls unreadable, not absent: something was there). */
function read(storage) {
  let text = null;
  try { text = storage.getItem(SEAL_KEY); } catch (_) { return null; }
  if (text == null) return null;
  try { return JSON.parse(text); } catch (_) { return { unreadable: true }; }
}
function write(storage, seal) {
  try { storage.setItem(SEAL_KEY, JSON.stringify(seal)); return true; } catch (_) { return false; }
}
/* The same seal, ignoring when it was written: a match writes only if this differs. */
const same = (a, b) => !!a && !!b && a.id === b.id && a.name === b.name && a.n === b.n && a.origin === b.origin &&
  JSON.stringify(a.s) === JSON.stringify(b.s);

/* What records a snapshot (src/app/bankhold.js) holds, by kind: counts only. */
function counts(snap) {
  const keys = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).length : 0;
  const st = (snap && snap.stats) || {};
  return { srs: keys(st.srs), stats: keys(st.chStats) + keys(st.daily) + keys(st.practice) + (Array.isArray(st.missed) ? st.missed.length : 0),
    flagged: Array.isArray(st.flagged) ? st.flagged.length : 0, ink: keys(snap && snap.ink), notes: keys(snap && snap.notes),
    chat: keys(snap && snap.chat), log: Array.isArray(snap && snap.log) ? snap.log.length : 0,
    local: keys(snap && snap.local) };
}
const empty = c => Object.keys(c).every(k => !c[k]);

root.BankSeal = { SEAL_KEY, VERSION, SAMPLE, fnv, digest, of, valid, verdict, read, write, same, counts, empty };

})(typeof window !== 'undefined' ? window : this);
