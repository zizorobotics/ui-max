// Set the piece's final label and source, and save it as the template recipes/chrome-logo/tipped-letters.json (its masks
// in recipes/chrome-logo/tipped-letters/), with compare.py's numbers from renders/metrics.json.
//   node sketches/chrome-logo/32412051-scoopex/measure/recipe.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const P = 'sketches/chrome-logo/32412051-scoopex';
const doc = JSON.parse(readFileSync(`${P}/piece.json`, 'utf8'));
doc.label = 'every traced face its own text3d tipped about itself (the depth-centred pivot taken back), cream and teal ranges laid down by effect/ramp-dither';
doc.source = [
  'reference: the letters\' face silhouettes thresholded from the picture\'s six cream, pink and white entries (faces.png, split into six masks by measure/split.py)',
  'measured: the walls\' height above the faces, which walls each letter shows (its lean), the 16-colour palette as a face ramp and a wall ramp, the 2 px art grid; the M. signature is pen strokes',
];
writeFileSync(`${P}/piece.json`, JSON.stringify(doc, null, 1) + '\n');
const m = JSON.parse(readFileSync(`${P}/renders/metrics.json`, 'utf8'));
const sims = {};
for (const [k, v] of Object.entries(m)) {
  if (k === 'overall') sims.overall = +(+v).toFixed(3);
  else if (v && typeof v === 'object' && typeof v.sim === 'number') sims[k] = +v.sim.toFixed(3);
}
const out = JSON.parse(JSON.stringify(doc));
out.name = 'tipped-letters';
delete out.ref;
mkdirSync('recipes/chrome-logo/tipped-letters', { recursive: true });
for (const [id, file] of Object.entries(out.images)) {
  copyFileSync(`${P}/${file}`, `recipes/chrome-logo/tipped-letters/${file}`);
  out.images[id] = `tipped-letters/${file}`;
}
out.recipe = {
  family: 'chrome-logo',
  vibe: ['chrome & bevel', 'pixel craft'],
  origin: 'bot-made',
  by: 'chrome-bevel-1',
  reference: 'arena-32412051',
  note: 'An Amiga logo of extruded letters each tipped its own way (SCOOPEX: cream faces in a fine checker, teal walls, 16 colours on 2 px cells). The faces are traced from the picture (its six cream, pink and white entries) and split into one mask per letter, each cropped round its own centre so it turns about itself: one text3d per letter, tipped back 16-26 degrees so its top walls show and turned -12..14 degrees so the left or right walls show as the reference\'s do, scale taking back the foreshortening the tip adds (the traced face is already as the picture shows it). text3d turns about the middle of its depth, so a face tipped back by a drops by (depth/2) sin a: every position is moved back by that (8 px here). Faces: a rough cream, lit by a lamp in front of the middle of the word over a pink ambient, so the middle letters go white and the ends pink; walls: a teal metal reflecting an airbrushed studio (env stops from black teal to lilac at 14 degrees). effect/ramp-dither lays a face ramp (six creams) and a wall ramp (ten teals) on 2 px cells, so faces never dither into teal. By eye 66 with borrowed letterforms; the walls are straight extrusion bands, the original\'s hand-drawn tubes with highlights are not made. Next step: grow 0.5 (round 8\'s faces are 7-19 % thin).',
  verified: '2026-11-09',
  metrics: sims,
  rounds: 8,
  derivedFrom: 'letters-possessed',
  capture: { frames: '0' },
};
writeFileSync('recipes/chrome-logo/tipped-letters.json', JSON.stringify(out, null, 1) + '\n');
console.log('recipes/chrome-logo/tipped-letters.json', JSON.stringify(sims));
