#!/usr/bin/env node
/**
 * What Settings says about offline use is what the worker has stored for THIS build (roadmap T22).
 *
 *   node tests/verify-offlineready-pure.js
 *
 * Settings said "offline" whenever the page had a service-worker controller. A controller proves a worker answers
 * this page; it does not prove the worker is this build's, that its install stored every file the app needs to start,
 * or that a bank is on the device. The loader also swallowed a failed registration, so Settings could not say so.
 *
 * WHAT IT RUNS.
 *   - The worker as build-pwa.js writes it (the template evaluated, as verify-swlifetime-pure does), with an in-memory
 *     CacheStorage, asked over a MessageChannel port for its report: the build it belongs to, how many of its required
 *     and optional entries are stored, and how many figures it holds. A stored sign-in page counts as missing.
 *   - offlineState() from src/app/settings.js, the pure verdict Settings draws, over every state it tells apart.
 *   - The loader's text: a rejected registration is recorded where Settings reads it, not swallowed.
 *
 * WHAT IT CANNOT CHECK. A real browser's install, activation, offline restart and reconnect: tests/verify-offline.js.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = x => JSON.stringify(x);

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'build-pwa.js'), 'utf8');
const ORIGIN = 'https://app.test';

/* The worker as build-pwa.js writes it, for a split build that ships its bank and for a code-only one. */
const open = 'const SW = `', at = SRC.indexOf(open), end = SRC.indexOf('\n`;', at);
if (at < 0 || end < 0) throw new Error('build-pwa.js no longer defines the worker as const SW = `...`');
const template = new Function('contentVersion', 'path', 'DIST', 'contentManifest', 'shellDigest',
  'BUILD_ID', 'COMMIT', 'NO_CONTENT', 'fontAssets', 'echoAssets', 'psw', 'heroAssets = []', 'return `' + SRC.slice(at + open.length, end) + '\n`;');
const PSW = { name: 'vendor/photoswipe-0123456789ab.js', css: 'vendor/photoswipe-ba9876543210.css', pf: 'vendor/perfect-freehand-0a1b2c3d4e5f.js', lab: 'vendor/lab-5f4e3d2c1b0a.js',
  circ: 'vendor/circ-111111111111.js', wig: 'vendor/wig-222222222222.js', echo: 'vendor/echo-333333333333.js', claude: 'vendor/claude-444444444444.js', heart3d: 'vendor/heart3d-555555555555.js' };
const BUILD = 'bbbbbbbbbbbbbbbb';
const swFor = noContent => template(() => '0123456789abcdef', path, '/dist', {}, 'aaaaaaaaaaaaaaaa', BUILD, 'abc123def456', noContent,
  [['face.woff2']], [['loop.webp']], PSW, ['hero.webp']);

/* CacheStorage in memory, keyed by path; match() hands back headers and never needs a body read. */
function storage() {
  const buckets = new Map(), opened = [];
  const bucket = n => { if (!buckets.has(n)) buckets.set(n, new Map()); return buckets.get(n); };
  const key = r => new URL(typeof r === 'string' ? r : r.url, ORIGIN + '/').pathname;
  const cache = n => ({
    async match(req) {
      const e = bucket(n).get(key(req));
      return e ? Object.assign(new Response(e.body, { status: 200, headers: { 'content-type': e.type } }), {}) : undefined;
    },
    async put(req, res) { bucket(n).set(key(req), { body: await res.text(), type: res.headers.get('content-type') }); },
    async keys() { return [...bucket(n).keys()].map(p => new Request(ORIGIN + p)); },
  });
  return {
    caches: { open: async n => { opened.push(n); return cache(n); }, keys: async () => [...buckets.keys()], delete: async n => buckets.delete(n), has: async n => buckets.has(n) },
    put: (n, p, body, type) => bucket(n).set(new URL(p, ORIGIN + '/').pathname, { body, type }),
    drop: (n, p) => bucket(n).delete(new URL(p, ORIGIN + '/').pathname),
    opened,
  };
}

