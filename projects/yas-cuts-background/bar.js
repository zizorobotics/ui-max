// The YASCuts bar (Hero 2): one straight bar of the YAS Y, the long straight one (the left arm's outer bar), drawn out
// far past both edges of the frame. It keeps the Y's own section (geometry.js profile: a rounded square, the bevel a
// fifth of the bar) and the Y's own place in the studio (Hero 1's pose and lights), so its faces see the same lights
// from the same angles and it is shaded the way that arm is shaded in Hero 1. Only the colour of the light changes.
//
//   barLine()        → the bar's centre line in the Y's plane: ends a and b, direction d (from the arm's top tip
//                      down towards the stem)
//   buildBar(w)      → the skin at thickness w (bar width = depth = w, bevel 0.2 w): positions, indices and the grid
//                      description gridNormals reads. The topology never depends on w (the same rings at every
//                      thickness), so one BVH, refit each frame, serves the whole loop.

import { SHAPE, outlineOf, sweep, profile } from '../yas-y-background/geometry.js';

export const BAR = {
  from: 8, to: 9,            // outlineOf(SHAPE).loop: 8 the left arm's outer top corner, 9 where it meets the stem
  extend: [6, 4],            // drawn out this far past each end (scene units; the far end recedes to 5+ from the eye)
  ds: 0.04,                  // ring spacing along the bar (a straight bar needs few; the BVH likes short triangles)
  bevel: 0.2,                // bevel radius as a fraction of the thickness (the Y's: 0.06 of 0.3)
  full: SHAPE.bar,           // full thickness: the Y's own bar, 0.3
};

export function barLine(shape = SHAPE, bar = BAR) {
  const { loop } = outlineOf(shape);
  const P0 = loop[bar.from], P1 = loop[bar.to];
  const dx = P1[0] - P0[0], dy = P1[1] - P0[1], l = Math.hypot(dx, dy), d = [dx / l, dy / l];
  return {
    a: [P0[0] - d[0] * bar.extend[0], P0[1] - d[1] * bar.extend[0]],
    b: [P1[0] + d[0] * bar.extend[1], P1[1] + d[1] * bar.extend[1]],
    d, arm: [P0, P1], length: l + bar.extend[0] + bar.extend[1],
  };
}

export function buildBar(w, shape = SHAPE, bar = BAR) {
  const { a, b, d } = barLine(shape, bar);
  const m = [-d[1], d[0]];                                   // square-cut ends: the end planes are the bar's own normal
  const s = { ...shape, bar: w, bevel: w * bar.bevel, capBevel: w * bar.bevel, ds: bar.ds };
  const sk = sweep({ points: [a, b], mitres: [m, m], shift: [0, 0, 0] }, s);
  const M = sk.M, rings = sk.rings.length;
  const count = rings * M + 2;
  const layer = { offset: 0, rings, poleA: rings * M, poleB: rings * M + 1 };
  const positions = new Float32Array(count * 3);
  sk.rings.forEach((ring, r) => ring.forEach((p, j) => positions.set(p, (r * M + j) * 3)));
  positions.set(sk.poles[0], layer.poleA * 3); positions.set(sk.poles[1], layer.poleB * 3);
  const idx = [];
  const v = (r, j) => r * M + ((j % M) + M) % M;
  for (let r = 0; r + 1 < rings; r++) for (let j = 0; j < M; j++) idx.push(v(r, j), v(r + 1, j + 1), v(r + 1, j), v(r, j), v(r, j + 1), v(r + 1, j + 1));
  for (let j = 0; j < M; j++) { idx.push(layer.poleA, v(0, j + 1), v(0, j)); idx.push(layer.poleB, v(rings - 1, j), v(rings - 1, j + 1)); }
  return { positions, indices: new Uint32Array(idx), count, M, layers: [layer] };
}

