// Save this piece as the template recipes/chrome-logo/salmon-seal.json (+ its mask in recipes/chrome-logo/salmon-seal/),
// with compare.py's numbers from renders/metrics.json.
//   node sketches/chrome-logo/32412053-salmon-seal/measure/recipe.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const P = 'sketches/chrome-logo/32412053-salmon-seal';
const doc = JSON.parse(readFileSync(`${P}/piece.json`, 'utf8'));
const m = JSON.parse(readFileSync(`${P}/renders/metrics.json`, 'utf8'));
const sims = {};
for (const [k, v] of Object.entries(m)) {
  if (k === 'overall') sims.overall = +(+v).toFixed(3);
  else if (v && typeof v === 'object' && typeof v.sim === 'number') sims[k] = +v.sim.toFixed(3);
}
const out = { ...doc, name: 'salmon-seal' };
delete out.ref;
out.images = { faces: 'salmon-seal/faces.png' };
out.recipe = {
  family: 'chrome-logo',
  vibe: ['chrome & bevel', 'pixel craft'],
  origin: 'bot-made',
  by: 'chrome-bevel-2',
  reference: 'arena-32412053',
  note: 'A short word condensed into one small extruded seal (four narrow script letters, a 640 x 512 Amiga screen on 2 px art pixels, 16 colours): salmon faces over deep crimson walls that all point inward, toward the emblem\'s middle, the way a wide lens close to the word shows them. One text3d of the traced faces (faces.png: the picture\'s eight salmon entries), extruded deep (1.1 world for a 0.95 tall mask) under a 70 degree lens 1.43 away, the solid moved back by half its depth so the face stays 1:1 with the picture; untilted, so the left letters show their right walls and the right letters their left. The walls take a hand\'s stepped ramp by depth: side stripes into emissive, red at the face to maroon behind (8 slices, the last four maroon); the faces a ramp across x (light salmon at the left to a darker one at the right) under a nearly frontal far light, a round bevel of 4 px darkening their rims. effect/ramp-dither lays it into a wall range and a face range on 2 px cells: the faces\' fine checker of two salmons. By eye 72 with borrowed letterforms (traced): one plane of faces cannot overlap letters in depth as the original does, and the airbrushed patches inside the faces are a ramp. For another seal: trace its faces, read which side each letter shows its walls (inward = a centred wide lens; all one way = a turned long lens, tipped-letters), set the stripes from its wall colours.',
  verified: '2026-11-09',
  metrics: sims,
  rounds: 7,
  derivedFrom: 'tipped-letters',
  capture: { frames: '0' },
};
mkdirSync('recipes/chrome-logo/salmon-seal', { recursive: true });
copyFileSync(`${P}/faces.png`, 'recipes/chrome-logo/salmon-seal/faces.png');
writeFileSync('recipes/chrome-logo/salmon-seal.json', JSON.stringify(out, null, 1) + '\n');
console.log('recipes/chrome-logo/salmon-seal.json', JSON.stringify(sims));
