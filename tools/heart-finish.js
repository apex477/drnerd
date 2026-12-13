/* The mechanical heart's finish, read out of its colour (docs/DESIGN-PLAN.md, H1).

   The scan carries one baked colour texture and no metal or gloss, so every surface would shade like matte clay. This
   reads the brass, copper and steel back out of that colour by hue, and gives those pixels metalness and polish, as the
   blue and green of a glTF metal-roughness map (red is unused and left at 255). It ran in the viewer, over every pixel at
   every mount, until H1; now tools/heart-texture.mjs runs it once and writes the map into the GLB, and
   tests/verify-homepager.js runs it again to hold the baked map to it. One copy of the arithmetic, so the two cannot
   drift apart.

   finish(d) rewrites d, RGBA bytes of the colour drawn at 1024 px, in place. Pure; a script in a page or a module in
   Node. */
(function (root) {
  'use strict';
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - b) / (a - b))); return t * t * (3 - 2 * t); };
  function finish(d) {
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
    return d;
  }
  /* The size the map is baked at, the colour drawn at it to bake it. The viewer made it at 1024 px; baked, it must be a
     lossless image (as a JPEG, chroma subsampling moved the metal channel by up to 181 of 255), and at 1024 px the PNG
     was 1.32 MB, which with the mesh broke the hero's 3 MiB budget. Gloss is soft by nature and the hero draws the
     heart a few hundred pixels tall, so 512 px: a 398 KB PNG. */
  const SIZE = 512;
  if (typeof module !== 'undefined' && module.exports) module.exports = { finish, SIZE };
  else root.HeartFinish = { finish, SIZE };
})(typeof window === 'undefined' ? this : window);
