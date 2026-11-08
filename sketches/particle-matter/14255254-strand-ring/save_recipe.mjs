// Save this piece as the template recipes/particle-matter/strand-ring.json (noir-line-1): the document as captured, the
// recipe block with the last compare.py numbers, and the generator (make.mjs, ring_profile.py) in strand-ring/.
//   node sketches/particle-matter/14255254-strand-ring/save_recipe.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const OUT = join(ROOT, 'recipes', 'particle-matter');
const doc = JSON.parse(readFileSync(join(HERE, 'piece.json'), 'utf8'));
const m = JSON.parse(readFileSync(join(HERE, 'renders', 'metrics.json'), 'utf8'));
const keys = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region'];
const simOf = (v) => (typeof v === 'number' ? v : typeof v?.sim === 'number' ? v.sim : null);
const metrics = Object.fromEntries(keys.filter((k) => simOf(m[k]) != null).map((k) => [k, +simOf(m[k]).toFixed(3)]));
delete doc.ref;
doc.name = 'strand-ring';
doc.recipe = {
  family: 'particle-matter',
  vibe: ['noir line', 'colour bloom'],
  origin: 'bot-made',
  by: 'noir-line-1',
  reference: 'arena-14255254',
  note: 'A particle-flow ring as a long exposure: thin glowing strands carried clockwise round an open ring, blue from the gap at the top left, cyan on the right, lavender at the bottom, red on the left where they end in bright heads, a faint floor reflection. Each strand is one particle path computed on the CPU by strand-ring/make.mjs (no GPU, seeded): it runs round the ring inside a band whose outer and inner edges per 15 degrees were measured off the reference (strand-ring/ring_profile.py: r_p90 / r_p10 of the lit pixels), its place across the band a smooth per-strand noise mapped through the normal CDF (so the outer rim stays smooth and a few strands cut inside), a few strands loop (a loop runs back 0.38 of its advance), a few hook inward at the head. Colour is a colour per point (strokes paths take "colors"): a blue and a cyan ramp over the angle travelled, mixed per strand, run ahead by a per-strand shift (red sooner), times a brightness envelope fitted per sector to the reference\'s lit-pixel luma. Drawn as strokes 1 px, additive, into a layer; the layer shown, blurred and added back for each strand\'s halo (glow 0.45 at radius 2), mirrored at the floor line into a layer that is blurred and dimmed (the reflection), then a weak wide bloom; tonemap none so reds and cyans stay saturated. To reuse: copy strand-ring/make.mjs next to your piece.json, change P (centre, radius, the OUT / INN band tables, the ramps, counts) and run it; it rewrites piece.json. Refuses: grain, tremor, AgX (it turns the colours pastel), a strong bloom (6 levels at 0.55 milks the whole frame). Limit: the strands are seeded, not traced: the reference\'s own strays (a magenta strand inside the right side, the red hooks, its loops) land elsewhere.',
  verified: '2026-11-08',
  metrics,
  rounds: 8,
  eye: 68,
  derivedFrom: null,
  capture: { frames: '0' },
  source: [],
};
mkdirSync(join(OUT, 'strand-ring'), { recursive: true });
writeFileSync(join(OUT, 'strand-ring.json'), JSON.stringify(doc) + '\n');
for (const f of ['make.mjs', 'ring_profile.py']) copyFileSync(join(HERE, f), join(OUT, 'strand-ring', f));
console.log('recipes/particle-matter/strand-ring.json', JSON.stringify(metrics));