function worker(noContent) {
  const handlers = {}, st = storage();
  const names = vm.runInNewContext(swFor(noContent) + '\n;({ SHELL, CONTENT, PRECACHE, NICE_TO_HAVE, isContent });', {
    self: { addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } },
    location: { origin: ORIGIN }, caches: st.caches, fetch: async () => { throw new Error('no network in this suite'); }, URL, Response, console,
    /* A worker resolves a relative URL against its own location; Node's Request has none. */
    Request: class extends Request { constructor(u, o) { super(typeof u === 'string' ? new URL(u, ORIGIN + '/').href : u, o); } },
  });
  const typeOf = u => /\.js$/.test(u) ? 'text/javascript' : /\.css$/.test(u) ? 'text/css' : /\.json$/.test(u) ? 'application/json'
    : /\.(png|webp)$/.test(u) ? 'image/' + u.split('.').pop() : /\.woff2$/.test(u) ? 'font/woff2' : /webmanifest$/.test(u) ? 'application/manifest+json' : 'text/html';
  const bucketOf = u => (names.isContent(u) ? names.CONTENT : names.SHELL);
  /* Every entry install would store, as install would store it. */
  const fill = () => { for (const u of [...names.PRECACHE, ...names.NICE_TO_HAVE]) st.put(bucketOf(u), u, 'x', typeOf(u)); };
  /* The report, asked the way Settings asks: a message with a port, answered on the port, the event held open. */
  const ask = (data = { type: 'systole-offline' }) => new Promise(resolve => {
    let held = null;
    const port = { postMessage: m => resolve({ reply: m, held }) };
    if (!handlers.message) return resolve({ reply: undefined, held, noHandler: true });
    handlers.message({ data, ports: [port], waitUntil: p => { held = p; } });
    setTimeout(() => resolve({ reply: undefined, held }), 200);
  });
  return { st, names, fill, ask, bucketOf, typeOf };
}

/* offlineState, from the module Settings runs. */
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'app', 'settings.js'), 'utf8');
const ctx = {}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(MOD, ctx);
const state = f => {
  const fn = ctx.SettingsScreen && ctx.SettingsScreen.offlineState;
  if (typeof fn !== 'function') return { state: 'NO offlineState' };
  try { return fn(Object.assign({ file: false, sw: true, failed: '', active: true, installing: false, page: BUILD, bank: 'shipped', figuresTotal: 4,
    worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 4 } }, f)); } catch (err) { return { state: 'THREW ' + err.message }; }
};

