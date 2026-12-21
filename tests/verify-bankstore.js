#!/usr/bin/env node
'use strict';
/*
 * The code-only deploy, in a real browser: build-pwa.js --no-content's own
 * loader, run on a page, importing a package through the actual file picker
 * into the actual IndexedDB, then launching on what it stored.
 *
 *   node tests/verify-bankstore.js [ignored]
 *
 * Builds a synthetic public app for the host checks. For the storage checks the loader is lifted out of
 * scripts/build-pwa.js as text — the same bytes the build writes into
 * index.html — with its placeholders filled the way the build fills them, and
 * served from a routed origin next to a stand-in app.js. The package is made
 * by tools/pack-content.js from invented questions. Nothing licensed.
 *
 * WHAT IT HOLDS THE DEPLOY TO:
 *   · with nothing imported, the import screen shows and content/ is never
 *     requested — the whole point is that the host has none;
 *   · a package the checker refuses changes nothing, and says so in counts;
 *   · a good package is stored, and the next launch runs the app on it, its
 *     figures as blob: URLs that fetch back byte for byte;
 *   · an import interrupted mid-transaction leaves the previous bank active;
 *     a new import replaces the old one whole, old figures included;
 *   · and a NORMAL build's loader is untouched: it fetches content/ as ever,
 *     and a missing bank is still the "could not load" splash, not an import.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { booted } = require('./_render.js');
const { launch, engineName } = require('./_engine.js');
const { onDeath, watch } = require('./_deathnote.js');
const { pack } = require('../tools/pack-content.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* The loader, exactly as build-pwa.js holds it. It is a template literal with
   no interpolations, so evaluating it as one yields the bytes the build uses. */
function loaderText() {
  const src = read('scripts/build-pwa.js');
  const a = src.indexOf('const LOADER = `'), b = src.indexOf('</script>`;', a);
  if (a < 0 || b < 0) throw new Error('could not find const LOADER in build-pwa.js');
  const body = src.slice(a + 'const LOADER = `'.length, b + '</script>'.length);
  if (body.includes('${')) throw new Error('the loader grew an interpolation; lift it differently');
  return new Function('return `' + body + '`;')();
}
const BUILD_ID = '1111111111111111';
function page(noContent, pub = false) {
  const mods = noContent ? '<script>\n' + ['zipread.js', 'bankpack.js', 'bankimport.js', 'bankseal.js', 'bankstore.js'].map(f => read('src/core/' + f)).join('\n') + '\n</script>\n' : '';
  return '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="splash"><span class="sp-word"></span><span class="sp-sub"></span></div>' + mods +
    loaderText().replace('__BUILD_ID__', BUILD_ID).replace('__APP_INTEGRITY__', 'sha256-' + require('crypto').createHash('sha256').update(APP).digest('base64')).replace('__COMMIT__', 'c1').replace('__HEART_MESH__', '').replace('__NO_CONTENT__', noContent ? 'true' : 'false').replace('__PUBLIC_BUILD__', pub ? 'true' : 'false') +
    '</body></html>';
}
/* The stand-in app does what the real one does with the notes: fetches the
   reference seed and a unit's figure file from content/. */
const APP = "var APP_BUILD_ID='" + BUILD_ID + "'; window.__appRan = { q: ALL_Q.length, ids: ALL_Q.map(function(q){return q.id;}), imgs: IMGS, split: window.SPLIT_BUILD, bank: window.SYSTOLE_BANK || null };" +
  "Promise.all(['content/refs-seed.json','./content/refs-images/hf.json'].map(function(u){ return fetch(u).then(function(r){ return r.ok ? r.json() : 'status ' + r.status; }).catch(function(e){ return 'error'; }); }))" +
  ".then(function(v){ window.__refs = v; });";

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(8, 1)]);
const JPG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(8, 3)]);
function makePackage(tmp, name, questions, figs, extras) {
  const c = path.join(tmp, name);
  fs.mkdirSync(path.join(c, 'figures'), { recursive: true });
  fs.writeFileSync(path.join(c, 'questions.json'), JSON.stringify(questions));
  fs.writeFileSync(path.join(c, 'manifest.json'), JSON.stringify({ sourceDigest: 'zz', questions: questions.length, figures: Object.keys(figs).length }));
  for (const [f, b] of Object.entries(figs)) fs.writeFileSync(path.join(c, 'figures', f), b);
  const out = path.join(tmp, name + '.zip');
  pack(c, out, extras);
  return fs.readFileSync(out);
}

/* A wait is a precondition, never the claim: if what it waits for never
   comes, the checks after it report what is actually there. A timeout that
   killed the suite said only "did not report", never which claim broke. */
const settle = (pg, fn, arg) => pg.waitForFunction(fn, arg === undefined ? null : arg, { timeout: 15000 }).catch(() => null);

/* A routed page cannot exercise the worker. Serve only the sealed public
   inventory on loopback, then stop the origin before opening a new page. */
