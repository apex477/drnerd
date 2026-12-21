/* ═════════════════════════════════════════════
   reviewlog.js — one row of the review log, the append-only history of every answer and rating (docs/ROADMAP.md, E1).

   The log is what Calib reads, what Apex is told of how the fellow answers, and what a scheduler's parameters would be
   fitted on, so each field says what was recorded and nothing it was not. It was the body of app/systole.html's
   logReview(); the page keeps that name, reads its own state and hands it here, and keeps LOG, its cap and its saving.
   Held by tests/verify-reviewlog-pure.js.

     row(q, grade, ok, mode, extra, at)
       q                     the question: { id, ch }
       grade, ok, mode       the rating, whether it was right, and where it was given ('practice', 'review', …)
       extra                 what the caller knows better than the page: ms, cf and pick, each taken when it is there
       at.card               the question's FSRS card, or none
       at.now                the time in ms; at.today the reader's local day, 'YYYY-MM-DD'
       at.ms                 the time the answer took (the page's answerMs()), for a row given none
       at.cf                 the confidence marked on the answer on screen, for a row given none
     → { t, q, ch, g, ok, m, ms, cf, why, pick, d, s, ivl, reps, el }
         ok 1 or 0; why null (a miss reason is added later, in place); pick the option chosen, an index, and null for
         none or anything that is not a whole number from 0 (null is not option A); d and s the card's difficulty and
         stability to two places, null where the card has none; ivl and reps 0 with no card; el the days on the calendar
         since the card was last seen, null for a card never seen.

     append(log, row, cap)  the row added, and the oldest dropped past cap; the same array back

   Pure: no DOM, no clock, no storage. FSRS is reached through `root` (the page loads it), or required in Node.
   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const fsrs = () => root.FSRS || (typeof require === 'function' && require('./fsrs.js').FSRS);
const two = v => (isFinite(v) ? Math.round(v * 100) / 100 : null);

function row(q, grade, ok, mode, extra, at){
  const c = at.card;
  return {t:at.now, q:q.id, ch:q.ch, g:grade, ok:ok?1:0, m:mode,
    /* ms, cf and why are the calibrate step's three signals. A row written
       before it exists simply lacks them — the same honesty the ef comment
       below settled on, rather than backfilling history nobody recorded. */
    ms:(extra&&'ms' in extra)?extra.ms:at.ms,
    cf:(extra&&'cf' in extra)?extra.cf:(at.cf!=null?at.cf:null), why:null,
    /* pick is the option chosen, an index into the question's options, so that Apex can say why that one tempted (src/core/apexsignals.js).
       A row written before it existed, and a self-rating, have none: null, which is not option A. */
    pick:(extra&&Number.isInteger(extra.pick)&&extra.pick>=0)?extra.pick:null,
    /* ef was SM-2's ease factor and an FSRS card has never had one, so this
       wrote an empty field on every review since the scheduler changed —
       in the log that exists precisely to fit parameters to real history.
       d and s are difficulty and stability, the two numbers that describe
       the card. Rows written before this are honestly empty; rewriting them
       would be inventing history that was not recorded. */
    d:c?two(c.difficulty):null,
    s:c?two(c.stability):null,
    ivl:c?c.ivl:0, reps:c?c.reps:0,
    /* Days on the calendar, as the scheduler counts them: a card last seen yesterday and rated at half past three is one day
       since its last review, where hours over twenty-four rounded it up to two. This is the number the log is kept to fit on. */
    el:(c&&c.last)?fsrs().daysBetween(c.last,at.today):null};
}

function append(log, r, cap){
  log.push(r);
  if(log.length>cap) log.splice(0,log.length-cap);
  return log;
}

/* Positions in the common prefix belong to the same committed snapshot.
   Only the tails are independent. Even byte-identical reviews in the two
   tails are separate events. A changed miss reason or a trimmed prefix
   cannot safely be inferred from the row's question and timestamp. */
/* TWO WINDOWS' TAILS, AT THE CAP AS BELOW IT. #753's concurrentTail() matched the two by position: the committed snapshot
   is the first `base` rows of each. At the cap that is never so, because append() takes a row off the front for every row
   it adds, in each window on its own; so at 20000 rows every second save was refused and blocked the log for the session.
   mergeTails() anchors on the last row of the committed snapshot instead. On this window's side that row is found by
   reference first (it is the very object committed), then by its bytes; on the database's, by its bytes, and every row
   the two still share before it must match too, as concurrentTail asked of the whole prefix: a row changed since (a miss
   reason) refuses, as before. The database's rows are kept whole, this window's after the anchor go after them, and the
   result is trimmed to the cap from the front, as append() trims. hasAnchor false: no snapshot is known, and null.
   Returns null, or { value, upto }: upto is the last row of this window's that value holds (by reference when it was
   found so), so the caller can keep the rows this window added after. */
