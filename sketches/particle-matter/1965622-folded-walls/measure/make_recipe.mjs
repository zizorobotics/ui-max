// Writes recipes/particle-matter/folded-walls.json from this piece: its files under folded-walls/, the recipe block.
// Run: node sketches/particle-matter/1965622-folded-walls/measure/make_recipe.mjs
import fs from 'node:fs';
const dir = 'sketches/particle-matter/1965622-folded-walls';
const piece = JSON.parse(fs.readFileSync(`${dir}/piece.json`, 'utf8'));
const metrics = JSON.parse(fs.readFileSync(`${dir}/renders/metrics.json`, 'utf8'));
const doc = JSON.parse(JSON.stringify(piece).replaceAll('"file:', '"file:folded-walls/'));
doc.name = 'folded-walls';
delete doc.note;
const keep = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region'];
const m = {};
for (const k of keep) {
  const v = metrics[k];
  const x = typeof v === 'number' ? v : (v && typeof v.sim === 'number' ? v.sim : null);
  if (x != null) m[k] = Math.round(x * 1000) / 1000;
}
fs.mkdirSync('recipes/particle-matter/folded-walls', { recursive: true });
for (const f of ['walls.wgsl', 'walls-material.wgsl']) fs.copyFileSync(`${dir}/${f}`, `recipes/particle-matter/folded-walls/${f}`);
doc.recipe = {
  family: 'particle-matter',
  vibe: ['scan & relief'],
  origin: 'bot-made',
  by: 'scan-relief-1',
  reference: 'arena-1965622',
  note: "Thousands of thin folded walls on a triangular lattice, rising into clustered mounds under a low sun (a greyscale render). The process is a cell extrusion: a triangular tiling's edges are walls, every triangle cell has a height (a mound field, crumpled by a per-cell random share) and every wall rises to the taller of the two cells it parts, its top folded one way or the other, so the cells read as paper tubes. Per-vertex heights (walls whose tops run from one end's height to the other's) were tried first and made spiky cones, not tubes. The scene (walls.wgsl) is drawn by system/raymarch: the distance is the walls of the 3 x 3 parallelogram cells round the point (a flat loop of 27), capped by the block's edge (walls outside it are at least that far), and above the tallest wall the march drops straight to it, so 200 steps reach every wall from 36 units up in ~15 ms at 500 x 640. The mound field is eight clusters read by eye off the reference (layout_at, in its pixels: each ground point is projected through the frame camera with F.viewProj) plus a noise field; placed 0 and a noise threshold give mounds anywhere (the plugin's example). A low sun at the back right (azimuth 40, elevation 26), soft shadows, blue-grey ambient, fxaa, ACES. The light must reach the floor: walls in the flats at ~0.15 of a cell (0.45 shadowed every floor and lost 0.07). Misses: the reference's in-between ground is busy with medium tubes where ours is a clean lattice, its lighting is brighter with deeper shadows (a path-traced render), and its tubes are larger in frame (strokes 1.8 vs 2.4 px).",
  verified: '2026-11-09',
  metrics: m,
  rounds: 8,
  derivedFrom: null,
  capture: { frames: '0' },
  comparer: 'region map (day 3)',
};
fs.writeFileSync('recipes/particle-matter/folded-walls.json', JSON.stringify(doc, null, 1) + '\n');
console.log('written', JSON.stringify(m));
