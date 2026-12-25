// WHY? as sprayed water. The word is not written: round dabs land along the letters in no order (the user's second
// sketch: letters made of overlapping round dabs, with lighter overspray round them), and where they land they bead up
// into gold chrome. This script lays the dabs along the strokes read off the user's first sketch, gives each its
// landing frame, and writes
//   piece.json                                   the piece: the dabs as a mask (strokes dots), extruded by text3d
//   yascuts-import/…/home-v1/spray.ts             where and when each dab and each overspray mark lands, for the page's
//                                                 drops in flight and wet marks (they must agree with the baked frames)
//   node projects/yascuts-v1/pieces/why/build.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SITE = join(here, '..', '..', '..', '..', 'yascuts-import', 'src', 'components', 'home-v1');

const W = 640, H = 400, CELL = 2;
const ENTER = 24;            // frames 0..23: the spray; 24..59: the idle sway
// the strokes, in the picture's pixels (the user's sketch, scaled): W, H (stem, bar, stem), Y (arm, arm + stem), ? (hook)
const STROKES = [
  [[70, 183], [119, 243], [159, 281], [153, 231], [147, 189], [199, 227], [241, 255], [223, 187], [199, 129]],
  [[239, 107], [279, 159], [308, 209]],
  [[297, 159], [330, 161]],
  [[326, 107], [350, 151], [372, 186]],
  [[350, 60], [382, 82], [414, 100]],
  [[432, 42], [422, 72], [414, 111], [414, 143], [420, 179]],
  [[494, 62], [517, 52], [545, 54], [557, 74], [541, 92], [517, 104], [533, 129]],
];
const DOT = [535, 194];

let seed = 20261115;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const between = (a, b) => a + (b - a) * rnd();

// dabs along every stroke: a step of 8 to 12 px, knocked a little off the line, each its own size
const dabs = [];
for (const pts of STROKES) {
  let carry = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const tx = (x1 - x0) / len, ty = (y1 - y0) / len;
    let d = carry;
    while (d <= len) {
      const off = between(-4.5, 4.5);
      dabs.push({ x: x0 + tx * d - ty * off, y: y0 + ty * d + tx * off, r: rnd() < 0.18 ? between(14, 17) : between(18, 24) });
      d += between(11, 15);
    }
    carry = d - len;
  }
  const [ex, ey] = pts.at(-1);
  dabs.push({ x: ex, y: ey, r: between(19, 23) });
}
dabs.push({ x: DOT[0], y: DOT[1], r: 23 }, { x: DOT[0] + 6, y: DOT[1] - 5, r: 15 }, { x: DOT[0] - 5, y: DOT[1] + 5, r: 16 });

// when each lands: no writing order, only a slight drift from the nozzle's near side to its far side
// (more of them late than early: every spot is under a few dabs, so the word would otherwise be whole by half way)
for (const d of dabs) d.land = Math.max(1, Math.min(ENTER - 4, Math.round(1 + 19 * (0.25 * (1 - d.x / W) + 0.75 * Math.pow(rnd(), 0.6)))));

// overspray: wet marks beside the letters, a little larger, landing just before the dab they belong to
const mist = [];
for (let i = 0; i < 46; i++) {
  const d = dabs[Math.floor(rnd() * dabs.length)];
  const a = between(-Math.PI * 0.9, Math.PI * 0.35);         // mostly up and to the right, as in the sketch
  const reach = between(10, 34);
  mist.push({ x: d.x + Math.cos(a) * reach, y: d.y + Math.sin(a) * reach, r: between(18, 30), land: Math.max(0, d.land - 1 - Math.floor(rnd() * 3)) });
}

// splatter: small specks thrown out round an impact, landing with it
const specks = [];
for (const d of dabs) {
  if (rnd() < 0.5) continue;
  const count = 1 + Math.floor(rnd() * 3);
  for (let k = 0; k < count; k++) {
    const a = between(0, Math.PI * 2);
    const reach = d.r + between(8, 46);
    specks.push({ x: d.x + Math.cos(a) * reach, y: d.y + Math.sin(a) * reach, r: between(1.6, 6), land: d.land });
  }
}

const PALETTE = ['#000000', '#0d0d0d', '#111315', '#1a1a1a', '#2b2b2b', '#3d3d3d', '#4f4f4f', '#6d6d6d', '#888888', '#b0b0b0', '#d1d1d1', '#e8e8e8', '#f5f5f5', '#ffffff',
  '#1c1402', '#312303', '#463304', '#5e4405', '#745407', '#8b6508', '#a1750a', '#b8860b', '#d4a012', '#e9b022', '#ffc033', '#ffd066', '#f1c37a', '#ffe099', '#fff0cc', '#fff9eb', '#ff00ff'];
