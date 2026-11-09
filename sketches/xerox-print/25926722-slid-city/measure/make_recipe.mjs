// Writes recipes/xerox-print/slid-copy.json from this piece: its files under slid-copy/, the recipe block.
// Run: node sketches/xerox-print/25926722-slid-city/measure/make_recipe.mjs
import fs from 'node:fs';
const dir = 'sketches/xerox-print/25926722-slid-city';
const piece = JSON.parse(fs.readFileSync(`${dir}/piece.json`, 'utf8'));
const metrics = JSON.parse(fs.readFileSync(`${dir}/renders/metrics.json`, 'utf8'));
const doc = JSON.parse(JSON.stringify(piece).replaceAll('"file:', '"file:slid-copy/'));
doc.name = 'slid-copy';
const keep = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'grain', 'region'];
const m = {};
for (const k of keep) {
  const v = metrics[k];
  const x = typeof v === 'number' ? v : (v && typeof v.sim === 'number' ? v.sim : null);
  if (x != null) m[k] = Math.round(x * 1000) / 1000;
}
doc.recipe = {
  family: 'xerox-print',
  vibe: ['scan & relief', 'toner & grit'],
  origin: 'bot-made',
  by: 'scan-relief-2',
  reference: 'arena-25926722',
  note: "A photocopy of a photograph slid on the glass while the copier scanned it (Bruno Munari, xerografia originale, 1968): the picture repeats in steps, high-key, the lid grey where the print was not, ghosts and white smears where it moved. Three steps, as on the machine. The original: city.wgsl draws a STAND-IN aerial city (towers in three layers by cell size, window grids or continuous window columns, shadow sides, setbacks, a vanishing point below, traffic in two avenues, the print's own uneven light) as a display tone in its own pixels, the print 1500 x 1170 at the layer's top-left. The glass: effect/scan-sweep slides it: six held steps [bar position, the print's top-left] measured off the copy's stepped top edges (the staircase at the top left: 325, 225, 145, 28 px), joined by 80 px slides, averaged over a 60 px bar, the lid 0.54 outside the print's rounded corners. The drum: drum.wgsl, a steep continuous curve (smoothstep 0.3 .. 0.6: windows print black, walls burn out white, the lid lands light grey): analog xerography has no screen, so not copyGeneration (its random screen printed the lid as speckle, round 1). The pencil captions in the base hand on their boxes; blur 0.3 and effect/scan-grain 0.01. Wider slides (200) and a wider bar (150) burnt the narrow left steps out white (round 7). To reuse on another moved-original copy: put that original (a stand-in, a scan) in the photo layer at 0, 0, read its steps off the copy's repeated edges, set the drum's cut. Misses: the city is a stand-in (the photograph's towers, roofs, streets and its perspective are Manhattan's), so the region map is low (0.55); the reference's heavy diagonal smears are thin here.",
  verified: '2026-11-09',
  metrics: m,
  rounds: 8,
  derivedFrom: null,
  capture: { frames: '0' },
  comparer: 'region map (day 3)',
};
fs.mkdirSync('recipes/xerox-print/slid-copy', { recursive: true });
for (const f of ['city.wgsl', 'drum.wgsl']) fs.copyFileSync(`${dir}/${f}`, `recipes/xerox-print/slid-copy/${f}`);
fs.writeFileSync('recipes/xerox-print/slid-copy.json', JSON.stringify(doc, null, 1) + '\n');
console.log('written', Object.keys(m).length, 'metrics', JSON.stringify(m));
