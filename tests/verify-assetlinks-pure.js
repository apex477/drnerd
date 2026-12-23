'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {isDeepStrictEqual: equal} = require('node:util');
const {statements, twaManifest} = require('../scripts/assetlinks');
const root = path.resolve(__dirname, '..');
const template = require('../android/twa-manifest.json');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
let passed = 0, failed = 0;
function ok(label, condition) {
  if (condition) passed++; else failed++;
  console.log(condition ? 'PASS' : 'FAIL', label);
}

// Invented bytes, independent of any certificate.
const fp = Array.from({length: 32}, (_, i) => i.toString(16).padStart(2, '0')).join(':');
const expected = [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app', package_name: 'org.example.test',
    sha256_cert_fingerprints: ['00:01:02:03:04:05:06:07:08:09:0A:0B:0C:0D:0E:0F:10:11:12:13:14:15:16:17:18:19:1A:1B:1C:1D:1E:1F']
  }
}];
ok('literal Android statement', equal(statements('org.example.test', fp), expected));
function invalid(s) {
  try { statements('org.example.test', s); return false; }
  catch (e) { return e.message.includes('SYSTOLE_ANDROID_SHA256'); }
}
ok('refuses malformed fingerprints even after a valid one',
  ['', fp.slice(3), fp + ':00', fp.replace('0a', 'gg'), fp.replaceAll(':', ''), fp + ',bad'].every(invalid));
const host = 'study.example.org';
const base = 'https://' + host + '/';
const env = {...process.env};
delete env.SYSTOLE_ANDROID_SHA256;
delete env.SYSTOLE_PUBLIC_HOST;
delete env.SYSTOLE_HERO_GLB;
const missing = spawnSync(process.execPath, ['scripts/assetlinks.js'], {cwd: root, env, encoding: 'utf8'});
ok('Android generation requires an explicit host', missing.status === 1 && missing.stderr.includes('SYSTOLE_PUBLIC_HOST'));

const build = path.join(root, 'build');
fs.mkdirSync(build, {recursive: true});
const tmp = fs.mkdtempSync(path.join(build, 'assetlinks-'));
const dist = path.join(tmp, 'dist');
const file = path.join(dist, '.well-known/assetlinks.json');
/* An owner's model named on the laptop must not reach the public build (REVIEW-2026-12-14 finding 13): the build is
   given a file that is not a model at all, which build-pwa.js and the assembler refuse if either reads it. */
const notAModel = path.join(tmp, 'not-a-model.glb');
function run(vars) {
  fs.writeFileSync(notAModel, 'not a glTF binary');
  const result = spawnSync(process.execPath, ['-e',
    "require('./scripts/build-public').buildPublic(" + JSON.stringify(tmp) + ", [])"],
    {cwd: root, env: {...env, SYSTOLE_HERO_GLB: notAModel, ...vars}, encoding: 'utf8'});
  if (result.status !== 0) throw new Error('public build failed: ' + ((result.stderr.match(/^\w*Error: .*$/m) || [])[0] || result.stderr.slice(-400)));   // the reason: the tail is only the stack
  return result.stdout;
}
try {
  const other = 'FF:' + fp.slice(3);
  run({SYSTOLE_ANDROID_SHA256: fp + ', ' + other});
  let actual;
  try { actual = read(file); } catch (_) { /* missing or invalid fails below */ }
  const headers = fs.readFileSync(path.join(dist, '_headers'), 'utf8');
  ok('public build serves both fingerprints as JSON with the site policy',
    equal(actual, statements(template.packageId, fp + ',' + other)) &&
    headers.includes('/.well-known/assetlinks.json\n  Content-Type: application/json\n') &&
    headers.includes("connect-src 'self'"));
  const web = read(path.join(dist, 'manifest.webmanifest'));
  const rendered = twaManifest(web, host, template.packageId);
  const resolved = JSON.parse(JSON.stringify(template).replaceAll('${SYSTOLE_PUBLIC_HOST}', host));
  const icon = purpose => base + web.icons.find(i => i.sizes === '512x512' && (i.purpose || 'any') === purpose).src;
  ok('template matches web colours, icons and launch settings',
    equal(rendered, resolved) && resolved.host === host && resolved.name === web.name &&
    resolved.launcherName === web.short_name && resolved.themeColor === web.theme_color &&
    resolved.backgroundColor === web.background_color && resolved.iconUrl === icon('any') &&
    resolved.maskableIconUrl === icon('maskable') && resolved.display === web.display &&
    resolved.orientation === web.orientation && resolved.startUrl === new URL(web.start_url, base).pathname);
  const hero = fs.readdirSync(path.join(dist, 'content')).filter(n => /\.glb$/.test(n));
  ok('a SYSTOLE_HERO_GLB in the environment is ignored: the bundled heart ships, as two levels', hero.length === 2 && /^medical-heart-[0-9a-f]{12}\.glb$/.test(hero[0]));
  const log = run({});
  ok('unset fingerprint leaves no association after a signed build',
    !fs.existsSync(file) && log.includes('omitting .well-known/assetlinks.json'));
} finally { fs.rmSync(tmp, {recursive: true, force: true}); }
console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