async function offlineImport(browser, out, dist, policy) {
  const inventory = JSON.parse(fs.readFileSync(path.join(out, 'public-inventory.json')));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp' };
  const server = require('http').createServer((req, res) => {
    const key = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!Object.hasOwn(inventory, key)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[path.extname(key)] || 'application/octet-stream',
      'Content-Security-Policy': policy, 'Cache-Control': 'no-cache' });
    res.end(fs.readFileSync(path.join(dist, key)));
  });
  const ctx = await browser.newContext();
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    const page = await ctx.newPage();
    await page.goto(url);
    await page.setInputFiles('#bankFile', path.join(out, 'public-sample-content.zip'));
    await booted(page);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.close();
    server.close();
    server.closeAllConnections();
    const cold = await ctx.newPage();
    const start = Date.now();
    await cold.goto(url);
    await booted(cold);
    const elapsed = Date.now() - start;
    await cold.evaluate(() => openSettings());
    await settle(cold, () => !document.getElementById('settingsOffline')?.textContent.includes('Checking'));
    const ready = await cold.evaluate(async () => {
      const q = ALL_Q.find(q => q.figs?.length);
      if (!q || IMGS[q.id]?.length !== q.figs.length) return false;
      const image = new Image();
      image.src = IMGS[q.id][0];
      await image.decode();
      return image.naturalWidth > 0 &&
        document.getElementById('settingsOffline')?.textContent === 'Ready for offline study.';
    });
    ok('an imported bank reopens offline with its figures and verified Settings status', ready, elapsed + ' ms');
  } finally {
    server.close();
    server.closeAllConnections();
    await ctx.close();
  }
}

/* Exercise the real public upload, including the response policy Pages reads.
   Keep both builds under a unique checkout-local directory, away from the
   owner's build/public. The assembler's original synthetic page is private. */
