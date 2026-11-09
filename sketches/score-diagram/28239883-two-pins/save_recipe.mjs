// arena-28239883 (noir-line-2): saves this piece as the template recipes/score-diagram/two-pins.json, with its scripts
// in recipes/score-diagram/two-pins/ (the caption tools live in recipes/score-diagram/bell-plate/).
//   node sketches/score-diagram/28239883-two-pins/save_recipe.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const root = new URL('../../../', here);
const doc = JSON.parse(readFileSync(new URL('piece.json', here), 'utf8'));
const met = JSON.parse(readFileSync(new URL('renders/metrics.json', here), 'utf8'));
const simOf = (v) => (v && typeof v === 'object' ? v.sim : v);
const metrics = {};
for (const [k, v] of Object.entries(met)) if (typeof simOf(v) === 'number') metrics[k] = Math.round(simOf(v) * 1000) / 1000;

doc.name = 'two-pins';
doc.recipe = {
  family: 'score-diagram', vibe: ['noir line'], origin: 'bot-made', by: 'noir-line-2', reference: 'arena-28239883',
  note: "A diagram plate (J.J. Thomson, 1897): two pins on a dashed axis; solid circles through both pins (two big ones r 214.73, the one on their diameter, two lens arcs r 426, the chord) in a 2.67 px pen; dashed circles round each pin (r 42.1, 91.7, 129.6, and an outer 308.8 cut by the plate's frame at x 185 / 1015) in 2.17 px and dashed axes in 2.0; all #dcdcdc with butt caps and srgb coverage; a four-line caption. The dashed circles are not Apollonian (d^2 - r^2 runs 31 000 to 38 000): every circle is fitted on its own (two-pins/measure.py: radial cuts, a cut not one pen wide dropped, rms 0.05-0.2 px), the pins are where the solid circles meet. The dashes keep the vector tool's 'align to corners and path ends': each circle holds a whole number of periods per quarter (4, 9, 13, 30) with a dash centred on each quarter point, so the period stretches per circle (16.52, 16.01, 15.66, 16.17 px, the dash 0.524 of it); in strokes that is dash [d, P - d] with P = quarter / n, a path starting at 0 degrees and dashOffset d / 2 (the offset is the pattern position at the path's start); an axis starts and ends on a whole dash (P = (L - d) / (n - 1), offset 0); the outer arc starts at the frame with its offset carried from the full circle's phase. Caption: bell-plate/caption.py and caption.mjs. By eye a near facsimile, dash for dash; only the caption's face differs.",
  verified: '2026-11-09', metrics, rounds: 2, eye: 95, derivedFrom: 'bell-plate', capture: { frames: '0' },
};
writeFileSync(new URL('recipes/score-diagram/two-pins.json', root), JSON.stringify(doc, null, 1) + '\n');
mkdirSync(new URL('recipes/score-diagram/two-pins/', root), { recursive: true });
for (const f of ['measure.py', 'make.mjs', 'look.py']) copyFileSync(new URL(f, here), new URL(`recipes/score-diagram/two-pins/${f}`, root));
console.log('two-pins saved:', metrics.overall, Object.keys(doc.systems).length, 'systems');
