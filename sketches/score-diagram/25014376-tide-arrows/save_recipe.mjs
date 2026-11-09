// arena-25014376 (noir-line-2): saves this piece as the template recipes/score-diagram/tide-arrows.json, with its scripts
// in recipes/score-diagram/tide-arrows/ (the caption tools live in recipes/score-diagram/bell-plate/).
//   node sketches/score-diagram/25014376-tide-arrows/save_recipe.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const root = new URL('../../../', here);
const doc = JSON.parse(readFileSync(new URL('piece.json', here), 'utf8'));
const met = JSON.parse(readFileSync(new URL('renders/metrics.json', here), 'utf8'));
const simOf = (v) => (v && typeof v === 'object' ? v.sim : v);
const metrics = {};
for (const [k, v] of Object.entries(met)) if (typeof simOf(v) === 'number') metrics[k] = Math.round(simOf(v) * 1000) / 1000;

doc.name = 'tide-arrows';
doc.recipe = {
  family: 'score-diagram', vibe: ['noir line'], origin: 'bot-made', by: 'noir-line-2', reference: 'arena-25014376',
  note: "A diagram plate (Darwin's tides, 1898): a circle broken into four arcs, twenty arrows pressing in at the poles and pulling out at the sides, a starburst of twenty rays (every 15 degrees but the four at 15 from the horizontal), one #dcdcdc pen 3.18 px with butt caps, and a four-line caption. Everything is measured, nothing placed by eye: tide-arrows/measure.py fits the circle to radial cuts (rms 0.15 px; the near-tangent arrows by the gaps excluded), reads the arcs' ends off the angular coverage, the rays off a ring of samples, and refines each arrow from a guess read off a 10 px grid (cuts across give the line, the ink run through the shaft's middle gives the ends; a tail on the circle is the line's crossing with it). The heads are filled and swept back into a notch, which strokes' arrow heads (open V or filled triangle) cannot draw: one head is measured (front edges from column crossings, back edges from row crossings: 20 degree half-angle, barbs 21 px back and 7.6 out, notch 12.2 back on the axis) and every head is a shape path at its arrow's tip, the shaft ending inside it. Caption: bell-plate/caption.py and caption.mjs. By eye a near facsimile; only the caption's face differs.",
  verified: '2026-11-09', metrics, rounds: 1, eye: 94, derivedFrom: 'bell-plate', capture: { frames: '0' },
};
writeFileSync(new URL('recipes/score-diagram/tide-arrows.json', root), JSON.stringify(doc, null, 1) + '\n');
mkdirSync(new URL('recipes/score-diagram/tide-arrows/', root), { recursive: true });
for (const f of ['measure.py', 'make.mjs', 'look.py']) copyFileSync(new URL(f, here), new URL(`recipes/score-diagram/tide-arrows/${f}`, root));
console.log('tide-arrows saved:', metrics.overall, Object.keys(doc.systems).length, 'systems');
