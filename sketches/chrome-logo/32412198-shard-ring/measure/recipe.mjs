// Save this piece as the template recipes/chrome-logo/shard-ring.json (+ its shader in recipes/chrome-logo/shard-ring/),
// with compare.py's numbers from renders/metrics.json.
//   node sketches/chrome-logo/32412198-shard-ring/measure/recipe.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const P = 'sketches/chrome-logo/32412198-shard-ring';
const doc = JSON.parse(readFileSync(`${P}/piece.json`, 'utf8'));
const m = JSON.parse(readFileSync(`${P}/renders/metrics.json`, 'utf8'));
const sims = {};
for (const [k, v] of Object.entries(m)) {
  if (k === 'overall') sims.overall = +(+v).toFixed(3);
  else if (v && typeof v === 'object' && typeof v.sim === 'number') sims[k] = +v.sim.toFixed(3);
}
const out = { ...doc, name: 'shard-ring' };
delete out.ref;
out.systems.emblem.fs = 'file:shard-ring/shards.wgsl';
out.recipe = {
  family: 'chrome-logo',
  vibe: ['chrome & bevel', 'pixel craft'],
  origin: 'bot-made',
  by: 'chrome-bevel-1',
  reference: 'arena-32412198',
  note: 'A demoscene emblem (UNDERGROUND LABEL, a 640 x 480 Amiga screen on 2 px art pixels): one crystal made once and stamped seven times round a centre, the way the artist drew one shard and rotated copies, so its light turns with it (every copy lit on its counter-clockwise side) while the drop shadow falls one way for all (the silhouette moved (11, 17) art px, its edge softened by the lamp\'s size). The crystal is a height field over its kite (tip, girdle 11.5 px in, a fine inner point near the centre): a ridge on the axis, convex facets that turn away at the rim, a distant light in its own frame (0.52, 0.58, 0.60) solved from the four facet tones, the crowding near the centre taking light away (ao 0.55). The tone picks a place on the crystal\'s violet range and effect/ramp-dither lays the ranges down in pixels: a checker between two neighbouring violets, the penumbra a one-pixel checker of shadow and ground (amiga\'s global snap turns that penumbra into a band of a crystal shade). The name is written by the strokes architect pen, one letter per 6 px box on the 7 px pitch, its coverage cut to 1 bit with half-covered corners taken as the palette\'s lilac; the hairline is two boxes with OKLab gradients the ramps dither. Everything is drawn at art size in the frame\'s top-left and shown at 2x by pixelScale. By eye 82: the hand-dithered texture inside the facets, the A, N and G and the signature are stand-ins. For another faceted emblem swap the angles, radii, kite, light and ramps.',
  verified: '2026-11-09',
  metrics: sims,
  rounds: 5,
  derivedFrom: null,
  capture: { frames: '0' },
};
mkdirSync('recipes/chrome-logo/shard-ring', { recursive: true });
copyFileSync(`${P}/shards.wgsl`, 'recipes/chrome-logo/shard-ring/shards.wgsl');
writeFileSync('recipes/chrome-logo/shard-ring.json', JSON.stringify(out, null, 1) + '\n');
console.log('recipes/chrome-logo/shard-ring.json', JSON.stringify(sims));
