/* The second half of H3 (docs/DESIGN-PLAN.md): quantize the parts tools/heart-parts.py wrote back to the bundled GLB's
   form, and carry over the credit the artist's licence asks for (asset.extras: author, licence, source, title).

     node tools/heart-parts.mjs <parts.glb from heart-parts.py> <the GLB it was cut from> <out.glb>

   It needs @gltf-transform/core, /extensions and /functions 4.4.0 (the version scripts/medical-asset.js runs), which the
   repository does not install: name the node_modules folder that holds them in SYSTOLE_GLTF_LIB, e.g.
     npm i --prefix /tmp/gt @gltf-transform/cli@4.4.0 && SYSTOLE_GLTF_LIB=/tmp/gt/node_modules node tools/heart-parts.mjs …
   Quantizing moves each mesh node by its own offset and scale; the pivots (Gear, Needle) hold no mesh, so they keep the
   hub and the dial's centre, and turning one turns its part in place. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const [partsFile, sourceFile, outFile] = process.argv.slice(2);
if (!outFile) { console.error('usage: node tools/heart-parts.mjs <parts.glb> <source.glb> <out.glb>'); process.exit(2); }
const lib = process.env.SYSTOLE_GLTF_LIB;
if (!lib) { console.error('Set SYSTOLE_GLTF_LIB to a node_modules folder holding @gltf-transform 4.4.0'); process.exit(2); }
const need = createRequire(path.join(path.resolve(lib), 'x.js'));
const { NodeIO } = need('@gltf-transform/core');
const { ALL_EXTENSIONS } = need('@gltf-transform/extensions');
const { quantize } = need('@gltf-transform/functions');

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(partsFile);
const source = await io.read(sourceFile);
const asset = doc.getRoot().getAsset(), credit = source.getRoot().getAsset();
asset.extras = credit.extras;
asset.generator = 'Systole tools/heart-parts (Blender, glTF-Transform)';
/* 16-bit positions and texture coordinates, as the bundled GLB had; 8-bit normals (half a degree), which keeps the
   parts' extra vertices inside the budgets of both baked levels (scripts/medical-asset.js). */
await doc.transform(quantize({quantizePosition: 16, quantizeNormal: 8, quantizeTexcoord: 16}));
await io.write(outFile, doc);

const bytes = fs.readFileSync(outFile);
const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
const triangles = json.meshes.flatMap(m => m.primitives).reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
console.log(`${outFile}: ${bytes.length} bytes, ${triangles} triangles, nodes ${json.nodes.map(n => n.name).join(' ')}, ` +
  `${json.meshes.flatMap(m => m.primitives).length} primitives`);
