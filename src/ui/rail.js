/* ═════════════════════════════════════════════
   rail.js — the pen's tool rail and the sticky notes on a question (docs/ROADMAP.md, E1).

   These were app/systole.html's buildRail(), railAction(), selectTool(), buildSticky(), addSticky() and paletteFor(); the page keeps
   each name as one line, handing in RAIL_ENV, so no caller, handler or suite changed (verify-readsize redraws the rail
   through the page's buildRail):

     buildRail(env)               the rail: put away, one pencil button (marked when the question has ink), redrawn only
                                  when that button would change; out, put away, pen, highlighter, eraser, a sticky note,
                                  the tool's colours while the pen or highlighter is in hand, and undo (the owner's ask of
                                  December 2026 for a simpler rail: Auto moved to Settings, the sizes and clear went). A
                                  colour picks the tool's colour and takes the pen up.
     railAction(a, env)           what each button does: put away and bring back, pen and highlighter (a second tap puts it
                                  down), the eraser, a note, and undo (the latest stroke on the question or a note);
                                  then the rail is drawn again.
     setAutoMin(v, env)           Settings' auto-minimise, kept, and its timer armed or stopped.
     selectTool(t, env)           a tool picked keeps the colour each tool last had.
     buildSticky(host, qid, n, env)
                                  one note: its text kept as it is typed and the box grown to it, handwriting on it with the
                                  pen (notePad), deleted with its x, dragged by its head onto its card or into the margin
                                  beside it (noteSpan), and kept where it is dropped.
     addSticky(env)               a new note beside the current question's card when the margin has room, else on its top
                                  right corner (notePlace), in the next colour, and focused.
     noteSpan(r, right, noteW, left), notePlace(r, right, count), strokesNear(ink, x, y, rad)
                                  the arithmetic of those, over plain numbers.
     palette(tool, hl, ink)       the colours a tool offers: the highlighter's (hl) for 'hl', the pen's (ink) for any
                                  other tool. It was the page's paletteFor(), which keeps its name and hands in
                                  HL_COLORS and INK_COLORS; the rail asks for it through env.paletteFor.

   icon is taken from env as a local, so the buttons' markup reads as the page's did and verify-ui-pure's scan of
   icon-only buttons still sees every one of them.

   env: T() (the tools' state), PencilFX(), penSeen(), setPenSeen(), toolColor() (each tool's last colour), INK(), NOTES(), NOTE_KEY(),
   NOTE_COLORS(), and the page's icon, currentQ, hasMarkup, railMin, paletteFor, syncInkMode, armAutoMinimize,
   disarmAutoMinimize, saveInkSoon, saveInkNow, repaintAll, saveJSON, drawNotes, attachNotes and refreshRail.

   document, localStorage, confirm, setTimeout and the clock are the browser's. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-rail-pure.js, over a rail and a card written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* A note can stand in a free margin, but never in a neighbouring grid column. A scrolling
   pane can end before the viewport does. Measure its inside edges in viewport pixels. */
const NOTE_W=184, NOTE_GAP=12, EDGE=8, NOTE_HEAD=36, NOTE_STEP=140;
function noteBounds(host,r){
  const width=document.documentElement.clientWidth||root.innerWidth||0;
  let left=EDGE, right=width-EDGE;
  if(host.closest&&host.closest('.reading-split .reading-columns')) return {left:r.left,right:r.right};
  for(let p=host.parentElement;p&&p!==document.body;p=p.parentElement){
    const style=getComputedStyle(p);
    if(style.display.endsWith('grid')&&style.gridTemplateColumns.trim().split(/\s+/).length>1)
      return {left:r.left,right:r.right};
    if(style.overflowX!=='visible'){
      const x=p.getBoundingClientRect().left+p.clientLeft;
      left=Math.max(left,x); right=Math.min(right,x+p.clientWidth);
    }
  }
  return {left,right};
}
/* Allowed left edges as shares of the card width. Without layout, stay on the card. */
function noteSpan(r,right,noteW,left=EDGE){
  const w=r.width||1, nw=noteW||NOTE_W;
  if(!(right>0)) return {lo:0, hi:Math.max(0,(w-nw)/w)};
  const lo=(left-r.left)/w;
  return {lo,hi:Math.max(lo,(right-nw-r.left)/w)};
}
function clampX(x,span){ return Math.min(span.hi,Math.max(span.lo,x)); }

