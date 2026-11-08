// arena-14255254 (noir-line-1, 2026-11-08): the strands of a particle ring as a long exposure, computed on the CPU and
// written into piece.json as strokes paths with a colour per point (the engine draws them; no GPU here).
//   node sketches/particle-matter/14255254-strand-ring/make.mjs
// Process: each strand is one particle launched by the gap at the top left (its tail, blue) and carried clockwise round
// a ring by a gentle flow (a smooth per-strand drift across the ring's width, wide where the measured bundle is wide,
// tight where it is tight), coloured by its age (blue → cyan → violet → magenta → red) and stopping where it is now (its
// head, red, a bright dot). Some strands age faster (red already at the bottom), a few loop, a few strays hook inward.
// The ring's centre line and width per 15° are read off the reference by ring_profile.py (r_p10 / r_p90 of lit pixels).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

export const P = {
  name: '14255254-strand-ring', ref: 'arena-14255254',
  seed: 14255254,
  W: 770, H: 433,
  centre: [395, 209.5], radius: [178.5, 184],   // ring_profile.py's bright box (centre, half sizes)
  strands: 30,
  tail: [108, 124],          // tail angle, degrees CCW from the right (y up): the blue ends by the gap
  head: [134, 214],          // head angle: the red ends, most near the top of that range
  headBias: 1.0,             // > 1 crowds the heads toward the first value
  step: 3,                   // px between points
  spreadScale: 1.0,          // strand centres spread over this share of the lit pixels' p10..p90 band
  colourShift: [0, 50],      // degrees the colour runs ahead (+) or behind on a strand (u² over the range: a few far ahead)
  cyanBias: 1.2,             // per-strand mix of the blue and the cyan ramp: u^bias (below 1: more cyan strands)
  bright: [0.15, 0.4],       // per-strand brightness (linear multiplier of the ramp colour)
  tailFade: 0.08,            // the tail fades in over this share of the strand
  loops: 6, strays: 3,
  loopSpan: [0.06, 0.09],    // share of the strand a loop takes; loopBack × its advance runs back (> 0.16: it crosses itself)
  loopBack: 0.38, loopHeight: [8, 15],
  headDot: 2.2, headWhite: 0.2, headGain: 0.4,
  width: 1.0,
  glowRadius: 2.0, glow: 0.45, // each strand's own halo: the ring layer blurred and added back
  floorBlur: 6, floor: 0.3,    // the reflection: the ring mirrored at the floor line, blurred and dimmed
};

// the band the strands fill (fractions of the half sizes) every 15°, from ring_profile.py on the reference: the outer edge
// (r_p90 of the lit pixels, smooth all round) and the inner edge (r_p10: low where a few strands cut inside the ring).
// 120° and 135° (the gap) and 255° / 270° (r_p90 there is the floor reflection) are filled in from their neighbours.
const OUT = [1.0, 0.992, 0.985, 0.987, 0.992, 1.001, 1.0, 0.979, 0.98, 0.99, 1.02, 1.015, 0.973, 0.997, 0.971, 0.97, 0.994, 0.985, 0.98, 0.982, 0.982, 0.987, 0.999, 0.997];
const INN = [0.926, 0.869, 0.806, 0.751, 0.725, 0.85, 0.952, 0.963, 0.95, 0.9, 0.827, 0.818, 0.802, 0.792, 0.775, 0.763, 0.769, 0.756, 0.748, 0.769, 0.79, 0.826, 0.882, 0.914];
// the normal CDF (Zelen and Severo): a strand's smooth lane value → where across the band it runs, 0 outer … 1 inner
const Phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2); const q = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - q : q; };

// colour by the angle travelled from the tail (degrees; the tail sits at ~116°, so 116 = the right, 206 = the bottom,
// 296 = the left), read off ring_profile.py's hue per sector; a blue and a cyan version mixed per strand
const RAMP_BLUE = [[0, '#1e2cff'], [30, '#3060ff'], [60, '#3474ff'], [90, '#3a82ff'], [116, '#3f98ff'], [150, '#3f9cff'],
  [180, '#4d9aff'], [206, '#6c86ff'], [228, '#9a64ff'], [244, '#d048d8'], [260, '#ff2c84'], [290, '#ff2a52'], [360, '#ff3048']];
