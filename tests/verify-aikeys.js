'use strict';
/*
 * Where a personal API key is kept, in the real app (roadmap T05).
 *
 *   node tests/verify-aikeys.js <build.html | URL>
 *
 * WHAT IT HOLDS THE APP TO:
 *   · a key connected without Remember is in this tab's sessionStorage and in
 *     no value in localStorage; a reload keeps it, a new tab has none;
 *   · a key connected with Remember is on the device, and a new tab has it;
 *   · a key saved by a build before this one is kept, marked remembered by
 *     migration, and the settings say how to keep it for a session only;
 *   · Remove, in Settings, leaves the key in neither store, and a new tab has
 *     none;
 *   · a backup exported while a key is in use holds no key;
 *   · Remember, refused by the device, leaves the session's working key in
 *     place, so a reload of the tab keeps the connection; and Remember
 *     unticked, refused by the session, leaves the device's key in place.
 * The keys are invented and nothing is sent anywhere: every request off the
 * page is refused.
 */
const path = require('path');
const fs = require('fs');
const { launch } = require('./_engine');
const { booted, quiet } = require('./_render');
const { onDeath, watch } = require('./_deathnote');
const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-aikeys.js <build.html | URL>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);
let passed = 0, failed = 0, section = 'startup';
const errors = [], events = [];
onDeath(() => ({ section, checks: passed + failed, errors, events }));
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const SESSION = 'AIzaSESSION-invented-0001', KEPT = 'AIzaREMEMBER-invented-0002', OLD = 'AIzaOLDBUILD-invented-0003';