/* Start beside the card if a whole note fits. Stack five deep and repeat, wrapping
   left when the next head would fall off a short card. Tight columns share the space. */
function notePlace(r,right,count){
  const w=r.width||1, h=r.height||1, i=count%5;
  const rows=Math.max(1,1+Math.floor((h-NOTE_HEAD-EDGE)/NOTE_STEP));
  const start=right-r.right>=NOTE_W+NOTE_GAP?w+NOTE_GAP:Math.max(0,w-NOTE_W-14);
  const col=Math.floor(i/rows), step=Math.min(NOTE_W+NOTE_GAP,start/Math.max(1,Math.floor(4/rows)));
  return {x:(start-col*step)/w, y:(EDGE+NOTE_STEP*(i%rows)+(step?0:col*NOTE_HEAD))/h};
}

/* Reading width can change independently of the screen. Reposition existing notes
   together so a resize neither rebuilds a focused textarea nor saves a temporary clamp. */
let pending=false;
function reflowNotes(){
  if(pending) return;
  pending=true;
  root.requestAnimationFrame(()=>{
    pending=false;
    document.querySelectorAll('.note-layer .sticky').forEach(el=>el.__placeNote());
  });
}
if(root.addEventListener){
  root.addEventListener('resize',reflowNotes);
  root.addEventListener('orientationchange',reflowNotes);
}
const noteObserver=root.ResizeObserver&&new root.ResizeObserver(reflowNotes);

/* Handwriting on a note. A stroke is a flat list of points [x0,y0,x1,y1,…] in CSS pixels from the note's body's top left,
   to a tenth of a pixel, kept in the note's own ink and saved with it. One pointer owns a stroke until lifted or
   cancelled. A Pencil writes at once. Touch waits until the Pencil has been idle for the palm window, then types.
   Without a Pencil the pen button lets a finger or mouse write. The rail eraser works in either mode. */
function drawNoteStroke(g,s){
  if(!s||s.length<2) return;
  g.beginPath(); g.moveTo(s[0],s[1]);
  if(s.length===2){ g.arc(s[0],s[1],1.1,0,Math.PI*2); g.fill(); return; }
  for(let i=2;i<s.length-2;i+=2){ const mx=(s[i]+s[i+2])/2, my=(s[i+1]+s[i+3])/2; g.quadraticCurveTo(s[i],s[i+1],mx,my); }
  g.lineTo(s[s.length-2],s[s.length-1]); g.stroke();
}
/* The strokes of a note that pass within rad of (x, y). */
function strokesNear(ink,x,y,rad){
  const r2=rad*rad, out=[];
  (ink||[]).forEach((s,i)=>{ for(let k=0;k<s.length;k+=2){ const dx=s[k]-x, dy=s[k+1]-y; if(dx*dx+dy*dy<=r2){ out.push(i); break; } } });
  return out;
}
/* Only the current session knows the order across hosts. Keep references to strokes,
   so local undo, erasing, deleting a note or restoring a backup cannot undo a different
   stroke. Older data has an order within each layer only. */
const actions=new Map();
function recordStroke(qid,action){
  if(!actions.has(qid)) actions.set(qid,[]);
  actions.get(qid).push(action);
}
function undoTarget(qid,env){
  const notes=env.NOTES()[qid]||[], ink=env.INK(), stack=actions.get(qid);
  while(stack&&stack.length){
    const a=stack[stack.length-1];
    const strokes=a.kind==='card'?ink[a.key]:notes.includes(a.note)&&a.note.ink;
    if(strokes&&strokes[strokes.length-1]===a.stroke) return a;
    stack.pop();
  }
  const key=Object.keys(ink).reverse().find(k=>k.startsWith(qid+':')&&ink[k].length);
  if(key) return {kind:'card',key};
  const note=notes.slice().reverse().find(n=>n.ink&&n.ink.length);
  return note?{kind:'note',note}:null;
}
function undoStroke(qid,env){
  const a=undoTarget(qid,env);
  if(!a) return;
  if(a.kind==='note'){
    a.note.ink.pop();
    if(!a.note.ink.length) delete a.note.ink;
    env.saveJSON(env.NOTE_KEY(),env.NOTES());
  }else{
    const strokes=env.INK()[a.key];
    strokes.pop();
    if(!strokes.length) delete env.INK()[a.key];
    env.saveInkSoon();
  }
  env.repaintAll();
}

