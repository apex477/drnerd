#!/usr/bin/env node
/*
 * The public app (docs/PUBLIC-APP.md): Systole for anyone, built with no
 * private export and nothing of the owner's.
 *
 *   npm run build:public            → build/public/dist, ready for a public host
 *
 * Every step writes under build/public/ and nowhere else, so on the owner's
 * laptop it cannot replace content/, dist/, build/systole.html or source/'s
 * package, which hold the private build:
 *
 *   1. scripts/synthetic-export.js   an invented bank, only to satisfy the
 *                                    build's inputs (the app's code is built
 *                                    around a bank; none of it ships)
 *   2. scripts/assemble-app.js       the single-file app from that bank
 *   3. scripts/extract-content.js    its content, into build/public/content
 *   4. scripts/build-pwa.js --no-content --public
 *                                    the code-only app, with no Worker, the
 *                                    header policy as _headers, and
 *                                    window.SYSTOLE_PUBLIC for the app
 *
 * Then it reads back what it wrote and refuses the build if any of it is not
 * the public build: a bank or figures in the upload, a _worker.js, no
 * _headers, missing legal files, or a flag that did not reach the app or the loader. A refusal
 * exits 1 and says which.
 *
 * The invented bank is packed beside dist as public-sample-content.zip:
 * placeholder text, licensed to nobody, that a store reviewer or a tester can
 * import to see the app working. It is not medical content.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'public');
const run = (script, args) => {
  console.log(`\n▸ node ${script} ${args.map(a => path.isAbsolute(a) ? path.relative(ROOT, a) : a).join(' ')}`);
  execFileSync(process.execPath, [path.join(ROOT, script), ...args], { cwd: ROOT, stdio: 'inherit' });
};

// Edit only the assembled public copy, before content digests and script hashes.
function publicShell(html, byline) {
  function replaceOnce(anchor, replacement) {
    if (!html.includes(anchor) || html.indexOf(anchor) !== html.lastIndexOf(anchor))
      throw new Error('build-public: expected one ' + anchor);
    html = html.replace(anchor, () => replacement);
  }
  const footer = '<footer><p>©';
  const links = '<p><a href="legal/privacy.html">Privacy</a> · <a href="legal/terms.html">Terms</a> · <a href="legal/disclaimer.html">Medical disclaimer</a></p>';
  const legal = '${window.SYSTOLE_PUBLIC === true ? ' + JSON.stringify(links) + ' : ""}';
  replaceOnce(footer, '<footer>' + legal + '<p>©');
  if (byline === 'hide')
    replaceOnce('© 2026 Dr Fahad Khan<span class="nav-cred"> · FCPS Cardiology</span>', '');
  return html;
}

function buildPublic(out, args) {
  if (args.length && (args.length !== 2 || args[0] !== '--byline' || !['keep', 'hide'].includes(args[1])))
    throw new Error('usage: node scripts/build-public.js [--byline keep|hide]');
  const byline = args[1] || 'keep';
  const SRC = path.join(out, 'export');
  const SHELL = path.join(out, 'systole.html');
  const CONTENT = path.join(out, 'content');
  const DIST = path.join(out, 'dist');
  const SAMPLE = path.join(out, 'public-sample-content.zip');
  // Only the CLI owns build/public. Tests supply a fresh directory.
  if (out === OUT) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(SRC, { recursive: true });
  run('scripts/synthetic-export.js', [path.join(SRC, 'export.html')]);
  run('scripts/assemble-app.js', [path.join(SRC, 'export.html'), '--refs', path.join(SRC, 'refs'),
    '--ref-images', path.join(SRC, 'refs-images'), '--out', SHELL]);
  const original = fs.readFileSync(SHELL, 'utf8');
  fs.writeFileSync(SHELL, publicShell(original, byline));
  run('scripts/extract-content.js', [SHELL, CONTENT]);
  run('scripts/build-pwa.js', [SHELL, '--no-content', '--public', '--content', CONTENT, '--out', DIST, '--package', SAMPLE]);

  fs.cpSync(path.join(ROOT, 'app', 'legal'), path.join(DIST, 'legal'), { recursive: true });
  require('./assetlinks').writeAssetLinks(DIST);
  return original;
}

function verifyOutput(dist) {
  const problems = publicProblems(dist);
  if (problems.length) {
    console.error('\nbuild-public: this is not a public build, and nothing in the output is safe to deploy:');
    for (const p of problems) console.error('  · ' + p);
    process.exit(1);
  }
}

/* What makes a folder the public build, as problems; none means it is. Exported for tests/verify-public-pure.js. */
function publicProblems(dist) {
  const out = [];
  const has = rel => fs.existsSync(path.join(dist, rel));
  const read = rel => has(rel) ? fs.readFileSync(path.join(dist, rel), 'utf8') : '';
  if (!has('index.html') || !has('app.js')) out.push('index.html or app.js is missing');
  for (const name of ['privacy.html', 'terms.html', 'disclaimer.html', 'legal.css']) {
    const rel = 'legal/' + name;
    if (!fs.statSync(path.join(dist, rel), { throwIfNoEntry: false })?.isFile()) out.push(rel + ' is missing');
  }
  if (has('_worker.js')) out.push('_worker.js ships: the public build has no relay and must not carry the owner\'s Worker');
  if (!/Content-Security-Policy:/.test(read('_headers'))) out.push('_headers is missing or carries no Content-Security-Policy');
  for (const rel of ['content/questions.json', 'content/manifest.json', 'content/figures', 'content/refs-seed.json', 'content/refs-images'])
    if (has(rel)) out.push(rel + ' ships: the public build carries no bank, figures or notes');
  if (!/window\.SYSTOLE_PUBLIC=true;/.test(read('app.js'))) out.push('app.js does not set window.SYSTOLE_PUBLIC, so Apex would look for a relay');
  if (!/var PUBLIC_BUILD = true;/.test(read('index.html'))) out.push('the loader is not the public one (PUBLIC_BUILD is not true)');
  if (!/var NO_CONTENT = true;/.test(read('index.html'))) out.push('the loader is not code-only (NO_CONTENT is not true)');
  return out;
}
module.exports = { publicProblems, buildPublic, verifyOutput };
if (require.main === module) {
  buildPublic(OUT, process.argv.slice(2));
  verifyOutput(path.join(OUT, 'dist'));
  console.log('\n✓ public build: build/public/dist (no bank, no figures, no Worker; Apex takes a key typed on the device)');
  console.log('  sample package for testers: build/public/public-sample-content.zip (invented placeholder questions)');
}
