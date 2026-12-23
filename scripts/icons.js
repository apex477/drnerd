/*
 * The app icons, drawn and looked for. scripts/make-icons.js draws them in a headless browser; this file starts none.
 *
 * ensure(dir, run): run() is one run of make-icons.js into dir, a spawnSync result. A browser that died after the first
 * icon left the other two undrawn while the build said "generated", and the public build then refused itself without
 * saying why (CI, December 2026). So every icon is looked for, a run that failed or left one out is made once more, and
 * what it said is kept for the build to print. tests/verify-public-pure.js holds it.
 */
'use strict';
const fs = require('fs');
const path = require('path');

/* scale = how much of the canvas the artwork fills (1 = edge to edge). */
const JOBS = [
  { file: 'icon-192.png', size: 192, scale: 0.62, rounded: true },
  { file: 'icon-512.png', size: 512, scale: 0.62, rounded: true },
  /* maskable: smaller artwork, square bleed — the launcher supplies the shape */
  { file: 'icon-maskable-512.png', size: 512, scale: 0.50, rounded: false },
];

function ensure(dir, run) {
  const missing = () => JOBS.map(j => j.file).filter(f => !fs.existsSync(path.join(dir, f)));
  const errors = [];
  for (let i = 0; i < 2; i++) {
    const r = run();
    if (r.status === 0 && !missing().length) return { missing: [], errors };
    const said = String(r.stderr || (r.error && r.error.message) || '');
    errors.push((said.match(/^\w*Error: .*$/m) || [said.trim().split('\n')[0]])[0] || 'exit ' + (r.signal || r.status));
  }
  return { missing: missing(), errors };
}
module.exports = { JOBS, ensure };
