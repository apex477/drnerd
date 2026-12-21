#!/usr/bin/env node
'use strict';
/*
 * Where a personal API key is kept (roadmap T05), in bare Node.
 *
 *   node tests/verify-aikeys-pure.js
 *
 * src/core/aikeys.js over stand-in stores, and its wiring, read with comments
 * blanked (tests/_source.js) and run: every write of accsap12.ai, which is
 * Progress.write, goes through keepSession() and forStorage() or is refused,
 * and the settings are read through load(). tests/verify-aikeys.js holds the same in
 * the real app. Every key here is invented.
 */
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const { AiKeys } = require('../src/core/aikeys.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v);
const store = (refuse) => {
  const m = new Map();
  return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { if (refuse) throw new Error('refused'); m.set(k, String(v)); }, removeItem: k => m.delete(k) };
};

head('what reaches each store');
{
  const ai = { provider: 'gemini', gemini: { key: 'AIzaS', model: 'm' }, other: { key: 'sk-R', model: 'x', remember: true }, claude: { models: {} } };
  const out = AiKeys.forStorage(ai);
  ok('a key not remembered is blank in what localStorage gets', out.gemini.key === '' && out.gemini.model === 'm');
  ok('a remembered key is kept', out.other.key === 'sk-R');
  ok('the settings in use are not changed', ai.gemini.key === 'AIzaS');
  ok('a slot with no key is left as it is', JSON.stringify(out.claude) === '{"models":{}}');
  const s = store();
  ok('the session store gets the keys not remembered, and only those', AiKeys.keepSession(ai, s) && s.getItem(AiKeys.SESSION_KEY) === '{"gemini":"AIzaS"}');
  ai.gemini.key = '';
  AiKeys.keepSession(ai, s);
  ok('and none once there are none', s.getItem(AiKeys.SESSION_KEY) === null);
  ok('a session store that refuses says so', AiKeys.keepSession({ gemini: { key: 'k' } }, store(true)) === false);
}

head('the settings read at launch');
{
  const s = store();
  s.setItem(AiKeys.SESSION_KEY, '{"gemini":"AIzaS"}');
  const a = AiKeys.load({ provider: 'gemini', gemini: { key: '', model: 'm', remember: false } }, s);
  ok('this session\'s key is put back', a.ai.gemini.key === 'AIzaS' && !a.migrated);
  const b = AiKeys.load({ gemini: { key: '', model: 'm' } }, store());
  ok('a new session has none', b.ai.gemini.key === '');
  const c = AiKeys.load({ gemini: { key: 'AIzaOLD', model: 'm' } }, store());
  ok('a key saved before this choice existed is kept, remembered by migration', c.migrated && c.ai.gemini.key === 'AIzaOLD' && c.ai.gemini.remember === true && c.ai.gemini.rememberedBy === 'migration');
  const d = AiKeys.load({ gemini: { key: 'AIzaKEPT', model: 'm', remember: true } }, s);
  ok('a remembered key is not replaced by a session one', d.ai.gemini.key === 'AIzaKEPT' && !d.migrated);
  const bad = store(); bad.setItem(AiKeys.SESSION_KEY, '{not json');
  ok('an unreadable session copy is no key, not a throw', AiKeys.load({ gemini: { key: '' } }, bad).ai.gemini.key === '');
  ok('where a key is: the device, the session or none', AiKeys.where(d.ai, 'gemini') === 'device' && AiKeys.where(a.ai, 'gemini') === 'session' && AiKeys.where(b.ai, 'gemini') === 'none');
}

head('removal, read back');
{
  const local = store(), session = store();
  local.setItem(AiKeys.CFG_KEY, JSON.stringify({ gemini: { key: '', model: 'm' } }));
  ok('in neither store: gone', AiKeys.gone('gemini', local, session));
  session.setItem(AiKeys.SESSION_KEY, '{"gemini":"AIzaS"}');
  ok('still in the session: not gone', !AiKeys.gone('gemini', local, session));
  session.removeItem(AiKeys.SESSION_KEY);
  local.setItem(AiKeys.CFG_KEY, JSON.stringify({ gemini: { key: 'AIzaR', remember: true } }));
  ok('still on the device: not gone', !AiKeys.gone('gemini', local, session));
  local.setItem(AiKeys.CFG_KEY, '{not json');
  ok('a device copy that cannot be read is not called gone', !AiKeys.gone('gemini', local, session));
}