function notePad(el,qid,n,env){
  const body=el.querySelector('.sticky-body'), pad=el.querySelector('.sticky-pad'), ta=el.querySelector('textarea');
  const wbtn=el.querySelector('.sticky-write'), ubtn=el.querySelector('.sticky-undo');
  const save=()=>env.saveJSON(env.NOTE_KEY(),env.NOTES());
  let writing=false, live=null, erasing=false, pointer=null;
  const paint=()=>{
    const w=body.clientWidth, h=body.clientHeight; if(!w||!h||!pad.getContext) return;
    const d=(typeof window!=='undefined'&&window.devicePixelRatio)||1, W=Math.round(w*d), H=Math.round(h*d);
    if(pad.width!==W||pad.height!==H){ pad.width=W; pad.height=H; }
    const g=pad.getContext('2d'); if(!g) return;
    g.setTransform(d,0,0,d,0,0); g.clearRect(0,0,w,h);
    const c=(typeof getComputedStyle==='function'&&getComputedStyle(el).color)||'black';
    g.strokeStyle=c; g.fillStyle=c; g.lineWidth=2; g.lineCap='round'; g.lineJoin='round';
    (n.ink||[]).forEach(s=>drawNoteStroke(g,s)); if(live) drawNoteStroke(g,live);
  };
  /* The undo shows only with something to undo; a note written on hides its placeholder, which would show through. */
  const showUndo=()=>{ const has=!!(n.ink&&n.ink.length); if(ubtn) ubtn.hidden=!has; el.classList.toggle('inked',has); };
  const setWriting=v=>{
    writing=v; el.classList.toggle('writing',v);
    if(wbtn) wbtn.setAttribute('aria-pressed',v?'true':'false');
    ta.readOnly=v; if(v&&ta.blur) ta.blur();
  };
  const at=e=>{ const r=body.getBoundingClientRect(); return [Math.round((e.clientX-r.left)*10)/10, Math.round((e.clientY-r.top)*10)/10]; };
  const rub=p=>{ const hit=strokesNear(n.ink,p[0],p[1],10); if(!hit.length) return;
    n.ink=n.ink.filter((_,i)=>hit.indexOf(i)<0); if(!n.ink.length) delete n.ink; paint(); showUndo(); };
  const markPen=e=>{ if(e.pointerType==='pen') env.setPenSeen(); };
  const begin=e=>{
    pointer=e.pointerId;
    if(pad.setPointerCapture) pad.setPointerCapture(pointer);
    const p=at(e); erasing=!!env.T().erase;
    if(erasing){ rub(p); return; }
    live=p; paint();
  };
  const end=e=>{
    if(e.pointerId!==pointer) return;
    markPen(e);
    pointer=null;
    if(erasing){ erasing=false; save(); env.refreshRail(); return; }
    if(e.type==='pointercancel'){ live=null; paint(); return; }
    (n.ink=n.ink||[]).push(live);
    recordStroke(qid,{kind:'note',note:n,stroke:live});
    live=null; save(); paint(); showUndo(); env.refreshRail();
  };
  body.addEventListener('pointerdown',e=>{
    const touch=e.pointerType==='touch';
    if(pointer!==null||(touch&&env.penSeen()&&Date.now()-env.penSeen()<=root.Ink.PALM_MS)){
      e.preventDefault(); return;
    }
    markPen(e);
    if(!env.T().erase){
      if(e.pointerType==='pen'&&!writing) setWriting(true);
      if(!writing) return;
      if(touch&&env.penSeen()){ setWriting(false); ta.focus(); return; }
    }
    e.preventDefault(); begin(e);
  });
  pad.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer) return;
    markPen(e);
    if(erasing){ rub(at(e)); return; }
    const p=at(e); live.push(p[0],p[1]); paint();
  });
  pad.addEventListener('pointerup',end); pad.addEventListener('pointercancel',end);
  if(wbtn) wbtn.addEventListener('click',()=>{ setWriting(!writing); if(!writing&&ta.focus) ta.focus(); });
  if(ubtn) ubtn.addEventListener('click',()=>{ if(!n.ink||!n.ink.length) return; n.ink.pop(); if(!n.ink.length) delete n.ink; save(); paint(); showUndo(); env.refreshRail(); });
  showUndo();
  return {paint, setWriting, writing:()=>writing};
}

