// arena-25014376 (noir-line-2): writes piece.json from measure.json and caption.json.
//   python sketches/score-diagram/25014376-tide-arrows/measure.py
//   python recipes/score-diagram/bell-plate/caption.py arena-25014376 300 815 900 975 sketches/score-diagram/25014376-tide-arrows/caption.json --light
//   node sketches/score-diagram/25014376-tide-arrows/make.mjs
// The plate (Darwin's tides, 1898): a circle broken into four arcs, twenty arrows pressing in at top and bottom and pulling
// out at the sides, a starburst of twenty rays, one #dcdcdc pen (3.18 px, butt caps, srgb coverage), a four-line caption.
// The arrowheads are filled and swept back into a notch (tip, barb, notch, barb), which strokes' open or filled triangle
// heads cannot draw: each head is a shape path at its arrow's measured tip.
import { readFileSync, writeFileSync } from 'node:fs';
import { captionSystems } from '../../../recipes/score-diagram/bell-plate/caption.mjs';

const here = new URL('.', import.meta.url);
const M = JSON.parse(readFileSync(new URL('measure.json', here), 'utf8'));
const CAP = JSON.parse(readFileSync(new URL('caption.json', here), 'utf8'));
const INK = '#dcdcdc';
const P = { pen: 3.18, font: '400 28px Arial', grow: -0.12 };
const D2R = Math.PI / 180;
const r3 = (v) => Math.round(v * 1000) / 1000;

// the four arcs (degrees clockwise from +x, measured on the circle's centre line at the 50 % ends)
const ARCS = [[151.15, 209.1], [237.75, 302.25], [330.9, 388.85], [57.75, 122.25]];
const [cx, cy] = M.circle.c, R = M.circle.r;
const arcs = ARCS.map(([a, b]) => {
  const pts = [];
  const n = Math.ceil((b - a) / 0.25);
  for (let i = 0; i <= n; i++) { const t = (a + ((b - a) * i) / n) * D2R; pts.push([r3(cx + R * Math.cos(t)), r3(cy + R * Math.sin(t))]); }
  return { points: pts };
});
// the starburst: each ray from the centre to its own measured reach
const [sx, sy] = M.starburst.c;
const rays = M.starburst.angles.map((a, i) => ({ points: [[sx, sy], [r3(sx + M.starburst.reach[i] * Math.cos(a * D2R)), r3(sy + M.starburst.reach[i] * Math.sin(a * D2R))]] }));
// the arrows: the shaft from its tail into the head; the head's corners from the tip on the shaft's axis
const H = M.head, tipShift = H.tip_end_x - H.tip_x;             // the geometric tip lies 1.3 px past the 50 % end
const shafts = [], heads = [];
for (const a of M.arrows) {
  const dx = a.tip_end[0] - a.tail[0], dy = a.tip_end[1] - a.tail[1], L = Math.hypot(dx, dy);
  const d = [dx / L, dy / L], n = [-d[1], d[0]];
  const tip = [a.tip_end[0] + d[0] * tipShift, a.tip_end[1] + d[1] * tipShift];
  const at = (back, side) => [r3(tip[0] - d[0] * back + n[0] * side), r3(tip[1] - d[1] * back + n[1] * side)];
  shafts.push({ points: [a.tail, at(10, 0)] });
  const [t0, b1, nt, b2] = [at(0, 0), at(H.barb_back, H.barb_half), at(H.notch_back, 0), at(H.barb_back, -H.barb_half)];
  heads.push({ shape: 'path', d: `M ${t0[0]} ${t0[1]} L ${b1[0]} ${b1[1]} L ${nt[0]} ${nt[1]} L ${b2[0]} ${b2[1]} Z`, fill: INK, tolerance: 0.02 });
}

const pen = { width: P.pen, color: INK, gamma: 'srgb', blend: 'max', cap: 'butt', join: 'round' };
const systems = {
  lines: { type: 'strokes', paths: [...arcs, ...rays, ...shafts], ...pen },
  heads: { type: 'shape', gamma: 'srgb', shapes: heads },
};
const TEXT = [
  [['“The'], ['Tides'], ['and'], ['Kindred'], ['Phenomena']],
  [['in'], ['the'], ['Solar'], ['S', 'y', 'stem”']],
  [['Geor', 'g', 'e'], ['Howard'], ['Darwin']],
  [{ marks: '1898' }],
];
Object.assign(systems, captionSystems(CAP, TEXT, { font: P.font, color: INK, grow: P.grow }));

const doc = {
  name: '25014376-tide-arrows', width: 1200, height: 1200, fps: 30, loop: 1, seed: 25014376, background: '#000000',
  ref: 'arena-25014376', by: 'noir-line-2', derivedFrom: 'bell-plate',
  label: 'filled swept-back arrowheads as shape paths at measured tips (tip, barb, notch, barb); arcs, rays and shafts measured',
  source: ['reference: the circle (centre, radius, the four arcs\' ends), the twenty rays (angle, reach) and the twenty arrows (each shaft\'s line and ends, one head measured on the left arrow) measured off the plate by measure.py; the caption\'s ink boxes from caption.py'],
  note: 'Process: one vector pen (#dcdcdc, 3.18 px, butt caps, srgb coverage) draws a broken circle, a starburst and arrows with filled notched heads; the caption is set per word on its ink boxes. Refuses: grain, glow, tremor, any blur.',
  systems,
  display: { flat: true },
};
writeFileSync(new URL('piece.json', here), JSON.stringify(doc, null, 1) + '\n');
console.log('piece.json:', Object.keys(systems).length, 'systems,', arcs.length, 'arcs,', rays.length, 'rays,', shafts.length, 'arrows');