(async () => {
  head('the worker reports what it holds for its own build');
  for (const noContent of [false, true]) {
    const kind = noContent ? 'code-only' : 'split';
    const w = worker(noContent);
    ok(kind + ': required entries are the precache, and the split build\'s include its bank',
      w.names.PRECACHE.includes('app.js') && w.names.PRECACHE.includes('index.html') && w.names.PRECACHE.includes('content/questions.json') === !noContent);
    w.fill();
    const full = await w.ask();
    ok(kind + ': a full install answers on the port with its build and nothing missing',
      !!full.reply && full.reply.build === BUILD && full.reply.required === w.names.PRECACHE.length && full.reply.missing === 0
        && full.reply.optional === w.names.NICE_TO_HAVE.length && full.reply.optionalMissing === 0, J(full.reply));
    ok(kind + ': the reply is held open by the event that asked', !!full.held && typeof full.held.then === 'function');
    w.st.drop(w.bucketOf('app.js'), 'app.js');
    const gap = await w.ask();
    ok(kind + ': a required file not stored is counted missing', !!gap.reply && gap.reply.missing === 1, J(gap.reply));
    w.st.put(w.bucketOf('app.js'), 'app.js', '<html>sign in</html>', 'text/html; charset=utf-8');
    const poisoned = await w.ask();
    ok(kind + ': a sign-in page stored as app.js is counted missing, not held', !!poisoned.reply && poisoned.reply.missing === 1, J(poisoned.reply));
    w.st.put(w.bucketOf('app.js'), 'app.js', 'x', 'text/javascript');
    w.st.drop(w.bucketOf('icons/icon-192.png'), 'icons/icon-192.png');
    const art = await w.ask();
    ok(kind + ': a missing optional icon is counted apart from what the app needs', !!art.reply && art.reply.missing === 0 && art.reply.optionalMissing === 1, J(art.reply));
  }
  {
    const w = worker(false);
    w.fill();
    w.st.put(w.names.CONTENT, 'content/figures/a.webp', 'x', 'image/webp');
    w.st.put(w.names.CONTENT, 'content/figures/b.png', 'x', 'image/png');
    w.st.put(w.names.CONTENT, 'content/refs-seed.json', 'x', 'application/json');
    const figs = await w.ask();
    ok('figures are counted from the content cache\'s keys, and only figures', !!figs.reply && figs.reply.figures === 2, J(figs.reply));
    const other = await w.ask({ type: 'something-else' });
    ok('any other message is left alone', !other.noHandler && other.reply === undefined && other.held === null);
    const caches = new Set(w.st.opened);
    ok('the report opens only this build\'s own two caches', caches.size > 0 && [...caches].every(n => n === w.names.SHELL || n === w.names.CONTENT), J([...caches]));
  }

  head('Settings tells each state apart, and a controller alone is not "ready"');
  const s = f => state(f).state;
  ok('a single file opens without a connection', s({ file: true }) === 'single-file');
  ok('a browser with no service worker cannot keep it', s({ sw: false }) === 'unsupported');
  ok('a rejected registration is a failure, with a local action', s({ failed: 'SecurityError' }) === 'failed' && state({ failed: 'SecurityError' }).action === 'retry');
  ok('an install still running is pending', s({ active: false, installing: true }) === 'pending');
  ok('no worker at all is not ready, and offers to save', s({ active: false, installing: false }) === 'pending' && state({ active: false }).action === 'retry');
  ok('an active worker that does not answer is unknown, not ready', s({ worker: null }) === 'unknown');
  ok('a worker of another build cannot certify this one', s({ worker: { build: 'cccccccccccccccc', required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 0 } }) === 'stale');
  ok('a page with no build stamp cannot be matched, so it is not certified', s({ page: '' }) === 'stale');
  ok('a required file missing is incomplete, with a local action', s({ worker: { build: BUILD, required: 12, missing: 2, optional: 5, optionalMissing: 0, figures: 0 } }) === 'incomplete'
    && state({ worker: { build: BUILD, required: 12, missing: 2, optional: 5, optionalMissing: 0, figures: 0 } }).action === 'retry');
  ok('a saved shell with no bank on the device is not study-ready', s({ bank: 'none' }) === 'no-bank');
  ok('everything stored for this build, with a bank, is ready', s({}) === 'ready');
  ok('an imported bank is ready without any figure in the cache', s({ bank: 'imported', figuresTotal: 0, worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 0 } }) === 'ready');
  const thin = state({ worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 3, figures: 1 } });
  ok('missing artwork and unsaved figures leave core study ready, and say so', thin.state === 'ready' && /1 of 4 figures/.test(thin.text) && /artwork/i.test(thin.text), J(thin));
  ok('a ready state offers no action', state({}).state === 'ready' && !state({}).action);
  ok('connection is not part of the verdict', s({ online: false }) === 'ready' && J(state({ online: false })) === J(state({ online: true })));

  head('the loader records a failed registration where Settings reads it');
  const loader = (() => { const a = SRC.indexOf('const LOADER = `'), b = SRC.indexOf('</script>`;', a); return blankComments(SRC.slice(a, b)); })();
  ok('the registration\'s rejection is kept on window, by its name', /serviceWorker\.register\('sw\.js'\)[\s\S]{0,200}SYSTOLE_SW_FAILED\s*=/.test(loader));
  ok('and the registration is no longer swallowed by an empty catch', !/serviceWorker\.register\('sw\.js'\);\s*\}\s*catch\s*\(_\)\s*\{\s*\}/.test(loader));
  const settingsCode = blankComments(MOD);
  ok('Settings no longer calls a controller "offline"', !/serviceWorker\??\.controller\s*\?[^:]*offline/.test(settingsCode));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FAIL  the suite threw: ' + e.message); process.exit(1); });
