// Writes recipes/xerox-print/sliced-caps.json from this piece (its shader copied to recipes/xerox-print/sliced-caps/).
// node sketches/xerox-print/5339068-sliced-caps/measure/recipe.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..', '..');
const piece = JSON.parse(readFileSync(join(here, '..', 'piece.json'), 'utf8'));
const metrics = JSON.parse(readFileSync(join(here, '..', 'renders', 'metrics.json'), 'utf8'));
const doc = { ...piece, name: 'sliced-caps' };
doc.systems = { caps: { ...piece.systems.caps, fs: 'file:sliced-caps/caps.wgsl' } };
const m = metrics.metrics ?? metrics.sim ?? metrics;
const pick = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region'];
const out = {};
for (const k of pick) {
  const v = typeof m[k] === 'number' ? m[k] : m[k]?.sim;
  if (typeof v === 'number') out[k] = Math.round(v * 1000) / 1000;
}
doc.recipe = {
  family: 'xerox-print',
  vibe: ['toner & grit', 'op & warp'],
  origin: 'bot-made',
  by: 'toner-grit-2',
  reference: 'arena-5339068',
  note: 'A sheet cut into vertical strips of uneven width, each slid up or down, then copied again (Meneeley, 1966: bottle caps in black toner on acid green). One shader does the slicing: the strip is found from a list of cut x positions, and the motif lattice is read at (x, y - slide[strip]), so a cap split by a cut rejoins a wrong partner exactly as on the paste-up; copyGeneration prints it in toner on the coloured paper. The geometry is measured on the reference (sketches/xerox-print/5339068-sliced-caps/measure/): strips.py proposes cuts and slides by correlating each strip\'s darkness profile with the widest strip\'s, discs.py finds the lattice by ring template matching (FFT), check.py correlates each strip of the render with the reference and prints the shift still missing (round 4 corrected nine strips by 8-52 px and three narrow ones by about half a pitch). To reuse: swap the cut and slide arrays and the column list for another sliced sheet, and cap_ink for another motif. The caps are drawn stand-ins (products are never copied): a crimped rim of 22-25 knobs with light folds, an inner rim line, 10-17 ridges, a centre ring, marks where the lettering sits, a mottle. Limits, measured: wobble 0.12 frills the rims into flowers (0.05-0.08 reads as round crown caps, a hair lower in the comparer); heavier rims raise region but lose detail and stroke width (round 6); the reference\'s bold embossing (letters, arcs) is not drawn; cover stays 0 (the paper is one green, the scan\'s brighter patches are not modelled).',
  verified: '2026-11-09',
  metrics: out,
  rounds: 8,
  derivedFrom: null,
  capture: { frames: '0' },
  comparer: 'region map (day 3)',
};
writeFileSync(join(root, 'recipes', 'xerox-print', 'sliced-caps.json'), JSON.stringify(doc, null, 1) + '\n');
console.log('recipes/xerox-print/sliced-caps.json', JSON.stringify(out));
