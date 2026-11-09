// Save this piece as the template recipes/chrome-logo/crumble-tag.json (+ its shader and masks in
// recipes/chrome-logo/crumble-tag/), with compare.py's numbers from renders/metrics.json.
//   node sketches/chrome-logo/32412129-crumble-tag/measure/recipe.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const P = 'sketches/chrome-logo/32412129-crumble-tag';
const doc = JSON.parse(readFileSync(`${P}/piece.json`, 'utf8'));
const m = JSON.parse(readFileSync(`${P}/renders/metrics.json`, 'utf8'));
const sims = {};
for (const [k, v] of Object.entries(m)) {
  if (k === 'overall') sims.overall = +(+v).toFixed(3);
  else if (v && typeof v === 'object' && typeof v.sim === 'number') sims[k] = +v.sim.toFixed(3);
}
const out = { ...doc, name: 'crumble-tag' };
delete out.ref;
out.images = { faces: 'crumble-tag/faces.png', tag: 'crumble-tag/tag.png' };
out.systems.band.fs = 'file:crumble-tag/band.wgsl';
out.recipe = {
  family: 'chrome-logo',
  vibe: ['chrome & bevel', 'pixel craft'],
  origin: 'bot-made',
  by: 'chrome-bevel-2',
  reference: 'arena-32412129',
  note: 'A graffiti wildstyle word as hand-shaded pixel sculpture on a backing band that crumbles into the screen\'s own big squares (a 736 x 566 Amiga screen on 2 px art pixels, 22 colours). The band is data on its grid: 32 px blocks at phase (28, 30), one 24-bit row mask per block row (bit j = the block from x = -4 + 32 j) read off the picture by sketches/chrome-logo/32412129-crumble-tag/measure/blocks.py and drawn by a shader with one u32 test per pixel, full in the middle rows and losing blocks as it leaves them, a lighter strip under the word. The tag is two traced layers of text3d: the whole silhouette (every entry of its aqua ramp) as a dark teal base set back, and the light faces (the ramp from #6f9e9d up) in front, pillowed by a 0.03 round bevel (about 8 px) under a far light from the upper left, so each part is light in the middle, lit on its upper-left rim and dark on its lower-right one, and the base shows as the dark seams between overlapping parts. effect/ramp-dither lays it into one aqua ramp (17 entries) and the ground\'s three colours on 2 px cells; the signature is the strokes architect pen. By eye 68 with borrowed letterforms and block layout (traced): the original\'s airbrushed tube shading along each stroke and its drawn walls are a cushion bevel here. For another tag on a band: blocks.py for the grid and the row masks, faces.py with the face threshold that keeps the seams (try three: fragments, merges, keeps).',
  verified: '2026-11-09',
  metrics: sims,
  rounds: 8,
  derivedFrom: 'tipped-letters',
  capture: { frames: '0' },
};
mkdirSync('recipes/chrome-logo/crumble-tag', { recursive: true });
copyFileSync(`${P}/band.wgsl`, 'recipes/chrome-logo/crumble-tag/band.wgsl');
copyFileSync(`${P}/faces.png`, 'recipes/chrome-logo/crumble-tag/faces.png');
copyFileSync(`${P}/measure/tag.png`, 'recipes/chrome-logo/crumble-tag/tag.png');
writeFileSync('recipes/chrome-logo/crumble-tag.json', JSON.stringify(out, null, 1) + '\n');
console.log('recipes/chrome-logo/crumble-tag.json', JSON.stringify(sims));
