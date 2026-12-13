/* The mechanical heart's textures, made once and committed (docs/DESIGN-PLAN.md, H1 and H2).

     SYSTOLE_GLTF_LIB=<node_modules with @gltf-transform 4.4.0> node tools/heart-texture.mjs <in.glb> <hero.glb> <inspect.jpg>

   From a GLB whose material has one colour texture (the 2048 px scan colour, as tools/heart-parts.py leaves it):
   - H1: the metal-roughness map, baked as the viewer used to make it at every mount: the colour decoded with the options
     the viewer's loader uses, drawn at 1024 px, run through tools/heart-finish.js, written as a PNG into the GLB as the
     material's metallicRoughnessTexture with both factors 1.
   - H2: the hero's colour, the same colour drawn at 1024 px (a JPEG at .85); and the 2048 px colour, byte for byte as it was,
     written beside it for Inspect the engine, which alone loads it.
   The decoding and drawing are Chromium's (the repository's Playwright), the browser the hero was tuned in, so the baked
   map is the pixels the viewer drew. The build only packages the results: it needs no browser (docs/BUILD.md).

   gltf-transform is not installed by the repository: name a node_modules folder holding @gltf-transform/core,
   /extensions and /functions 4.4.0 in SYSTOLE_GLTF_LIB (tools/heart-parts.mjs says how). */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [input, heroOut, inspectOut] = process.argv.slice(2);
if (!inspectOut) { console.error('usage: node tools/heart-texture.mjs <in.glb> <hero.glb> <inspect.jpg>'); process.exit(2); }
const lib = process.env.SYSTOLE_GLTF_LIB;
if (!lib) { console.error('Set SYSTOLE_GLTF_LIB to a node_modules folder holding @gltf-transform 4.4.0'); process.exit(2); }
const need = createRequire(path.join(path.resolve(lib), 'x.js'));
const { NodeIO } = need('@gltf-transform/core');
const { ALL_EXTENSIONS } = need('@gltf-transform/extensions');
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const { SIZE } = createRequire(import.meta.url)('./heart-finish.js');
// The hero's colour JPEG quality: Chromium's encoder, at the quality that keeps the 1024 px colour indistinguishable.
const HERO_QUALITY = .85, HERO_SIZE = 1024;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(input);
const materials = doc.getRoot().listMaterials();
if (materials.length !== 1) throw new Error(`expected one material, found ${materials.length}`);
const material = materials[0];
const colour = material.getBaseColorTexture();
if (!colour || colour.getMimeType() !== 'image/jpeg') throw new Error('expected a JPEG colour texture');
if (material.getMetallicRoughnessTexture()) throw new Error('this GLB already has a metal-roughness map');
const original = Buffer.from(colour.getImage());

const browser = await chromium.launch();
let made;
try {
  const page = await browser.newPage();
  await page.addScriptTag({path: path.join(here, 'heart-finish.js')});
  made = await page.evaluate(async ({b64, quality, HERO}) => {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    // As medical-viewer.mjs's embeddedImages decodes the GLB's image, and as finishFromColour drew it.
    const image = await createImageBitmap(new Blob([bytes], {type: 'image/jpeg'}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
    const draw = size => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      ctx.drawImage(image, 0, 0, size, size);
      return {canvas, ctx};
    };
    const out = async (canvas, type, q) => {
      const blob = await new Promise(r => canvas.toBlob(r, type, q));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const size = HeartFinish.SIZE, finish = draw(size), pixels = finish.ctx.getImageData(0, 0, size, size);
    HeartFinish.finish(pixels.data);
    finish.ctx.putImageData(pixels, 0, 0);
    return {map: await out(finish.canvas, 'image/png'), hero: await out(draw(HERO).canvas, 'image/jpeg', quality), width: image.width, height: image.height};
  }, {b64: original.toString('base64'), quality: HERO_QUALITY, HERO: HERO_SIZE});
} finally {
  await browser.close();
}
if (made.width !== 2048 || made.height !== 2048) throw new Error(`expected a 2048 px colour, found ${made.width}x${made.height}`);

colour.setImage(new Uint8Array(Buffer.from(made.hero, 'base64'))).setName(`colour-${HERO_SIZE}`);
const map = doc.createTexture(`finish-${SIZE}`).setMimeType('image/png').setImage(new Uint8Array(Buffer.from(made.map, 'base64')));
material.setMetallicRoughnessTexture(map).setMetallicFactor(1).setRoughnessFactor(1);
// The map is sampled as the colour is.
const from = material.getBaseColorTextureInfo(), to = material.getMetallicRoughnessTextureInfo();
to.setMagFilter(from.getMagFilter()).setMinFilter(from.getMinFilter()).setWrapS(from.getWrapS()).setWrapT(from.getWrapT());
await io.write(heroOut, doc);
fs.writeFileSync(inspectOut, original);
const sizes = [heroOut, inspectOut].map(f => `${path.basename(f)} ${fs.statSync(f).size} bytes`).join(', ');
console.log(`${sizes}; colour ${Buffer.from(made.hero, 'base64').length} bytes at ${HERO_SIZE} px, map ${Buffer.from(made.map, 'base64').length} bytes at ${SIZE} px`);