const RAMP_CYAN = [[0, '#1e2cff'], [30, '#3060ff'], [60, '#3478ff'], [90, '#38a0ff'], [116, '#3cc8ff'], [150, '#36dcff'],
  [180, '#40ccff'], [206, '#5aa8ff'], [228, '#8a74ff'], [244, '#c850e0'], [260, '#ff2c84'], [290, '#ff2a52'], [360, '#ff3048']];
// brightness by the angle travelled (the right and the lower right brightest, the top and the left dimmer)
// (round 5: scaled per sector by the reference's luma p90 over the render's, ring_profile.py)
const ENV = [[0, 0.32], [40, 0.8], [60, 1.45], [90, 1.45], [116, 1.26], [131, 1.05], [146, 1.35], [161, 1.45], [176, 1.4],
  [206, 1.4], [221, 1.35], [236, 1.17], [251, 0.68], [266, 0.48], [290, 0.43], [311, 0.4], [360, 0.38]];

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hex2lin = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const lin2hex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, srgb(v))) * 255).toString(16).padStart(2, '0')).join('');
const toLin = (R) => R.map(([t, h]) => [t, typeof h === 'string' ? hex2lin(h) : [h]]);
const BLUE = toLin(RAMP_BLUE), CYAN = toLin(RAMP_CYAN), ENVL = toLin(ENV);
function ramp(T, a) {
  a = Math.min(T[T.length - 1][0], Math.max(0, a));
  for (let k = 1; k < T.length; k++) {
    const [t1, c1] = T[k], [t0, c0] = T[k - 1];
    if (a <= t1) { const u = (a - t0) / (t1 - t0); return c0.map((v, i) => v + (c1[i] - v) * u); }
  }
  return T[T.length - 1][1];
}
const colourAt = (d, w) => { const b = ramp(BLUE, d), c = ramp(CYAN, d); return b.map((v, i) => v + (c[i] - v) * w); };
const smooth = (e0, e1, x) => { const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return u * u * (3 - 2 * u); };
// the measured tables at any angle (degrees), linear between the 15° sectors' middles
function table(T, deg) {
  const d = (((deg - 7.5) % 360) + 360) % 360, k = Math.floor(d / 15), u = d / 15 - k;
  return T[k % 24] * (1 - u) + T[(k + 1) % 24] * u;
}

