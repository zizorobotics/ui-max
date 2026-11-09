// Writes recipes/score-diagram/crater-net.json from this piece: its files under crater-net/, the recipe block.
// Run: node sketches/score-diagram/2601514-phobos-net/measure/make_recipe.mjs
import fs from 'node:fs';
const dir = 'sketches/score-diagram/2601514-phobos-net';
const piece = JSON.parse(fs.readFileSync(`${dir}/piece.json`, 'utf8'));
const metrics = JSON.parse(fs.readFileSync(`${dir}/renders/metrics.json`, 'utf8'));
const doc = JSON.parse(JSON.stringify(piece).replaceAll('"file:', '"file:crater-net/'));
doc.name = 'crater-net';
const keep = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'grain', 'region'];
const m = {};
for (const k of keep) {
  const v = metrics[k];
  const x = typeof v === 'number' ? v : (v && typeof v.sim === 'number' ? v.sim : null);
  if (x != null) m[k] = Math.round(x * 1000) / 1000;
}
doc.recipe = {
  family: 'score-diagram',
  vibe: ['scan & relief', 'flat editorial'],
  origin: 'bot-made',
  by: 'scan-relief-2',
  reference: 'arena-2601514',
  note: "A small moon's shaded relief cut out as a fold-up net on a white poster (Phobos, the Maxridge net): the relief is a height layer, not a picture. craters.wgsl writes height as luma (0.5 + h / unit, h in px): four power-law scales of jittered cells (260, 120, 46, 20 px; a crater per cell with some probability, so many small and few large), each crater a soft bowl -(1 - d^2)^2 (no kink at the rim: the poster's craters have soft walls) with a faint rim and ejecta, elongated up to 2.1 x at a random angle; parallel grooves in wandering bands (Phobos's striations: a sine across a direction that turns with low noise, warped hard so it never reads as a moire); low swells; a 2.5 px roughness that the lamp turns into grain. Every crater loop is a flat 3 x 3 neighbourhood. A finish runs relief on it (strength 60, lamp at azimuth 315, the bottom right, elevation 30: bowls lit from there read as the poster's soft bumps lit from the top left; ambient 0.35, albedo #a4a4a4, which sets the mean). The net: its outline is traced from the poster (measure/net.py: the largest non-white region, holes filled, Moore-traced, smoothed, RDP 0.6 px) and drawn white into a mask layer; sheet.wgsl puts the relief inside it on white paper. The red (outer cut) and orange (inner fold) edges are the outline's own runs, classified by the colour just inside it and split where it changes, drawn as 4.5 px strokes; the black graticule and the magenta route are traced to centre lines (tools/trace.py --dark on masks of the dark and magenta pixels, specks under 20 px dropped); corner dots, notch rings and the green pins are circles on detected blobs; the letters are Arial glyphs on their measured ink boxes, the poles and pins bold Georgia. To reuse on another planetary net or relief map: rerun measure/net.py and build.py on the new picture (the outline, the edge runs, the traces), and move the crater scales and the lamp. Misses: the relief is generic (the poster's own craters, its striated middle and its bright smooth plains are Phobos's), our craters are more uniform and darker-sided, the graticule has a few traced specks and is one width (the poster's long meridians are thicker), the S is a plain bold serif.",
  verified: '2026-11-09',
  metrics: m,
  rounds: 8,
  derivedFrom: null,
  capture: { frames: '0' },
  comparer: 'region map (day 3)',
};
fs.mkdirSync('recipes/score-diagram/crater-net', { recursive: true });
for (const f of ['craters.wgsl', 'sheet.wgsl', 'graticule_clean.path', 'route_clean.path', 'edge_orange.path', 'edge_red.path']) {
  fs.copyFileSync(`${dir}/${f}`, `recipes/score-diagram/crater-net/${f}`);
}
fs.writeFileSync('recipes/score-diagram/crater-net.json', JSON.stringify(doc, null, 1) + '\n');
console.log('written', Object.keys(m).length, 'metrics', JSON.stringify(m));
