// Writes recipes/xerox-print/graded-wash.json from this piece: its files under graded-wash/, the recipe block.
// Run: node sketches/xerox-print/1240485-two-squares/measure/make_recipe.mjs
import fs from 'node:fs';
const dir = 'sketches/xerox-print/1240485-two-squares';
const piece = JSON.parse(fs.readFileSync(`${dir}/piece.json`, 'utf8'));
const metrics = JSON.parse(fs.readFileSync(`${dir}/renders/metrics.json`, 'utf8'));
const text = JSON.stringify(piece)
  .replaceAll('"file:wash.wgsl"', '"file:graded-wash/wash.wgsl"')
  .replaceAll('"file:banded-wash/soften.wgsl"', '"file:graded-wash/soften.wgsl"');
const doc = JSON.parse(text);
doc.name = 'graded-wash';
delete doc.derivedFrom;
const keep = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'grain', 'region'];
const m = {};
for (const k of keep) {
  const v = metrics[k];
  const x = typeof v === 'number' ? v : (v && typeof v.sim === 'number' ? v.sim : null);
  if (x != null) m[k] = Math.round(x * 1000) / 1000;
}
doc.recipe = {
  family: 'xerox-print',
  vibe: ['scan & relief', 'flat editorial'],
  origin: 'bot-made',
  by: 'scan-relief-2',
  reference: 'arena-1240485',
  note: "A colour-field painting photographed straight on (Agnes Martin: a cream band, a ruled ultramarine stripe, a grey-blue field holding two black squares). The field is graded, darker to the top right and lighter to the bottom left, and the cream band above it is not, so the grading is the paint, not the lamp: two Beer-Lambert washes through paper's inks on a white gesso tone (1, 1, 1): r an even blue wash (ink 0.648 0.867 0.982 linear), g a warm grey wash whose DENSITY D(x, y) is measured (wash.wgsl: a cubic in u, v plus three edge exponentials, a narrow pooled line under the stripe and a corner where the brush ran out; fitted on the reference's smoothed log colour by the piece's measure/fit.py, the grey ink being the transmittance per unit density, 0.27 0.23 0.22), b the cream band, its mask fading over its last 5 px above the stripe. The brush is a load multiplied into all three: horizontal strokes, pools, a fine mottle, a few vertical drags (the noise's peaks only: sign(n) |2n|^2.5, so the wide brush leaves three or four marks, not a corrugation; their column-mean spread matches the reference's 4.4), and a rim where both washes thin over the left edge's last px (the gesso shows); then drag mean 6 px sideways. The stripe and the squares are opaque paint drawn after paper on their measured edges (sub-pixel crossings, half way between neighbours). The frame is the dark gap round the canvas as one keystoned even-odd quad ring (its inner edge measured from the coverage of each edge row, not the darkest pixel: the line is 1.9 px wide). soften.wgsl resamples in display values, effect/scan-grain 0.01. To reuse on another graded wash: run measure/fit.py's model on the new picture (mask the opaque marks), paste the coefficients, and solve the two inks from its alpha and beta per channel. Misses: the field's clouds and drags are placed by noise, not where the painter's are (region 0.87); the light corner is a little cyan; the reference's colour clusters are 8 against our 6.",
  verified: '2026-11-09',
  metrics: m,
  rounds: 7,
  derivedFrom: 'banded-wash',
  capture: { frames: '0' },
  comparer: 'region map (day 3)',
};
fs.mkdirSync('recipes/xerox-print/graded-wash', { recursive: true });
fs.copyFileSync(`${dir}/wash.wgsl`, 'recipes/xerox-print/graded-wash/wash.wgsl');
fs.copyFileSync(`${dir}/banded-wash/soften.wgsl`, 'recipes/xerox-print/graded-wash/soften.wgsl');
fs.writeFileSync('recipes/xerox-print/graded-wash.json', JSON.stringify(doc, null, 1) + '\n');
console.log('written', Object.keys(m).length, 'metrics', JSON.stringify(m));
