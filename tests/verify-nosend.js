#!/usr/bin/env node
'use strict';
/*
 * Nothing leaves the device that the fellow did not ask to send (roadmap T21).
 *
 *   node tests/verify-nosend.js            (SYSTOLE_ENGINE=webkit for WebKit)
 *
 * Two builds made here, in a scratch folder under build/: the public app (scripts/build-public.js), and a private-style
 * split build of the synthetic export (scripts/build-pwa.js --out), which ships its bank and runs the Settings identity
 * lookup. Each is served from loopback. The browser is launched with a deny-by-default transport: its only proxy is a
 * server in this suite that refuses and counts every request for anywhere but the app's own origin, plain or tunnelled,
 * so nothing real goes out. The loopback server logs every request it answers, from the page and from its worker alike.
 * An init script, installed before the first navigation, counts every fetch, XMLHttpRequest, beacon, WebSocket and
 * EventSource the page attempts, blocked or not.
 *
 * WHAT IS ALLOWED. GET requests for files the deploy ships, from the page or its worker, and in the private build
 * /api/apex/identity while Settings is open. Nothing else: no other destination, no request with a body, no
 * request to /api/ in the public build.
 *
 * WHAT IS SEEDED. Invented markers, new each run, in a question's stem, its keyed option, its explanation, a
 * reference note's text, that question's id (which its study history records), and a stored test credential. A
 * marker in any request's URL, headers or body fails, wherever it went.
 *
 * WHAT IS DONE. Boot to the import screen, one refused import (the recoverable error), the import, a launch with the
 * credential stored, a review answered, a backup exported and restored, a launch with the server stopped, and the
 * server back with the browser told it is online. Each is followed by an idle wait in which nothing may be sent.
 * Storage is then searched for a queued or persisted outbound event.
 *
 * SENSITIVITY. One rejected send (a beacon to another host carrying a marker) and one queued event (an outbox entry
 * in localStorage) are injected and must each be caught, so a detector that sees nothing cannot pass the suite.
 *
 * WHAT IS PRINTED. Categories and counts only: never a request body, a key, a query string or a marker.
 */
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { launch, engineName } = require('./_engine.js');
const { booted, resolved } = require('./_render.js');
const { onDeath, watch } = require('./_deathnote.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = 'setup';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };
/* What the browser did, kept for the death note by count only: watch() records request URLs, and none is printed. */
const events = [], errors = [];
const ROOT = path.join(__dirname, '..');
const IDLE_MS = 2500;

/* The markers, new each run, so no earlier output can hold them. */
const hex = () => crypto.randomBytes(5).toString('hex');
const MARK = { stem: 'zqstem' + hex(), key: 'zqkey' + hex(), explanation: 'zqexpl' + hex(), reference: 'zqref' + hex(),
  history: 'ZQH' + hex().toUpperCase(), credential: 'AIzaZQCRED' + hex() + hex() };
const MARKERS = Object.values(MARK);
const markerIn = text => MARKERS.some(m => text.includes(m));

/* What was observed, as categories. tally() prints counts, never the requests. */
const seen = [];
const note = (category, detail) => seen.push({ category, ...detail });
const tally = list => {
  const n = {};
  for (const s of list) n[s.category] = (n[s.category] || 0) + 1;
  return Object.entries(n).map(([k, v]) => k + ' ×' + v).join(', ') || 'none';
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml' };

/* A deploy on loopback that logs what it is asked. identity: the private build's /api/apex/identity answer, or null. */
function host(dist, identity) {
  const sockets = new Set(); let port = 0;
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const u = new URL(req.url, 'http://x'), body = Buffer.concat(chunks).toString('latin1');
      let p = decodeURIComponent(u.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(dist, p);
      const shipped = file.startsWith(dist + path.sep) && !!fs.statSync(file, { throwIfNoEntry: false })?.isFile();
      const text = req.url + '\n' + JSON.stringify(req.headers) + '\n' + body;
      const at = { method: req.method, shipped, api: p.startsWith('/api/'), identity: p === '/api/apex/identity', body: body.length > 0, marker: markerIn(text), t: Date.now() };
      origin.log.push(at);
      if (at.identity && identity && req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(identity)); }
      if (req.method !== 'GET' || !shipped) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(fs.readFileSync(file));
    });
  });
  srv.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  const origin = {
    log: [],
    up: () => new Promise(r => srv.listen(port, '127.0.0.1', () => { port = srv.address().port; origin.base = 'http://127.0.0.1:' + port; r(origin.base + '/'); })),
    down: () => new Promise(r => { srv.close(() => r()); for (const s of sockets) s.destroy(); }),
  };
  return origin;
}