// The push-out (the user, 2026-12-14, after the first cut thickened the whole bar in place: "it feels like someone is
// stretching it out ... start from the right point, then extend onto its top left position ... growing and
// penetrating"). One rigid piece: a point one pixel thick that thickens over `taper` units (an ease-out, so the
// wedge meets the full bar without a crease) into the Y's full bar. It slides out of a slot `base` off the right edge
// towards the top-left: only the part past the slot exists. Nothing on it is ever scaled: as it slides, each place on
// the screen thickens because wider material arrives there, and the light on it is light on a moving solid.
//   x: distance along the bar from the arm's lower end (outlineOf loop[9]) towards the top-left
//   buildSpike(tipX) → the skin with its tip at x = tipX (rings ordered tip → base, the direction buildBar's rings run,
//                      so gridNormals points out); the same topology at every tipX, so one BVH, refit, serves the loop
export const SPIKE = {
  base: -3,                  // the slot: off the right edge at every frame (the frame's right edge is at x ≈ −0.8)
  taper: 3,                  // the wedge, from the point to the full bar
  hair: 0.003,               // the point's thickness: one pixel at mid-frame
  full: SHAPE.bar,
  bevel: 0.2,
  body: 360,                 // rings along the body (uniform between the two ends' caps)
};

export const spikeWidth = (u, sp = SPIKE) => {
  const v = Math.min(Math.max(u / sp.taper, 0), 1);
  return sp.hair + (sp.full - sp.hair) * (1 - (1 - v) * (1 - v));
};

export function buildSpike(tipX, sp = SPIKE, shape = SHAPE) {
  const { arm, d } = barLine(shape);
  const P1 = arm[1], m = [-d[1], d[0]];
  const tip = Math.max(tipX, sp.base + 1e-4), len = tip - sp.base;
  const sec = (w) => ({ ...shape, bar: w, bevel: w * sp.bevel });
  // a ring at x (along the bar), thickness w, its profile inset by `inset`, moved `back` along d (towards the base)
  const ring = (x, w, inset = 0, back = 0) => profile(sec(w), inset).map(([pu, pv]) => [
    P1[0] - d[0] * x + m[0] * pu + d[0] * back, P1[1] - d[1] * x + m[1] * pu + d[1] * back, pv]);
  // a cut end's rings, as geometry.js sweep makes them: the flat face from near the middle out, then the rounded edge;
  // dir +1 at the tip (into the body is +d), −1 at the base
  const cap = (x, w, dir) => {
    const out = [], rc = w * sp.bevel, a = w / 2;
    for (let j = shape.capRings; j >= 1; j--) out.push(ring(x, w, rc + (a - rc) * (j / (shape.capRings + 1)), 0));
    for (let j = 0; j < shape.capArc; j++) {
      const t = (j + 0.5) / shape.capArc * Math.PI / 2;
      out.push(ring(x, w, rc * (1 - Math.sin(t)), dir * rc * (1 - Math.cos(t))));
    }
    return out;
  };
  const wTip = spikeWidth(0, sp), wBase = spikeWidth(len, sp);
  const rings = [...cap(tip, wTip, 1)];
  const x0 = tip - wTip * sp.bevel, x1 = sp.base + wBase * sp.bevel;     // the body between the caps' edges
  for (let k = 0; k <= sp.body; k++) { const x = x0 + (x1 - x0) * (k / sp.body); rings.push(ring(x, spikeWidth(tip - x, sp))); }
  rings.push(...cap(sp.base, wBase, -1).reverse());
  const M = rings[0].length, R = rings.length, count = R * M + 2;
  const layer = { offset: 0, rings: R, poleA: R * M, poleB: R * M + 1 };
  const positions = new Float32Array(count * 3);
  rings.forEach((rg, r) => rg.forEach((p, j) => positions.set(p, (r * M + j) * 3)));
  positions.set([P1[0] - d[0] * tip, P1[1] - d[1] * tip, 0], layer.poleA * 3);
  positions.set([P1[0] - d[0] * sp.base, P1[1] - d[1] * sp.base, 0], layer.poleB * 3);
  const idx = [];
  const v = (r, j) => r * M + ((j % M) + M) % M;
  for (let r = 0; r + 1 < R; r++) for (let j = 0; j < M; j++) idx.push(v(r, j), v(r + 1, j + 1), v(r + 1, j), v(r, j), v(r, j + 1), v(r + 1, j + 1));
  for (let j = 0; j < M; j++) { idx.push(layer.poleA, v(0, j + 1), v(0, j)); idx.push(layer.poleB, v(R - 1, j), v(R - 1, j + 1)); }
  return { positions, indices: new Uint32Array(idx), count, M, layers: [layer] };
}