(async () => {
  const browser = await launch();
  const offPage = r => /^(file|data|blob):/.test(r.request().url()) ? r.continue() : r.abort();
  async function tab(ctx, tag) {
    const pg = watch(await ctx.newPage({ viewport: { width: 1194, height: 834 } }), events, tag, errors);
    pg.setDefaultNavigationTimeout(200000);
    await pg.route('**/*', offPage);
    await pg.goto(URL); await booted(pg); await quiet(pg);
    return pg;
  }
  /* Every value in localStorage that holds the key, by name. */
  const onDevice = (pg, key) => pg.evaluate(k => Object.keys(localStorage).filter(n => (localStorage.getItem(n) || '').includes(k)), key);
  const inSession = (pg, key) => pg.evaluate(k => Object.keys(sessionStorage).filter(n => (sessionStorage.getItem(n) || '').includes(k)), key);
  const connect = (pg, key, remember) => pg.evaluate(([key, remember]) => {
    AI.provider = 'gemini'; AI.gemini = { key, model: 'gemini-2.5-flash', remember }; return saveJSON(AI_CFG, AI);
  }, [key, remember]);

  try {
    section = 'session only';
    head('a key connected without Remember');
    const ctx = await browser.newContext();
    let pg = await tab(ctx, 'aikeys');
    ok('the settings are saved', await connect(pg, SESSION, false));
    ok('no value in localStorage holds the key', (await onDevice(pg, SESSION)).length === 0, (await onDevice(pg, SESSION)).join());
    ok('this tab\'s session holds it', (await inSession(pg, SESSION)).length === 1);
    await pg.reload(); await booted(pg); await quiet(pg);
    ok('a reload keeps it for the session', await pg.evaluate(k => AI.gemini.key === k, SESSION));
    const other = await tab(ctx, 'aikeys-newtab');
    ok('a new tab (a relaunch) has no key', await other.evaluate(() => AI.gemini.key === ''));
    await other.close();

    section = 'export';
    head('a backup exported while a key is in use');
    const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 20000 }).catch(() => null), pg.evaluate(() => exportMarkup(false))]);
    const text = dl ? fs.readFileSync(await dl.path(), 'utf8') : '';
    ok('the backup was written', text.length > 0);
    ok('and holds no key', text.length > 0 && !text.includes(SESSION) && !/AIza/.test(text));

    section = 'remember refused';
    head('Remember, while the device refuses the settings (#748\'s review)');
    const refused = await pg.evaluate(k => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (n, v) { if (this === localStorage && n === AI_CFG) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, n, v); };
      try { AI.gemini = { key: k, model: 'gemini-2.5-flash', remember: true }; return saveJSON(AI_CFG, AI); }
      finally { Storage.prototype.setItem = set; }
    }, SESSION);
    ok('the save says it failed', refused === false, String(refused));
    ok('the session still holds the working key', (await inSession(pg, SESSION)).length === 1);
    await pg.reload(); await booted(pg); await quiet(pg);
    ok('so a reload of the same tab still has its connection, and the device no key', await pg.evaluate(k => AI.gemini.key === k && AI.gemini.remember !== true, SESSION) &&
      (await onDevice(pg, SESSION)).length === 0);

    section = 'remembered';
    head('a key connected with Remember');
    ok('the settings are saved', await connect(pg, KEPT, true));
    ok('the key is on the device', (await onDevice(pg, KEPT)).join() === 'accsap12.ai');
    ok('and the session copy of the last one is gone', (await inSession(pg, SESSION)).length === 0 && (await inSession(pg, KEPT)).length === 0);
    const kept = await tab(ctx, 'aikeys-kept');
    ok('a new tab has it', await kept.evaluate(k => AI.gemini.key === k && AI.gemini.remember === true, KEPT));
    await kept.close();

    section = 'unremember refused';
    head('Remember unticked, while the session refuses the key (#748\'s second review)');
    const unremembered = await pg.evaluate(k => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (n, v) { if (this === sessionStorage) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, n, v); };
      try { AI.gemini = { key: k, model: 'gemini-2.5-flash', remember: false }; return saveJSON(AI_CFG, AI); }
      finally { Storage.prototype.setItem = set; }
    }, KEPT);
    ok('the save says it failed', unremembered === false, String(unremembered));
    ok('and the device still holds the remembered key', (await onDevice(pg, KEPT)).join() === 'accsap12.ai');
    await pg.reload(); await booted(pg); await quiet(pg);
    ok('so a reload of the same tab still has its connection', await pg.evaluate(k => AI.gemini.key === k && AI.gemini.remember === true, KEPT));

    section = 'remove';
    head('Remove, in Settings');
    await pg.evaluate(() => { openSettings(); settingsApex('gemini'); });
    await pg.click('#removeApexKey');
    await pg.click('#confirmRemoveApexKey');
    ok('the app holds no key', await pg.evaluate(() => AI.gemini.key === ''));
    ok('neither store does', (await onDevice(pg, KEPT)).length === 0 && (await inSession(pg, KEPT)).length === 0);
    const after = await tab(ctx, 'aikeys-after');
    ok('and a new tab has none', await after.evaluate(() => AI.gemini.key === ''));
    await after.close();
    await ctx.close();

    section = 'migration';
    head('a key saved by an earlier build');
    const old = await browser.newContext();
    await old.addInitScript(k => {
      if (!localStorage.getItem('accsap12.ai')) localStorage.setItem('accsap12.ai', JSON.stringify({ provider: 'gemini', gemini: { key: k, model: 'gemini-2.5-flash' }, claude: { models: {} } }));
    }, OLD);
    pg = await tab(old, 'aikeys-old');
    ok('it is kept and in use', await pg.evaluate(k => AI.gemini.key === k, OLD));
    ok('marked remembered, by migration', await pg.evaluate(() => AI.gemini.remember === true && AI.gemini.rememberedBy === 'migration'));
    await pg.evaluate(() => { openSettings(); settingsApex('gemini'); });
    ok('the settings say how to keep it for a session only', /saved before keys were kept for one session/.test(await pg.textContent('#apexKeyStatus')));
    await old.close();
  } finally {
    await browser.close();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
