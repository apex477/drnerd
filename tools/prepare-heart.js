'use strict';

// Explicit, local preparation only. Neither assembler imports this tool.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { inspect } = require('../scripts/medical-asset');

function prepare(input, output) {
  if (!input || !output) throw new Error('Usage: node tools/prepare-heart.js <input.glb> <output.glb>');
  if (fs.existsSync(output)) throw new Error('Choose a new output file. The destination already exists.');
  const source = fs.readFileSync(input);
  const before = inspect(source);
  const cli = path.join(__dirname, 'model-prep', 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
  if (!before.fits && !fs.existsSync(cli)) {
    throw new Error('Install preparation tools with npm ci --prefix tools/model-prep --ignore-scripts --no-audit --no-fund');
  }
  const dir = fs.mkdtempSync(path.join(path.dirname(path.resolve(output)), '.systole-hero-'));
  try {
    const out = path.join(dir, 'hero.glb');
    if (before.fits) {
      fs.writeFileSync(out, source);
    } else {
      const ratio = Math.min(1, 82000 / Math.max(1, before.triangles)).toFixed(3);
      execFileSync(process.execPath, [cli, 'optimize', path.resolve(input), out, '--compress', 'quantize',
        '--simplify-ratio', ratio, '--simplify-error', '0.001', '--texture-compress', 'auto',
        '--texture-size', '2048', '--palette', 'false', '--instance', 'false'], { stdio: 'inherit' });
    }
    const web = fs.readFileSync(out);
    const after = inspect(web);
    if (!after.fits) throw new Error('The optimized hero exceeds the 3 MiB or 90,000 triangle budget.');
    // Publish only a complete model, without replacing a concurrently created file.
    fs.linkSync(out, output);
    console.log('Mechanical hero: ' + before.triangles + ' → ' + after.triangles +
      ' triangles, ' + source.length + ' → ' + web.length + ' bytes');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

try { prepare(...process.argv.slice(2)); }
catch (error) { console.error(error.message); process.exitCode = 1; }