head('the page writes and reads the settings only through it');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const prog = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'progress.js'), 'utf8'));
  const write = (prog.match(/function write\(k,v,env\)\{[\s\S]*?\n\}/) || [''])[0];
  ok('Progress.write, the page\'s saveJSON, writes forStorage\'s copy, and keeps the session copy only once that has landed',
    /if\(k==='accsap12\.ai'&&v&&typeof v==='object'\)\{[\s\S]*?ai=v; v=root\.AiKeys\.forStorage\(v\);[\s\S]*?saved=env\.store\(\)\.set\(k,v\);[\s\S]*?const kept=!\(saved&&ai\)\|\|root\.AiKeys\.keepSession\(ai,root\.AiKeys\.session\(\)\);[\s\S]*?return saved&&kept;/.test(write), write.slice(0, 160));
  ok('and, without AiKeys in the page, writes nothing', /if\(!root\.AiKeys\)\{ env\.warn\(\); return false; \}/.test(write));
  ok('saveJSON is that write', /\nfunction saveJSON\(k,v\)\{ return Progress\.write\(k,v,PROGRESS_ENV\); \}/.test(page));
  const ak = page.indexOf('@@SLOT[src:src/core/aikeys.js]@@'), pg = page.indexOf('@@SLOT[src:src/core/progress.js]@@'), first = page.search(/\nconst AI_LOADED=/);
  ok('AiKeys is in the page before Progress and before the settings are read', ak >= 0 && ak < pg && ak < first && page.split('@@SLOT[src:src/core/aikeys.js]@@').length === 2, [ak, pg, first].join(' '));
  ok('the settings are read through load()', /let AI = AI_LOADED\.ai;/.test(page) && /AiKeys\.load\(loadJSON\(AI_CFG, AI_DEFAULT\),AiKeys\.session\(\)\)/.test(page));
  const direct = [...page.matchAll(/localStorage\.setItem\(\s*(?:AI_CFG|'accsap12\.ai')/g)].length;
  ok('and nothing in the page writes accsap12.ai to localStorage directly', direct === 0, String(direct));
  const mods = ['src/app/apexsetup.js', 'src/app/settings.js', 'src/core/apexwire.js'].filter(f =>
    /localStorage\.setItem\(\s*(?:env\.AI_CFG\(\)|cfg|'accsap12\.ai')/.test(blankComments(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))));
  ok('nor do the modules that change it', mods.length === 0, mods.join(' '));
}

head('the write itself, run');
{
  /* In Node each file's root is its exports: AiKeys is what Progress's root holds, sessionStorage what AiKeys's does. */
  const P = require('../src/core/progress.js'), K = require('../src/core/aikeys.js'), { Progress } = P;
  const saved = {}, warned = [];
  const env = { store: () => ({ set: (k, v) => { saved[k] = JSON.stringify(v); return true; } }), seen: () => ({}), warn: () => warned.push(1) };
  const s = store(); K.sessionStorage = s; P.AiKeys = AiKeys;
  try {
    const ai = { gemini: { key: 'AIzaW', model: 'm' } };
    ok('a key not remembered reaches the session store, not the write', Progress.write('accsap12.ai', ai, env) && JSON.parse(saved['accsap12.ai']).gemini.key === '' && s.getItem(AiKeys.SESSION_KEY) === '{"gemini":"AIzaW"}' && ai.gemini.key === 'AIzaW', saved['accsap12.ai']);
    delete P.AiKeys;
    delete saved['accsap12.ai'];
    ok('without AiKeys nothing is written, and the failure is said', Progress.write('accsap12.ai', ai, env) === false && !('accsap12.ai' in saved) && warned.length === 1);
  } finally { delete P.AiKeys; delete K.sessionStorage; }
}

head('#748 review: the session copy changes only once the device holds the settings');
{
  const P = require('../src/core/progress.js'), K = require('../src/core/aikeys.js'), { Progress } = P;
  const device = { m: new Map(), refuse: null };
  const env = { store: () => ({ set: (k, v) => {
      if (device.refuse === 'throw') throw new Error('QuotaExceededError');
      if (device.refuse) return false;
      device.m.set(k, JSON.stringify(v)); return true; } }), seen: () => ({}), warn: () => {} };
  const s = store(); K.sessionStorage = s; P.AiKeys = AiKeys;
  const write = ai => { try { return Progress.write(AiKeys.CFG_KEY, ai, env); } catch (_) { return 'threw'; } };
  try {
    const ai = { provider: 'gemini', gemini: { key: 'AIzaSESSION', model: 'm' }, other: { key: 'sk-KEEP', model: 'x', remember: true } };
    ok('(a session-only key is kept for the session)', write(ai) === true && s.getItem(AiKeys.SESSION_KEY) === '{"gemini":"AIzaSESSION"}');
    device.refuse = true;
    const promoted = { ...ai, gemini: { ...ai.gemini, remember: true } };
    const r = write(promoted);
    ok('Remember that the device refuses: the write says so', r === false, String(r));
    ok('and the session still holds the working key', s.getItem(AiKeys.SESSION_KEY) === '{"gemini":"AIzaSESSION"}', String(s.getItem(AiKeys.SESSION_KEY)));
    const reread = AiKeys.load(JSON.parse(device.m.get(AiKeys.CFG_KEY)), s).ai;
    ok('so the same tab, reloaded, has its connection, and the device no key it was not given', reread.gemini.key === 'AIzaSESSION' && reread.gemini.remember !== true && reread.other.key === 'sk-KEEP', show(reread.gemini));
    device.refuse = 'throw';
    const thrown = write(promoted);
    ok('a store that throws: the write answers false rather than throwing', thrown === false, String(thrown));
    ok('and keeps the session copy too', s.getItem(AiKeys.SESSION_KEY) === '{"gemini":"AIzaSESSION"}');
    device.refuse = null;
    ok('the retry lands: the key on the device, the session copy gone, the other provider kept', write(promoted) === true &&
      JSON.parse(device.m.get(AiKeys.CFG_KEY)).gemini.key === 'AIzaSESSION' && s.getItem(AiKeys.SESSION_KEY) === null && JSON.parse(device.m.get(AiKeys.CFG_KEY)).other.key === 'sk-KEEP');
    const refusing = store(true); K.sessionStorage = refusing;
    ok('a session store that refuses makes the write say so', write({ provider: 'gemini', gemini: { key: 'AIzaNEW', model: 'm' } }) === false);
    /* The other direction (#748's second review): a remembered key, Remember
       unticked, and a session store that refuses. The device must not have been
       blanked first. */
    device.m.set(AiKeys.CFG_KEY, JSON.stringify({ provider: 'gemini', gemini: { key: 'AIzaSESSION', model: 'm', remember: true }, other: { key: 'sk-KEEP', model: 'x', remember: true } }));
    const before = device.m.get(AiKeys.CFG_KEY);
    ok('(the device holds the remembered key)', JSON.parse(before).gemini.key === 'AIzaSESSION' && JSON.parse(before).gemini.remember === true);
    const r2 = write({ ...promoted, gemini: { key: 'AIzaSESSION', model: 'm', remember: false } });
    ok('Remember unticked that the session refuses: the write says so', r2 === false, String(r2));
    ok('and the device is unchanged, so the key is still there after a reload', device.m.get(AiKeys.CFG_KEY) === before &&
      AiKeys.load(JSON.parse(device.m.get(AiKeys.CFG_KEY)), refusing).ai.gemini.key === 'AIzaSESSION');
    const garbled = store(); garbled.setItem(AiKeys.SESSION_KEY, '{not json'); K.sessionStorage = garbled;
    ok('a session copy that cannot be parsed is replaced, not a reason to refuse', write({ provider: 'gemini', gemini: { key: 'AIzaFRESH', model: 'm' } }) === true &&
      garbled.getItem(AiKeys.SESSION_KEY) === '{"gemini":"AIzaFRESH"}', String(garbled.getItem(AiKeys.SESSION_KEY)));
    const s2 = store(); s2.setItem(AiKeys.SESSION_KEY, '{"gemini":"AIzaOLD"}'); K.sessionStorage = s2; device.refuse = true;
    write({ provider: 'gemini', gemini: { key: 'AIzaNEWER', model: 'm' } });
    ok('a session-only key replaced while the device refuses: the session holds the new key, not the old', JSON.parse(s2.getItem(AiKeys.SESSION_KEY)).gemini === 'AIzaNEWER', String(s2.getItem(AiKeys.SESSION_KEY)));
    const s3 = store(); s3.setItem(AiKeys.SESSION_KEY, '{"gemini":"AIzaHELD"}'); K.sessionStorage = s3; device.refuse = true;
    write({ provider: 'gemini', gemini: { key: 'AIzaHELD', model: 'm', remember: true }, other: { key: 'sk-SESSION', model: 'x' } });
    ok('a refused write that also stages another provider\'s key keeps the key the session already held', JSON.parse(s3.getItem(AiKeys.SESSION_KEY)).gemini === 'AIzaHELD', String(s3.getItem(AiKeys.SESSION_KEY)));
    device.refuse = null;
  } finally { delete P.AiKeys; delete K.sessionStorage; }
}

head('#748 review: removal is confirmed only when both stores were read');
{
  const local = store(); local.setItem(AiKeys.CFG_KEY, JSON.stringify({ gemini: { key: '' }, other: { key: 'sk-KEEP', remember: true } }));
  const unreadable = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => {}, removeItem: () => {} };
  ok('a session store that cannot be read: not confirmed', AiKeys.gone('gemini', local, unreadable) === false);
  const bad = store(); bad.setItem(AiKeys.SESSION_KEY, '{not json');
  ok('a session copy that cannot be parsed: not confirmed', AiKeys.gone('gemini', local, bad) === false);
  const arr = store(); arr.setItem(AiKeys.SESSION_KEY, '["AIza"]');
  ok('nor one that is not an object', AiKeys.gone('gemini', local, arr) === false);
  const g = typeof globalThis !== 'undefined' ? globalThis : global;
  const K = require('../src/core/aikeys.js'); K.sessionStorage = unreadable;
  try { ok('the stand-in for a session store the browser denies is no confirmation either', AiKeys.gone('gemini', local, AiKeys.session()) === false); }
  finally { delete K.sessionStorage; }
  ok('both read and empty: gone; another provider\'s remembered key is not this one', AiKeys.gone('gemini', local, store()) === true && AiKeys.gone('other', local, store()) === false);
  const throwsLocal = { getItem: () => { throw new Error('SecurityError'); } };
  ok('a device store that cannot be read: not confirmed', AiKeys.gone('gemini', throwsLocal, store()) === false);
  void g;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
