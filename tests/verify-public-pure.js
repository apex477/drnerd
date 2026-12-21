#!/usr/bin/env node
/*
 * The public build (docs/PUBLIC-APP.md): scripts/build-public.js and the
 * --public, --content and --out options of scripts/build-pwa.js.
 *
 *   node tests/verify-public-pure.js
 *
 * Pure Node, in a scratch folder of its own; it builds nothing. What is
 * measured, rather than assumed:
 *   - publicProblems() passes a folder shaped as the public build, and names
 *     each way one is not: a missing page or app, a _worker.js, no _headers or
 *     one with no policy, a bank, manifest, figures or notes in content/, and
 *     an app or loader without the public flag or the code-only one, a legal
 *     page still asking the owner for a contact address (unless
 *     allowPlaceholders), an icon the manifest or the iOS link names that is
 *     not on disk, and a model other than the bundled heart's two levels;
 *   - publicEnv() drops SYSTOLE_HERO_GLB from what every step runs in;
 *   - build-pwa.js refuses --public without --no-content, --content and --out,
 *     before it reads or writes anything, so a public build cannot read the
 *     private content/ or replace the private dist/;
 *   - and refuses an --out that is the checkout, outside it, or one of its
 *     sources, since the output folder is emptied first.
 *
 * The flag's effect on Apex is held by verify-apexwire-pure (noRelay, hosted)
 * and verify-apexsetup-pure (the panel's markup and its buttons).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { publicProblems, publicEnv } = require('../scripts/build-public.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-public-'));

const ICONS = ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
/* The loader, with the iOS icon link build-pwa.js puts in it. */
const loader = (noContent = true, publicBuild = true) =>
  '<link rel="apple-touch-icon" href="icons/icon-192.png"><script>var NO_CONTENT = ' + noContent + ';\n  var PUBLIC_BUILD = ' + publicBuild + ';</script>';
/* A folder shaped as the public build, with one thing changed by `change`; `options` go to publicProblems. */
function folder(name, change = () => {}, options) {
  const d = path.join(TMP, name);
  fs.mkdirSync(path.join(d, 'content', 'splash-heart'), { recursive: true });
  fs.writeFileSync(path.join(d, 'index.html'), loader());
  fs.writeFileSync(path.join(d, 'manifest.webmanifest'), JSON.stringify({ icons: ICONS.map(src => ({ src, sizes: '192x192' })) }));
  for (const rel of ICONS) put(rel)(d);
  put('content/medical-heart-0123456789ab.glb')(d);
  put('content/medical-heart-ba9876543210.glb')(d);
  fs.writeFileSync(path.join(d, 'app.js'), "window.HEART_SCAN_BASE='heart-scan/';\nwindow.SYSTOLE_PUBLIC=true;\n");
  fs.writeFileSync(path.join(d, '_headers'), "/*\n  Content-Security-Policy: default-src 'self'\n");
  for (const file of ['privacy.html', 'terms.html', 'disclaimer.html', 'legal.css']) put('legal/' + file, '<p>Contact team@example.org</p>')(d);
  change(d);
  return publicProblems(d, options);
}
const put = (rel, body = 'x') => d => { fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true }); fs.writeFileSync(path.join(d, rel), body); };
const says = (problems, re) => problems.length === 1 && re.test(problems[0]);