function mergeTails(stored, local, anchor, hasAnchor, cap){
  if(!hasAnchor||!Array.isArray(stored)||!Array.isArray(local)||!Number.isSafeInteger(cap)||cap<1)return null;
  const str=x=>{ try{ return JSON.stringify(x); }catch(_){ return String(x); } };
  let il=-1;
  if(anchor!==undefined){
    il=local.lastIndexOf(anchor);
    if(il<0){ const a=str(anchor); for(let i=local.length-1;i>=0;i--) if(str(local[i])===a){ il=i; break; } }
    if(il<0)return null;
  }
  let is=-1;
  if(anchor!==undefined){
    const a=str(anchor);
    search: for(let j=stored.length-1;j>=0;j--){
      if(str(stored[j])!==a)continue;
      for(let k=1;k<=Math.min(il,j);k++) if(str(stored[j-k])!==str(local[il-k])) continue search;
      is=j; break;
    }
    if(is<0)return null;
  }
  const mine=local.slice(il+1);
  /* The rows the two share are this window's own objects, not the database's copies of them: they are byte for byte the
     same (checked above), and the page edits a row in place (a miss reason, QuizScreen.missReason) and saves again. Given
     the database's copies, an edit made while this write was in flight went to an object the page no longer held, and the
     next save wrote the old reason back. The database's rows this window has trimmed away, and the other window's new
     rows, are the database's. */
  const shared=Math.min(il,is)+1;
  let value=stored.slice(0,is+1-shared).concat(local.slice(il+1-shared,il+1),stored.slice(is+1),mine);
  if(value.length>cap)value=value.slice(value.length-cap);
  return { value, upto: mine.length?mine[mine.length-1]:anchor };
}

/* saveSoon(env), flush(env) and log(q, grade, ok, mode, extra, env) were the page's saveLogSoon(), flushLog() and logReview()
   (E1, part 7e), handed LOG_ENV: the log saved a moment after the last row, or at once when the page hides, and a row
   written for an answer. Whether a save is waiting is this module's. */
/* The shared saveJSON path also handles explicit restore and undo. Only a
   save from this module may append to another window's history. The intent
   lives just for the synchronous call and never enters a row or a backup. */
const writing = new WeakMap();
function savingCap(rows){ return writing.get(rows); }
function persist(env){
  const rows=env.log();
  writing.set(rows,env.cap());
  try { env.saveJSON(env.key(),rows); }
  finally { writing.delete(rows); }
}
let logDirty=false, logTimer=null;
function saveSoon(env){
  /* AT ONCE BEFORE THE STORE HAS HYDRATED, as the ink is (src/ui/ink.js). A row waiting on the timer is in no store: when
     hydration lands, the page takes the log up from the store, and a row the store never saw was gone. Written now,
     before hydration, the store folds it into the database's log. */
  if(env.store&&!env.store().isHydrated()){ logDirty=true; flush(env); return; }
  logDirty=true;
  if(logTimer)return;
  logTimer=setTimeout(()=>{ logTimer=null; if(!logDirty)return; logDirty=false; persist(env); },1500);
}

function flush(env){
  if(logTimer){ clearTimeout(logTimer); logTimer=null; }
  if(logDirty){ logDirty=false; persist(env); }
}

function log(q,grade,ok,mode,extra,env){
  try{
    const a=env.S().answers[env.S().qIdx];
    append(env.log(),row(q,grade,ok,mode,extra,{card:env.S().srs[q.id],now:Date.now(),today:env.today(),ms:env.answerMs(),cf:a&&a.cf}),env.cap());
    env.saveSoon();
  }catch(_){}
}

/* THE LOG THE STORE HOLDS, AND ANY ROW STILL WAITING TO BE SAVED. The store says it has hydrated a few awaits before the
   page takes its stores up (Store.ready() still finishes its writes), and a row answered in that gap waits on the save
   timer, in no store. The page took the store's log in place of its own, and the timer then saved the log without that
   row. So the rows the store has not got are kept, after its own, in order. Only while a save is waiting: comparing every
   row of a long log at each launch would cost a launch on a cold iPad. */
function adopt(mine,stored){
  if(!logDirty||!Array.isArray(mine)||!mine.length) return stored;
  const str=r=>{ try{ return JSON.stringify(r); }catch(_){ return String(r); } };
  const have=new Set((stored||[]).map(str));
  const extra=mine.filter(r=>!have.has(str(r)));
  return extra.length?(Array.isArray(stored)?stored:[]).concat(extra):stored;
}

root.ReviewLog = { row, append, mergeTails, savingCap, saveSoon, flush, log, adopt };

})(typeof window !== 'undefined' ? window : this);