/* The deny-by-default transport: the browser's proxy. A request for an app origin is passed to it (an engine that
   sends loopback through its proxy still reaches the app); any other is refused and counted, and a tunnel (https,
   wss) is refused before it opens. The destination is counted by kind, never printed. */
function denyProxy(apps) {
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      let u = null; try { u = new URL(req.url); } catch (_) {}
      const app = u && apps().find(a => a.base === u.origin);
      if (app) {
        const fwd = http.request(app.base + u.pathname + u.search, { method: req.method, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
        fwd.on('error', () => res.destroy());
        return fwd.end(Buffer.concat(chunks));
      }
      note('outbound request refused', { marker: markerIn(req.url + JSON.stringify(req.headers) + Buffer.concat(chunks).toString('latin1')) });
      res.writeHead(403); res.end();
    });
  });
  srv.on('connect', (req, socket) => { note('outbound tunnel refused', { marker: markerIn(req.url) }); socket.destroy(); });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, close: () => srv.close() })));
}

/* In the page, before anything else runs: each kind of send, counted, with whether it carried a marker. The markers
   are handed in so the page never needs to say what it sent. blob: and data: are not the network. */
function observe(markers) {
  const log = window.__sends = [];
  const has = v => { try { const s = typeof v === 'string' ? v : v == null ? '' : v instanceof URLSearchParams ? v.toString() : typeof v === 'object' && !(v instanceof Blob) && !(v instanceof ArrayBuffer) ? JSON.stringify(v) : String(v); return markers.some(m => s.indexOf(m) > -1); } catch (_) { return false; } };
  const local = u => /^(blob|data):/.test(String(u));
  const f = window.fetch;
  window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (!local(u)) log.push({ kind: 'fetch', url: new URL(u, location.href).href, method: (init && init.method) || (input && input.method) || 'GET', marker: has(u) || has(init && init.body) || has(init && init.headers) });
    return f.apply(this, arguments);
  };
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__s = { kind: 'xhr', url: new URL(u, location.href).href, method: m, marker: has(u) }; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) { if (this.__s && !local(this.__s.url)) { this.__s.marker = this.__s.marker || has(b); log.push(this.__s); } return send.apply(this, arguments); };
  if (navigator.sendBeacon) { const b = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (u, d) { log.push({ kind: 'beacon', url: new URL(u, location.href).href, method: 'POST', marker: has(u) || has(d) }); return b(u, d); }; }
  const W = window.WebSocket; if (W) window.WebSocket = function (u, p) { log.push({ kind: 'websocket', url: String(u), method: 'GET', marker: has(u) }); return new W(u, p); };
  const E = window.EventSource; if (E) window.EventSource = function (u, o) { log.push({ kind: 'eventsource', url: new URL(u, location.href).href, method: 'GET', marker: has(u) }); return new E(u, o); };
}

/* Storage that could hold an event waiting to be sent: its names, and whether any value outside the credential's
   own store carries a marker. Read in the page; only verdicts come back. */