head('a folder is the public build, or says why not');
{
  const good = folder('good');
  ok('the public build\'s shape has no problems', good.length === 0, good.join('; ') || 'none');
  for (const file of ['privacy.html', 'terms.html', 'disclaimer.html', 'legal.css']) {
    const rel = 'legal/' + file;
    folder(file, d => fs.rmSync(path.join(d, rel)));
    const check = spawnSync(process.execPath, ['-e',
      "require('./scripts/build-public.js').verifyOutput(process.argv[1])", path.join(TMP, file)],
      { cwd: ROOT, encoding: 'utf8' });
    ok('refuses missing ' + rel, check.status === 1 && check.stderr.includes(rel + ' is missing'));
  }
  const r = {
    page: folder('nopage', d => fs.rmSync(path.join(d, 'index.html'))),
    worker: folder('worker', put('_worker.js', 'export default {}')),
    headers: folder('noheaders', d => fs.rmSync(path.join(d, '_headers'))),
    policy: folder('nopolicy', put('_headers', '/*\n  Referrer-Policy: no-referrer\n')),
  };
  ok('a missing page is named', r.page.some(p => /index\.html or app\.js is missing/.test(p)), r.page.join('; '));
  ok('a _worker.js is named: the owner\'s relay must not ship', says(r.worker, /^_worker\.js ships/), r.worker.join('; '));
  ok('no _headers, or one with no policy, is named', says(r.headers, /^_headers is missing/) && says(r.policy, /^_headers is missing/), [...r.headers, ...r.policy].join('; '));
  for (const rel of ['content/questions.json', 'content/manifest.json', 'content/figures/q1-0.webp', 'content/refs-seed.json', 'content/refs-images/hf.json']) {
    const p = folder('bank-' + rel.replace(/\W/g, '_'), put(rel));
    ok(`${rel} in the upload is named`, says(p, /ships: the public build carries no bank, figures or notes/), p.join('; '));
  }
  const filled = text => d => { for (const f of ['privacy', 'terms', 'disclaimer']) put(`legal/${f}.html`, text)(d); };
  const holder = folder('placeholder', put('legal/terms.html', '<p>Contact [owner to add contact address]</p>'));
  ok('a legal page still asking the owner for a contact address is named, and which page',
     says(holder, /^legal\/terms\.html still reads "\[owner to add contact address\]"/), holder.join('; '));
  const allowed = folder('placeholder-allowed', put('legal/terms.html', '<p>Contact [owner to add contact address]</p>'), { allowPlaceholders: true });
  ok('--allow-placeholders skips that check and no other', allowed.length === 0 &&
     says(folder('placeholder-allowed-worker', d => { put('legal/terms.html', '[owner to add contact address]')(d); put('_worker.js')(d); }, { allowPlaceholders: true }), /^_worker\.js ships/));
  ok('a filled-in contact line passes', folder('filled', filled('<p>Contact study@example.org</p>')).length === 0);
  const blank = folder('blank', put('legal/privacy.html', '<p>Contact </p>'));
  ok('an empty contact line blocks release', says(blank, /^legal\/privacy\.html needs a contact email/));
  const noList = folder('nolist', put('manifest.webmanifest', '{"icons":[]}'));
  ok('a manifest with an empty icon list blocks release', says(noList, /lists no icons/));
  const noIcon = folder('noicon', d => fs.rmSync(path.join(d, 'icons', 'icon-512.png')));
  ok('an icon the manifest names that is not on disk is named', says(noIcon, /^the manifest names the icon icons\/icon-512\.png, which is not in the build/), noIcon.join('; '));
  const noIcons = folder('noicons', d => fs.rmSync(path.join(d, 'icons'), { recursive: true }));
  ok('a build with no icons at all names each one, and the iOS link', noIcons.length === 4 &&
     noIcons.filter(p => /^the manifest names the icon/.test(p)).length === 3 && noIcons.some(p => /^the iOS icon/.test(p)), noIcons.join('; '));
  const noManifest = folder('nomanifest', d => fs.rmSync(path.join(d, 'manifest.webmanifest')));
  ok('a missing manifest is named', says(noManifest, /^manifest\.webmanifest is missing/), noManifest.join('; '));
  const noTouch = folder('notouch', d => fs.rmSync(path.join(d, 'icons', 'icon-192.png')));
  ok('the iOS icon link is read too: its file missing is named beside the manifest\'s',
     noTouch.some(p => /^the iOS icon icons\/icon-192\.png is not in the build/.test(p)) && noTouch.length === 2, noTouch.join('; '));
  const noLink = folder('nolink', put('index.html', '<script>var NO_CONTENT = true;\n  var PUBLIC_BUILD = true;</script>'));
  ok('a loader with no apple-touch-icon link is named', says(noLink, /^index\.html has no apple-touch-icon link/), noLink.join('; '));
  const third = folder('thirdglb', put('content/medical-heart-aaaaaaaaaaaa.glb'));
  ok('a third model beside the bundled heart\'s two is named', says(third, /^a model ships that is not the bundled heart's two levels/), third.join('; '));
  const stray = folder('strayglb', put('source-hero.glb'));
  ok('a model outside content/medical-heart-<hash>.glb is named', says(stray, /source-hero\.glb/), stray.join('; '));
  const env = publicEnv({ SYSTOLE_HERO_GLB: 'source/medical-original.glb', SYSTOLE_ANDROID_SHA256: 'x', PATH: 'p' });
  ok('the steps of the build run without SYSTOLE_HERO_GLB, and with the rest of the environment',
     !('SYSTOLE_HERO_GLB' in env) && env.SYSTOLE_ANDROID_SHA256 === 'x' && env.PATH === 'p', Object.keys(env).join(','));
  const noFlag = folder('noflag', put('app.js', "window.HEART_SCAN_BASE='heart-scan/';\n"));
  ok('an app without window.SYSTOLE_PUBLIC is named: Apex would look for a relay', says(noFlag, /SYSTOLE_PUBLIC/), noFlag.join('; '));
  const owner = folder('ownerloader', put('index.html', loader(true, false)));
  ok('the owner\'s loader is named', says(owner, /PUBLIC_BUILD is not true/), owner.join('; '));
  const full = folder('fullloader', put('index.html', loader(false, true)));
  ok('a loader that fetches a bank is named', says(full, /NO_CONTENT is not true/), full.join('; '));
}

head('what the public build can report about its generated icons');
{
  const { checkIcons } = require('../scripts/icon-output.js');
  const dist = path.join(TMP, 'render');
  const icons = ICONS.map(src => ({ src }));
  const problem = result => {
    try { checkIcons(dist, icons, result); return ''; }
    catch (e) { return e.message; }
  };
  put(ICONS[0])(dist);
  ok('the first icon alone is not a complete set even after a clean exit',
     problem({ status: 0 }).includes(ICONS[1]));
  put(ICONS[1])(dist);
  put(ICONS[2], '')(dist);
  ok('an empty final icon is named', problem({ status: 0 }).includes(ICONS[2]));
  put(ICONS[2])(dist);
  ok('all declared icons and a clean exit are accepted', !problem({ status: 0 }));
  const failed = problem({ status: 7, stderr: 'private-marker' });
  ok('a failed renderer reports its exit status without echoing its output',
     failed.includes('exit 7') && !failed.includes('private-marker'));
  ok('a killed renderer reports its signal', problem({ status: null, signal: 'SIGKILL' }).includes('SIGKILL'));

  // Stop a real invocation of the drawing script at its second screenshot.
  // The stand-in honours both an in-memory screenshot and a direct file write.
  const script = path.join(TMP, 'make-icons.js');
  fs.copyFileSync(path.join(ROOT, 'scripts', 'make-icons.js'), script);
  put('node_modules/playwright/index.js', `
    let count = 0;
    const page = {
      setContent() {}, setViewportSize() {}, close() {},
      screenshot({ path }) {
        if (++count === 2) throw new Error('second screenshot failed');
        const bytes = Buffer.from('fixture');
        if (path) require('fs').writeFileSync(path, bytes);
        return bytes;
      }
    };
    exports.chromium = { launch: () => ({ newPage: () => page, close() {} }) };
  `)(TMP);
  const out = path.join(TMP, 'interrupted');
  const render = spawnSync(process.execPath, [script], {
    encoding: 'utf8', env: { ...process.env, SYSTOLE_ICONS_OUT: out }
  });
  ok('a second screenshot failure leaves no partial upload',
     render.status === 1 && render.stderr.includes('second screenshot failed') &&
     (!fs.existsSync(out) || fs.readdirSync(out).length === 0));
}

head('build-pwa.js keeps a public build away from the private one');
{
  const pwa = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-pwa.js'), path.join(TMP, 'none.html'), ...args], { cwd: ROOT, encoding: 'utf8' });
  const needs = /--public needs --no-content, --content <dir> and --out <dir>/;
  const cases = [
    ['--public alone', ['--public']],
    ['--public without --no-content', ['--public', '--content', TMP, '--out', 'build/x']],
    ['--public without --content', ['--public', '--no-content', '--out', 'build/x']],
    ['--public without --out', ['--public', '--no-content', '--content', TMP]],
  ];
  for (const [label, args] of cases) {
    const r = pwa(...args);
    ok(`${label} is refused before anything is read`, r.status === 1 && needs.test(r.stderr), (r.stderr || '').split('\n')[0]);
  }
  for (const out of ['.', '..', 'src', 'docs/x', 'content', 'source/out', '.git', os.tmpdir()]) {
    const r = pwa('--out', out);
    ok(`--out ${out} is refused: it would be emptied`, r.status === 1 && /refusing to empty/.test(r.stderr), (r.stderr || '').split('\n')[0]);
  }
  /* Its own empty --content, so the stop is the same on a checkout with content/ (the owner's laptop) and without. */
  const empty = path.join(TMP, 'empty-content'); fs.mkdirSync(empty);
  const fine = pwa('--content', empty, '--out', 'build/public-test-never-made');
  ok('and a build folder in the checkout is not refused for its place (it stops later, for want of a bank)',
     !/refusing to empty|--public needs/.test(fine.stderr) && /questions\.json is missing/.test(fine.stderr), (fine.stderr || '').split('\n')[0]);
}

head('release inventory, checked independently of the upload tree');
{
  const base = path.join(TMP, 'release');
  const dist = path.join(base, 'dist');
  const inventory = path.join(base, 'public-inventory.json');
  const release = () => spawnSync(process.execPath, ['-e',
    "require('./scripts/build-public.js').verifyOutput(process.argv[1])", dist], { cwd: ROOT, encoding: 'utf8' });
  // Describe the fixture by its inputs. Never discover approved paths by walking dist.
  const model = 'content/medical-heart-0123456789ab.glb';
  const files = ['index.html', 'manifest.webmanifest', ...ICONS, model, 'content/medical-heart-ba9876543210.glb',
    'app.js', '_headers', 'legal/privacy.html', 'legal/terms.html', 'legal/disclaimer.html', 'legal/legal.css'];
  const sha = rel => require('crypto').createHash('sha256').update(fs.readFileSync(path.join(dist, rel))).digest('hex');
  folder('release/dist');
  files.push('content/splash-heart/heart.webp');
  put('content/splash-heart/heart.webp')(dist);
  ok('a release without the independent inventory is refused', release().status === 1);
  fs.writeFileSync(inventory, JSON.stringify(Object.fromEntries(files.map(rel => [rel, sha(rel)]))));
  ok('an intact public folder matches its declared inventory', release().status === 0);
  const reject = () => {
    const r = release();
    return r.status === 1 && /inventory/i.test(r.stderr) && !r.stderr.includes('private-marker');
  };
  for (const ext of ['json', 'zip', 'map', 'js']) {
    const rel = 'private-marker.' + ext;
    put(rel)(dist);
    ok('refuses an unlisted ' + ext + ' without logging its name', reject());
    fs.unlinkSync(path.join(dist, rel));
  }
  put(model, 'other model')(dist);
  ok('refuses different bytes under an approved model name', reject());
  put(model)(dist);
  const linked = path.join(dist, 'legal');
  fs.renameSync(linked, path.join(base, 'elsewhere'));
  fs.symlinkSync(path.join(base, 'elsewhere'), linked, 'junction');
  ok('refuses a linked directory with otherwise valid files', reject());
  fs.unlinkSync(linked);
  fs.renameSync(path.join(base, 'elsewhere'), linked);
  ok('removing the injected defects restores the positive control', release().status === 0);
  const { publicTarget } = require('../scripts/build-public.js');
  const upload = path.join(ROOT, 'build', 'public', 'dist');
  ok('the project and folder must both match the separately selected public target',
    typeof publicTarget === 'function' && publicTarget('study-demo', upload, 'study-demo') &&
    !publicTarget('study-demo', upload, 'other') && !publicTarget('systole', upload, 'systole') &&
    !publicTarget('study-demo', path.join(ROOT, 'dist'), 'study-demo') && !publicTarget('study-demo', upload, ''));
}

/* Probe both legacy ways of running an optimizer. Neither a configured CLI
   nor an npm launcher may run while packaging a model. */
{
  const master = path.join(TMP, 'oversized.glb');
  const output = path.join(TMP, 'prepared.glb');
  const marker = path.join(TMP, 'called');
  const stub = path.join(TMP, 'optimizer.js');
  const model = triangles => {
    const json = Buffer.from(JSON.stringify({ meshes: [{ primitives: [{ indices: 0 }] }], accessors: [{ count: triangles * 3 }] }));
    const header = Buffer.alloc(20);
    header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + json.length, 8);
    header.writeUInt32LE(json.length, 12); header.write('JSON', 16);
    return Buffer.concat([header, json]);
  };
  fs.writeFileSync(master, model(90001));
  fs.writeFileSync(stub, "require('fs').writeFileSync(process.env.PROBE, 'called');");
  const run = (args, cli) => spawnSync(process.execPath, args, {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, PROBE: marker, npm_execpath: stub, SYSTOLE_GLTF_CLI: cli }
  });
  for (const cli of ['', stub]) {
    fs.rmSync(marker, { force: true });
    const result = run(['-e', "require('./scripts/medical-asset').loadMedicalAsset(process.argv[1])", master], cli);
    ok('oversized packaging refuses before invoking ' + (cli ? 'the configured CLI' : 'npm'),
       result.status === 1 && /tools\/prepare-heart\.js/.test(result.stderr) && !fs.existsSync(marker));
  }
  const prep = path.join(ROOT, 'tools', 'prepare-heart.js');
  const copy = path.join(TMP, 'tools', 'prepare-heart.js');
  if (fs.existsSync(prep)) {
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(prep, copy);
    fs.mkdirSync(path.join(TMP, 'scripts'));
    fs.copyFileSync(path.join(ROOT, 'scripts', 'medical-asset.js'), path.join(TMP, 'scripts', 'medical-asset.js'));
  }
  fs.rmSync(marker, { force: true });
  const prepare = () => run([copy, master, output], stub);
  const absent = prepare();
  ok('preparation requires its own install and ignores ambient executables',
     absent.status === 1 && /npm ci --prefix/.test(absent.stderr) && !fs.existsSync(marker));
  const bin = path.join(TMP, 'tools', 'model-prep', 'node_modules', '@gltf-transform', 'cli', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const fake = path.join(bin, 'cli.js');
  fs.writeFileSync(fake, "require('fs').copyFileSync(process.argv[3], process.argv[4]);");
  const oversized = prepare();
  ok('preparation checks the optimized output before publishing it',
     oversized.status === 1 && /exceeds/.test(oversized.stderr) && !fs.existsSync(output));
  const small = model(42);
  fs.writeFileSync(fake, "require('fs').writeFileSync(process.argv[4], Buffer.from('" + small.toString('base64') + "', 'base64'));");
  const good = prepare();
  ok('explicit preparation accepts a fitting result and preserves the original',
     good.status === 0 && fs.readFileSync(output).equals(small) && fs.readFileSync(master).equals(model(90001)));
  fs.writeFileSync(output, 'keep');
  const existing = prepare();
  ok('preparation cannot overwrite an existing destination',
     existing.status === 1 && /already exists/.test(existing.stderr) && fs.readFileSync(output, 'utf8') === 'keep');
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