function buildSticky(host,qid,n,env){
  const icon=env.icon;
  const el=document.createElement('div');
  el.className='sticky'+(n.color?' '+n.color:'');
  const spanFor=r=>{
    const bounds=noteBounds(host,r);
    return noteSpan(r,bounds.right,el.offsetWidth||NOTE_W,bounds.left);
  };
  let drawnX;
  el.__placeNote=()=>{
    drawnX=clampX(n.x,spanFor(host.getBoundingClientRect()));
    el.style.left=(drawnX*100)+'%';
  };
  el.__placeNote();
  el.style.top=(n.y*100)+'%';
  el.innerHTML=`<div class="sticky-head"><span class="sticky-grip"></span>
    <button class="sticky-tool sticky-write" aria-label="Write on this note with the pen" aria-pressed="false">${icon('pencil','icon-sm')}</button>
    <button class="sticky-tool sticky-undo" aria-label="Undo the last handwriting">${icon('rotate-ccw','icon-sm')}</button>
    <button class="sticky-x" aria-label="Delete note">${icon('x','icon-sm')}</button></div>
    <div class="sticky-body"><textarea rows="3" placeholder="Type, or write with the pen…"></textarea><canvas class="sticky-pad" aria-hidden="true"></canvas></div>`;
  const ta=el.querySelector('textarea');
  ta.value=n.text||'';
  const pad=notePad(el,qid,n,env);
  const grow=()=>{ta.style.height='auto';ta.style.height=ta.scrollHeight+'px'; pad.paint();};
  ta.addEventListener('input',()=>{ n.text=ta.value; grow(); env.saveJSON(env.NOTE_KEY(),env.NOTES()); });
  setTimeout(grow,0);
  el.querySelector('.sticky-x').addEventListener('click',()=>{
    env.NOTES()[qid]=(env.NOTES()[qid]||[]).filter(x=>x.id!==n.id);
    if(!env.NOTES()[qid].length) delete env.NOTES()[qid];
    env.saveJSON(env.NOTE_KEY(),env.NOTES()); env.drawNotes(host,qid); env.refreshRail();
  });
  const head=el.querySelector('.sticky-head');
  let drag=null;
  head.addEventListener('pointerdown',e=>{
    /* The note's buttons live in this header, and a press that began on one is a click on it. Capturing the pointer here sent
       the release to the header, so the click landed on the header: the x answered a script's .click() and nothing a
       finger, a Pencil or a mouse did. */
    if(e.target.closest&&e.target.closest('button')) return;
    head.setPointerCapture(e.pointerId);
    const r=host.getBoundingClientRect();
    drag={dx:e.clientX-(drawnX*r.width)-r.left, dy:e.clientY-(n.y*r.height)-r.top, r, span:spanFor(r)};
    e.preventDefault();
  });
  head.addEventListener('pointermove',e=>{
    if(!drag)return;
    n.x=drawnX=clampX((e.clientX-drag.r.left-drag.dx)/drag.r.width,drag.span);
    n.y=Math.min(.94,Math.max(0,(e.clientY-drag.r.top-drag.dy)/drag.r.height));
    el.style.left=(n.x*100)+'%'; el.style.top=(n.y*100)+'%';
  });
  const stop=()=>{ if(drag){drag=null; env.saveJSON(env.NOTE_KEY(),env.NOTES());} };
  head.addEventListener('pointerup',stop); head.addEventListener('pointercancel',stop);
  return el;
}
function addSticky(env){
  const q=env.currentQ(); if(!q)return;
  const host=document.querySelector('.q-card.ink-host')||document.querySelector('.q-card');
  if(!host)return;
  const list=(env.NOTES()[q.id]=env.NOTES()[q.id]||[]);
  const r=host.getBoundingClientRect();
  const at=notePlace(r,noteBounds(host,r).right,list.length);
  list.push({
    id:'n'+Date.now().toString(36), x:at.x, y:at.y,
    text:'', color:env.NOTE_COLORS()[list.length%env.NOTE_COLORS().length]});
  env.saveJSON(env.NOTE_KEY(),env.NOTES());
  if(host.__noteLayer) env.drawNotes(host,q.id); else { env.attachNotes(host,q.id); }
  env.refreshRail();
  const last=host.querySelector('.note-layer .sticky:last-child textarea');
  if(last)last.focus();
}

