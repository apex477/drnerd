'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const bundled = path.resolve(__dirname, '../assets/medical-heart/heart.glb');
const maxBytes = 3 * 1024 * 1024;
const maxTriangles = 90000;
/* Each level's measured size plus at most 5% (verify-heartasset-pure), measured again for the model with its gear and
   needle as parts (H3: hero 2,566,432 bytes, inspect 2,880,992). */
const levels = {
  hero: {size: 1024, maxBytes: 2690000},
  inspect: {size: 2048, maxBytes: 3020000}
};

function inspect(bytes) {
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
      bytes.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error('SYSTOLE_HERO_GLB must name a glTF 2.0 binary model');
  }
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  let triangles = 0;
  for (const mesh of doc.meshes) {
    for (const primitive of mesh.primitives) {
      const count = doc.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
      if (primitive.mode == null || primitive.mode === 4) triangles += count / 3;
      else if (primitive.mode === 5 || primitive.mode === 6) triangles += Math.max(0, count - 2);
    }
  }
  return { triangles, fits: bytes.length <= maxBytes && triangles <= maxTriangles };
}

/* Preserve the synchronous assembler API. The child runs the old viewer arithmetic
   on the same ImageBitmap in pinned Chromium, passing only the embedded image. */
async function finishFromColour(url) {
  const image = await createImageBitmap(await (await fetch(url)).blob(),
    {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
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

  // PNG is lossless. Round first, keeping each channel within two codes.
  // Centre roughness bins on 2 mod 4 and retain exact metal endpoints.
  const rows = new Uint8Array(size * (1 + 3 * size));
  let at = 0;
  for (let y = 0; y < size; y++) {
    rows[at++] = 0; // PNG filter None
    for (let i = y * size * 4; i < (y + 1) * size * 4; i += 4) {
      rows[at++] = 255;
      rows[at++] = (d[i + 1] & 252) + 2;
      rows[at++] = Math.round(d[i + 2] / 5) * 5;
    }
  }
  return rows.toBase64();
}

function word(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32BE(value);
  return buf;
}

function finishPng(rows) {
  const {crc32, deflateSync} = require('node:zlib');
  function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type), data]);
    return Buffer.concat([word(data.length), body, word(crc32(body))]);
  }
  const header = Buffer.concat([word(1024), word(1024), Buffer.from([8, 2, 0, 0, 0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}

async function bake() {
  const browser = await require('playwright').chromium.launch();
  try {
    const page = await browser.newPage();
    const source = fs.readFileSync(0, 'utf8');
    const colour = await page.evaluate(async ({source, size}) => {
      const image = await createImageBitmap(await (await fetch(source)).blob(),
        {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
      if (image.width === size && image.height === size) return source;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(image, 0, 0, size, size);
      return canvas.toDataURL('image/jpeg', .94);
    }, {source, size: levels[process.argv[2]].size});
    const rows = await page.evaluate(finishFromColour, colour);
    process.stdout.write(JSON.stringify({
      colour: colour === source ? null : colour.split(',')[1],
      finish: finishPng(Buffer.from(rows, 'base64')).toString('base64')
    }));
  } finally {
    await browser.close();
  }
}
if (require.main === module) bake().catch(error => { console.error(error); process.exitCode = 1; });

function padded(bytes, fill = 0) {
  return Buffer.concat([bytes, Buffer.alloc((-bytes.length) & 3, fill)]);
}

function withFinish(bytes, level) {
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, end));
  const bin = bytes.subarray(end + 8);
  const views = doc.bufferViews.map(view => {
    const start = view.byteOffset || 0;
    return bin.subarray(start, start + view.byteLength);
  });
  const baked = new Map();
  for (const material of doc.materials || []) {
    const pbr = material.pbrMetallicRoughness;
    if (!pbr?.baseColorTexture) continue;
    const imageIndex = doc.textures[pbr.baseColorTexture.index].source;
    if (!baked.has(imageIndex)) {
      const image = doc.images[imageIndex];
      const colour = views[image.bufferView];
      const result = JSON.parse(execFileSync(process.execPath, [__filename, level], {
        input: 'data:' + image.mimeType + ';base64,' + colour.toString('base64'), maxBuffer: 8 << 20
      }));
      if (result.colour) {
        views[image.bufferView] = Buffer.from(result.colour, 'base64');
        image.mimeType = 'image/jpeg';
      }
      if (!pbr.metallicRoughnessTexture) {
        const bufferView = views.push(Buffer.from(result.finish, 'base64')) - 1;
        doc.bufferViews.push({buffer: 0});
        const source = doc.images.push({mimeType: 'image/png', bufferView}) - 1;
        baked.set(imageIndex, doc.textures.push({source}) - 1);
      }
    }
    if (!pbr.metallicRoughnessTexture) {
      pbr.metallicRoughnessTexture = {...pbr.baseColorTexture, index: baked.get(imageIndex)};
      pbr.metallicFactor = pbr.roughnessFactor = 1;
    }
  }
  // Repack rather than append the replacement. No unreferenced full-size
  // colour bytes can remain in the small model's binary chunk.
  let offset = 0;
  const parts = views.map((bytes, index) => {
    Object.assign(doc.bufferViews[index], {byteOffset: offset, byteLength: bytes.length});
    const part = padded(bytes);
    offset += part.length;
    return part;
  });
  doc.buffers[0].byteLength = offset;
  const json = padded(Buffer.from(JSON.stringify(doc)), 32);
  const out = Buffer.concat([bytes.subarray(0, 20), json, bytes.subarray(end, end + 8), ...parts]);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(json.length, 12);
  out.writeUInt32LE(offset, 20 + json.length);
  if (!inspect(out).fits || out.length > levels[level].maxBytes) throw new Error(`Baked ${level} exceeds budget: ${out.length} bytes, ${inspect(out).triangles} triangles`);
  return out;
}

function loadMedicalAsset(file = bundled) {
  const source = prepareSource(file);
  return source && {hero: withFinish(source, 'hero'), inspect: withFinish(source, 'inspect')};
}

function prepareSource(file) {
  if (!file || (file === bundled && !fs.existsSync(file))) return null;
  const source = fs.readFileSync(file);
  const before = inspect(source);
  if (before.fits) return source;
  if (path.resolve(file) === bundled) throw new Error('Prepare the bundled medical heart from the R2 source before packaging it.');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-hero-'));
  try {
    const out = path.join(dir, 'hero.glb');
    // A target count works with both the R2 master and the previously reduced GLB.
    // The error tolerance lets the simplifier retain detail around the fittings.
    const ratio = Math.min(1, 82000 / Math.max(1, before.triangles)).toFixed(3);
    const args = ['optimize', path.resolve(file), out, '--compress', 'quantize',
      '--simplify-ratio', ratio, '--simplify-error', '0.001', '--texture-compress', 'auto',
      '--texture-size', '2048', '--palette', 'false', '--instance', 'false'];
    if (process.env.SYSTOLE_GLTF_CLI) {
      execFileSync(process.execPath, [process.env.SYSTOLE_GLTF_CLI, ...args], { stdio: 'inherit' });
    } else {
      const npm = process.env.npm_execpath;
      if (!npm) throw new Error('Preparing this hero requires npm run pwa, or SYSTOLE_GLTF_CLI pointing to gltf-transform/bin/cli.js.');
      execFileSync(process.execPath, [npm, 'exec', '--yes', '--package=@gltf-transform/cli@4.4.0',
        '--', 'gltf-transform', ...args], { stdio: 'inherit' });
    }
    const web = fs.readFileSync(out);
    const after = inspect(web);
    if (!after.fits) throw new Error('The optimized hero exceeds the 3 MiB or 90,000 triangle budget.');
    console.log('Mechanical hero: ' + before.triangles + ' → ' + after.triangles +
      ' triangles, ' + source.length + ' → ' + web.length + ' bytes');
    return web;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/* The single file has no files beside it, so it carries both models, the viewer
   and the viewer's library as one line of base64 after the anatomical mesh's
   (src/ui/medicalheart.js makes them blob URLs the first time the heart is
   drawn). The split build ships the same assets as files and strips the line. */
const viewerFile = path.resolve(__dirname, '../src/ui/medical-viewer.mjs');
const libraryFile = path.resolve(__dirname, '../docs/vendor/three/three-gltf.js');
const MESH_LINE = /\nwindow\.HEART3D_MESH_B64='[A-Za-z0-9+\/=]*';/g;
const INLINE_LINE = /\nwindow\.HERO_MEDICAL_INLINE=\{[^\n]*\};(?=\n)/g;

function inlineMedicalHeart(html, glb) {
  if (!glb) return html;
  const anchors = html.match(MESH_LINE) || [];
  if (anchors.length !== 1) throw new Error(`the mechanical heart goes after the anatomical mesh, found ${anchors.length} times, not once`);
  if ((html.match(INLINE_LINE) || []).length) throw new Error('the single file already carries the mechanical heart');
  const b64 = f => fs.readFileSync(f).toString('base64');
  const line = '\nwindow.HERO_MEDICAL_INLINE=' + JSON.stringify({glb: glb.hero.toString('base64'), inspect: glb.inspect.toString('base64'), viewer: b64(viewerFile), three: b64(libraryFile)}) + ';';
  return html.replace(MESH_LINE, m => m + line);
}

function stripInlineMedicalHeart(code) {
  const hits = code.match(INLINE_LINE) || [];
  if (hits.length > 1) throw new Error(`${hits.length} inline mechanical hearts in app.js, expected one at most`);
  return code.replace(INLINE_LINE, '');
}

module.exports = { levels, loadMedicalAsset, inlineMedicalHeart, stripInlineMedicalHeart };