const OUTBOX = /telemetry|analytic|beacon|outbox|tracking|metric|event.?queue|pending.?send/i;
async function storageVerdict(pg) {
  return pg.evaluate(async ({ markers, outbox }) => {
    const out = { queued: 0, markerCopies: 0, foreignCache: 0 };
    const re = new RegExp(outbox.source, outbox.flags);
    for (const store of [localStorage, sessionStorage]) for (let i = 0; i < store.length; i++) {
      const k = store.key(i), v = store.getItem(k) || '';
      if (re.test(k)) out.queued++;
      if (k !== 'accsap12.ai' && k !== 'systole.ai.session' && markers.some(m => m.indexOf('AIza') === 0 && v.indexOf(m) > -1)) out.markerCopies++;
    }
    if (indexedDB.databases) for (const d of await indexedDB.databases()) if (re.test(d.name || '')) out.queued++;
    for (const name of await caches.keys()) {
      if (re.test(name)) out.queued++;
      for (const r of await (await caches.open(name)).keys()) if (new URL(r.url).origin !== location.origin || r.method !== 'GET') out.foreignCache++;
    }
    return out;
  }, { markers: MARKERS, outbox: { source: OUTBOX.source, flags: OUTBOX.flags } });
}

/* The sample package the public build writes, with the markers put in: a question with no figure gets the history
   marker as its id and the others in its stem, keyed option and explanation; a note gets the reference marker. */
