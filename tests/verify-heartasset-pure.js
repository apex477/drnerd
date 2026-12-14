'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {launch} = require('./_engine');
const {blankComments} = require('./_source');
const {loadMedicalAsset, levels} = require('../scripts/medical-asset');

let passed = 0, failed = 0;
function ok(name, result, detail = '') {
  if (result) passed++; else failed++;
  console.log(result ? 'PASS' : 'FAIL', name, detail);
}

// Independent reference from the pre-bake viewer. Decode both embedded images as
// embeddedImages does and compare all three channels in byte units.
async function reference(colour) {
  const decode = async url => createImageBitmap(await (await fetch(url)).blob(),
    {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
  const image = await decode(colour);
  const size = 1024, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - b) / (a - b))); return t * t * (3 - 2 * t); };
  ctx.drawImage(image, 0, 0, size, size);
  const pixels = ctx.getImageData(0, 0, size, size), d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min;
    const sat = max ? chroma / max : 0;
    let hue = 0;
    if (chroma) hue = max === r ? 60 * (((g - b) / chroma + 6) % 6) : max === g ? 60 * ((b - r) / chroma + 2) : 60 * ((r - g) / chroma + 4);
    // Brass and copper: orange to yellow, saturated, not in shadow.
    const brass = smooth(14, 24, hue) * (1 - smooth(58, 70, hue)) * smooth(.22, .45, sat) * smooth(.16, .4, max);
    // Steel and pewter: grey and bright.
    const steel = (1 - smooth(.08, .2, sat)) * smooth(.45, .7, max);
    const metal = Math.max(brass, .7 * steel);
    d[i] = 255;
    d[i + 1] = Math.round(255 * (.66 - .34 * metal - .12 * max));
    d[i + 2] = Math.round(255 * metal);
  }

  ctx.putImageData(pixels, 0, 0);
  return {png: canvas.toDataURL(), width: image.width, height: image.height};
}

async function compare([expected, finish]) {
  const decode = async url => createImageBitmap(await (await fetch(url)).blob(),
    {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
  const size = 1024, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(await decode(expected), 0, 0);
  const d = ctx.getImageData(0, 0, size, size).data;
  const actual = await decode(finish);
  ctx.drawImage(actual, 0, 0);
  const got = ctx.getImageData(0, 0, size, size).data;
  const mean = [0, 0, 0], peak = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const error = Math.abs(d[i+c] - got[i+c]);
      mean[c] += error / (size * size);
      peak[c] = Math.max(peak[c], error);
    }
  }
  return {width: actual.width, height: actual.height, mean, peak};
}

async function main() {
  const {onDeath} = require('./_deathnote.js');
  onDeath(() => ({section: 'finish comparison', checks: passed + failed}));
  const models = loadMedicalAsset();
  await checkLevel('hero', models.hero, 1024);
  await checkLevel('inspect', models.inspect, 2048);
  const viewer = blankComments(fs.readFileSync(path.resolve(__dirname, '../src/ui/medical-viewer.mjs'), 'utf8'));
  const host = blankComments(fs.readFileSync(path.resolve(__dirname, '../src/ui/medicalheart.js'), 'utf8'));
  ok('only Home reduces the reflection map from 256 to 128',
    viewer.includes('reflectionSize = 256') && viewer.includes('{size: reflectionSize}') &&
    host.includes('reflectionSize: 128, signal: v.controller.signal') && host.split('reflectionSize:').length===2);
  ok('the viewer releases the entire reflection target',
    viewer.includes('scene.environment = environment.texture;') && viewer.includes('environment.dispose();'));
  ok('viewer never reads pixels', !/\bgetImageData\b/.test(viewer));
  console.log(passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}

async function checkLevel(level, bytes, size) {
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, end));
  const pbr = doc.materials[0].pbrMetallicRoughness;
  function url(ref) {
    const image = doc.images[doc.textures[ref.index].source];
    const view = doc.bufferViews[image.bufferView], start = end + 8 + (view.byteOffset || 0);
    return 'data:' + image.mimeType + ';base64,' + bytes.subarray(start, start + view.byteLength).toString('base64');
  }
  let result, expected;
  if (pbr.metallicRoughnessTexture) {
    // JPEG subsampling and resize differ across engines. The reference is
    // pinned to the bake engine. The selected engine reads both PNGs.
    const selected = process.env.SYSTOLE_ENGINE;
    try {
      process.env.SYSTOLE_ENGINE = 'chromium';
      const chromium = await launch();
      try {
        const page = await chromium.newPage();
        expected = await page.evaluate(reference, url(pbr.baseColorTexture));
      } finally { await chromium.close(); }
    } finally {
      if (selected === undefined) delete process.env.SYSTOLE_ENGINE;
      else process.env.SYSTOLE_ENGINE = selected;
    }
    const browser = await launch();
    try {
      const page = await browser.newPage();
      result = await page.evaluate(compare, [expected.png, url(pbr.metallicRoughnessTexture)]);
    } finally { await browser.close(); }
  }
  ok(level + ' colour dimensions and transfer budget', expected?.width === size && expected.height === size &&
    levels[level].size === size && bytes.length <= levels[level].maxBytes &&
    levels[level].maxBytes <= bytes.length * 1.05, bytes.length + ' bytes');
  ok(level + ' embedded 1024 square finish with unit factors', result?.width === 1024 && result.height === 1024 &&
    pbr.metallicFactor === 1 && pbr.roughnessFactor === 1, bytes.length + ' bytes');
  ok(level + ' finish matches the original viewer', result && result.mean.every(x => x <= 1) &&
    result.peak.every(x => x <= 3), JSON.stringify(result));
}
main();