async function checkHost(browser) {
  const { buildPublic, verifyOutput } = require('../scripts/build-public.js');
  const build = path.join(ROOT, 'build');
  fs.mkdirSync(build, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(build, 'bankstore-'));
  const pages = ['privacy', 'terms', 'disclaimer'];
  const links = '#generalSettings a[href^="legal/"]';
  try {
    for (const mode of ['keep', 'hide']) {
      const out = path.join(scratch, mode);
      const original = buildPublic(out, ['--byline', mode]);
      const dist = path.join(out, 'dist');
      if (mode === 'keep') {
        ok('public output contains each legal page', pages.every(name =>
          fs.existsSync(path.join(dist, 'legal', name + '.html'))));
      }
      verifyOutput(dist);
      const policy = fs.readFileSync(path.join(dist, '_headers'), 'utf8')
        .match(/^\s*Content-Security-Policy: (.+)$/m)[1];
      if (mode === 'keep') await offlineImport(browser, out, dist, policy);
      const ctx = await browser.newContext({ serviceWorkers: 'block' });
      const pg = await ctx.newPage();
      await pg.route('https://host.test/**', route => {
        const url = new URL(route.request().url());
        const file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
        if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 });
        return route.fulfill({ path: file, headers: { 'Content-Security-Policy': policy } });
      });
      await pg.goto('https://host.test/');
      await pg.waitForSelector('#bankImport');
      const picker = await pg.evaluate(() => {
        const panel = document.getElementById('bankImport'), file = document.getElementById('bankFile');
        return panel.getAttribute('aria-modal') === 'true' && !!document.getElementById(panel.getAttribute('aria-labelledby'))
          && file === document.activeElement && file.getClientRects().length > 0;
      });
      await pg.keyboard.press('Tab');
      ok('the named import dialog opens on a focusable file picker and keeps Tab inside', picker &&
        await pg.evaluate(() => document.activeElement.id === 'bankFile'));
      await pg.setInputFiles('#bankFile', path.join(out, 'public-sample-content.zip'));
      await booted(pg);
      const sub = await pg.evaluate(() => document.querySelector('.nav-sub')?.textContent || '');
      ok('header byline ' + mode, mode === 'keep'
        ? sub.includes('Dr Fahad Khan') && sub.includes('FCPS Cardiology')
        : sub.includes('home') && !/Fahad Khan|FCPS Cardiology/.test(sub));
      if (mode === 'keep') {
        await pg.evaluate(() => openSettings());
        const found = await pg.locator(links).evaluateAll(nodes => nodes
          .filter(a => a.getClientRects().length && a.textContent.trim())
          .map(a => a.getAttribute('href')));
        ok('public Settings links to each legal page', found.length === pages.length &&
          pages.every(name => found.includes('legal/' + name + '.html')));
        const privateFile = path.join(out, 'private.html');
        fs.writeFileSync(privateFile, original);
        await pg.goto(require('url').pathToFileURL(privateFile).href);
        await booted(pg);
        await pg.evaluate(() => openSettings());
        ok('private Settings has no legal links', await pg.locator('#generalSettings').isVisible() &&
          await pg.locator(links).count() === 0);
        await pg.addInitScript(() => {
          window.violations = [];
          document.addEventListener('securitypolicyviolation', e => window.violations.push(e.violatedDirective));
        });
        for (const name of pages) {
          const response = await pg.goto('https://host.test/legal/' + name + '.html');
          const clean = await pg.evaluate(() => !!document.querySelector('main h1') &&
            document.styleSheets[0]?.cssRules.length > 0 && !document.scripts.length && window.violations.length === 0);
          ok(name + ' loads under _headers without CSP violations', response.ok() &&
            response.headers()['content-security-policy'] === policy && clean);
        }
      }
      await ctx.close();
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

(async () => {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bankstore-'));
  const GOOD = makePackage(TMP, 'good', [
    { id: 'ZQ_1', ch: 'C', o: ['Zqa', 'Zqb'], ci: 1, img: 1, figs: ['ZQ_1_1.webp'] },
    { id: 'OAB_2', ch: 'Older ACC bank', o: [{ l: 'A', t: 'Zqx' }, { l: 'B', t: 'Zqy' }], ci: 0, img: 1, figs: ['OAB_2_1.jpg'] },
  ], { 'ZQ_1_1.webp': WEBP, 'OAB_2_1.jpg': JPG }, {
    'refs-seed.json': Buffer.from(JSON.stringify([{ id: 'zq-note' }])),
    'refs-images/hf.json': Buffer.from(JSON.stringify({ 'hf/zq.jpg': 'data:image/jpeg;base64,AAAA' })),
  });
  const ONE = makePackage(TMP, 'one', [{ id: 'ZQ_9', ch: 'C', o: ['Zqa', 'Zqb'], ci: 0, img: 1, figs: ['ZQ_9_1.webp'] }], { 'ZQ_9_1.webp': WEBP });
  /* A package the packer refuses cannot be made WITH it, so the bad one is
     zipped by the same writer directly: the good files, one figure's bytes
     wrong for its name. */
  const BAD = (() => {
    const c = path.join(TMP, 'good');
    fs.writeFileSync(path.join(c, 'figures', 'OAB_2_1.jpg'), WEBP);
    const manifest = JSON.parse(fs.readFileSync(path.join(c, 'manifest.json'), 'utf8'));
    manifest.schemaVersion = 1;
    fs.writeFileSync(path.join(c, 'manifest.json'), JSON.stringify(manifest));
    return require('../scripts/zip.js').zipOf(c, ['manifest.json', 'questions.json', 'figures/OAB_2_1.jpg', 'figures/ZQ_1_1.webp']);
  })();

  let section = 'setup';
  const events = [], errors = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const browser = await launch();
  section = 'public host';
  await checkHost(browser);
  const contentHits = [];
  async function open(noContent, content, init) {
    const ctx = await browser.newContext();
    const pg = watch(await ctx.newPage(), events, noContent ? 'no-content' : 'normal', errors);
    if (init) await pg.addInitScript(init);
    await pg.route('http://bank.test/**', r => {
      const u = new URL(r.request().url());
      if (u.pathname.startsWith('/content/')) {
        contentHits.push(u.pathname);
        if (content && u.pathname === '/content/questions.json') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(content) });
        return r.fulfill({ status: 404, body: 'not here' });
      }
      if (u.pathname === '/app.js') return r.fulfill({ status: 200, contentType: 'text/javascript', body: APP });
      if (u.pathname === '/sw.js') return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ status: 200, contentType: 'text/html', body: page(noContent) });
    });
    await pg.goto('http://bank.test/');
    return { ctx, pg };
  }

  section = 'nothing imported';
  head('nothing imported: the import screen, and content/ never asked for');
  const { ctx, pg } = await open(true);
  await settle(pg, () => document.getElementById('bankImport') || window.__appRan || /Could not/.test(document.querySelector('.sp-word').textContent));
  const first = await pg.evaluate(() => ({ dialog: !!document.getElementById('bankImport'), ran: !!window.__appRan,
    splashHidden: document.getElementById('splash').style.display === 'none' }));
  ok('the import screen is shown, over a hidden splash', first.dialog && first.splashHidden, JSON.stringify(first));
  ok('and the app is not started on nothing', !first.ran);
  /* The words on it: the owner's build names the packer; the public build (docs/PUBLIC-APP.md) speaks to anyone. */
  const ownerSaid = await pg.evaluate(() => (document.getElementById('bankImport') || {}).textContent || '');
  ok('the owner\'s import screen names the package tools/pack-content.js makes', /tools\/pack-content\.js/.test(ownerSaid) && !/right to use/.test(ownerSaid), ownerSaid.slice(0, 160));
  {
    const pp = await ctx.newPage();
    await pp.route('**/*', r => r.fulfill({ status: 200, contentType: 'text/html', body: page(true, true) }));
    await pp.goto('http://public.test/');
    await settle(pp, () => document.getElementById('bankImport'));
    const pubSaid = await pp.evaluate(() => (document.getElementById('bankImport') || {}).textContent || '');
    ok('the public build\'s speaks to anyone: a bank they have the right to use, and no tools/pack-content.js', /right to use/.test(pubSaid) && !/pack-content/.test(pubSaid), pubSaid.slice(0, 160));
    ok('the first public visit requires a bank for offline study', /offline study requires a bank/i.test(pubSaid));
    await pp.close();
  }
  ok('no request went to content/ at all', contentHits.length === 0, contentHits.join(','));

  section = 'refused package';
  head('a package the checker refuses changes nothing');
  const hasPicker = await pg.$('#bankFile');
  if (hasPicker) await pg.setInputFiles('#bankFile', { name: 'systole-content-v1.zip', mimeType: 'application/zip', buffer: BAD });
  await settle(pg, () => { const s = document.getElementById('bankStatus'); return s && /Not imported|Imported/.test(s.textContent); });
  const bad = await pg.evaluate(async () => { const s = document.getElementById('bankStatus');
    return { status: s ? s.textContent : '(no import screen)', stored: typeof BankStore === 'undefined' ? 'no store' : await BankStore.load() }; });
  ok('it says it was not imported, and why, in counts and names', /^Not imported: 1 problem\(s\)\. figures\/OAB_2_1\.jpg is not a jpg file/.test(bad.status), bad.status);
  ok('and nothing was stored', bad.stored === null);

  section = 'good package';
  head('a good package: stored, and the next launch runs on it');
  const nav = pg.waitForNavigation({ timeout: 15000 }).catch(() => null);
  if (hasPicker) await pg.setInputFiles('#bankFile', { name: 'systole-content-v1.zip', mimeType: 'application/zip', buffer: GOOD });
  const said = await pg.waitForFunction(() => { const s = document.getElementById('bankStatus'); return s && /Imported/.test(s.textContent) && s.textContent; }, null, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => '');
  ok('it reports what it stored, in counts', /^Imported 2 questions and 2 figures/.test(said), said);
  await nav;
  await settle(pg, () => window.__appRan);
  const ran = await pg.evaluate(async () => {
    const r = window.__appRan || { q: 0, ids: [], imgs: {}, split: null, bank: null };
    const url = r.imgs.OAB_2 && r.imgs.OAB_2[0];
    const bytes = url ? Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())) : [];
    return { q: r.q, ids: r.ids, split: r.split, bank: r.bank, url: url || '', bytes, dialog: !!document.getElementById('bankImport') };
  });
  ok('the app starts on the imported bank', ran.q === 2 && ran.ids.join(',') === 'ZQ_1,OAB_2' && !ran.dialog, JSON.stringify({ q: ran.q, ids: ran.ids }));
  ok('its figures are blob: URLs that fetch back byte for byte', /^blob:/.test(ran.url) && Buffer.from(ran.bytes).equals(JPG), ran.url.slice(0, 20));
  ok('the offline downloader is told this is not the split build (nothing to download)', ran.split === false);
  ok('and the page can say where its bank came from, in counts', ran.bank && ran.bank.source === 'imported' && ran.bank.questions === 2 && ran.bank.figures === 2, JSON.stringify(ran.bank));
  await settle(pg, () => window.__refs);
  const refs = await pg.evaluate(() => window.__refs || null);
  ok('the notes\' seed and a unit\'s figure file are served from the package', !!refs && Array.isArray(refs[0]) && refs[0][0].id === 'zq-note' &&
     refs[1] && refs[1]['hf/zq.jpg'] === 'data:image/jpeg;base64,AAAA', JSON.stringify(refs).slice(0, 80));
  ok('still no request to content/ — not for the bank, not for the notes', contentHits.length === 0, contentHits.join(','));

  section = 'replacement';
  head('replacing a bank: whole or not at all');
  /* Bounded: a save that never settles must fail these checks, not hold the
     suite until the job is killed. */
  const within = (pr, ms) => Promise.race([pr, new Promise(res => setTimeout(() => res(null), ms))]);
  const swap = (await within(pg.evaluate(async (one) => {
    if (typeof BankStore === 'undefined') return { interrupted: '', rawFigs: -1 };
    const zip = await ZipRead.read(new Uint8Array(one).buffer);
    const v = BankPack.validate(zip.files);
    let interrupted = '';
    try { await BankStore.save(v, { failAfterWrites: true }); } catch (e) { interrupted = String(e && e.message || e); }
    const afterFail = await BankStore.load({ makeURL: () => 'u' });
    await BankStore.save(v);
    const afterNew = await BankStore.load({ makeURL: () => 'u' });
    /* Every figure in the store, whatever generation — load() only ever reads
       the active one, so orphans would be invisible through it. */
    const rawFigs = await new Promise((res, rej) => { const r = indexedDB.open(BankStore.DB); r.onsuccess = () => {
      const q = r.result.transaction('figs').objectStore('figs').count(); q.onsuccess = () => { res(q.result); r.result.close(); }; q.onerror = rej; }; r.onerror = rej; });
    return { rawFigs, interrupted, failQ: afterFail && afterFail.questions.length, failF: afterFail && afterFail.figures,
             newIds: afterNew && afterNew.questions.map(q => q.id), newF: afterNew && afterNew.figures };
  }, Array.from(ONE)), 30000)) || { interrupted: '', rawFigs: -1, failQ: null, failF: null, newIds: null, newF: null };
  ok('an import interrupted mid-transaction throws', swap.interrupted.length > 0, swap.interrupted);
  ok('and leaves the previous bank active, all of it', swap.failQ === 2 && swap.failF === 2, `${swap.failQ} questions, ${swap.failF} figures`);
  ok('a completed import replaces it whole — the old figures go with it, none left in the store', swap.newIds && swap.newIds.join(',') === 'ZQ_9' && swap.newF === 1 && swap.rawFigs === 1,
     `${swap.newIds} · ${swap.newF} active figure(s), ${swap.rawFigs} in the store`);
  /* Two imports stamped with the same millisecond (the `now` option; a coarse
     clock, or two tabs, do the same). The generation was only the timestamp,
     so the second wrote into the first's namespace and nothing it lacked was
     removed: the active bank said one figure and no extras, and loaded two
     figures and the first package's reference seed. */
  const same = (await within(pg.evaluate(async ({ good, one }) => {
    if (typeof BankStore === 'undefined') return null;
    const v = async b => BankPack.validate((await ZipRead.read(new Uint8Array(b).buffer)).files);
    const G = await v(good), O = await v(one);
    const rawFigs = () => new Promise((res, rej) => { const r = indexedDB.open(BankStore.DB); r.onsuccess = () => {
      const q = r.result.transaction('figs').objectStore('figs').count(); q.onsuccess = () => { res(q.result); r.result.close(); }; q.onerror = rej; }; r.onerror = rej; });
    const seen = l => l && { ids: l.questions.map(q => q.id).join(','), figs: l.figures, extras: Object.keys(l.extras).sort().join(',') };
    await BankStore.save(G, { now: 1000 });
    const first = seen(await BankStore.load({ makeURL: () => 'u' }));
    await BankStore.save(O, { now: 1000 });
    const second = seen(await BankStore.load({ makeURL: () => 'u' })), afterSecond = await rawFigs();
    const both = await Promise.allSettled([BankStore.save(G, { now: 2000 }), BankStore.save(O, { now: 2000 })]);
    const raced = seen(await BankStore.load({ makeURL: () => 'u' })), afterRace = await rawFigs();
    return { first, second, afterSecond, saved: both.map(s => s.status).join(','), raced, afterRace };
  }, { good: Array.from(GOOD), one: Array.from(ONE) }), 30000)) || {};
  ok('(the first package was stored with its extras)', !!same.first && same.first.ids === 'ZQ_1,OAB_2' && same.first.extras !== '',
     JSON.stringify(same.first));
  ok('an import in the same millisecond replaces it whole: its own question and figure, no extras',
     !!same.second && same.second.ids === 'ZQ_9' && same.second.figs === 1 && same.second.extras === '', JSON.stringify(same.second));
  ok('and nothing of the earlier package is left in the store', same.afterSecond === 1, String(same.afterSecond));
  ok('two imports at once in the same millisecond both commit', same.saved === 'fulfilled,fulfilled', String(same.saved));
  ok('and the bank left active is one of them, whole, with nothing of the other in the store',
     !!same.raced && ((same.raced.ids === 'ZQ_9' && same.raced.figs === 1 && same.raced.extras === '' && same.afterRace === 1) ||
                      (same.raced.ids === 'ZQ_1,OAB_2' && same.raced.figs === 2 && same.afterRace === 2 + same.raced.extras.split(',').length)),
     JSON.stringify(same.raced) + ' · ' + same.afterRace + ' in the store');
  /* Which form the store took, read from its own meta record. */
  /* Bounded like the save above: a read queued behind a transaction that
     never ends would otherwise wait with it. */
  const storedAs = pg2 => within(pg2.evaluate(() => new Promise(res => { const r = indexedDB.open('systole-bank');
    r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('active'); q.onsuccess = () => { res(q.result && q.result.stored); r.result.close(); }; q.onerror = () => res(null); };
    r.onerror = () => res(null); })), 5000);
  if (engineName() === 'chromium')
    ok('where the browser stores Blobs, the figures are stored as Blobs', await storedAs(pg) === 'blobs', String(await storedAs(pg)));

  head('repeated timestamps and concurrent imports use distinct generations');
  const collision = await pg.evaluate(async ({ good, one }) => {
    const first = BankPack.validate((await ZipRead.read(new Uint8Array(good).buffer)).files);
    const second = BankPack.validate((await ZipRead.read(new Uint8Array(one).buffer)).files);
    const a = await BankStore.save(first, { buffers: true, now: 12345 });
    const b = await BankStore.save(second, { buffers: true, now: 12345 });
    const loaded = await BankStore.load({ makeURL: ()=>'u' });
    const concurrent = await Promise.all([BankStore.save(first, { buffers: true, now: 12345 }), BankStore.save(second, { buffers: true, now: 12345 })]);
    const final = await BankStore.load({ makeURL: ()=>'u' });
    return { distinct: a.gen !== b.gen && concurrent[0].gen !== concurrent[1].gen,
      figures: loaded.figures, extras: Object.keys(loaded.extras), finalFigures: final.figures };
  }, { good: Array.from(GOOD), one: Array.from(ONE) });
  ok('generation identity is unique even at the same clock tick', collision.distinct);
  ok('replacement drops old figures and optional reference files', collision.figures === 1 && collision.extras.length === 0);
  ok('concurrent replacements leave exactly the last package', collision.finalFigures === 1);
  await ctx.close();

  section = 'blobs refused';
  head('a browser that will not store a Blob in IndexedDB still imports');
  /* WebKit in an ephemeral session (Private Browsing; every Playwright WebKit
     context) fails the transaction when a Blob is put. Emulated here on any
     engine by aborting the transaction a Blob is put into — the shape of the
     refusal, so the fallback is proven where Blobs work too. The probe's own
     store is spared, so this exercises the retry after a refused import, not
     the probe (which the next section does). */
  const refuse = () => { const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) { const r = put.call(this, v, k);
      if (v instanceof Blob && this.name !== 'probe') { try { this.transaction.abort(); } catch (_) {} } return r; }; };
  const rb = await open(true, null, refuse);
  await settle(rb.pg, () => document.getElementById('bankFile'));
  const navB = rb.pg.waitForNavigation({ timeout: 15000 }).catch(() => null);
  if (await rb.pg.$('#bankFile')) await rb.pg.setInputFiles('#bankFile', { name: 'systole-content-v1.zip', mimeType: 'application/zip', buffer: GOOD });
  const saidB = await rb.pg.waitForFunction(() => { const s = document.getElementById('bankStatus'); return s && /Imported|Not imported|could not|failed/i.test(s.textContent) && s.textContent; }, null, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => '');
  ok('the import still reports what it stored', /^Imported 2 questions and 2 figures/.test(saidB), saidB);
  await navB;
  await settle(rb.pg, () => window.__appRan);
  const ranB = await rb.pg.evaluate(async () => {
    const r = window.__appRan || { q: 0, imgs: {} };
    const url = r.imgs.OAB_2 && r.imgs.OAB_2[0];
    const bytes = url ? Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())) : [];
    return { q: r.q, url: url || '', bytes };
  });
  ok('it was stored as plain bytes, the form every engine keeps', await storedAs(rb.pg) === 'buffers', String(await storedAs(rb.pg)));
  ok('and the app starts on it, its figures blob: URLs that fetch back byte for byte',
     ranB.q === 2 && /^blob:/.test(ranB.url) && Buffer.from(ranB.bytes).equals(JPG), JSON.stringify({ q: ranB.q, url: ranB.url.slice(0, 12) }));
  await settle(rb.pg, () => window.__refs);
  const refsB = await rb.pg.evaluate(() => window.__refs || null);
  ok('and the notes are served from it too', !!refsB && Array.isArray(refsB[0]) && refsB[0][0].id === 'zq-note', JSON.stringify(refsB).slice(0, 60));
  await rb.ctx.close();

  section = 'blobs hang';
  head('a browser where a Blob put never finishes still imports');
  /* The other shape WebKit showed: no error, no completion, the import
     silent until the job was killed. Emulated by keeping the transaction a
     Blob is put into busy forever, so it can neither commit nor fail. */
  const hang = () => { const put = IDBObjectStore.prototype.put;
    const busy = s => { try { const r = s.count(); r.onsuccess = () => busy(s); } catch (_) {} };
    IDBObjectStore.prototype.put = function (v, k) { if (v instanceof Blob) { busy(this); return {}; } return put.call(this, v, k); }; };
  const hb = await open(true, null, hang);
  await settle(hb.pg, () => document.getElementById('bankFile'));
  const navH = hb.pg.waitForNavigation({ timeout: 20000 }).catch(() => null);
  if (await hb.pg.$('#bankFile')) await hb.pg.setInputFiles('#bankFile', { name: 'systole-content-v1.zip', mimeType: 'application/zip', buffer: GOOD });
  const saidH = await hb.pg.waitForFunction(() => { const s = document.getElementById('bankStatus'); return s && /Imported|Not imported/.test(s.textContent) && s.textContent; }, null, { timeout: 20000 }).then(h => h.jsonValue()).catch(() => '');
  ok('the import reports what it stored, instead of waiting for ever', /^Imported 2 questions and 2 figures/.test(saidH), saidH || '(nothing within 20 s)');
  await navH;
  await settle(hb.pg, () => window.__appRan);
  const hs = await storedAs(hb.pg);
  ok('stored as plain bytes, and the app starts on it', hs === 'buffers' &&
     await within(hb.pg.evaluate(() => !!window.__appRan && window.__appRan.q === 2), 5000) === true, String(hs));
  await within(hb.ctx.close(), 5000);

  section = 'old Safari';
  head('on a Safari without Blob.arrayBuffer(), the import screen still reads the package');
  /* The method came in Safari 14 and the floor is iPadOS 13.4. The loader's import screen reads the package before the app can open at all, so
     a call that is a TypeError there leaves the device with a screen that says the file could not be read and nothing behind it. The page is
     made to lack the method the way that Safari does, before the loader runs, and the same two methods are gone again when it reloads into the
     app. */
  const lack = () => { delete Blob.prototype.arrayBuffer; delete Blob.prototype.text; };
  const ob = await open(true, null, lack);
  await settle(ob.pg, () => document.getElementById('bankFile'));
  const lacks = await within(ob.pg.evaluate(() => { const f = new File(['x'], 'p.zip'); return typeof f.arrayBuffer === 'undefined' && typeof f.text === 'undefined'; }), 5000);
  const navO = ob.pg.waitForNavigation({ timeout: 20000 }).catch(() => null);
  if (await ob.pg.$('#bankFile')) await ob.pg.setInputFiles('#bankFile', { name: 'systole-content-v1.zip', mimeType: 'application/zip', buffer: GOOD });
  const saidO = await ob.pg.waitForFunction(() => { const s = document.getElementById('bankStatus'); return s && /Imported|Not imported/.test(s.textContent) && s.textContent; }, null, { timeout: 20000 }).then(h => h.jsonValue(), () => null);
  ok('the page lacks both methods, as Safari 13 does', lacks === true);
  ok('and the package is read and imported all the same', /^Imported 2 questions and 2 figures/.test(saidO), saidO || '(nothing within 20 s)');
  await navO;
  await settle(ob.pg, () => window.__appRan);
  ok('and the app starts on it at the next launch, the page still lacking the method',
     await within(ob.pg.evaluate(() => !!window.__appRan && window.__appRan.q === 2 && typeof new File(['x'], 'p.zip').arrayBuffer === 'undefined'), 5000) === true);
  await within(ob.ctx.close(), 5000);

  section = 'csv and zip';
  head('a CSV, and a zip of one with its figures, imported as a package is (docs/PUBLIC-APP.md)');
  {
    /* What a spreadsheet saves: the columns by their own names, an answer letter. Invented text. */
    const CSV = 'ID,Category,Question,Option A,Option B,Option C,Correct Answer,Figures\n' +
                'CZ_1,Valves,Zq one,Za,Zb,Zc,B,\nCZ_2,Rhythm,Zq two,Zd,Ze,,A,CZ_2.jpg\n';
    const pickAndRun = async (name, mimeType, buffer) => {
      const w = await open(true);
      await settle(w.pg, () => document.getElementById('bankFile'));
      const nav = w.pg.waitForNavigation({ timeout: 15000 }).catch(() => null);
      if (await w.pg.$('#bankFile')) await w.pg.setInputFiles('#bankFile', { name, mimeType, buffer });
      const said = await w.pg.waitForFunction(() => { const s = document.getElementById('bankStatus'); return s && /Imported|Not imported/.test(s.textContent) && s.textContent; }, null, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => '');
      if (/^Imported/.test(said)) { await nav; await settle(w.pg, () => window.__appRan); }
      const ran = await within(w.pg.evaluate(() => window.__appRan ? { q: window.__appRan.q, ids: window.__appRan.ids, bank: window.__appRan.bank, figs: Object.keys(window.__appRan.imgs || {}) } : null), 5000);
      await within(w.ctx.close(), 5000);
      return { said, ran };
    };
    const lone = await pickAndRun('Valve Bank.csv', 'text/csv', Buffer.from(CSV.replace('A,CZ_2.jpg', 'A,')));
    ok('a CSV picked on the import screen is stored, in counts', /^Imported 2 questions and 0 figures/.test(lone.said), lone.said);
    ok('and the app starts on it, named after the file', !!lone.ran && lone.ran.q === 2 && lone.ran.ids.join(',') === 'CZ_1,CZ_2' && lone.ran.bank && lone.ran.bank.bank && lone.ran.bank.bank.name === 'Valve Bank' && lone.ran.bank.bank.id === 'valve-bank',
       JSON.stringify(lone.ran && { q: lone.ran.q, ids: lone.ran.ids, bank: lone.ran.bank && lone.ran.bank.bank }));
    const zdir = path.join(TMP, 'csvzip');
    fs.mkdirSync(path.join(zdir, 'Mine', 'figures'), { recursive: true });
    fs.writeFileSync(path.join(zdir, 'Mine', 'bank.csv'), CSV);
    fs.writeFileSync(path.join(zdir, 'Mine', 'figures', 'CZ_2.jpg'), JPG);
    const zipped = await pickAndRun('mine.zip', 'application/zip', require('../scripts/zip.js').zipOf(zdir, ['Mine/bank.csv', 'Mine/figures/CZ_2.jpg']));
    ok('a zip of a CSV and its figures folder is stored with the figure', /^Imported 2 questions and 1 figures/.test(zipped.said), zipped.said);
    ok('and the app starts on it, the figure on its question', !!zipped.ran && zipped.ran.q === 2 && zipped.ran.figs.join(',') === 'CZ_2', JSON.stringify(zipped.ran && { q: zipped.ran.q, figs: zipped.ran.figs }));
    const refused = await pickAndRun('bad.csv', 'text/csv', Buffer.from('ID,Question,A,B,Answer\nBZ_1,Zq,x,y,E\n'));
    ok('a CSV the reader refuses says why, by row, with no word of the question, and nothing is stored',
       /^Not imported: no bank was written \(1 problem\(s\)\): row 2 \(id BZ_1\): its answer is not one of its 2 options/.test(refused.said) && /Nothing was changed\.$/.test(refused.said) && !/Zq/.test(refused.said) && refused.ran === null, refused.said);
  }

  section = 'normal build';
  head('a normal build\'s loader is exactly as it was');
  contentHits.length = 0;
  const n1 = await open(false, [{ id: 'ZQ_5', ch: 'C', o: ['a', 'b'], ci: 0, img: 0 }]);
  await settle(n1.pg, () => window.__appRan || document.getElementById('bankImport'));
  const norm = await n1.pg.evaluate(() => ({ q: window.__appRan ? window.__appRan.q : 0, split: window.__appRan ? window.__appRan.split : null, dialog: !!document.getElementById('bankImport'), store: typeof BankStore }));
  ok('it fetches content/questions.json and starts the app on it', norm.q === 1 && contentHits.includes('/content/questions.json'), JSON.stringify(norm));
  ok('as the split build, with no import screen and no bank store in the page', norm.split === true && !norm.dialog && norm.store === 'undefined');
  await n1.ctx.close();
  const n2 = await open(false, null);
  await settle(n2.pg, () => /Could not load/.test(document.querySelector('.sp-word').textContent) || document.getElementById('bankImport'));
  const miss = await n2.pg.evaluate(() => ({ word: document.querySelector('.sp-word').textContent, sub: document.querySelector('.sp-sub').textContent, dialog: !!document.getElementById('bankImport') }));
  ok('and a missing bank is still the "could not load" splash, naming the 404 — not an import screen',
     miss.word === 'Could not load the question bank' && /404/.test(miss.sub) && !miss.dialog, miss.sub.slice(0, 60));
  await n2.ctx.close();

  section = 'upgrade and blocked open';
  head('BankStore closes on versionchange, and a blocked or hung IndexedDB open does not hang startup');
  {
    const vc = await open(true, null, () => {
      const realOpen = IDBFactory.prototype.open;
      window.__bankDbs = [];
      IDBFactory.prototype.open = function (name, ver) {
        const req = realOpen.apply(this, arguments);
        if (name === 'systole-bank') {
          req.addEventListener('success', () => { if (req.result) window.__bankDbs.push(req.result); });
        }
        return req;
      };
    });
    await settle(vc.pg, () => document.getElementById('bankImport'));
    const vcRes = await within(vc.pg.evaluate(async () => {
      /* Keep a BankStore connection alive across a slow transaction while another open requests v3. */
      let closedByHandler = false;
      const firstDb = window.__bankDbs[0];
      const hasHandler = !!firstDb && typeof firstDb.onversionchange === 'function';
      const liveUpgrade = await new Promise(resolve => {
        const r2 = indexedDB.open(BankStore.DB, 2);
        r2.onsuccess = () => {
          const d2 = r2.result;
          /* Re-open through BankStore.load with a custom idb wrapper to observe live connection closing on versionchange. */
          d2.close();
          let activeDb = null;
          const customIdb = {
            open(name, version) {
              const req = indexedDB.open(name, version);
              req.addEventListener('success', () => {
                activeDb = req.result;
                const realClose = activeDb.close.bind(activeDb);
                activeDb.close = () => { closedByHandler = true; return realClose(); };
              });
              return req;
            },
          };
          BankStore.load({
            idb: customIdb,
            makeURL: () => 'u',
          }).catch(() => {});
          setTimeout(() => {
            if (activeDb && typeof activeDb.onversionchange === 'function') {
              closedByHandler = false;
              activeDb.onversionchange({});
              resolve({ handlerInstalled: true, closedByHandler });
            } else {
              resolve({ handlerInstalled: false, closedByHandler: false });
            }
          }, 50);
        };
        r2.onerror = () => resolve({ handlerInstalled: false, err: true });
      });
      return { hasHandler, liveUpgrade };
    }), 8000) || { hasHandler: false, liveUpgrade: { handlerInstalled: false, closedByHandler: false } };
    ok('BankStore attaches db.onversionchange = () => db.close() on opened connections',
       vcRes.hasHandler === true && vcRes.liveUpgrade.handlerInstalled === true && vcRes.liveUpgrade.closedByHandler === true,
       JSON.stringify(vcRes));
    await vc.ctx.close();

    /* A v1 connection that refuses to close makes open(DB, 2) fire onblocked and never onsuccess. */
    const blk = await open(true, null, () => {
      const realOpen = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, version) {
        if (name === 'systole-bank' && version === 2) {
          const req = {};
          setTimeout(() => { if (typeof req.onblocked === 'function') req.onblocked(new Event('blocked')); }, 10);
          return req;
        }
        return realOpen.apply(this, arguments);
      };
    });
    async function waitForRecovery(pg, state, timeout) {
      return pg.waitForFunction(expected => {
        const retry = document.querySelector('#bankRecovery button');
        /* Only a bank that cannot be opened offers the import again: blocked and timeout clear by themselves. */
        const again = !!document.querySelector('#bankRecovery [data-action="import"]');
        return retry && retry.parentNode.dataset.state === expected && again === (expected === 'failed') &&
          !document.querySelector('#bankImport,input[type=file]') &&
          !window.__appRan && !window.ALL_Q;
      }, state, { timeout }).then(() => true, () => false);
    }
    ok('blocked upgrade offers retry without import or startup', await waitForRecovery(blk.pg, 'blocked', 6000));
    await blk.ctx.close();

    /* An indexedDB.open() that fires neither onsuccess, onerror, nor onblocked still settles within a bounded timeout. */
    const silent = await open(true, null, () => {
      const realOpen = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name) {
        if (name === 'systole-bank') return {};
        return realOpen.apply(this, arguments);
      };
    });
    ok('silent open offers retry within bounds without import', await waitForRecovery(silent.pg, 'timeout', 7500));
    await silent.ctx.close();

    const denied = await open(true, null, () => {
      IDBFactory.prototype.open = function () { throw new Error('private-detail'); };
    });
    ok('failed open offers recovery without exposing the exception', await waitForRecovery(denied.pg, 'failed', 6000) &&
       !await denied.pg.evaluate(() => document.body.innerText.includes('private-detail')));
    await denied.ctx.close();

    const slow = await open(true);
    await settle(slow.pg, () => document.getElementById('bankImport'));
    await slow.pg.evaluate(async bytes => {
      const verdict = BankPack.validate((await ZipRead.read(new Uint8Array(bytes).buffer)).files);
      await BankStore.save(verdict);
      sessionStorage.delayBank = 'once';
    }, Array.from(ONE));
    await slow.pg.addInitScript(() => {
      if (!sessionStorage.delayBank) return;
      delete sessionStorage.delayBank;
      const live = new Set();
      window.liveFigures = live;
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = b => { const url = create(b); live.add(url); return url; };
      URL.revokeObjectURL = url => { live.delete(url); revoke(url); };
      Object.defineProperty(window, 'BankStore', { configurable: true, set(store) {
        Object.defineProperty(window, 'BankStore', { value: store });
        const load = store.load;
        store.load = async opts => {
          const result = await load(opts);
          await new Promise(resolve => { window.releaseBank = resolve; });
          window.lateCount = result.questions.length;
          return result;
        };
      } });
    });
    await slow.pg.reload();
    const timedOut = await waitForRecovery(slow.pg, 'timeout', 7500);
    await slow.pg.evaluate(() => { if (window.releaseBank) window.releaseBank(); });
    await settle(slow.pg, () => window.lateCount);
    ok('a valid late load cannot start the app or retain figure URLs', timedOut &&
      await slow.pg.evaluate(() => window.lateCount === 1 && !window.liveFigures.size && !window.ALL_Q && !window.__appRan));
    if (timedOut) {
      await slow.pg.click('#bankRecovery button');
      await settle(slow.pg, () => window.__appRan);
    }
    ok('retry reopens the same bank and readable figure', timedOut && await slow.pg.evaluate(async () =>
      window.__appRan && window.__appRan.ids.join() === 'ZQ_9' && (await fetch(IMGS.ZQ_9[0])).ok));
    for (const pointer of [null, {}, { gen: 'absent' }]) {
      await slow.pg.evaluate(async value => {
        const r = indexedDB.open(BankStore.DB);
        await new Promise((resolve, reject) => {
          r.onsuccess = () => {
            const t = r.result.transaction('meta', 'readwrite'), meta = t.objectStore('meta');
            if (value) meta.put(value, 'active'); else meta.delete('active');
            t.oncomplete = resolve;
            t.onabort = reject;
            r.result.close();
          };
          r.onerror = reject;
        });
      }, pointer);
      await slow.pg.reload();
      ok('inconsistent bank pointer requires recovery: ' + JSON.stringify(pointer), await waitForRecovery(slow.pg, 'failed', 6000));
    }
    /* A stored bank that cannot be opened is not opened by reloading: Try again comes back to this screen every time,
       and the screen asks to keep the site data. So the failed state, and only it (blocked and timeout clear by
       themselves), also offers to import the package again, which replaces the stored bank. */
    const offered = await slow.pg.evaluate(() => {
      const b = document.querySelector('#bankRecovery [data-action="import"]');
      return { offered: !!b, first: (document.querySelector('#bankRecovery button') || {}).textContent || '' };
    });
    ok('a bank that cannot be opened offers to import the package again, after Try again',
       offered.offered && /try again/i.test(offered.first), JSON.stringify(offered));
    if (offered.offered) {
      await slow.pg.click('#bankRecovery [data-action="import"]');
      await settle(slow.pg, () => document.getElementById('bankImport') && !document.getElementById('bankRecovery'));
      await slow.pg.setInputFiles('#bankFile', { name: 'systole-content-v1.zip', mimeType: 'application/zip', buffer: Buffer.from(ONE) });
      await settle(slow.pg, () => window.__appRan);
    }
    ok('and importing it there opens the app on the bank again', offered.offered &&
       await slow.pg.evaluate(() => !!window.__appRan && window.__appRan.ids.join() === 'ZQ_9'));
    await slow.ctx.close();
  }

  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
