// Save this piece as the template recipes/chrome-logo/ice-board.json (+ its WGSL in recipes/chrome-logo/ice-board/),
// with compare.py's numbers from renders/metrics.json.
//   node sketches/chrome-logo/32412096-ice-board/measure/recipe.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const P = 'sketches/chrome-logo/32412096-ice-board';
const doc = JSON.parse(readFileSync(`${P}/piece.json`, 'utf8'));
const m = JSON.parse(readFileSync(`${P}/renders/metrics.json`, 'utf8'));
const sims = {};
for (const [k, v] of Object.entries(m)) {
  if (k === 'overall') sims.overall = +(+v).toFixed(3);
  else if (v && typeof v === 'object' && typeof v.sim === 'number') sims[k] = +v.sim.toFixed(3);
}
const out = { ...doc, name: 'ice-board' };
delete out.ref;
out.systems.sky.fs = 'file:ice-board/sky.wgsl';
out.systems.board.scene = 'file:ice-board/scene.wgsl';
out.systems.board.material = 'file:ice-board/ice-material.wgsl';
out.recipe = {
  family: 'chrome-logo',
  vibe: ['chrome & bevel', 'pixel craft'],
  origin: 'bot-made',
  by: 'chrome-bevel-2',
  reference: 'arena-32412096',
  note: 'A raytraced demoscene board game in space (DANE, a 704 x 556 Amiga screen on 2 px art pixels, 29 colours): block letters of ice stood on a floating checkerboard of granite and slate marble like pieces, the D and the N knocked flat, cubes for full stops, over a starfield with a blue nebula and three planets. The whole board game is ONE distance field in system/raymarch, written in the board\'s own frame: a 5 x 5 slab of tiles chamfered at 45 degrees toward every seam (a height field over the slab), block letters as 2D distance functions extruded and rounded, each placed by (x, z, turn, height) standing or lying face up, cubes as rounded boxes; one sun from behind the camera\'s left, soft shadows, so letters shade the tiles. The camera came from the picture\'s two vanishing points (the board\'s edges): the focal length from their orthogonality, the board\'s frame from their directions (the engine\'s camera has no roll: the board carries the tilt), the tile spacing from the colour runs along board lines (sketches/chrome-logo/32412096-ice-board/measure/: camera.py, tiles.py, place.py, overlay.py draws layout.json\'s boxes over the reference before any capture). The stones are fbm in material(): granite stretched along the tile\'s grain with grey and near-black specks, marble dark slate with pale wisps. The ice sees through itself: material() refracts the view ray at the face, marches it through the solid and on to the board, and the stone it meets comes back as emission, tinted, under a pale streaked skin. A shader layer draws the sky (wound fbm bands, one-art-pixel stars, a glint, lit balls). effect/ramp-dither lays it all into five ranges on 2 px cells. By eye 60: the ice reads paler and more solid than the glassy original, the nebula is noise (placed elsewhere), the letterforms are near the face, not it. For another board scene: re-solve the camera from the board\'s edges, rewrite layout.json and the letters.',
  verified: '2026-11-09',
  metrics: sims,
  rounds: 8,
  derivedFrom: null,
  capture: { frames: '0' },
};
mkdirSync('recipes/chrome-logo/ice-board', { recursive: true });
for (const f of ['scene.wgsl', 'ice-material.wgsl', 'sky.wgsl']) copyFileSync(`${P}/${f}`, `recipes/chrome-logo/ice-board/${f}`);
writeFileSync('recipes/chrome-logo/ice-board.json', JSON.stringify(out, null, 1) + '\n');
console.log('recipes/chrome-logo/ice-board.json', JSON.stringify(sims));
