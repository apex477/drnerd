#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const { buildPublic, publicProblems } = require('../scripts/build-public.js');

const ROOT = path.join(__dirname, '..');
// Owner decision: report the public transfer size without enforcing a limit.
const PUBLIC_BUDGET_BYTES = null;

// verify-pwa's meter is local to its browser run. Lift both declarations as
// one unit, as verify-bankstore does for the loader. Fail if it moves.
function measure(shellHtml, appJs) {
  const source = blankComments(fs.readFileSync(path.join(__dirname, 'verify-pwa.js'), 'utf8'));
  const meters = source.match(/const gzip = [^;]+;\s*const wireBytes = [^;]+;/g);
  if (meters?.length !== 1) throw new Error('expected one shell transfer calculation in verify-pwa.js');
  const meter = new Function('require', 'shellHtml', 'appJs', meters[0] + '\nreturn { gzip, wireBytes };');
  return meter(require, shellHtml, appJs);
}

function reportParts(html, js, gzip) {
  console.log('Transfer bytes: index.html ' + gzip(html) + ', app.js ' + gzip(js));
  const parts = [];
  for (const [, tag, body] of html.matchAll(/<(style|script)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    if (!body.trim()) continue;
    let name = tag;
    if (body.includes('var PUBLIC_BUILD =')) name = 'loader';
    else if (body.includes('BankStore') && body.includes('ZipRead')) name = 'bank modules';
    parts.push([name, gzip(body)]);
  }
  for (const file of ['zipread.js', 'bankpack.js', 'bankimport.js', 'bankstore.js']) {
    const code = require('../scripts/strip-comments').strip(fs.readFileSync(path.join(ROOT, 'src', 'core', file), 'utf8'), true);
    if (html.includes(code)) parts.push([file + ' (inside bank modules)', gzip(code)]);
  }
  console.log('Largest inline parts of index.html, gzipped separately (bytes, non-additive)');
  for (const [name, bytes] of parts.sort((a, b) => b[1] - a[1]).slice(0, 10))
    console.log('  ' + name + ' ' + bytes);
}

let passed = 0;
function check(out) {
  // Same entry point and default options as npm run build:public. Pure
  // suites always measure. Never read or replace an existing build/public.
  buildPublic(out, []);
  const dist = path.join(out, 'dist');
  const problems = publicProblems(dist);
  if (problems.length) throw new Error(problems.join(', '));
  console.log('  PASS  public build produced the code-only shell');
  passed++;
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(dist, 'app.js'), 'utf8');
  const { gzip, wireBytes } = measure(html, js);
  console.log('Public shell: ' + wireBytes + ' bytes (' + (wireBytes / 1024).toFixed(2) + ' KiB)');
  if (!Number.isSafeInteger(wireBytes) || wireBytes <= 0)
    throw new Error('invalid transfer byte count');
  reportParts(html, js, gzip);
  if (PUBLIC_BUDGET_BYTES === null) console.log('Public transfer size is report-only.');
  else if (wireBytes >= PUBLIC_BUDGET_BYTES)
    throw new Error(wireBytes + ' bytes must be under ' + PUBLIC_BUDGET_BYTES + ' bytes');
}

const build = path.join(ROOT, 'build');
fs.mkdirSync(build, { recursive: true });
const out = fs.mkdtempSync(path.join(build, 'publicbudget-'));
try {
  check(out);
  passed++;
  console.log('  PASS  public shell transfer measured\n' + passed + ' passed, 0 failed');
} catch (error) {
  console.error('  FAIL  public shell: ' + error.message + '\n' + passed + ' passed, 1 failed');
  process.exitCode = 1;
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}