function buildRail(env){
  const icon=env.icon;
  let rail=document.getElementById('rail');
  if(!rail){
    rail=document.createElement('div'); rail.id='rail'; rail.className='tool-rail hidden';
    document.body.appendChild(rail);
  }
  rail.classList.toggle('mini',env.T().min);
  if(env.T().min){
    const n=(()=>{const q=env.currentQ();return q&&env.hasMarkup(q.id);})();
    const html=`<button class="tool rail-open${n?' has-ink':''}" data-a="expand"
        title="Annotation tools" aria-label="Show annotation tools">${icon('pencil')}</button>`;
    /* Every draw of a screen asks for the rail, and a rail already as it should be is left alone: a new button runs its
       entrance, so the pencil popped again on every answer and every question. */
    if(rail.__html!==html){
      rail.__html=html; rail.innerHTML=html;
      rail.querySelector('[data-a]').onclick=()=>env.railMin(false);
    }
    return rail;
  }
  rail.__html=null;
  /* Four tools and undo (the owner's ask, December 2026: "a pen, an eraser, a highlighter and sticky notes"). The colours
     show only while the pen or the highlighter is in hand, and are that tool's. */
  const T=env.T(), inHand=T.active&&!T.erase&&(T.tool==='pen'||T.tool==='hl');
  rail.innerHTML=`
    <button class="tool rail-min" data-a="min" title="Put the tools away" aria-label="Put the tools away">${icon('chevron-down')}</button>
    <div class="tool-sep"></div>
    <button class="tool${T.active&&!T.erase&&T.tool==='pen'?' on':''}" data-a="pen" title="Pen" aria-label="Pen">${icon('pencil')}</button>
    <button class="tool${T.active&&!T.erase&&T.tool==='hl'?' on':''}" data-a="hl" title="Highlighter" aria-label="Highlighter">${icon('highlighter')}</button>
    <button class="tool danger${T.erase?' on':''}" data-a="erase" title="Eraser" aria-label="Eraser">${icon('eraser')}</button>
    <button class="tool" data-a="note" title="Sticky note" aria-label="Sticky note">${icon('sticky-note')}</button>
    ${inHand?`<div class="tool-sep"></div>
    <div class="swatches">${env.paletteFor(T.tool).map(c=>
      `<span class="sw${T.color===c?' on':''}" data-c="${c}" style="background:${c}"></span>`).join('')}</div>`:''}
    <div class="tool-sep"></div>
    <button class="tool" data-a="undo" title="Undo" aria-label="Undo">${icon('rotate-ccw')}</button>`;
  rail.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>railAction(b.dataset.a,env));
  rail.querySelectorAll('[data-c]').forEach(s=>s.onclick=()=>{
    T.color=s.dataset.c; env.toolColor()[T.tool]=T.color;
    T.erase=false; T.active=true; buildRail(env); env.syncInkMode();
  });
  return rail;
}

