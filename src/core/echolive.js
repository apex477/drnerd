/* ═════════════════════════════════════════════
   echolive.js — Echo Studio's hybrid physiology: named hearts stay the baked
   circulation beats; a change of rate, preload, afterload, contractility or
   rhythm is solved again from the same engine and installed as the beat the
   picture reads.

     recipe(id)                 the engine settings tools/echo-bake.js uses
     defaults()                 the controls at rest: 75/min, sinus, multipliers of 1
     changed(over)              true when those controls are not at rest
     solve(id, over)            Circulation.simulate of that recipe with the changes
     pack(run, beats, n)        the channels EchoHeart.beat() reads
     apply(id, over)            solve and EchoHeart.useBeat, or clear when unchanged
     clear(id)                  restore the baked beat
     snapshot(id)               the installed beat's identity: baked or live, hr, rhythm

   Gain is not a parameter here: display gain must never enter this file.
   Pure: no DOM. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const Circulation = root.Circulation || (typeof require === 'function' ? require('./circulation.js').Circulation : null);
const EchoHeart = root.EchoHeart || (typeof require === 'function' ? require('./echoheart.js').EchoHeart : null);

const N = 64, SECONDS = 40, DT = 0.0005;
const CHANNELS = ['vlv', 'vrv', 'vla', 'vra', 'zmv', 'zav', 'ztv', 'zpv', 'umv', 'uav', 'utr', 'upv'];
const REST = { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1 };

function deep(a, b) {
  const o = Object.assign({}, a);
  for (const k of Object.keys(b || {})) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deep(a[k] || {}, b[k]) : b[k];
  return o;
}
function recipe(id) {
  const c = EchoHeart.CASES[id] || EchoHeart.CASES.normal;
  const p = deep(deep(EchoHeart.BASE, c.from ? Circulation.PRESETS[c.from] : {}), c.engine);
  return c.beats ? p : deep(p, { resp: { depth: 0 } });
}
function defaults() { return Object.assign({}, REST); }
function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }
function clean(over) {
  const o = over || {};
  return {
    hr: Math.max(40, Math.min(140, num(o.hr, REST.hr))),
    preload: Math.max(0.6, Math.min(1.6, num(o.preload, REST.preload))),
    afterload: Math.max(0.6, Math.min(1.8, num(o.afterload, REST.afterload))),
    contractility: Math.max(0.5, Math.min(1.8, num(o.contractility, REST.contractility))),
    rhythm: o.rhythm === 'afib' ? 'afib' : 'sinus',
    seed: Math.max(1, Math.round(num(o.seed, REST.seed))),
  };
}
function changed(over) {
  const o = clean(over);
  return o.hr !== REST.hr || o.preload !== REST.preload || o.afterload !== REST.afterload || o.contractility !== REST.contractility || o.rhythm !== REST.rhythm;
}
function settings(id, over) {
  const o = clean(over), base = recipe(id), p = deep(base, {});
  p.hr = o.hr;
  p.stressed = (base.stressed || Circulation.NORMAL.stressed) * o.preload;
  p.sys = deep(p.sys || Circulation.NORMAL.sys, { r: (base.sys && base.sys.r || Circulation.NORMAL.sys.r) * o.afterload });
  p.lv = deep(p.lv || Circulation.NORMAL.lv, { ees: (base.lv && base.lv.ees || Circulation.NORMAL.lv.ees) * o.contractility });
  p.rhythm = o.rhythm;
  p.seed = o.seed;
  return p;
}
function channels(run, beats, n, beatSec) {
  const V = run.p.valves, through = (q, area, z) => q > 0 ? q / (area * Math.max(0.3, z)) / 100 : 0, across = (up, down) => Math.sqrt(Math.max(0, up - down) / 4);
  const ch = {};
  CHANNELS.forEach(name => { ch[name] = { a: new Float32Array(beats * n), lo: Infinity, hi: -Infinity }; });
  const take = Math.min(run.t.length, beats * n);
  for (let i = 0; i < take; i++) {
    const row = {
      vlv: run.v.lv[i], vrv: run.v.rv[i], vla: run.v.la[i], vra: run.v.ra[i],
      zmv: run.zmv[i], zav: run.zav[i], ztv: run.ztv[i], zpv: run.zpv[i],
      umv: run.qmv[i] > 0 ? through(run.qmv[i], V.mitral[0], run.zmv[i]) : V.mitral[1] ? -across(run.plv[i], run.pla[i]) : 0,
      uav: run.qav[i] > 0 ? through(run.qav[i], V.aortic[0], run.zav[i]) : V.aortic[1] && run.zav[i] < 0.05 ? -across(run.pao[i], run.plv[i]) : 0,
      utr: across(run.prv[i], run.pra[i]),
      upv: run.qpv[i] > 0 ? through(run.qpv[i], V.pulmonic[0], run.zpv[i]) : V.pulmonic[1] && run.zpv[i] < 0.05 ? -across(run.ppa[i], run.prv[i]) : 0,
    };
    CHANNELS.forEach(name => {
      ch[name].a[i] = row[name];
      if (row[name] < ch[name].lo) ch[name].lo = row[name];
      if (row[name] > ch[name].hi) ch[name].hi = row[name];
    });
  }
  return { n: beats * n, beats, beatSec, hr: 60 / beatSec, rhythm: run.rhythm || 'sinus', ch };
}
function solve(id, over) {
  if (!Circulation) throw new Error('Circulation is not loaded');
  const beats = ((EchoHeart.CASES[id] || {}).beats) || (clean(over).rhythm === 'afib' ? 5 : 1);
  const p = settings(id, over), beatSec = 60 / p.hr;
  const every = Math.max(1, Math.round(beatSec / N / DT));
  const run = Circulation.simulate(p, { seconds: SECONDS, dt: DT, keep: beats * beatSec, every });
  if (run.t.length < beats * N) throw new Error(id + ': the engine gave ' + run.t.length + ' samples');
  return channels(run, beats, N, beatSec);
}
function apply(id, over) {
  if (!changed(over)) { clear(id); return { baked: true, id, hr: 75, rhythm: 'sinus' }; }
  const packed = solve(id, over);
  EchoHeart.useBeat(id, packed);
  return { baked: false, id, hr: packed.hr, rhythm: packed.rhythm, beats: packed.beats };
}
function clear(id) {
  if (id) EchoHeart.useBeat(id, null);
  else Object.keys(EchoHeart.CASES).forEach(k => EchoHeart.useBeat(k, null));
}
function snapshot(id) {
  const b = EchoHeart.beat(id || 'normal');
  return { id: id || 'normal', baked: !b.rhythm || (b.hr === 75 && (!b.rhythm || b.rhythm === 'sinus') && b.beatSec === 0.8), hr: b.hr || 75, rhythm: b.rhythm || 'sinus', beats: b.beats, beatSec: b.beatSec || 0.8 };
}

root.EchoLive = { recipe, defaults, changed, clean, settings, solve, pack: channels, apply, clear, snapshot, REST, CHANNELS };
})(typeof window !== 'undefined' ? window : module.exports);
