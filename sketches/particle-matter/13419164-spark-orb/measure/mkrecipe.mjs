// The kept piece as a template. node mkrecipe.mjs <piece.json> <recipe.json>
import fs from 'node:fs';
const [src, out] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(src, 'utf8'));
delete d.ref;
d.recipe = {
  family: 'particle-matter',
  vibe: ['dust & smoke'],
  origin: 'bot-made',
  by: 'dust-smoke-2',
  reference: 'arena-13419164',
  note: 'A ball of glowing gold sparks that spins, wrings into a spiral with a crescent and arms, and spills a tail. 700k sparks born on a shell and placed on the frame-0 ellipsoid with a birth noise as brightness (the dark swirls); a morph holds them to an ellipsoid that blends through three sizes while its centre follows a path measured off the reference (an inline spin rule adds the path\'s own speed, so the thick shell keeps up). The spin turns the ball about the vertical, then about the view axis on a flat rotation curve (the inside faster, so the swirls wind into a spiral). plugins/rule/let-go lets grains go from the shell: a rising share of the brightest patches flies off along the spin as bigger, brighter sparks (arms, later a tail under gravity), and a sheet of the left flank peels off up and round the ball (the crescent, orbiting by attract) to be gathered back by a second morph whose strength and damping are keyed. Additive soft sprites 1.1 px, brightness keyed to the reference, ACES, bloom, a light blur. Misses: the reference\'s bigger crescent, the bright vertical seam of the late ball, thread-like arms and a compact tail.',
  verified: '2026-11-09',
  metrics: { overall: 0.891, ink: 0.97, cover: 0.969, detail: 0.97, scale: 0.999, motion: 0.973, radial: 0.99, layout: 0.958, palette: 0.933, fg: 0.948, edges: 0.874, orientation: 0.923, colour: 0.994, grain: 0.95, region: 0.568 },
  rounds: 8,
  eye: 62,
  derivedFrom: 'ring-ink',
  capture: { frames: '0:100' },
};
fs.writeFileSync(out, JSON.stringify(d, null, 2));
console.log('ok', out);