function selectTool(t,env){
  if(env.T().tool!==t){ env.toolColor()[env.T().tool]=env.T().color; env.T().tool=t; env.T().color=env.toolColor()[t]||env.paletteFor(t)[0]; }
  env.T().erase=false; env.T().active=true;
}
function railAction(a,env){
  if(a==='min'){ env.disarmAutoMinimize(); env.railMin(true); return; }
  if(a==='expand'){ env.railMin(false); return; }
  if(a==='pen'||a==='hl'){
    if(env.T().active&&!env.T().erase&&env.T().tool===a){ env.T().active=false; }
    else selectTool(a,env);
  }
  else if(a==='erase'){ env.T().erase=!env.T().erase; env.T().active=env.T().erase||env.T().active; }
  else if(a==='note'){ addSticky(env); }
  else if(a==='undo'){
    const q=env.currentQ(); if(!q)return;
    undoStroke(q.id,env);
  }
  buildRail(env); env.syncInkMode(); env.armAutoMinimize();
}

function palette(tool,hl,ink){ return tool==='hl'?hl:ink; }

/* Moved from the page in E1, part 7i, each as it stood (undoing the renames gives back the shell's text exactly), handed
   PEN_ENV: the rail minimised after a still pen and on demand, a host's sticky notes, the rail drawn again, the pen's mode on
   each host, whether the pencil's tools are offered, and the rail shown only on a question with the tools on. autoMinTimer
   stays the page's (verify-polish reads it), reached through env's getter and setter. */
function armAutoMinimize(env){
  env.disarmAutoMinimize();
  if(!env.T().autoMin||env.T().min) return;
  env.autoMinTimer=env.PencilFX().armAutoMinimize(2400,()=>{ if(env.T().autoMin&&!env.T().min) env.railMin(true); });
}

function disarmAutoMinimize(env){ if(env.autoMinTimer){ clearTimeout(env.autoMinTimer); env.autoMinTimer=null; } }

/* Auto-minimise on or off, kept for the next launch, and the timer with it: Settings' choice since the rail lost its Auto button. */
function setAutoMin(v,env){
  env.T().autoMin=!!v;
  try{localStorage.setItem('accsap12.autominimize',v?'1':'0');}catch(_){}
  if(v) env.armAutoMinimize(); else env.disarmAutoMinimize();
}

function railMin(v,env){ env.T().min=v; if(!v)env.T().active=env.T().active;
  try{localStorage.setItem('accsap12.railmin',v?'1':'0');}catch(_){}
  if(v){env.T().active=false;env.syncInkMode();} env.buildRail(); }

function attachNotes(host,qid,env){
  if(!host||host.__notes)return;
  host.__notes=qid; host.classList.add('ink-host');
  const layer=document.createElement('div');
  layer.className='note-layer'; host.appendChild(layer);
  host.__noteLayer=layer;
  env.drawNotes(host,qid);
}

function drawNotes(host,qid,env){
  const layer=host.__noteLayer; if(!layer)return;
  layer.innerHTML='';
  const list=env.NOTES()[qid]||[];
  /* A card with notes lets them stand in the margin beside it (app/css/refinements.css, .q-card.has-notes). */
  if(host.classList) host.classList.toggle('has-notes',list.length>0);
  if(noteObserver){ if(list.length) noteObserver.observe(host); else noteObserver.unobserve(host); }
  list.forEach(n=>layer.appendChild(env.buildSticky(host,qid,n)));
}

function refreshRail(env){ if(document.getElementById('rail')) env.buildRail(); }

function syncInkMode(env){
  document.querySelectorAll('.ink-host').forEach(h=>{
    if(env.T().active&&h.__make)h.__make();
    h.classList.toggle('ink-on',env.T().active);
    h.classList.toggle('erasing',env.T().erase);
  });
}

function pencilOn(env){ return env.displaySettings().pencil==='on'; }

function syncRailShown(env){
  const rail=document.getElementById('rail'); if(!rail) return;
  rail.classList.toggle('hidden',env.S().screen!=='quiz'||!env.pencilOn());
  if(!env.pencilOn()&&(env.T().active||env.T().erase)){ env.T().active=false; env.T().erase=false; env.syncInkMode(); env.buildRail(); }
}

root.Rail = { recordStroke, buildRail, railAction, selectTool, setAutoMin, buildSticky, addSticky, palette, noteSpan, notePlace, strokesNear, armAutoMinimize, disarmAutoMinimize, railMin, attachNotes, drawNotes, refreshRail, syncInkMode, pencilOn, syncRailShown };

})(typeof window !== 'undefined' ? window : this);