export function strands(p = P) {
  const rnd = mulberry32(p.seed);
  const R = (a, b) => a + (b - a) * rnd();
  const gauss = () => { let s = 0; for (let k = 0; k < 6; k++) s += rnd(); return (s - 3) / Math.SQRT1_2 / Math.sqrt(1); };
  const [cx, cy] = p.centre, [rx, ry] = p.radius;
  const loopers = new Set(), strays = new Set();
  while (loopers.size < p.loops) loopers.add(Math.floor(rnd() * p.strands));
  while (strays.size < p.strays) { const j = Math.floor(rnd() * p.strands); if (!loopers.has(j)) strays.add(j); }
  const paths = [], dots = [];
  for (let j = 0; j < p.strands; j++) {
    const a0 = R(...p.tail);
    const a1 = p.head[0] + (p.head[1] - p.head[0]) * rnd() ** p.headBias;
    const sweep = a0 - a1 + 360;                         // clockwise on screen: the angle falls
    const lane = gauss() * 0.55;                         // where across the band this strand runs
    const waves = [0, 1].map(() => ({ f: R(1.2, 4), ph: R(0, 2 * Math.PI), a: 0.6 }));
    const shift = p.colourShift[0] + (p.colourShift[1] - p.colourShift[0]) * rnd() ** 2, cyan = rnd() ** p.cyanBias, bright = R(...p.bright);
    const loop = loopers.has(j) ? { s: rnd() < 0.6 ? R(0.5, 0.68) : R(0.06, 0.22), span: R(...p.loopSpan), side: rnd() < 0.5 ? -1 : 1, n: R(...p.loopHeight) } : null;
    const stray = strays.has(j) ? { s: R(0.86, 0.93), depth: R(30, 70), curl: R(0.5, 1) } : null;
    // length estimate for the point count
    const L = (sweep / 360) * 2 * Math.PI * 0.9 * (rx + ry) / 2;
    const N = Math.max(40, Math.round(L / p.step));
    const pts = [], cols = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const deg = a0 - sweep * s;
      const th = (deg * Math.PI) / 180;
      let n = lane;
      for (const w of waves) n += w.a * Math.sin(w.f * th + w.ph);
      n /= Math.sqrt(0.55 * 0.55 + 0.36);
      const o = table(OUT, deg), w = (o - table(INN, deg)) * p.spreadScale;
      let fr = o - w * (Phi(n) - 0.1) / 0.8;
      let x = cx + fr * rx * Math.cos(th), y = cy - fr * ry * Math.sin(th);
      // the local frame: t along the travel (clockwise), o outward
      const ox = Math.cos(th), oy = -Math.sin(th), tx = Math.sin(th), ty = Math.cos(th);
      if (loop && s > loop.s - loop.span / 2 && s < loop.s + loop.span / 2) {
        const u = (s - (loop.s - loop.span / 2)) / loop.span;
        const adv = loop.span * L;                       // px the strand advances over the loop
        const bt = p.loopBack * adv, bn = loop.n;
        const f = -bt * Math.sin(2 * Math.PI * u), g = loop.side * bn * (1 - Math.cos(2 * Math.PI * u)) / 2;
        x += f * tx + g * ox; y += f * ty + g * oy;
      }
      if (stray && s > stray.s) {
        const u = (s - stray.s) / (1 - stray.s);
        const inward = stray.depth * u * u;
        const back = stray.curl * stray.depth * 0.6 * Math.max(0, u - 0.6) ** 2 / 0.16;
        x -= inward * ox + back * tx; y -= inward * oy + back * ty;
      }
      pts.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
      const d = a0 - deg + shift;                        // the angle travelled, run ahead or behind by this strand's shift
      const k = bright * ramp(ENVL, a0 - deg)[0] * (0.3 + 0.7 * smooth(0, p.tailFade, s));
      cols.push(lin2hex(colourAt(d, cyan).map((v) => v * k)));
    }
    paths.push({ points: pts, colors: cols });
    const dEnd = a0 - (a0 - sweep) + shift;
    const hc = colourAt(dEnd, cyan).map((v) => (v * (1 - p.headWhite) + p.headWhite) * bright * p.headGain);
    dots.push({ at: pts[pts.length - 1], size: p.headDot, color: lin2hex(hc) });
  }
  return { paths, dots };
}

export function document(p = P) {
  const { paths, dots } = strands(p);
  return {
    name: p.name, width: p.W, height: p.H, fps: 30, loop: 1, seed: p.seed, ref: p.ref,
    note: 'noir line (colour bloom) / process: a particle ring as a long exposure: each strand is one particle launched by the gap at the top left and carried clockwise round the ring by a gentle flow, coloured by its age (blue, cyan, violet, magenta, red) and ending in a bright head. The paths are computed by make.mjs (the band per 15 degrees measured off the reference) and drawn as strokes with a colour per point, additive, into a layer; the layer is shown, mirrored into a floor layer that is blurred and dimmed for the reflection, and the frame is bloomed. Refuses: grain, tremor, hard edges.',
    source: [],
    background: '#02040b',
    systems: {
      ground: { type: 'shape', shapes: [{ shape: 'box', rect: [0, 0, p.W, p.H], fill: { radial: { at: [395, 215], r: 470 }, stops: ['#070c22', '#020309'] } }] },
      strands: { type: 'strokes', paths, dots, width: p.width, color: [1, 1, 1], blend: 'additive', into: 'ring' },
      show: { type: 'image', src: '@ring' },
      glow: { type: 'finish', src: '@ring', post: [['blur', { radius: p.glowRadius }], ['tone', { exposure: p.glow }]], blend: 'additive' },
      mirror: { type: 'image', src: '@ring', flip: 'y', rect: [0, 339, p.W, p.H], into: 'refl' },
      floor: { type: 'finish', src: '@refl', post: [['blur', { radius: p.floorBlur, passes: 2 }], ['tone', { exposure: p.floor }]], blend: 'additive' },
    },
    post: [['bloom', { threshold: 0.4, knee: 0.4, strength: 0.12, levels: 5 }]],
    display: { tonemap: 'none', exposure: 1 },
  };
}

const doc = document();
writeFileSync(join(HERE, 'piece.json'), JSON.stringify(doc));
const npts = doc.systems.strands.paths.reduce((n, q) => n + q.points.length, 0);
console.log(`piece.json: ${doc.systems.strands.paths.length} strands, ${npts} points`);
