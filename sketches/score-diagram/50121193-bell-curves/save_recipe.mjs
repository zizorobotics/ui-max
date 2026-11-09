// arena-50121193 (noir-line-2): saves this piece as the template recipes/score-diagram/bell-plate.json, with its scripts
// in recipes/score-diagram/bell-plate/ (caption.py and caption.mjs already live there).
//   node sketches/score-diagram/50121193-bell-curves/save_recipe.mjs
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const root = new URL('../../../', here);
const doc = JSON.parse(readFileSync(new URL('piece.json', here), 'utf8'));
const met = JSON.parse(readFileSync(new URL('renders/metrics.json', here), 'utf8'));
const simOf = (v) => (v && typeof v === 'object' ? v.sim : v);
const metrics = {};
for (const [k, v] of Object.entries(met)) if (typeof simOf(v) === 'number') metrics[k] = Math.round(simOf(v) * 1000) / 1000;

doc.name = 'bell-plate';
doc.recipe = {
  family: 'score-diagram', vibe: ['noir line'], origin: 'bot-made', by: 'noir-line-2', reference: 'arena-50121193',
  note: "A diagram plate (Webster 1904): five bells on one baseline about one axis, drawn by one #dcdcdc vector pen (2.15 px, butt caps, srgb coverage), and a four-line caption. The curves are the plate's own: bell-plate/measure.py cuts every column, gives each cut to the bell it is unambiguously nearest, fits a smooth free-exponent bell (round top, p 1.65-2.02: not Gaussians, and A x sigma falls 9 % from the spike to the swell, so not equal areas) and adds the residual pooled about the axis (traced rms 0.06-0.28 px); make.mjs writes the paths. The caption: bell-plate/caption.py groups tools/boxes.py's ink marks into lines, words and descender fragments, caption.mjs sets each fragment in Arial on its own box (grow -0.12 matches the plate's ink; the date digit by digit) and checks every count against the text you write. By eye a near facsimile; only the caption's face differs. For any plate of the series: caption.py + caption.mjs for the caption, measure.py's column-cut assignment for a family of curves.",
  verified: '2026-11-09', metrics, rounds: 7, eye: 94, derivedFrom: 'disc-bites', capture: { frames: '0' },
};
writeFileSync(new URL('recipes/score-diagram/bell-plate.json', root), JSON.stringify(doc, null, 1) + '\n');
for (const f of ['measure.py', 'make.mjs', 'look.py']) copyFileSync(new URL(f, here), new URL(`recipes/score-diagram/bell-plate/${f}`, root));
console.log('bell-plate saved:', metrics.overall, Object.keys(doc.systems).length, 'systems');