async function markedPackage(sampleZip, dir) {
  const sb = {}; new Function(fs.readFileSync(path.join(ROOT, 'src', 'core', 'zipread.js'), 'utf8')).call(sb);
  const z = fs.readFileSync(sampleZip);
  const files = (await sb.ZipRead.read(z.buffer.slice(z.byteOffset, z.byteOffset + z.length))).files;
  const get = n => Buffer.from(files.find(f => f.name === n).bytes);
  const qs = JSON.parse(get('questions.json').toString('utf8'));
  const i = qs.findIndex(q => !q.img && !(q.figs && q.figs.length));
  const q = qs[i];
  q.id = MARK.history;
  q.s = q.s + ' ' + MARK.stem;
  const o = q.o[q.ci]; if (o && typeof o === 'object') o.t = o.t + ' ' + MARK.key; else q.o[q.ci] = String(o) + ' ' + MARK.key;
  q.ex = (q.ex || '') + ' ' + MARK.explanation;
  qs.splice(i, 1); qs.unshift(q);
  fs.mkdirSync(path.join(dir, 'figures'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'questions.json'), JSON.stringify(qs));
  const manifest = JSON.parse(get('manifest.json').toString('utf8'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  for (const f of files) if (f.name.startsWith('figures/')) fs.writeFileSync(path.join(dir, f.name), Buffer.from(f.bytes));
  const extras = {};
  for (const f of files) if (f.name.startsWith('extra/')) extras[f.name.slice(6)] = Buffer.from(f.bytes);
  const seed = JSON.parse(extras['refs-seed.json'].toString('utf8'));
  seed[0].body = String(seed[0].body) + ' ' + MARK.reference;
  extras['refs-seed.json'] = Buffer.from(JSON.stringify(seed));
  const out = path.join(dir, '..', 'marked.zip');
  require('../tools/pack-content.js').pack(dir, out, extras);
  return { zip: out, id: MARK.history, ci: q.ci, ch: q.ch };
}

/* The verdict on everything observed since `from`: the origin's log, the page's sends, and what the proxy refused. */
function findings(app, pageSends, from, { identityAllowed = () => false } = {}) {
  const bad = [];
  for (const r of app.log.slice(from.log)) {
    if (r.marker) bad.push({ category: 'marker sent to the app\'s origin' });
    if (r.method !== 'GET') bad.push({ category: 'request with method ' + r.method });
    else if (r.identity) { if (!identityAllowed(r)) bad.push({ category: 'identity lookup with Settings closed' }); }
    else if (r.api) bad.push({ category: 'API request' });
    else if (!r.shipped) bad.push({ category: 'request for a file the deploy does not ship' });
  }
  for (const s of pageSends.slice(from.sends)) {
    if (s.marker) bad.push({ category: 'marker in a page ' + s.kind });
    if (!s.url.startsWith(app.base + '/')) bad.push({ category: 'page ' + s.kind + ' to another destination' });
    if (s.kind === 'beacon' || s.kind === 'websocket' || s.kind === 'eventsource') bad.push({ category: 'page ' + s.kind });
  }
  for (const s of seen.slice(from.seen)) bad.push({ category: s.category + (s.marker ? ' (with a marker)' : '') });
  return bad;
}
function judge(label, app, pageSends, from, opts) {
  const bad = findings(app, pageSends, from, opts);
  ok(label, bad.length === 0, bad.length ? tally(bad) : 'own-origin GETs ×' + app.log.slice(from.log).length);
}
const mark = async (app, pg) => ({ log: app.log.length, sends: (await sends(pg)).length, seen: seen.length });
const sends = pg => pg.evaluate(() => window.__sends || []).catch(() => []);
const idle = pg => pg.waitForTimeout(IDLE_MS);

/* The backup, exported by the app's own button and restored by its own importer, as verify-backup drives it. */
async function exportAndRestore(pg) {
  return pg.evaluate(async () => {
    const made = [];
    const orig = URL.createObjectURL;
    URL.createObjectURL = function (b) { made.push(b); return orig.call(URL, b); };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {};
    try { await exportMarkup(false); } finally { URL.createObjectURL = orig; HTMLAnchorElement.prototype.click = click; }
    const blob = made.find(b => b && b.size > 0);
    if (!blob) return { exported: false };
    const text = await new Response(blob).text();
    const file = new File([text], 'backup.json', { type: 'application/json' });
    const ce = document.createElement; let input = null;
    document.createElement = function (tag) { const el = ce.call(document, tag); if (tag === 'input') { input = el; el.click = () => {}; } return el; };
    importMarkup();
    document.createElement = ce;
    const dt = new DataTransfer(); dt.items.add(file);
    Object.defineProperty(input, 'files', { value: dt.files, configurable: true });
    const read = FileReader.prototype.readAsText;
    const done = new Promise((resolve, reject) => {
      FileReader.prototype.readAsText = function () {
        const loaded = this.onload;
        this.onload = function () { Promise.resolve().then(() => loaded.apply(this, arguments)).then(resolve, reject); };
        return read.apply(this, arguments);
      };
    });
    try { input.onchange(); } finally { FileReader.prototype.readAsText = read; }
    await done;
    return { exported: true, bytes: text.length };
  });
}

onDeath(() => ({ section, checks: passed + failed, errors: [errors.length + ' page error(s), not quoted'], events: events.length + ' browser event(s)' }));
(async () => {
  fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
  const scratch = fs.mkdtempSync(path.join(ROOT, 'build', 'nosend-'));
  let browser = null;
  const apps = [];
  try {
    /* The public build, and its sample package with the markers in. */
    const pubOut = path.join(scratch, 'public');
    require('../scripts/build-public.js').buildPublic(pubOut, []);
    const marked = await markedPackage(path.join(pubOut, 'public-sample-content.zip'), path.join(scratch, 'marked'));
    /* A private-style split build of the same invented export, into the scratch folder only. */
    const privOut = path.join(scratch, 'private');
    const { execFileSync } = require('child_process');
    const exportHtml = path.join(pubOut, 'export', 'export.html');
    const shell = path.join(privOut, 'systole.html');
    fs.mkdirSync(privOut, { recursive: true });
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'assemble-app.js'), exportHtml, '--refs', path.join(pubOut, 'export', 'refs'),
      '--ref-images', path.join(pubOut, 'export', 'refs-images'), '--out', shell], { stdio: 'ignore' });
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'extract-content.js'), shell, path.join(privOut, 'content')], { stdio: 'ignore' });
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-pwa.js'), shell, '--content', path.join(privOut, 'content'), '--out', path.join(privOut, 'dist')], { stdio: 'ignore' });

    const pub = host(path.join(pubOut, 'dist'), null), priv = host(path.join(privOut, 'dist'), { email: 'guest@example.invalid', owner: 'Invented Owner', role: 'guest' });
    apps.push(pub, priv);
    const pubUrl = await pub.up(), privUrl = await priv.up();
    const proxy = await denyProxy(() => apps);
    browser = await launch({ proxy: { server: 'http://127.0.0.1:' + proxy.port, bypass: '127.0.0.1,localhost' } });
    const context = async () => {
      const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
      await ctx.addInitScript(observe, MARKERS);
      ctx.on('dialog', d => d.accept().catch(() => {}));
      return ctx;
    };

    head('the transport and the detectors catch what they are for');
    {
      const ctx = await context(), pg = watch(await ctx.newPage(), events, '', errors);
      pg.on('dialog', d => d.accept().catch(() => {}));
      await pg.goto(pubUrl);
      await pg.waitForSelector('#bankImport', { timeout: 30000 }).catch(() => null);
      const from = await mark(pub, pg);
      /* The page's policy (connect-src 'self' blob: and Gemini's host) refuses any other host before the network, so
         the probe goes to the one outside host the page may reach: the transport must refuse and count it. */
      await pg.evaluate(m => { try { navigator.sendBeacon('https://generativelanguage.googleapis.com/v1beta/probe', m); } catch (_) {} }, MARK.stem);
      await idle(pg);
      const caught = findings(pub, await sends(pg), from);
      ok('a rejected beacon carrying a marker is caught, by the page and by the transport',
        caught.some(c => /page beacon/.test(c.category)) && caught.some(c => /marker in a page beacon/.test(c.category)) && caught.some(c => /outbound (tunnel|request) refused/.test(c.category)), tally(caught));
      await pg.evaluate(m => localStorage.setItem('systole.outbox', JSON.stringify([{ e: m }])), MARK.history);
      const q = await storageVerdict(pg);
      ok('a queued event in storage is caught', q.queued === 1, 'queued ×' + q.queued);
      await ctx.close();
    }

    head('the public build: boot, a refused import, the import, a review, a backup, offline and back');
    {
      seen.length = 0;
      const ctx = await context(), pg = watch(await ctx.newPage(), events, '', errors);
      let from = await mark(pub, pg);
      await pg.goto(pubUrl);
      await pg.waitForSelector('#bankImport', { timeout: 30000 }).catch(() => null);
      await idle(pg);
      judge('boot to the import screen sends nothing', pub, await sends(pg), from);

      from = await mark(pub, pg);
      const junk = path.join(scratch, 'not-a-bank.zip'); fs.writeFileSync(junk, 'not a zip at all ' + MARK.stem);
      await pg.setInputFiles('#bankFile', junk);
      await pg.waitForFunction(() => /Not imported/.test((document.getElementById('bankStatus') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => null);
      ok('the refused import is a recoverable error: the import screen is still there', await pg.evaluate(() => !!document.getElementById('bankImport')));
      await idle(pg);
      judge('and nothing is sent about it', pub, await sends(pg), from);

      from = await mark(pub, pg);
      await pg.setInputFiles('#bankFile', marked.zip);
      await booted(pg, { timeout: 60000 }).catch(() => null);
      ok('the marked package imports and the app opens on it', await pg.evaluate(id => typeof ALL_Q !== 'undefined' && ALL_Q.some(q => q.id === id), marked.id).catch(() => false));
      await idle(pg);
      judge('the import and the launch after it send nothing but the deploy\'s own files', pub, await sends(pg), from);

      from = await mark(pub, pg);
      await pg.evaluate(k => localStorage.setItem('accsap12.ai', JSON.stringify({ provider: 'gemini', gemini: { key: k, model: 'gemini-2.5-flash', remember: true }, claude: { models: {} } })), MARK.credential);
      await pg.reload();
      await booted(pg, { timeout: 60000 }).catch(() => null);
      await idle(pg);
      judge('a launch with a stored credential sends nothing', pub, await sends(pg), from);

      from = await mark(pub, pg);
      const answered = await pg.evaluate(({ id, ci, ch }) => {
        const q = ALL_Q.find(x => x.id === id);
        startQuiz(ch, 'due', [q]);
        selectOpt(ci);
        return !!(S.srs && S.srs[id]) || (typeof LOG !== 'undefined' && LOG.some(e => JSON.stringify(e).indexOf(id) > -1));
      }, marked).catch(() => false);
      ok('a review of the marked question is answered and recorded', answered);
      await idle(pg);
      judge('the review sends nothing', pub, await sends(pg), from);

      from = await mark(pub, pg);
      const backup = await exportAndRestore(pg).catch(e => ({ exported: false, error: e.message.split('\n')[0].slice(0, 60) }));
      ok('a backup is exported and restored by the app\'s own controls', backup.exported === true, backup.exported ? 'bytes ' + backup.bytes : 'not exported');
      await idle(pg);
      judge('the backup and its restore send nothing', pub, await sends(pg), from);

      await resolved(pg, () => navigator.serviceWorker.getRegistration().then(r => !!(r && r.active)), null, { timeout: 30000 }).catch(() => null);
      await pub.down();
      from = await mark(pub, pg);
      await pg.reload().catch(() => null);
      await booted(pg, { timeout: 60000 }).catch(() => null);
      ok('with the server stopped, the app opens from what is stored', await pg.evaluate(() => typeof ALL_Q !== 'undefined' && ALL_Q.length > 0).catch(() => false));
      await idle(pg);
      judge('offline, nothing is attempted anywhere else, and nothing waits to be sent', pub, await sends(pg), from);

      await pub.up();
      from = await mark(pub, pg);
      await pg.evaluate(() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
      await idle(pg);
      judge('reconnected, nothing queued is sent', pub, await sends(pg), from);

      const st = await storageVerdict(pg);
      ok('storage holds no queued or persisted outbound event', st.queued === 0 && st.foreignCache === 0, 'queued ×' + st.queued + ', foreign cache entries ×' + st.foreignCache);
      ok('and the credential is kept only in its own store', st.markerCopies === 0, 'copies ×' + st.markerCopies);
      await ctx.close();
    }

    head('the private-style build: the identity lookup happens only while Settings is open');
    {
      seen.length = 0;
      const ctx = await context(), pg = watch(await ctx.newPage(), events, '', errors);
      const from = await mark(priv, pg);
      await pg.goto(privUrl);
      await booted(pg, { timeout: 60000 }).catch(() => null);
      await pg.evaluate(k => localStorage.setItem('accsap12.ai', JSON.stringify({ provider: 'gemini', gemini: { key: k, model: 'gemini-2.5-flash', remember: true }, claude: { models: {} } })), MARK.credential);
      await pg.reload();
      await booted(pg, { timeout: 60000 }).catch(() => null);
      await idle(pg);
      const ids = () => priv.log.slice(from.log).filter(r => r.identity).length;
      ok('no identity lookup at launch', ids() === 0, 'lookups ×' + ids());
      await pg.evaluate(() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
      await idle(pg);
      ok('nor when the browser comes online or the page is shown, with Settings closed', ids() === 0, 'lookups ×' + ids());
      const windows = [];
      windows.push([Date.now(), Infinity]);
      await pg.evaluate(() => openSettings());
      await idle(pg);
      ok('opening Settings looks the identity up', ids() >= 1, 'lookups ×' + ids());
      await pg.evaluate(() => closeSettings());
      windows[windows.length - 1][1] = Date.now();
      const shut = ids();
      await pg.evaluate(() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
      await idle(pg);
      ok('closed again, coming online or being shown does not look it up', ids() === shut, 'lookups ×' + (ids() - shut) + ' after close');
      judge('the private build sends nothing else, and the lookups fell inside Settings', priv, await sends(pg), from,
        { identityAllowed: r => windows.some(([a, b]) => r.t >= a && r.t <= b + 250) });
      await ctx.close();
    }
    proxy.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const a of apps) await a.down().catch(() => {});
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`\n${passed} passed, ${failed} failed  (${engineName()})`);
  process.exit(failed || !passed ? 1 : 0);
})();