const r1 = (v) => Math.round(v * 10) / 10;

const doc = {
  name: 'yascuts-why',
  note: 'WHY? as sprayed water, in the user\'s own hand: round dabs land along the letters in no order and bead up into gold chrome (text3d over a mask of dots, a deep round bevel). Frames 0 to 23 are the spray (the page scrubs them by scroll and flies a drop to each dab), frames 24 to 59 the idle sway. 20 fps, the site\'s colours, 2 px cells; magenta is the key colour. Written by build.mjs.',
  source: ['the user\'s two sketches of WHY? (chat attachments, 2026-11-15): the strokes read off the first by eye, the dab-by-dab make from the second'],
  width: W, height: H, fps: 20, loop: 60, seed: 1, pixelated: true,
  background: '#ff00ff',
  camera: { fov: 30, keys: [{ t: 0, position: [0, 0, 3.732], target: [0, 0, 0] }] },
  systems: {
    spray: {
      type: 'strokes', into: 'ink', color: '#ffffff', blend: 'max',
      // a dab is not there before its frame; it arrives small and is full size two frames later
      dots: dabs.map((d) => ({
        at: [r1(d.x), r1(d.y)], size: [r1(2 * d.r), r1(2 * d.r)], origin: [r1(d.x), r1(d.y)],
        opacity: `=step(${d.land}, frame)`,
        scale: `=clamp((frame - ${d.land} + 1) / 3, 0.001, 1)`,
      })),
    },
    word: {
      type: 'text3d', mask: '@ink', size: 2, smooth: 2, position: [0, 0, 0],
      rotate: [5, { driver: 'keys', interp: 'smooth', keys: [[0, -16], [0.4, -16], [0.55, -10], [0.7, -16], [0.85, -22], [1, -16]] }, 0],
      depth: 0.3, bevel: 0.085, bevelShape: 'round',
      material: { albedo: '#FFC033', metallic: 1, roughness: 0.05 },
      side: { albedo: '#B8860B', metallic: 1, roughness: 0.3 },
      env: { preset: 'black', sharp: 1, horizon: 0,
        stops: [[-90, '#1c1402'], [-25, '#8B6508'], [-0.01, '#FFD066'], [0, '#2b2b2b'], [7, '#b0b0b0'], [22, '#f5f5f5'], [60, '#fff9eb'], [90, '#ffffff']] },
      lights: [{ pos: [-4, 5, 6], color: [1, 0.96, 0.88], intensity: 240, radius: 0.5 }],
      ambient: [0.02, 0.018, 0.012], reflections: 1, ao: true, shadows: 'none', background: 'transparent',
    },
  },
  post: [['amiga', { colors: PALETTE, dither: 'bayer4', spread: 0.45, cell: CELL }]],
  display: { tonemap: 'none', exposure: 1, dither: 0 },
  project: 'yascuts-v1', vibes: ['chrome & bevel', 'colour bloom'],
};
writeFileSync(join(here, 'piece.json'), JSON.stringify(doc) + '\n');

// for the page's ink (home-v1/ink.tsx), in the units of a ${W / CELL} x ${H / CELL} frame: every mark is [x, y, radius, landing step]
const u = (v) => Math.round((v / CELL) * 10) / 10;
const rows = (list) => JSON.stringify(list.map((m) => [u(m.x), u(m.y), u(m.r), m.land]));
const ts = `// Written by UI-Design/projects/yascuts-v1/pieces/why/build.mjs: where and when the spray lands to make WHY?.
// Units of a ${W / CELL} x ${H / CELL} frame; steps 0 to ${ENTER} of the spray. Every mark is [x, y, radius, landing step].
// dabs: the letters, in the user's own hand; mist: overspray beside them; specks: splatter thrown out by an impact.
export const SPRAY = {
  w: ${W / CELL},
  h: ${H / CELL},
  steps: ${ENTER},
  dabs: ${rows(dabs)},
  mist: ${rows(mist)},
  specks: ${rows(specks)},
} as const;
`;
writeFileSync(join(SITE, 'spray.ts'), ts);
console.log(`${dabs.length} dabs, ${mist.length} overspray marks, ${specks.length} specks -> piece.json, ${join(SITE, 'spray.ts')}`);
