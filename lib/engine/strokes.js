// Strokes: polylines → antialiased ink, on the GPU.
//
//   const lines = strokes(engine, {
//     paths: [[[40, 300], [90, 280, 0.6], [160, 310]],             // pixels, y down: [x, y] or [x, y, pressure]
//             { points: [[60, 60], [200, 40], [260, 160]], smooth: 'corners', tension: 0.4, width: 3, color: '#a02010' }],
//     svg: ['M 120 80 C 200 40 260 120 330 90', { d: 'M0 0h24v24H0z', viewBox: [0, 0, 24, 24], rect: [600, 100, 200, 200] }],
//     generate: [{ shape: 'spiral', center: [640, 360], turns: 6, radius: 300 }],     // listGenerators() names them all
//     width: 1.4, join: 'round', cap: 'round', color: '#1b1712', opacity: 1, blend: 'alpha',
//     tremor: { amp: 0.6, wavelength: 60, weight: 0.2 }, dash: [12, 6], trim: [0, 1], stagger: 0.5,
//     stage: [1280, 720],                              // the pixel frame the drawing is written in (tiers scale it)
//   });
//   lines.render(graph, { target: hdr });               // a pass of its own, or inside yours: lines.draw(pass, ctx)
//   lines.set({ trim: [0, t.phase], dashOffset: t.frame });   // numbers every frame: nothing is rebuilt
//
// Every path is an element that moves on its own, live: `offset`, `rotate`, `scale` (about `origin`), `width`, `opacity`,
// `trim`, `color` on a path, SVG, generated or dot item, or for every path in `each`; any of them a driver that reads the
// element's index `i` and the count `n` (documents), or a function (i, n, t) (code pieces):
//   each: { offset: [{ driver: 'expr', expr: '7 * cos(TAU * (phase - 0.55 * i / n))' }, 0] }    // twenty rings, one wave
// `dots` are filled discs and tilted ellipses with the exact area coverage; `staff`, `notes` and `rays` engrave scores
// and fans; `gamma: 'srgb'` lays coverage on as display-space alpha (Processing, Java2D, Canvas2D antialiasing).
//
// The drawing goes in as data and is uploaded once. Everything that animates (width, colour, trim, dashes, tremor,
// transform) is decided on the GPU each frame: the vertex shader expands every segment into a screen-space quad
// (so world-space wires keep their pixel width under any camera) and the fragment shader computes, from the
// segment itself, the exact share of each pixel the stroke covers (a box filter for straight edges at any angle,
// both edges of a thin band: no beading along diagonal hairlines; lines thinner than `hairline` px are drawn that wide
// and fade instead of breaking). Arc length rides along as data, so dashes and draw-on trims are cut in the
// fragment shader. Joins never double-blend: at a join each segment leaves the far side of the mirror line (the angle
// bisector) to its neighbour wherever the neighbour lies, so a translucent or additive stroke covers every pixel of
// its joins exactly once; separate strokes still pile up where they cross (alpha over, light adds, ink darkens), and
// so does a path where it runs back over itself away from a join (as ink does).
//
// Pure parts (SVG path data, generators, the path builder) run in node: tests/unit/strokes.test.mjs.

import { packParams } from './params.js';
import { Blend } from './shader.js';
import { makeRng, makeNoise } from './random.js';
import { mat4, quat } from './math.js';
import { pathCurve } from './curves.js';
import { DriverSet, isLive, compileExpr } from './drivers.js';
import { writeText, signPaths } from './lettering.js';

const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// ---- colour ----------------------------------------------------------------------------------------------
const srgbToLinear = (s) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));
// '#rgb' / '#rrggbb' / '#rrggbbaa' (sRGB) or [r, g, b(, a)] (linear) or a grey number → [r, g, b, a] linear
export function rgba(c, fallback = [1, 1, 1, 1]) {
  if (c == null) return fallback.slice();
  if (typeof c === 'number') return [c, c, c, 1];
  if (typeof c === 'string') {
    let h = c.trim().replace(/^#/, '');
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) throw new Error(`strokes: bad colour "${c}" (use '#rrggbb' sRGB or [r, g, b] linear)`);
    const v = [0, 2, 4].map((k) => srgbToLinear(parseInt(h.slice(k, k + 2), 16) / 255));
    return [...v, h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  if (Array.isArray(c) || ArrayBuffer.isView(c)) return [+(c[0] ?? 0), +(c[1] ?? 0), +(c[2] ?? 0), +(c[3] ?? 1)];
  throw new Error(`strokes: bad colour ${JSON.stringify(c)}`);
}

// ---- affine placement (SVG's matrix(a b c d e f): x' = a x + c y + e, y' = b x + d y + f) ---------------------
const affMul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const affApply = (M, p) => [M[0] * p[0] + M[2] * p[1] + M[4], M[1] * p[0] + M[3] * p[1] + M[5]];
// the largest stretch of the linear part (its top singular value): flatten in input units at tolerance / this
function affScale(M) {
  const [a, b, c, d] = M, p = (a * a + b * b + c * c + d * d) / 2, q = Math.hypot((a * a + b * b - c * c - d * d) / 2, a * c + b * d);
  return Math.sqrt(p + q);
}
// { viewBox: [x, y, w, h], rect: [x, y, w, h], fit: 'meet' | 'slice' | 'stretch' } maps a drawing's own frame onto
// a rectangle (centred, as SVG's xMidYMid); then scale and rotate (degrees, clockwise on screen) about `origin`
// (the rect's centre by default), then translate; `matrix` (6 numbers) applies last.
export function placementMatrix({ viewBox = null, rect = null, fit = 'meet', translate = [0, 0], scale = 1, rotate = 0, origin = null, matrix = null } = {}) {
  let M = [1, 0, 0, 1, 0, 0];
  if (viewBox) {
    if (!rect) throw new Error('svg: viewBox needs rect: [x, y, width, height] to land in');
    const [vx, vy, vw, vh] = viewBox, [rx, ry, rw, rh] = rect;
    if (!(vw > 0 && vh > 0)) throw new Error(`svg: viewBox needs a positive width and height, got ${JSON.stringify(viewBox)}`);
    let sx = rw / vw, sy = rh / vh;
    if (fit === 'meet') sx = sy = Math.min(sx, sy);
    else if (fit === 'slice') sx = sy = Math.max(sx, sy);
    else if (fit !== 'stretch') throw new Error(`svg: fit must be meet, slice or stretch, got "${fit}"`);
    M = [sx, 0, 0, sy, rx + (rw - vw * sx) / 2 - vx * sx, ry + (rh - vh * sy) / 2 - vy * sy];
  }
  const [s0, s1] = Array.isArray(scale) ? scale : [scale, scale];
  const o = origin ?? (rect ? [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2] : [0, 0]);
  const c = Math.cos(rotate * D2R), s = Math.sin(rotate * D2R);
  const L = [c * s0, s * s0, -s * s1, c * s1, 0, 0];
  L[4] = o[0] - (L[0] * o[0] + L[2] * o[1]) + (translate[0] ?? 0);
  L[5] = o[1] - (L[1] * o[0] + L[3] * o[1]) + (translate[1] ?? 0);
  M = affMul(L, M);
  if (matrix) M = affMul(matrix, M);
  return M;
}

// ---- SVG path data ------------------------------------------------------------------------------------------
const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const COMMANDS = 'MmLlHhVvCcSsQqTtAaZz';
// path data → subpaths of absolute segments: { start, segs: [{ k: 'L', p } | { k: 'C', c1, c2, p } | { k: 'Q', c, p } |
// { k: 'A', rx, ry, rot, large, sweep, p }], closed }. Every command, absolute and relative, implicit repeats,
// packed numbers ("10-5.5.5") and packed arc flags ("a1 1 0 0110 0").
export function svgSubpaths(d) {
  if (typeof d !== 'string') throw new Error(`svg: path data must be a string, got ${JSON.stringify(d)}`);
  const n = d.length;
  let i = 0;
  const skip = () => { while (i < n && ' ,\n\t\r\f'.includes(d[i])) i++; };
  const where = () => `at character ${i} ("${d.slice(Math.max(0, i - 10), i)}|${d.slice(i, i + 10)}")`;
  const num = () => { skip(); NUM.lastIndex = i; const m = NUM.exec(d); if (!m) throw new Error(`svg: expected a number ${where()}`); i = NUM.lastIndex; return +m[0]; };
  const flag = () => { skip(); const c = d[i]; if (c !== '0' && c !== '1') throw new Error(`svg: expected an arc flag (0 or 1) ${where()}`); i++; return c === '1'; };
  const subs = [];
  let cur = null, cx = 0, cy = 0, sx = 0, sy = 0, cmd = null, ctrl = null;   // ctrl: the last control point, for S / T
  const begin = (x, y) => { cur = { start: [x, y], segs: [], closed: false }; subs.push(cur); sx = x; sy = y; };
  const open = () => { if (!cur) throw new Error(`svg: path data must start with M ${where()}`); if (cur.closed) begin(sx, sy); };
  for (;;) {
    skip();
    if (i >= n) break;
    if (COMMANDS.includes(d[i])) cmd = d[i++];
    else if (cmd === null) throw new Error(`svg: path data must start with a command ${where()}`);
    else if (cmd === 'Z' || cmd === 'z') throw new Error(`svg: numbers after Z need a command ${where()}`);
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? cx : 0, oy = rel ? cy : 0;
    if (C === 'M') { const x = num() + ox, y = num() + oy; begin(x, y); cx = x; cy = y; cmd = rel ? 'l' : 'L'; ctrl = null; continue; }
    if (C === 'Z') { if (cur) { cur.closed = true; cx = sx; cy = sy; } ctrl = null; continue; }
    open();
    if (C === 'L') { const x = num() + ox, y = num() + oy; cur.segs.push({ k: 'L', p: [x, y] }); cx = x; cy = y; ctrl = null; }
    else if (C === 'H') { const x = num() + ox; cur.segs.push({ k: 'L', p: [x, cy] }); cx = x; ctrl = null; }
    else if (C === 'V') { const y = num() + oy; cur.segs.push({ k: 'L', p: [cx, y] }); cy = y; ctrl = null; }
    else if (C === 'C' || C === 'S') {
      let c1;
      if (C === 'C') c1 = [num() + ox, num() + oy];
      else c1 = ctrl?.k === 'C' ? [2 * cx - ctrl.p[0], 2 * cy - ctrl.p[1]] : [cx, cy];
      const c2 = [num() + ox, num() + oy], p = [num() + ox, num() + oy];
      cur.segs.push({ k: 'C', c1, c2, p }); ctrl = { k: 'C', p: c2 }; [cx, cy] = p;
    } else if (C === 'Q' || C === 'T') {
      const c = C === 'Q' ? [num() + ox, num() + oy] : ctrl?.k === 'Q' ? [2 * cx - ctrl.p[0], 2 * cy - ctrl.p[1]] : [cx, cy];
      const p = [num() + ox, num() + oy];
      cur.segs.push({ k: 'Q', c, p }); ctrl = { k: 'Q', p: c }; [cx, cy] = p;
    } else if (C === 'A') {
      const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag(), p = [num() + ox, num() + oy];
      cur.segs.push({ k: 'A', rx, ry, rot, large, sweep, p }); ctrl = null; [cx, cy] = p;
    }
  }
  return subs;
}

// flattening with a known error: a cubic's chord polyline at n uniform steps is within 3/4·M/n² of the curve, a
// quadratic's within M/(4n²) (M: the larger second difference of the control points); arcs step by the angle
// whose sagitta is the tolerance
function cubicPoints(p0, p1, p2, p3, tol, out) {
  const m = Math.max(Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]), Math.hypot(p1[0] - 2 * p2[0] + p3[0], p1[1] - 2 * p2[1] + p3[1]));
  const n = clamp(Math.ceil(Math.sqrt(0.75 * m / tol)), 1, 4096);
  for (let k = 1; k <= n; k++) {
    const t = k / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]]);
  }
}
function quadPoints(p0, p1, p2, tol, out) {
  const m = Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]);
  const n = clamp(Math.ceil(Math.sqrt(m / (4 * tol))), 1, 4096);
  for (let k = 1; k <= n; k++) {
    const t = k / n, u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
}
function arcSteps(r, sweep, tol) {
  const step = 2 * Math.acos(clamp(1 - tol / Math.max(r, 1e-9), -1, 1));
  return clamp(Math.ceil(Math.abs(sweep) / Math.max(step, 1e-4)), 1, 100000);
}
// SVG arc (endpoint form) → centre form (SVG 1.1 implementation notes F.6.5–F.6.6) → points
function arcPoints(from, g, tol, out) {
  const [x1, y1] = from, [x2, y2] = g.p;
  if (x1 === x2 && y1 === y2) return;
  let rx = Math.abs(g.rx), ry = Math.abs(g.ry);
  if (rx === 0 || ry === 0) { out.push([x2, y2]); return; }
  const phi = g.rot * D2R, cp = Math.cos(phi), sp = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) { const k = Math.sqrt(lambda); rx *= k; ry *= k; }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (g.large !== g.sweep ? 1 : -1) * Math.sqrt(Math.max(0, num / den));
  const cxp = coef * (rx * y1p) / ry, cyp = coef * -(ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!g.sweep && dth > 0) dth -= TAU; else if (g.sweep && dth < 0) dth += TAU;
  const n = arcSteps(Math.max(rx, ry), dth, tol);
  for (let k = 1; k < n; k++) {
    const t = th1 + dth * k / n, ct = Math.cos(t), st = Math.sin(t);
    out.push([cx + rx * ct * cp - ry * st * sp, cy + rx * ct * sp + ry * st * cp]);
  }
  out.push([x2, y2]);
}

// one subpath of svgSubpaths() → its points in its own units, within `tol` of the true curves
export function flattenSubpath(sp, tol) {
  const pts = [sp.start];
  let cur = sp.start;
  for (const g of sp.segs) {
    if (g.k === 'L') pts.push(g.p);
    else if (g.k === 'C') cubicPoints(cur, g.c1, g.c2, g.p, tol, pts);
    else if (g.k === 'Q') quadPoints(cur, g.c, g.p, tol, pts);
    else arcPoints(cur, g, tol, pts);
    cur = g.p;
  }
  return pts;
}
// SVG path data → [{ points: [[x, y], …], closed }] in output pixels, within `tolerance` of the true curves
export function flattenSvg(d, { tolerance = 0.25, ...place } = {}) {
  const M = placementMatrix(place);
  const tol = Math.max(1e-6, tolerance / Math.max(affScale(M), 1e-12));
  return svgSubpaths(d).map((sp) => ({ points: flattenSubpath(sp, tol).map((p) => affApply(M, p)), closed: sp.closed }));
}

// ---- generators: pure functions → paths ------------------------------------------------------------------
// distance of m from the chord a→b over the first `dims` coordinates
function chordDistance(a, b, m, dims) {
  let ll = 0, dd = 0, dot = 0;
  for (let k = 0; k < dims; k++) { const u = b[k] - a[k], w = m[k] - a[k]; ll += u * u; dd += w * w; dot += u * w; }
  return ll < 1e-24 ? Math.sqrt(dd) : Math.sqrt(Math.max(0, dd - (dot * dot) / ll));
}
// f(t) → point; uniform start, then halving wherever the midpoint strays more than `tolerance` from the chord
function sampleCurve(f, t0, t1, { tolerance = 0.25, initial = 64, maxDepth = 14, dims = 2 } = {}) {
  const out = [f(t0)];
  const refine = (ta, pa, tb, pb, depth) => {
    const tm = (ta + tb) / 2, pm = f(tm);
    if (depth < maxDepth && chordDistance(pa, pb, pm, dims) > tolerance) { refine(ta, pa, tm, pm, depth + 1); refine(tm, pm, tb, pb, depth + 1); }
    else out.push(pb);
  };
  const n0 = Math.max(1, Math.ceil(initial));
  let ta = t0, pa = out[0];
  for (let k = 1; k <= n0; k++) { const tb = t0 + (t1 - t0) * k / n0, pb = f(tb); refine(ta, pa, tb, pb, 0); ta = tb; pa = pb; }
  return out;
}
const ellipseAt = (c, rx, ry, rot, th) => {
  const ct = Math.cos(th), st = Math.sin(th), cr = Math.cos(rot), sr = Math.sin(rot);
  return [c[0] + rx * ct * cr - ry * st * sr, c[1] + rx * ct * sr + ry * st * cr];
};
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const pair = (v) => (Array.isArray(v) ? [v[0], v[1] ?? v[0]] : [v, v]);
const smooth01 = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// angles are degrees, 0 = +x (right), positive = clockwise on screen (y down), as in SVG
const GENERATORS = {
  line: {
    doc: 'a straight line from → to (2D or 3D points)',
    defaults: { from: [0, 0], to: [100, 0] },
    make: (o) => [{ points: [o.from.slice(), o.to.slice()], layout: o.from.length >= 3 ? 'xyz' : 'xy' }],
  },
  circle: {
    doc: 'circle; radius [rx, ry] makes an ellipse; start / end (degrees) make an arc; rotation tilts the ellipse',
    defaults: { center: [0, 0], radius: 100, start: 0, end: 360, rotation: 0 },
    make(o, tol) {
      const [rx, ry] = pair(o.radius), sweep = (o.end - o.start) * D2R, full = Math.abs(o.end - o.start) >= 360 - 1e-9;
      const n = Math.max(full ? 3 : 1, arcSteps(Math.max(Math.abs(rx), Math.abs(ry)), sweep, tol));
      const pts = [];
      for (let k = 0; k < (full ? n : n + 1); k++) pts.push(ellipseAt(o.center, rx, ry, o.rotation * D2R, o.start * D2R + sweep * k / n));
      return [{ points: pts, closed: full }];
    },
  },
  polygon: {
    doc: 'regular polygon, closed; rotation -90 puts a corner at the top',
    defaults: { center: [0, 0], radius: 100, sides: 6, rotation: -90 },
    make(o) {
      const n = Math.max(3, Math.round(o.sides));
      return [{ points: Array.from({ length: n }, (_, k) => ellipseAt(o.center, o.radius, o.radius, 0, (o.rotation + 360 * k / n) * D2R)), closed: true }];
    },
  },
  star: {
    doc: 'star polygon, closed: `points` tips at radius, valleys at inner (a share of radius)',
    defaults: { center: [0, 0], radius: 100, inner: 0.45, points: 5, rotation: -90 },
    make(o) {
      const n = Math.max(2, Math.round(o.points)), pts = [];
      for (let k = 0; k < 2 * n; k++) { const r = k % 2 ? o.radius * o.inner : o.radius; pts.push(ellipseAt(o.center, r, r, 0, (o.rotation + 180 * k / n) * D2R)); }
      return [{ points: pts, closed: true }];
    },
  },
  spiral: {
    doc: 'spiral from inner to radius over `turns`: kind archimedean (even spacing) or log (growing); direction 1 clockwise, -1 counter-clockwise',
    defaults: { center: [0, 0], turns: 5, radius: 200, inner: 0, kind: 'archimedean', rotation: 0, direction: 1 },
    make(o, tol) {
      if (o.kind !== 'archimedean' && o.kind !== 'log') throw new Error(`spiral: kind must be archimedean or log, got "${o.kind}"`);
      const T = o.turns * TAU, r0 = o.kind === 'log' ? Math.max(o.inner, o.radius * 0.005) : o.inner;
      const rad = o.kind === 'log' ? (u) => r0 * Math.pow(o.radius / r0, u) : (u) => r0 + (o.radius - r0) * u;
      const f = (u) => { const th = o.rotation * D2R + o.direction * T * u, r = rad(u); return [o.center[0] + r * Math.cos(th), o.center[1] + r * Math.sin(th)]; };
      return [{ points: sampleCurve(f, 0, 1, { tolerance: tol, initial: Math.ceil(Math.abs(o.turns) * 24 + 8) }) }];
    },
  },
  rose: {
    doc: 'rhodonea r = radius·cos(n/d·θ), closed (n, d integers: n odd → n petals, n even → 2n)',
    defaults: { center: [0, 0], radius: 150, n: 5, d: 1, rotation: 0 },
    make(o, tol) {
      if (!Number.isInteger(o.n) || !Number.isInteger(o.d) || o.n < 1 || o.d < 1) throw new Error(`rose: n and d must be positive integers, got ${o.n}, ${o.d}`);
      const g = gcd(o.n, o.d), n = o.n / g, d = o.d / g, k = n / d;
      const period = (n % 2 === 1 && d % 2 === 1 ? Math.PI : TAU) * d;
      const f = (u) => { const th = period * u, r = o.radius * Math.cos(k * th), a = th + o.rotation * D2R; return [o.center[0] + r * Math.cos(a), o.center[1] + r * Math.sin(a)]; };
      return [{ points: sampleCurve(f, 0, 1, { tolerance: tol, initial: 48 * (n + d) }), closed: true }];
    },
  },
  lissajous: {
    doc: 'x = radius[0]·sin(a·t + phase), y = radius[1]·sin(b·t); closed when a and b are integers',
    defaults: { center: [0, 0], radius: [150, 150], a: 3, b: 2, phase: 90 },
    make(o, tol) {
      const [ax, ay] = pair(o.radius);
      const f = (u) => { const t = TAU * u; return [o.center[0] + ax * Math.sin(o.a * t + o.phase * D2R), o.center[1] + ay * Math.sin(o.b * t)]; };
      return [{ points: sampleCurve(f, 0, 1, { tolerance: tol, initial: 32 * (Math.abs(o.a) + Math.abs(o.b)) }), closed: Number.isInteger(o.a) && Number.isInteger(o.b) }];
    },
  },
  harmonograph: {
    doc: 'damped pendulums: x(t) = Σ a·sin(2π f t + p°)·e^(−d t) over `x`, y likewise over `y`, t in 0..duration; radius scales the sum',
    defaults: { center: [0, 0], radius: 200, duration: 60,
      x: [{ f: 2, p: 0, a: 1, d: 0.02 }, { f: 3.005, p: 90, a: 0.6, d: 0.015 }],
      y: [{ f: 3, p: 40, a: 1, d: 0.018 }, { f: 2.003, p: 0, a: 0.6, d: 0.02 }] },
    make(o, tol) {
      const sum = (ps, t) => ps.reduce((s, q) => s + (q.a ?? 1) * Math.sin(TAU * (q.f ?? 1) * t + (q.p ?? 0) * D2R) * Math.exp(-(q.d ?? 0) * t), 0);
      const nx = o.x.reduce((s, q) => s + Math.abs(q.a ?? 1), 0) || 1, ny = o.y.reduce((s, q) => s + Math.abs(q.a ?? 1), 0) || 1;
      const [rx, ry] = pair(o.radius);
      const f = (t) => [o.center[0] + rx * sum(o.x, t) / nx, o.center[1] + ry * sum(o.y, t) / ny];
      const fmax = Math.max(...o.x.map((q) => Math.abs(q.f ?? 1)), ...o.y.map((q) => Math.abs(q.f ?? 1)));
      return [{ points: sampleCurve(f, 0, o.duration, { tolerance: tol, initial: Math.ceil(o.duration * fmax * 12) }) }];
    },
  },
  waves: {
    doc: 'rows of sine waves across rect: amplitude, wavelength (px), phase (degrees) shifted by `shift` per row, amplitude × (1 + grow·row)',
    defaults: { rect: [0, 0, 800, 600], rows: 12, amplitude: 10, wavelength: 120, phase: 0, shift: 20, grow: 0 },
    make(o, tol) {
      const [x0, y0, w, h] = o.rect, out = [];
      for (let r = 0; r < o.rows; r++) {
        const yc = y0 + h * (r + 0.5) / o.rows, A = o.amplitude * (1 + o.grow * r), ph = (o.phase + o.shift * r) * D2R;
        const f = (u) => { const x = x0 + w * u; return [x, yc + A * Math.sin(TAU * (x - x0) / o.wavelength + ph)]; };
        out.push({ points: sampleCurve(f, 0, 1, { tolerance: tol, initial: Math.ceil(16 * w / Math.max(o.wavelength, 1e-3)) + 1 }) });
      }
      return out;
    },
  },
  rings: {
    doc: 'concentric circles, count of them from inner (default radius/count) to radius, or radii: [r…] as measured (each may be [rx, ry])',
    defaults: { center: [0, 0], count: 8, radius: 200, inner: null, radii: null },
    make(o, tol) {
      let rs = o.radii;
      if (rs != null) {
        if (!Array.isArray(rs) || !rs.length || !rs.every((r) => (isNum(r) && r > 0) || (Array.isArray(r) && r.every((x) => isNum(x) && x > 0)))) throw new Error(`rings: radii must be a list of radii > 0 (px), got ${JSON.stringify(rs)?.slice(0, 80)}`);
      } else {
        const n = Math.max(1, Math.round(o.count)), r0 = o.inner ?? o.radius / n;
        rs = Array.from({ length: n }, (_, k) => (n === 1 ? o.radius : r0 + (o.radius - r0) * k / (n - 1)));
      }
      return rs.flatMap((r) => GENERATORS.circle.make({ ...GENERATORS.circle.defaults, center: o.center, radius: r }, tol));
    },
  },
  rays: {
    doc: 'a fan of straight lines from origin: angles [deg…] (each may be [deg, reach] or [deg, reach, start]) or count over span [a0, a1]; reach px (a number, [min, max] seeded per ray, or a longer list, one per ray), start px from the origin where each ray begins, jitter ± degrees (seeded)',
    defaults: { origin: [0, 0], count: 24, span: [0, 360], angles: null, reach: 200, start: 0, jitter: 0, seed: 1 },
    pivot: (o) => o.origin,
    make(o) {
      const rng = makeRng(o.seed);
      let rays;
      if (o.angles != null) {
        if (!Array.isArray(o.angles) || !o.angles.length) throw new Error(`rays: angles must be a list of degrees (or [deg, reach] pairs), got ${JSON.stringify(o.angles)?.slice(0, 80)}`);
        rays = o.angles.map((a) => (Array.isArray(a) ? a : [a]));
      } else {
        const n = Math.max(1, Math.round(o.count)), [a0, a1] = pair(o.span), full = Math.abs(a1 - a0) >= 360 - 1e-9;
        rays = Array.from({ length: n }, (_, k) => [a0 + (a1 - a0) * (full ? k / n : n === 1 ? 0.5 : k / (n - 1))]);
      }
      // a number for every ray, [min, max] drawn per ray (seeded), or a longer list read per ray
      const per = (v, k, what) => {
        if (isNum(v)) return v;
        if (Array.isArray(v) && v.length === 2 && v.every(isNum)) return v[0] + (v[1] - v[0]) * rng();
        if (Array.isArray(v) && v.length > 2 && v.every(isNum)) return v[k % v.length];
        throw new Error(`rays: ${what} must be px (a number), [min, max] or a list with one per ray, got ${JSON.stringify(v)?.slice(0, 80)}`);
      };
      return rays.map(([deg, r, s], k) => {
        if (!isNum(deg)) throw new Error(`rays: angle ${k} must be degrees, got ${JSON.stringify(deg)}`);
        const reach = r ?? per(o.reach, k, 'reach'), start = s ?? per(o.start, k, 'start');
        const a = (deg + (o.jitter ? o.jitter * (2 * rng() - 1) : 0)) * D2R, c = Math.cos(a), sn = Math.sin(a);
        return { points: [[o.origin[0] + c * start, o.origin[1] + sn * start], [o.origin[0] + c * reach, o.origin[1] + sn * reach]] };
      });
    },
  },
  dot: {
    doc: 'one filled dot at center: size px across (a disc) or [w, h] (an ellipse) tilted by angle degrees; exact coverage at any size',
    defaults: { center: [0, 0], size: 6, angle: 0 },
    make(o) {
      const [w, h] = pair(o.size);
      if (!(isNum(w) && w >= 0 && isNum(h) && h >= 0)) throw new Error(`dot: size must be px ≥ 0 or [w, h], got ${JSON.stringify(o.size)}`);
      return [{ points: [o.center.slice(), o.center.slice()], dot: { aspect: w > 0 ? h / w : 1, angle: o.angle }, style: { width: w }, layout: o.center.length >= 3 ? 'xyz' : 'xy' }];
    },
  },
  staff: {
    doc: 'printed staves. rect [x, y, w, h] is one system: x..x+w the staff length, y the top line of its first staff, y+h the bottom line of its last (one staff: h sets the spacing). lines per staff `spacing` px apart, `staves` per system spread over h, `rows` systems stacked `gap` px apart (bottom line to top line); bar lines through the system (barSpan system | staff | none) at bars [x…] (or [[x…] per row]) or every 1/measures of w, ends included; end: single | double | final. Engraving weights from the spacing: lines 0.13, bars 0.16 of a space (lineWidth, barWidth px); clef treble | bass | percussion (or one per staff) written at each staff\'s start',
    defaults: { rect: [0, 0, 400, 32], lines: 5, spacing: null, staves: 1, rows: 1, gap: null, measures: 4, bars: null, barSpan: 'system', end: 'single', lineWidth: null, barWidth: null, clef: null },
    make(o) { return staffPaths(staffLayout(o), o); },
  },
  notes: {
    doc: 'notation on a staff laid out with the staff keys (rect, lines, spacing, staves, rows, gap, measures | bars). music: one string per staff (or one for all), measures split by "|"; tokens w h q e s t (whole … 32nd), "." dotted, "r" a rest (qr, er, wr; a lone rest is centred; R = a whole-measure rest), "@n" the staff step (0 the bottom line, 1 the space above it …; "@2,6" a chord), "[ … ]" beams a group (eighths and shorter beam per beat by default), "?" or a missing measure = one drawn from pick (seeded), "-" an empty measure. Heads are tilted filled ellipses (open for h and w), stems, beams, flags, rests, dots and ledger lines in engraving weights; staff: true draws the staff too; clef (as staff) and the first measure starts after it',
    defaults: { rect: [0, 0, 400, 32], lines: 5, spacing: null, staves: 1, rows: 1, gap: null, measures: 4, bars: null, barSpan: 'system', end: 'single', lineWidth: null, barWidth: null, clef: null,
      music: 'q q e e q | h q qr | e e e e q q | w', pick: null, seed: 1, pitch: null, range: null, stem: 'auto', beat: 1, tilt: -20, head: 1, stemLength: 3.5, pad: 1.2, staff: false },
    make(o, tol) { return notePaths(o, tol); },
  },
  text: {
    doc: 'words written with a pen (lettering.js): single-stroke letters, digits, punctuation, accents and music signs ({treble} {bass} {percussion} {sharp} {flat} {natural}, or ♯ ♭ ♮ 𝄞 𝄢). style architect (upright capitals, an even technical pen) | hand (a looser, slanted print hand) | dynamics (p mf sfz: swung, with a broad nib); size = the cap height px, at = the first baseline [x, y] (align left | center | right), or box [x0, y0, x1, y1] = the ink box measured in the reference (the written ink lands on it; boxFit stretch | height | width: side to side only, standing on at\'s baseline at size); angle turns the block (degrees, clockwise); letterSpacing px, lineHeight × size, "\\n" breaks lines; slant (degrees), stretch (letter width ×), xHeight, gap, space override the style; jitter: a number × the style\'s per-letter variation (0: mechanical) or { size, baseline, rotate, slant, spacing, wobble, weight }, seeded; serif: true adds serifs where stems meet the guide lines; nib: contrast 0..1 or { angle, contrast } (a broad nib: thick or thin by direction); pressure: how much lighter strokes land and lift; case upper | lower. hand: a writer\'s hand captured from a picture ("file:hand.json"; tools/hand.py capture), its letters picked among their real instances (pick typical: the most typical one) and the rest written by its base style at its lines; movement: true or { overlap, sigma, stop, place, time, turn, spread, speed, dots, reach } writes every stroke as a pen in motion (pen.js: overlapping lognormal movements, seeded errors, thinner where fast; dots: marks per movement instead of a line), on by default with a hand; joins 0..1: how often two letters of a word join (a hand\'s own by default). Each stroke is an element turning about its letter\'s middle; formulas read letter, letters, line, lines',
    defaults: { text: 'Written', style: null, size: 12, at: null, box: null, boxFit: 'stretch', align: 'left', angle: 0, letterSpacing: 0, lineHeight: null,
      slant: null, stretch: null, xHeight: null, gap: null, space: null, jitter: null, seed: 1, serif: false, nib: null, pressure: null, case: null,
      hand: null, movement: null, joins: null, pick: null },
    make(o, tol, ctx) { return writeText(o, { tolerance: tol, pen: ctx?.pen ?? STROKE_DEFAULTS.width, where: 'text' }).paths; },
  },
  hatch: {
    doc: 'parallel lines `spacing` px apart at `angle`, clipped to rect or to polygon (one ring or a list of rings, even-odd); cross: true adds the perpendicular set',
    defaults: { rect: [0, 0, 400, 400], angle: 45, spacing: 8, offset: 0, polygon: null, cross: false },
    make(o) {
      const rings = o.polygon ? (Array.isArray(o.polygon[0]?.[0]) ? o.polygon : [o.polygon]) : [[[o.rect[0], o.rect[1]], [o.rect[0] + o.rect[2], o.rect[1]], [o.rect[0] + o.rect[2], o.rect[1] + o.rect[3]], [o.rect[0], o.rect[1] + o.rect[3]]]];
      if (!(o.spacing > 0)) throw new Error(`hatch: spacing must be positive, got ${o.spacing}`);
      const out = [];
      for (const angle of o.cross ? [o.angle, o.angle + 90] : [o.angle]) {
        const a = angle * D2R, dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
        let lo = Infinity, hi = -Infinity;
        for (const ring of rings) for (const [px, py] of ring) { const v = px * nx + py * ny; lo = Math.min(lo, v); hi = Math.max(hi, v); }
        const start = lo + ((((o.offset - lo) % o.spacing) + o.spacing) % o.spacing), eps = 1e-9 * o.spacing;
        for (let v = start; v < hi - eps; v += o.spacing) {
          if (v <= lo + eps) continue;   // a line along the outline itself draws nothing
          const ts = [];
          for (const ring of rings) for (let k = 0; k < ring.length; k++) {
            const p = ring[k], q = ring[(k + 1) % ring.length];
            const vp = p[0] * nx + p[1] * ny - v, vq = q[0] * nx + q[1] * ny - v;
            if ((vp < 0) !== (vq < 0)) { const t = vp / (vp - vq); ts.push((p[0] + (q[0] - p[0]) * t) * dx + (p[1] + (q[1] - p[1]) * t) * dy); }
          }
          ts.sort((x, y) => x - y);
          for (let k = 0; k + 1 < ts.length; k += 2) if (ts[k + 1] - ts[k] > 1e-6) out.push({ points: [[nx * v + dx * ts[k], ny * v + dy * ts[k]], [nx * v + dx * ts[k + 1], ny * v + dy * ts[k + 1]]] });
        }
      }
      return out;
    },
  },
  grid: {
    doc: 'straight rules across rect: rows → rows+1 horizontal lines (staves: rows 4), cols → cols+1 vertical (graph paper)',
    defaults: { rect: [0, 0, 400, 400], rows: 4, cols: 0 },
    make(o) {
      const [x, y, w, h] = o.rect, out = [];
      if (o.rows > 0) for (let r = 0; r <= o.rows; r++) out.push({ points: [[x, y + h * r / o.rows], [x + w, y + h * r / o.rows]] });
      if (o.cols > 0) for (let c = 0; c <= o.cols; c++) out.push({ points: [[x + w * c / o.cols, y], [x + w * c / o.cols, y + h]] });
      return out;
    },
  },
  flow: {
    doc: 'evenly spaced streamlines of a seeded noise field over rect (Jobard–Lefer): scale = the field\'s wavelength in px, spacing between lines, step of the pen',
    defaults: { rect: [0, 0, 800, 600], seed: 1, scale: 260, spacing: 14, step: 2, turbulence: 1, angle: 0, minLength: 30, maxLength: 3000, test: 0.5 },
    make(o) { return flowLines(o); },
  },
  handCircle: {
    doc: 'a circle drawn by hand: the pen overshoots its start, the radius wobbles and drifts, the ellipse leans; pressure lands and lifts',
    defaults: { center: [0, 0], radius: 100, overshoot: 0.12, wobble: 0.04, seed: 1, start: null, direction: -1 },
    make(o, tol) {
      const rng = makeRng(o.seed), noise = makeNoise(o.seed);
      const th0 = o.start != null ? o.start * D2R : rng(0, TAU), sweep = o.direction * TAU * (1 + o.overshoot);
      const ecc = o.wobble * rng(-1.5, 1.5), tilt = rng(0, Math.PI), drift = o.wobble * o.radius * rng(0.6, 1.4);
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const f = (u) => {
        const th = th0 + sweep * u;
        const r = o.radius * (1 + o.wobble * (0.65 * noise.noise2(u * 2.7, 1.3) + 0.35 * noise.noise2(u * 8.3, 7.1))) + drift * u;
        let x = r * Math.cos(th), y = r * Math.sin(th);
        const a = (x * ct + y * st) * (1 + ecc), b = (-x * st + y * ct) * (1 - ecc);   // squash along the tilt
        x = a * ct - b * st; y = a * st + b * ct;
        const p = (0.55 + 0.45 * smooth01(u * 10)) * (1 - 0.45 * smooth01((u - 0.82) / 0.18));
        return [o.center[0] + x, o.center[1] + y, p];
      };
      return [{ points: sampleCurve(f, 0, 1, { tolerance: tol, initial: 48 }), layout: 'xyp' }];
    },
  },
  scribble: {
    doc: 'a looping scribble filling a disc of `radius`: small pen loops carried along a slow noise path',
    defaults: { center: [0, 0], radius: 60, loops: 14, seed: 1, loop: 0.35 },
    make(o, tol) {
      const noise = makeNoise(o.seed);
      const f = (u) => {
        const t = TAU * o.loops * u, lr = o.radius * o.loop * (0.75 + 0.5 * (0.5 + 0.5 * noise.noise2(u * 6, 3.3)));
        const dx = noise.noise2(u * 2.2, 0.7) * o.radius * 0.7, dy = noise.noise2(u * 2.2, 9.1) * o.radius * 0.7;
        return [o.center[0] + dx + lr * Math.cos(t), o.center[1] + dy + lr * Math.sin(t), 0.7 + 0.3 * noise.noise2(u * 9, 5.5)];
      };
      return [{ points: sampleCurve(f, 0, 1, { tolerance: tol, initial: Math.ceil(o.loops * 16) }), layout: 'xyp' }];
    },
  },
  sphere: {
    doc: '3D (world space): a wire globe, `meridians` lines from pole to pole (stopping at latitude ±polar degrees) and `parallels` latitude rings',
    defaults: { center: [0, 0, 0], radius: 1, meridians: 12, parallels: 7, segments: 96, polar: 90 },
    make(o) {
      const [cx, cy, cz] = o.center, R = o.radius, n = Math.max(8, Math.round(o.segments)), out = [], top = clamp(o.polar, 0, 90) * D2R;
      for (let m = 0; m < o.meridians; m++) {
        const lon = TAU * m / o.meridians, pts = [], steps = Math.max(2, Math.round(n * top / TAU * 2));
        for (let k = 0; k <= steps; k++) { const lat = -top + 2 * top * k / steps; pts.push([cx + R * Math.cos(lat) * Math.cos(lon), cy + R * Math.sin(lat), cz + R * Math.cos(lat) * Math.sin(lon)]); }
        out.push({ points: pts, layout: 'xyz' });
      }
      for (let p = 1; p <= o.parallels; p++) {
        const lat = -Math.PI / 2 + Math.PI * p / (o.parallels + 1), pts = [];
        for (let k = 0; k < n; k++) { const lon = TAU * k / n; pts.push([cx + R * Math.cos(lat) * Math.cos(lon), cy + R * Math.sin(lat), cz + R * Math.cos(lat) * Math.sin(lon)]); }
        out.push({ points: pts, layout: 'xyz', closed: true });
      }
      return out;
    },
  },
  knot: {
    doc: '3D (world space): the (p, q) torus knot as a closed wire (2, 3 is the trefoil)',
    defaults: { center: [0, 0, 0], p: 2, q: 3, radius: 1, samples: 0 },
    make(o) {
      const n = o.samples || 96 * (o.p + o.q), pts = [];
      for (let k = 0; k < n; k++) {
        const t = TAU * k / n, r = o.radius * (2 + Math.cos(o.q * t)) / 3;
        pts.push([o.center[0] + r * Math.cos(o.p * t), o.center[1] + r * Math.sin(o.p * t), o.center[2] + o.radius * Math.sin(o.q * t) / 3]);
      }
      return [{ points: pts, layout: 'xyz', closed: true }];
    },
  },
};
GENERATORS.ellipse = { ...GENERATORS.circle, doc: 'alias of circle (radius: [rx, ry])', defaults: { ...GENERATORS.circle.defaults, radius: [140, 90] } };
GENERATORS.arc = { ...GENERATORS.circle, doc: 'alias of circle (start, end in degrees)', defaults: { ...GENERATORS.circle.defaults, start: 0, end: 90 } };

// Jobard & Lefer (1997), "Creating evenly-spaced streamlines of arbitrary density": grow a streamline both ways
// until it leaves the rect, comes within test·spacing of another line (or loops onto itself), then seed new lines
// one spacing to either side of every accepted one. A seeded simplex field gives the direction.
function flowLines(o) {
  const noise = makeNoise(o.seed), [x0, y0, w, h] = o.rect, dsep = o.spacing, dtest = dsep * o.test, step = o.step;
  if (!(dsep > 0 && step > 0)) throw new Error('flow: spacing and step must be positive');
  const dir = (x, y) => { const th = o.angle * D2R + Math.PI * o.turbulence * noise.noise2(x / o.scale, y / o.scale); return [Math.cos(th), Math.sin(th)]; };
  const cell = dsep, gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1, grid = new Map();
  const key = (x, y) => clamp(Math.floor((x - x0) / cell), 0, gw - 1) + gw * clamp(Math.floor((y - y0) / cell), 0, gh - 1);
  const add = (x, y, id, idx) => { const k = key(x, y); let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(x, y, id, idx); };
  const crowded = (x, y, d, id = -1, idx = 0, gap = 0) => {
    const cx = Math.floor((x - x0) / cell), cy = Math.floor((y - y0) / cell), r = Math.ceil(d / cell);
    for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) {
      if (i < 0 || j < 0 || i >= gw || j >= gh) continue;
      const c = grid.get(i + gw * j); if (!c) continue;
      for (let k = 0; k < c.length; k += 4) {
        if (c[k + 2] === id && Math.abs(c[k + 3] - idx) <= gap) continue;   // the line's own recent points
        if ((c[k] - x) ** 2 + (c[k + 1] - y) ** 2 < d * d) return true;
      }
    }
    return false;
  };
  const inside = (x, y) => x >= x0 && y >= y0 && x <= x0 + w && y <= y0 + h;
  const gap = Math.ceil((2 * dtest) / step) + 2;
  const lines = [];
  let nextId = 0;
  const grow = (sx, sy) => {
    const id = nextId++, pts = [[sx, sy]], idxs = [0];
    add(sx, sy, id, 0);
    for (const sign of [1, -1]) {
      let x = sx, y = sy, len = 0, idx = 0;
      while (len < o.maxLength / 2) {
        const a = dir(x, y), mx = x + sign * a[0] * step / 2, my = y + sign * a[1] * step / 2, b = dir(mx, my);
        const nx = x + sign * b[0] * step, ny = y + sign * b[1] * step;
        idx += sign;
        if (!inside(nx, ny) || crowded(nx, ny, dtest, id, idx, gap)) break;
        add(nx, ny, id, idx);
        if (sign > 0) { pts.push([nx, ny]); idxs.push(idx); } else { pts.unshift([nx, ny]); idxs.unshift(idx); }
        x = nx; y = ny; len += step;
      }
    }
    if ((pts.length - 1) * step < o.minLength) {   // too short: take it back out of the grid
      for (let k = 0; k < pts.length; k++) { const c = grid.get(key(pts[k][0], pts[k][1])); for (let q = c.length - 4; q >= 0; q -= 4) if (c[q + 2] === id) c.splice(q, 4); }
      return null;
    }
    lines.push(pts);
    return pts;
  };
  const queue = [];
  const first = grow(x0 + w / 2, y0 + h / 2);
  if (first) queue.push(first);
  const rng = makeRng(o.seed + 17);
  for (let tries = 0; !queue.length && tries < 64; tries++) { const l = grow(x0 + rng() * w, y0 + rng() * h); if (l) queue.push(l); }
  while (queue.length) {
    const line = queue.shift();
    for (let k = 0; k < line.length; k += Math.max(1, Math.round(dsep / (2 * step)))) {
      const [px, py] = line[k], a = dir(px, py);
      for (const s of [1, -1]) {
        const sx = px - a[1] * dsep * s, sy = py + a[0] * dsep * s;
        if (!inside(sx, sy) || crowded(sx, sy, dsep * 0.99)) continue;
        const l = grow(sx, sy);
        if (l) queue.push(l);
      }
    }
  }
  return lines.map((pts) => ({ points: pts }));
}

// ---- scores: staves, bar lines and notation (pure, in the drawing's pixels) ---------------------------------
// The staff layout `staff` and `notes` share. rect [x, y, w, h] is one system: x..x+w the staff length, y the top line of
// its first staff, y + h the bottom line of its last (a single staff's h gives the spacing). Systems repeat `rows` times,
// `gap` px apart (bottom line to top line). Steps count up from the bottom line: 0 the line, 1 the space above, 2 the
// next line … (8 the top line of five; −2 the first ledger line below).
export function staffLayout(o) {
  const where = o.shape ?? 'staff', r = o.rect;
  if (!Array.isArray(r) || r.length < 3 || !r.slice(0, 3).every(isNum) || !(r[2] > 0)) throw new Error(`${where}: rect must be [x, y, width, height] px (one system: x, the top line of its first staff, the staff length, down to the bottom line of its last staff), got ${JSON.stringify(r)}`);
  const [x, y, w] = r, h = isNum(r[3]) ? r[3] : 0;
  const lines = Math.max(1, Math.round(o.lines ?? 5)), staves = Math.max(1, Math.round(o.staves ?? 1)), rows = Math.max(1, Math.round(o.rows ?? 1));
  const sp = o.spacing ?? (staves === 1 && lines > 1 && h > 0 ? h / (lines - 1) : 8);
  if (!(isNum(sp) && sp > 0)) throw new Error(`${where}: spacing must be px > 0 between the lines, got ${JSON.stringify(o.spacing)}`);
  const staffH = (lines - 1) * sp, sysH = staves > 1 ? Math.max(h, staffH) : staffH;
  const pitch = staves > 1 ? (sysH - staffH) / (staves - 1) : 0;
  if (staves > 1 && pitch < staffH) throw new Error(`${where}: ${staves} staves of ${lines} lines ${+sp.toFixed(3)} px apart overlap in a system ${h} px high (rect's height runs from the first staff's top line to the last staff's bottom line: at least ${+((2 * staves - 1) * staffH).toFixed(2)} px here)`);
  const gap = o.gap ?? 4 * sp;
  if (!isNum(gap)) throw new Error(`${where}: gap must be px between systems, got ${JSON.stringify(o.gap)}`);
  const systems = [];
  for (let k = 0; k < rows; k++) {
    const top = y + k * (sysH + gap), bars = rowBars(o, k, x, w, where);
    systems.push({ top, bottom: top + sysH, staffTops: Array.from({ length: staves }, (_, s) => top + s * pitch), bars, measures: measureSpans(bars, x, w, sp) });
  }
  return { x, w, lines, staves, rows, sp, staffH, sysH, pitch, gap, systems };
}
// a row's bar lines: bars [x…] (or one list per row) as given, else measures + 1 lines evenly across, both ends included
function rowBars(o, k, x, w, where) {
  if (o.bars != null) {
    const b = Array.isArray(o.bars) && Array.isArray(o.bars[0]) ? o.bars[k % o.bars.length] : o.bars;
    if (!Array.isArray(b) || !b.every(isNum)) throw new Error(`${where}: bars must be x positions in px ([x…], or one list per row), got ${JSON.stringify(o.bars)?.slice(0, 80)}`);
    return b.slice().sort((a, c) => a - c);
  }
  const m = Array.isArray(o.measures) ? o.measures[k % o.measures.length] : o.measures ?? 4;
  if (!(isNum(m) && m >= 0)) throw new Error(`${where}: measures must be a count ≥ 0 (or one per row), got ${JSON.stringify(o.measures)}`);
  const n = Math.round(m);
  return n > 0 ? Array.from({ length: n + 1 }, (_, i) => x + w * i / n) : [];
}
// the measures between bar lines (the staff's ends count as bars); a sliver under a space wide (a double bar) is none
function measureSpans(bars, x, w, sp) {
  const xs = [x, ...bars.filter((b) => b > x + 1e-6 && b < x + w - 1e-6), x + w].sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < xs.length; i++) if (xs[i + 1] - xs[i] > sp) out.push([xs[i], xs[i + 1]]);
  return out;
}
// staff lines and bar lines in engraving weights (lines 0.13, bars 0.16 of a space; a final bar's thick line half a space)
function staffPaths(L, o) {
  const out = [], sp = L.sp, lw = o.lineWidth ?? 0.13 * sp, bw = o.barWidth ?? 0.16 * sp;
  const span = o.barSpan ?? 'system', end = o.end ?? 'single';
  if (!['system', 'staff', 'none'].includes(span)) throw new Error(`${o.shape ?? 'staff'}: barSpan must be system, staff or none, got "${span}"`);
  if (!['single', 'double', 'final'].includes(end)) throw new Error(`${o.shape ?? 'staff'}: end must be single, double or final, got "${end}"`);
  const reach = L.lines > 1 ? 0 : 2 * sp;   // a one-line staff's bar lines reach two spaces above and below it
  const rule = (x0, y0, x1, y1, width) => out.push({ points: [[x0, y0], [x1, y1]], style: { width, cap: 'butt' } });
  for (const s of L.systems) {
    for (const t of s.staffTops) for (let l = 0; l < L.lines; l++) rule(L.x, t + l * sp, L.x + L.w, t + l * sp, lw);
    const spans = span === 'none' ? [] : span === 'staff' ? s.staffTops.map((t) => [t - reach, t + L.staffH + reach]) : [[s.top - reach, s.bottom + reach]];
    const bars = s.bars.map((x) => [x, bw]);
    if (end !== 'single' && bars.length) {
      const [last] = bars.pop();
      if (end === 'final') bars.push([last - 0.9 * sp - bw / 2, bw], [last - 0.25 * sp, 0.5 * sp]);
      else bars.push([last - 0.5 * sp, bw], [last - bw / 2, bw]);
    }
    for (const [y0, y1] of spans) for (const [x, width] of bars) rule(x, y0, x, y1, width);
  }
  clefPaths(L, o, out);
  return out;
}
// clef: 'treble' | 'bass' | 'percussion' (or one per staff, null for none) written at the start of every staff, its
// own stroke weight (a broad nib, 0.36 of a space at its thickest); clefRoom: how far the first measure's notes move in
const clefOf = (o, k) => (Array.isArray(o.clef) ? o.clef[k % o.clef.length] : o.clef) ?? null;
const clefRoom = (name, sp) => (name ? ({ treble: 3.2, bass: 3.6, percussion: 1.9 }[name] ?? 3) * sp : 0);
function clefPaths(L, o, out) {
  if (o.clef == null) return;
  let k = 0;
  for (const s of L.systems) for (const top of s.staffTops) {
    const name = clefOf(o, k++);
    if (name == null) continue;
    if (!['treble', 'bass', 'percussion'].includes(name)) throw new Error(`${o.shape ?? 'staff'}: clef must be treble, bass or percussion (or a list, one per staff), got "${name}"`);
    const mid = L.lines > 1 ? top + L.staffH / 2 - 2 * L.sp : top - 2 * L.sp;   // a five-line staff's top line; a short staff is centred
    for (const p of signPaths(name, { x: L.x + 0.45 * L.sp, top: mid, sp: L.sp, seed: k })) out.push({ points: p.points, layout: 'xyp', style: { width: 0.36 * L.sp, cap: p.style?.cap ?? 'round' } });
  }
}

const NOTE_DURS = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };
const NOTE_FLAGS = { w: 0, h: 0, q: 0, e: 1, s: 2, t: 3 };
// one measure of rhythm → events [{ kind, dur (quarters), dots, rest, steps, flags, group }]:
//   "q q e e h", "q. e qr q", "[e e e e] h", "e@6 e@5 q@2,4,6", "R" (a whole-measure rest)
export function parseMeasure(src, where = 'notes') {
  const out = [];
  let group = null, groups = 0;
  for (const tk of String(src).replace(/\[/g, ' [ ').replace(/\]/g, ' ] ').trim().split(/\s+/).filter(Boolean)) {
    if (tk === '[') { if (group != null) throw new Error(`${where}: "[" inside a beam group in "${src}"`); group = ++groups; continue; }
    if (tk === ']') { if (group == null) throw new Error(`${where}: "]" without "[" in "${src}"`); group = null; continue; }
    if (tk === 'R') { out.push({ kind: 'w', dur: 4, dots: 0, rest: true, steps: null, flags: 0, group: null }); continue; }
    const m = /^([whqest])(\.{0,2})(r?)(?:@(-?\d+(?:,-?\d+)*))?$/.exec(tk);
    if (!m) throw new Error(`${where}: cannot read "${tk}" in "${src}" (a duration w h q e s t, then "." to dot it, "r" for a rest, "@n" for the staff step: q, q., er, e@6, h@2,4,6; "[ … ]" beams a group; R is a measure's rest)`);
    const [, d, dots, r, at] = m;
    out.push({ kind: d, dur: NOTE_DURS[d] * (dots.length === 2 ? 1.75 : dots.length === 1 ? 1.5 : 1), dots: dots.length, rest: !!r, steps: at ? at.split(',').map(Number) : null, flags: NOTE_FLAGS[d], group: r ? null : group });
  }
  if (group != null) throw new Error(`${where}: a beam group "[" is never closed in "${src}"`);
  return out;
}

// Notation engraved as strokes and dots, in the proportions of a printed part (in staff spaces: a head 1.25 × 0.95 tilted
// −20°, stems 0.12 wide and 3.5 long, beams 0.5 thick 0.75 apart, ledger lines 0.16, flags curving off the stem tip).
function notePaths(o, tol) {
  const L = staffLayout(o), sp = L.sp, out = o.staff ? staffPaths(L, o) : [];
  if (!o.staff) clefPaths(L, o, out);
  const rng = makeRng(o.seed ?? 1), head = o.head ?? 1, tiltDeg = o.tilt ?? -20, tilt = tiltDeg * D2R, ftol = Math.min(tol, 0.05 * sp);
  const hw = 1.25 * sp * head, hh = 0.95 * sp * head;                                    // a filled head's diameters
  const hx = Math.hypot((hw / 2) * Math.cos(tilt), (hh / 2) * Math.sin(tilt));            // its half-extent across
  const stemW = 0.12 * sp, beamW = 0.5 * sp, beamGap = 0.75 * sp, ledgerW = 0.16 * sp, stemLen = (o.stemLength ?? 3.5) * sp;
  const middle = L.lines - 1, pitch0 = o.pitch ?? middle;                                 // the middle line's step (4 of five lines)
  if (o.range != null && !(Array.isArray(o.range) && o.range.length === 2 && o.range.every(Number.isInteger))) throw new Error(`notes: range must be [lowest, highest] staff steps (integers), got ${JSON.stringify(o.range)}`);
  if (!['auto', 'up', 'down'].includes(o.stem ?? 'auto')) throw new Error(`notes: stem must be auto, up or down, got "${o.stem}"`);
  const music = o.music == null ? [] : Array.isArray(o.music) ? o.music : [o.music], every = !Array.isArray(o.music);
  const pick = o.pick == null ? null : list(o.pick);
  const push = (points, width, cap = 'butt') => out.push({ points, style: { width, cap } });
  const dotAt = (x, y, d) => out.push({ points: [[x, y], [x, y]], dot: { aspect: 1, angle: 0 }, style: { width: d } });
  const dirOf = (steps) => (o.stem === 'up' || L.lines === 1 ? -1 : o.stem === 'down' ? 1 : steps.reduce((a, b) => a + b, 0) / steps.length >= middle ? 1 : -1);   // −1 up, +1 down
  let staffNo = 0;
  for (const sys of L.systems) for (const top of sys.staffTops) {
    const src = every ? music[0] : music[staffNo];
    const measures = src == null ? [] : String(src).split('|').map((m) => m.trim());
    const bottom = top + L.staffH, yOf = (st) => bottom - st * sp / 2;
    let walk = o.range ? rng.int(o.range[0], o.range[1]) : null;
    sys.measures.forEach(([xa, xb], mi) => {
      let m = measures[mi];
      if ((m == null || m === '?') && pick) m = pick[Math.floor(rng() * pick.length)];
      if (m == null || m === '' || m === '-' || m === '?') return;
      const evts = parseMeasure(m, `notes: staff ${staffNo + 1}, measure ${mi + 1}`);
      if (!evts.length) return;
      // across: a slot per event ∝ duration^0.6 (twice as long, about 1.5 times the room), the head at its start; a lone rest centred
      // (the first measure starts after the staff's clef)
      const xs = xa + (mi === 0 ? clefRoom(clefOf(o, staffNo), sp) : 0);
      const pad = (o.pad ?? 1.2) * sp, x0 = xs + pad, x1 = xb - pad, wts = evts.map((e) => Math.pow(e.dur, 0.6)), tot = wts.reduce((a, b) => a + b, 0);
      const lone = evts.length === 1 && evts[0].rest;
      let acc = 0;
      const ev = evts.map((e, k) => {
        const x = lone ? (xs + xb) / 2 : x0 + Math.max(0, x1 - x0) * acc / tot + hx;
        acc += wts[k];
        let st = null;
        if (!e.rest) {
          if (e.steps) st = e.steps;
          else if (walk != null) { walk = clamp(walk + rng.int(-2, 2), o.range[0], o.range[1]); st = [walk]; }
          else st = [pitch0];
        }
        return { ...e, x, st };
      });
      // beams: a "[ … ]" group, else eighths and shorter that share a beat
      const groups = [];
      let cur = null, key = null, t = 0;
      for (const e of ev) {
        const beamable = !e.rest && e.flags > 0, k = e.group != null ? `g${e.group}` : `b${Math.floor((t + 1e-6) / (o.beat ?? 1))}`;
        if (beamable && cur && k === key) cur.push(e);
        else { cur = beamable ? [e] : null; key = beamable ? k : null; if (cur) groups.push(cur); }
        t += e.dur;
      }
      const beamed = new Set(groups.filter((g) => g.length > 1).flat());
      for (const e of ev) {
        if (e.rest) { restAt(e); continue; }
        for (const st of e.st) {
          const y = yOf(st);
          if (L.lines >= 3) {
            for (let ls = -2; ls >= st; ls -= 2) push([[e.x - hx - 0.4 * sp, yOf(ls)], [e.x + hx + 0.4 * sp, yOf(ls)]], ledgerW);
            for (let ls = 2 * L.lines; ls <= st; ls += 2) push([[e.x - hx - 0.4 * sp, yOf(ls)], [e.x + hx + 0.4 * sp, yOf(ls)]], ledgerW);
          }
          if (e.kind === 'h' || e.kind === 'w') {
            const whole = e.kind === 'w', sw = (whole ? 0.24 : 0.2) * sp * head;
            for (const p of GENERATORS.circle.make({ ...GENERATORS.circle.defaults, center: [e.x, y], radius: [(whole ? 0.82 : 0.62) * sp * head - sw / 2, (whole ? 0.5 : 0.475) * sp * head - sw / 2], rotation: whole ? -10 : tiltDeg }, ftol)) out.push({ ...p, style: { width: sw } });
          } else out.push({ points: [[e.x, y], [e.x, y]], dot: { aspect: hh / hw, angle: tiltDeg }, style: { width: hw } });
          for (let d = 0; d < e.dots; d++) dotAt(e.x + hx + 0.55 * sp + d * 0.6 * sp, y - (st % 2 === 0 ? sp / 2 : 0), 0.42 * sp);
        }
        if (e.kind !== 'w' && !beamed.has(e)) {
          const dir = dirOf(e.st), { sx, tip } = stem(e, dir, null);
          for (let k = 0; k < e.flags; k++) {
            const y0 = tip - dir * k * 0.75 * sp, p0 = [sx, y0], pts = [p0];
            cubicPoints(p0, [sx + 0.1 * sp, y0 - dir * sp], [sx + 1.25 * sp, y0 - dir * 1.35 * sp], [sx + 0.9 * sp, y0 - dir * 3 * sp], ftol, pts);
            push(pts, 0.22 * sp, 'round');
          }
        }
      }
      for (const g of groups) if (g.length > 1) beam(g);

      // a stem from the far head through the near one to the tip (at least to the middle line); tipAt(x) gives a beam's line
      function stem(e, dir, tipAt) {
        const ys = e.st.map(yOf), far = dir < 0 ? Math.max(...ys) : Math.min(...ys), near = dir < 0 ? Math.min(...ys) : Math.max(...ys);
        const sx = e.x + (dir < 0 ? hx - stemW / 2 : -hx + stemW / 2);
        let tip = tipAt ? tipAt(sx) : near + dir * stemLen;
        if (!tipAt && L.lines >= 3) tip = dir < 0 ? Math.min(tip, yOf(middle)) : Math.max(tip, yOf(middle));
        push([[sx, far + dir * 0.2 * sp], [sx, tip]], stemW);
        return { sx, tip };
      }
      // a beamed group: the beam through the first and last natural tips, its rise held to a space, moved out until every
      // stem is 2.5 spaces long; a second (third) beam over runs of sixteenths (32nds), a stub for a lone one
      function beam(g) {
        const dir = dirOf(g.flatMap((e) => e.st));
        const sxs = g.map((e) => e.x + (dir < 0 ? hx - stemW / 2 : -hx + stemW / 2));
        const nears = g.map((e) => { const ys = e.st.map(yOf); return dir < 0 ? Math.min(...ys) : Math.max(...ys); });
        const n = g.length - 1, a = nears[0] + dir * stemLen, b = nears[n] + dir * stemLen, mid = (a + b) / 2, rise = clamp(b - a, -sp, sp);
        let y0 = mid - rise / 2, y1 = mid + rise / 2;
        const span = Math.max(sxs[n] - sxs[0], 1e-6), yb = (x) => y0 + (y1 - y0) * (x - sxs[0]) / span;
        const short = Math.min(...g.map((_, k) => dir * (yb(sxs[k]) - nears[k])));
        if (short < 2.5 * sp) { y0 += dir * (2.5 * sp - short); y1 += dir * (2.5 * sp - short); }
        g.forEach((e) => stem(e, dir, yb));
        for (let lev = 1; lev <= 3; lev++) {
          for (let k = 0; k <= n;) {
            if (g[k].flags < lev) { k++; continue; }
            let e = k;
            while (e < n && g[e + 1].flags >= lev) e++;
            let xa = sxs[k] - stemW / 2, xb = sxs[e] + stemW / 2;
            if (e === k && lev > 1) { if (k === 0) xb = xa + 1.1 * sp; else { xb = sxs[k] + stemW / 2; xa = xb - 1.1 * sp; } }
            const off = -dir * (beamW / 2 + (lev - 1) * beamGap);
            push([[xa, yb(xa) + off], [xb, yb(xb) + off]], beamW);
            k = e + 1;
          }
        }
      }
      // rests round the middle line (or the step a rest names): whole hangs from the line above, half sits on the middle
      // line, a quarter's zigzag, a hook per flag on a slanting stem
      function restAt(e) {
        const ym = yOf(e.steps ? e.steps[0] : middle), x = e.x, z = (dx, dy) => [x + dx * sp, ym + dy * sp];
        if (e.kind === 'w' || e.kind === 'h') {
          const yc = e.kind === 'w' ? ym - (L.lines >= 3 ? sp : 0) + 0.25 * sp : ym - 0.25 * sp;
          push([[x - 0.6 * sp, yc], [x + 0.6 * sp, yc]], 0.5 * sp);
        } else if (e.kind === 'q') {
          push([z(-0.3, -1.45), z(0.3, -0.75)], 0.18 * sp, 'round');
          push([z(0.3, -0.75), z(-0.2, -0.05)], 0.42 * sp, 'round');
          push([z(-0.2, -0.05), z(0.3, 0.6), z(-0.25, 0.45), z(0.05, 1.15)], 0.2 * sp, 'round');
        } else {
          const n = e.flags, T = [0.4 + 0.15 * (n - 1), -0.75 - 0.5 * (n - 1)], B = [-0.1 - 0.15 * (n - 1), 1 + 0.45 * (n - 1)];
          push([z(...T), z(...B)], 0.16 * sp, 'round');
          for (let k = 0; k < n; k++) {
            const u = (k * 0.95) / Math.hypot(B[0] - T[0], B[1] - T[1]), ax = T[0] + (B[0] - T[0]) * u, ay = T[1] + (B[1] - T[1]) * u;
            push([z(ax - 0.45, ay + 0.12), z(ax, ay)], 0.16 * sp, 'round');
            dotAt(...z(ax - 0.55, ay + 0.02), 0.5 * sp);
          }
        }
        for (let d = 0; d < e.dots; d++) dotAt(x + (0.9 + 0.6 * d) * sp, ym - sp / 2, 0.42 * sp);
      }
    });
    staffNo++;
  }
  return out;
}

// generate(spec) → [{ points, closed, layout, style, pathStyle, pivot, vars?, dot? }]: spec = { shape, …numbers, width?,
// color?, opacity?, cap? }. A generator may give each path its own style (staff and notes do: engraving weights and caps);
// the item's own width / colour / opacity / cap win over it. pivot: where an element turns and scales (the item's centre
// or origin); vars: names its formulas read (text: letter, letters, line, lines). pen: the width the item is drawn with
// (text fits its ink box with it).
export function generate(spec, { tolerance = 0.25, pen = null } = {}) {
  const g = GENERATORS[spec?.shape];
  if (!g) throw new Error(`strokes.generate: unknown shape "${spec?.shape}" (known: ${Object.keys(GENERATORS).join(', ')})`);
  const o = { ...g.defaults, ...spec };
  const item = { width: spec.width, color: spec.color, opacity: spec.opacity, cap: spec.cap, closed: spec.closed, arrow: spec.arrow, arrowSize: spec.arrowSize, arrowAngle: spec.arrowAngle, arrowFill: spec.arrowFill };
  const pivot = g.pivot ? g.pivot(o) : Array.isArray(o.center) ? o.center : null;
  return g.make(o, spec.tolerance ?? tolerance, { pen: pen ?? (isNum(spec.width) ? spec.width : STROKE_DEFAULTS.width) }).map((p) => {
    const own = p.style ?? null, style = { ...item };
    if (own) for (const [k, v] of Object.entries(own)) if (style[k] == null) style[k] = v;
    return { ...p, style, pathStyle: own, pivot: p.pivot ?? pivot };
  });
}
// the vocabulary, for bots and tools: [{ shape, doc, defaults }]
export function listGenerators() { return Object.entries(GENERATORS).map(([shape, g]) => ({ shape, doc: g.doc, defaults: g.defaults })); }
// the registry: a plugin adds a generator by shape name (plugins.js): { doc, defaults, make(o, tol) → [{ points, closed?, layout? }] }
export function registerGenerator(shape, def, { replaces = false } = {}) {
  if (!def || typeof def.doc !== 'string' || typeof def.make !== 'function' || !def.defaults || typeof def.defaults !== 'object') throw new Error(`registerGenerator("${shape}"): needs { doc, defaults, make(o, tol) }`);
  if (GENERATORS[shape] && !replaces) throw new Error(`registerGenerator: "${shape}" exists (a plugin that means to replace it names it in plugin.json "replaces")`);
  GENERATORS[shape] = def; return def;
}

// ---- paths in, one packed drawing out -------------------------------------------------------------------
const STRIDE = 9;   // x, y, z, pressure, r, g, b, a, s (arc length)
const LAYOUTS = ['xy', 'xyp', 'xyz', 'xyzp'];
// one input path → { a: number[] (STRIDE per point, s filled later), closed, width, color, opacity }
function pathFrom(points, { closed = false, layout = 'auto', world = false, colors = null }, style = {}, where = 'path') {
  if (!Array.isArray(points)) throw new Error(`strokes: ${where} needs an array of points, got ${JSON.stringify(points)?.slice(0, 80)}`);
  if (layout !== 'auto' && !LAYOUTS.includes(layout)) throw new Error(`strokes: layout must be one of ${LAYOUTS.join(', ')}`);
  const a = [];
  for (let i = 0; i < points.length; i++) {
    const q = points[i];
    if (!q || q.length < 2) throw new Error(`strokes: ${where}, point ${i} needs at least [x, y], got ${JSON.stringify(q)}`);
    const L = layout === 'auto' ? (world ? (q.length >= 4 ? 'xyzp' : q.length === 3 ? 'xyz' : 'xy') : q.length >= 3 ? 'xyp' : 'xy') : layout;
    const x = +q[0], y = +q[1], z = L === 'xyz' || L === 'xyzp' ? +q[2] : 0, p = L === 'xyp' ? +(q[2] ?? 1) : L === 'xyzp' ? +(q[3] ?? 1) : 1;
    if (!isNum(x) || !isNum(y) || !isNum(z) || !isNum(p)) throw new Error(`strokes: ${where}, point ${i} has a non-number: ${JSON.stringify(q)}`);
    const c = colors?.[i] != null ? rgba(colors[i]) : [1, 1, 1, 1];
    a.push(x, y, z, p, c[0], c[1], c[2], c[3], 0);
  }
  return { a, closed: !!closed, width: style.width, color: style.color, opacity: style.opacity, cap: style.cap };
}
// one dot: its centre, then (aspect h / w, tilt in radians) where a path's second point would be; its size is the pen's
// width (so a live width grows it); pressure 1
function dotPath(q, aspect, angle, style, world, where) {
  if (!Array.isArray(q) || q.length < 2) throw new Error(`strokes: ${where} needs [x, y]${world ? ' or [x, y, z]' : ''}, got ${JSON.stringify(q)}`);
  const x = +q[0], y = +q[1], z = world ? +(q[2] ?? 0) : 0;
  if (!isNum(x) || !isNum(y) || !isNum(z)) throw new Error(`strokes: ${where} has a non-number: ${JSON.stringify(q)}`);
  if (!(isNum(aspect) && aspect >= 0) || !isNum(angle)) throw new Error(`strokes: ${where}: a dot's size must be px ≥ 0 or [w, h] and its angle degrees, got ${aspect}, ${angle}`);
  return { a: [x, y, z, 1, 1, 1, 1, 1, 0, aspect, angle * D2R, 0, 1, 1, 1, 1, 1, 0], closed: false, dot: true, width: style.width, color: style.color, opacity: style.opacity };
}
// a dots item's look: size px (a disc) or [w, h] (an ellipse, tilted by angle degrees); no size: the pen's width
function dotLook(it, where) {
  let w = it?.width, aspect = 1;
  if (it?.size != null) {
    const [a, b] = pair(it.size);
    if (!(isNum(a) && a >= 0 && isNum(b) && b >= 0)) throw new Error(`strokes: ${where}.size must be px ≥ 0 (a disc) or [w, h] (an ellipse), got ${JSON.stringify(it.size)}`);
    w = a; aspect = a > 0 ? b / a : 1;
  }
  return { style: { width: w, color: it?.color, opacity: it?.opacity }, aspect, angle: it?.angle ?? 0 };
}
// the centre of a path's bounding box (a dot: its centre), the default pivot of an element
function centreOf(p) {
  const a = p.a;
  if (p.dot) return [a[0], a[1], a[2]];
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < a.length; i += STRIDE) {
    x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); z0 = Math.min(z0, a[i + 2]); z1 = Math.max(z1, a[i + 2]);
  }
  return x0 === Infinity ? [0, 0, 0] : [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
}

// "smooth": draw through or around the points with curves.js. The pen's other values (pressure, colour) follow the
// new line by arc-length share of the old one.
function smoothed(path, { mode, tension = 0, bias = 0, tolerance, perPoint = null }) {
  const n = path.a.length / STRIDE;
  if (n < 2 || mode === 'linear' || mode === 'none' || !mode) return path;
  const dims = path.a.some((_, k) => k % STRIDE === 2 && path.a[k] !== 0) ? 3 : 2;
  const geo = [];
  for (let i = 0; i < n; i++) {
    const p = path.a.slice(i * STRIDE, i * STRIDE + dims);
    geo.push(perPoint?.[i] ? { p, tension: perPoint[i].tension ?? tension, bias: perPoint[i].bias ?? bias } : p);
  }
  const curve = pathCurve(geo, { mode, tension, bias, closed: path.closed, tolerance });
  // arc-length shares of the input polyline (for the attributes) and of the curve
  const cum = (pts, get) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(...[0, 1, 2].slice(0, dims).map((k) => get(i, k) - get(i - 1, k)))); return c; };
  const ci = cum(geo, (i, k) => path.a[i * STRIDE + k]), co = cum(curve, (i, k) => curve[i][k] ?? 0);
  const Li = ci[ci.length - 1] || 1, Lo = co[co.length - 1] || 1;
  const out = [];
  let j = 0;
  for (let i = 0; i < curve.length; i++) {
    const s = (co[i] / Lo) * Li;
    while (j < n - 2 && ci[j + 1] < s) j++;
    const t = ci[j + 1] > ci[j] ? clamp((s - ci[j]) / (ci[j + 1] - ci[j]), 0, 1) : 0;
    out.push(curve[i][0], curve[i][1], dims === 3 ? curve[i][2] : 0);
    for (let k = 3; k < 8; k++) out.push(path.a[j * STRIDE + k] + (path.a[(j + 1) * STRIDE + k] - path.a[j * STRIDE + k]) * t);
    out.push(0);
  }
  return { ...path, a: out };
}

// tidy one path: drop repeated points, close (the first point repeated at the end), a lone point becomes a dot
// (a zero-length segment), split segments longer than `spacing`, then arc length
function finishPath(path, spacing) {
  if (path.dot) return { ...path, n: 2, len: 0 };
  const a = path.a, n0 = a.length / STRIDE, keep = [];
  const dist = (i, j) => Math.hypot(a[i * STRIDE] - a[j * STRIDE], a[i * STRIDE + 1] - a[j * STRIDE + 1], a[i * STRIDE + 2] - a[j * STRIDE + 2]);
  for (let i = 0; i < n0; i++) if (!keep.length || dist(i, keep[keep.length - 1]) > 1e-7) keep.push(i);
  let closed = path.closed;
  if (closed && keep.length > 1 && dist(keep[0], keep[keep.length - 1]) <= 1e-7) keep.pop();
  if (!keep.length) return null;
  if (keep.length === 1) { keep.push(keep[0]); closed = false; }
  else if (closed) keep.push(keep[0]);
  let pts = [];
  for (let k = 0; k < keep.length; k++) {
    const i = keep[k];
    if (k > 0 && spacing > 0) {
      const j = keep[k - 1], d = dist(i, j), m = Math.ceil(d / spacing);
      for (let q = 1; q < m; q++) { const t = q / m; for (let c = 0; c < STRIDE; c++) pts.push(a[j * STRIDE + c] + (a[i * STRIDE + c] - a[j * STRIDE + c]) * t); }
    }
    for (let c = 0; c < STRIDE; c++) pts.push(a[i * STRIDE + c]);
  }
  const n = pts.length / STRIDE;
  let s = 0;
  pts[8] = 0;
  for (let i = 1; i < n; i++) {
    s += Math.hypot(pts[i * STRIDE] - pts[(i - 1) * STRIDE], pts[i * STRIDE + 1] - pts[(i - 1) * STRIDE + 1], pts[i * STRIDE + 2] - pts[(i - 1) * STRIDE + 2]);
    pts[i * STRIDE + 8] = s;
  }
  return { ...path, a: pts, n, closed, len: s };
}

// arrowheads at a path's ends, in the path's own pen: arrow 'end' | 'start' | 'both'; arrowSize px along the shaft;
// arrowAngle the half-angle in degrees; arrowFill true fills the head (its outline plus close strokes inside).
// Pixel space: the head lies in the drawing's plane. a: { arrow, arrowSize, arrowAngle, arrowFill }; pen: the path's
// own { width, color, opacity } (a missing width follows the system's); penWidth: the width to space a fill by.
function arrowPaths(p, a, pen, penWidth) {
  if (!['end', 'start', 'both'].includes(a.arrow)) throw new Error(`strokes: arrow must be end, start or both, got "${a.arrow}"`);
  const n = p.a.length / STRIDE, size = a.arrowSize ?? 10, half = (a.arrowAngle ?? 26) * D2R, out = [];
  const pt = (i) => [p.a[i * STRIDE], p.a[i * STRIDE + 1]];
  for (const end of a.arrow === 'both' ? ['start', 'end'] : [a.arrow]) {
    const tipI = end === 'end' ? n - 1 : 0, step = end === 'end' ? -1 : 1, tip = pt(tipI);
    let back = null;
    for (let i = tipI + step; i >= 0 && i < n; i += step) { const q = pt(i); if (Math.hypot(q[0] - tip[0], q[1] - tip[1]) > 1e-6) { back = q; break; } }
    if (!back) continue;
    const L = Math.hypot(tip[0] - back[0], tip[1] - back[1]), d = [(tip[0] - back[0]) / L, (tip[1] - back[1]) / L];
    const barb = (s) => { const c = Math.cos(half), sn = Math.sin(half) * s; return [tip[0] - size * (d[0] * c - d[1] * sn), tip[1] - size * (d[1] * c + d[0] * sn)]; };
    const l = barb(1), r = barb(-1);
    if (!a.arrowFill) { out.push(pathFrom([l, tip, r], { layout: 'xy' }, pen, 'arrow')); continue; }
    out.push(pathFrom([tip, l, r], { closed: true, layout: 'xy' }, pen, 'arrow'));
    for (const h of GENERATORS.hatch.make({ ...GENERATORS.hatch.defaults, polygon: [tip, l, r], angle: Math.atan2(d[1], d[0]) / D2R, spacing: Math.max(0.5, penWidth * 0.6) })) out.push(pathFrom(h.points, { layout: 'xy' }, pen, 'arrow'));
  }
  return out;
}

// every input of the options → one list of finished paths (order: paths, svg, generate, dots; arrowheads after their
// path). Each path carries `el`, the element it belongs to: { kind, k (the item's index), j (the path's index within the
// item), m (how many paths the item made), g (its index among all the system's elements), pivot, pathStyle }; an
// arrowhead shares its path's element, so it moves with it.
export function collectPaths(opts = {}) {
  const world = opts.space === 'world';
  const tol = opts.tolerance ?? (world ? 0.002 : 0.25);
  const out = [];
  let count = 0;
  const element = (kind, k, j, m, pivot = null, pathStyle = null, vars = null) => ({ kind, k, j, m, g: count++, pivot, pathStyle, vars });
  // a path, then its arrowheads (the item's arrow options over the system's)
  const add = (p, style = {}, el) => {
    p.el = el;
    if (!el.pivot) el.pivot = centreOf(p);
    out.push(p);
    if (p.dot) return;
    const a = { arrow: style.arrow ?? opts.arrow, arrowSize: style.arrowSize ?? opts.arrowSize, arrowAngle: style.arrowAngle ?? opts.arrowAngle, arrowFill: style.arrowFill ?? opts.arrowFill };
    if (a.arrow && !world) for (const h of arrowPaths(p, a, { width: style.width, color: style.color, opacity: style.opacity }, style.width ?? opts.width ?? STROKE_DEFAULTS.width)) { h.el = el; out.push(h); }
  };
  list(opts.paths).forEach((item, i) => {
    if (item == null) return;
    const obj = !Array.isArray(item);
    const pts = obj ? item.points : item;
    let perPoint = null, raw = pts;
    if (Array.isArray(pts) && pts.some((q) => q && !Array.isArray(q) && typeof q === 'object')) {   // { p: [...], tension, bias } points
      perPoint = pts.map((q) => (Array.isArray(q) ? null : q));
      raw = pts.map((q) => (Array.isArray(q) ? q : q?.p));
    }
    let p = pathFrom(raw, { closed: obj && item.closed, layout: obj ? item.layout ?? 'auto' : 'auto', world, colors: obj ? item.colors : null }, obj ? item : {}, `paths[${i}]`);
    const mode = (obj ? item.smooth : undefined) ?? opts.smooth;
    if (mode) p = smoothed(p, { mode, tension: (obj ? item.tension : undefined) ?? opts.tension ?? 0, bias: (obj ? item.bias : undefined) ?? opts.bias ?? 0, tolerance: tol, perPoint });
    add(p, obj ? item : {}, element('paths', i, 0, 1));
  });
  list(opts.svg).forEach((it, i) => {
    const items = typeof it === 'string' ? [{ d: it }] : list(it?.d).map((d) => ({ ...it, d }));
    const subs = [];
    for (const s of items) for (const sp of flattenSvg(s.d, { tolerance: tol, viewBox: s.viewBox, rect: s.rect, fit: s.fit, translate: s.translate, scale: s.scale, rotate: s.rotate, origin: s.origin, matrix: s.matrix })) subs.push([s, sp]);
    // a placed drawing turns about its placement's origin (the rect's centre); a bare one each subpath about its own
    const pivot = it && typeof it === 'object' ? it.origin ?? (it.rect ? [it.rect[0] + it.rect[2] / 2, it.rect[1] + it.rect[3] / 2] : null) : null;
    subs.forEach(([s, sp], j) => add(pathFrom(sp.points, { closed: sp.closed, layout: 'xy', world }, s, `svg[${i}]`), s, element('svg', i, j, subs.length, pivot)));
  });
  // the pen a generator draws with (text fits its ink box with it): the system's width × weight
  const pen = (isNum(opts.width) ? opts.width : STROKE_DEFAULTS.width) * (isNum(opts.weight) ? opts.weight : 1);
  list(opts.generate).forEach((g, i) => {
    const ps = generate(g, { tolerance: tol, pen: isNum(g?.width) ? g.width * (isNum(opts.weight) ? opts.weight : 1) : pen }), where = `generate[${i}] (${g.shape})`;
    ps.forEach((p, j) => {
      const el = element('generate', i, j, ps.length, p.pivot, p.pathStyle, p.vars ?? null);
      if (p.dot) add(dotPath(p.points[0], p.dot.aspect ?? 1, p.dot.angle ?? 0, p.style, world && p.layout === 'xyz', where), p.style, el);
      else add(pathFrom(p.points, { closed: p.style.closed ?? p.closed, layout: p.layout ?? 'xy', world }, p.style, where), p.style, el);
    });
  });
  // dots: [x, y] (the pen's width), { at: [x, y], size, angle, color, opacity } or { points: [[x, y], …], size, angle, … }
  list(opts.dots).forEach((it, k) => {
    if (it == null) return;
    const where = `dots[${k}]`;
    const at = (q) => [q[0], q[1], world ? q[2] ?? 0 : 0];
    if (Array.isArray(it) && !Array.isArray(it[0])) { const d = dotLook(null, where); add(dotPath(it, d.aspect, d.angle, d.style, world, where), d.style, element('dots', k, 0, 1, at(it))); return; }
    const pts = it && typeof it === 'object' && !Array.isArray(it) ? (Array.isArray(it.points) ? it.points : Array.isArray(it.at) ? [it.at] : null) : null;
    if (!pts) throw new Error(`strokes: ${where} must be [x, y], { at: [x, y], size, angle, color } or { points: [[x, y], …], size, angle, color }, got ${JSON.stringify(it)?.slice(0, 80)}`);
    const d = dotLook(it, where);
    pts.forEach((q, j) => { const w = it.points ? `${where}.points[${j}]` : where; add(dotPath(q, d.aspect, d.angle, d.style, world, w), d.style, element('dots', k, j, pts.length, Array.isArray(q) ? at(q) : null)); });
  });
  return out;
}

const GUARD = 256;                  // bytes in front of each storage buffer: on this machine stray words land at the start of fresh buffers
const PT_BYTES = 32, PATH_BYTES = 48;
// path flags: 1 closed, 2 its own colour, 4 a dot; bits 3–4: its own cap (0 the system's, 1 butt, 2 round, 3 square)
const FLAG_CLOSED = 1, FLAG_COLOR = 2, FLAG_DOT = 4;
const f32b = new Float32Array(1), u32b = new Uint32Array(f32b.buffer);
// IEEE half from a float (round to nearest), for per-point colours
export function toHalf(v) {
  f32b[0] = v; const x = u32b[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (((x >>> 23) & 0xff) === 0xff) return sign | 0x7c00 | (m ? 0x200 : 0);
  if (e <= 0) { if (e < -10) return sign; const mm = (m | 0x800000) >> (1 - e); return sign | ((mm + 0x1000) >> 13); }
  if (e >= 31) return sign | 0x7c00;
  return (sign | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
}

// the whole drawing as GPU-ready bytes plus its numbers. Pure: node runs it in the unit tests.
//   points: 32 bytes each (x, y, z, s, pressure, path index, colour as 4 halves; a dot's second point holds its aspect and
//   tilt); paths: 48 bytes each (colour, first point, count, flags, width, length, length before it, index, element);
//   both behind a 256-byte guard. elements: one per path, SVG subpath, generated path or dot (arrowheads share theirs).
export function buildStrokeGeometry(opts = {}) {
  const world = opts.space === 'world';
  const tr = opts.tremor;
  const spacing = opts.resample ?? (tr ? (world ? (tr.wavelength ?? 60) / 12 : clamp((tr.wavelength ?? 60) / 12, 1, 8)) : 0);
  const collected = collectPaths(opts), elements = [];
  for (const p of collected) elements[p.el.g] = p.el;
  const paths = collected.map((p) => finishPath(p, spacing)).filter(Boolean);
  const pointCount = paths.reduce((s, p) => s + p.n, 0);
  if (pointCount > (1 << 22)) throw new Error(`strokes: ${pointCount} points is more than one system holds (4M); split the drawing`);
  const points = new ArrayBuffer(GUARD + Math.max(1, pointCount) * PT_BYTES), pf = new Float32Array(points, GUARD), pu = new Uint32Array(points, GUARD);
  const pathBytes = new ArrayBuffer(GUARD + Math.max(1, paths.length) * PATH_BYTES), qf = new Float32Array(pathBytes, GUARD), qu = new Uint32Array(pathBytes, GUARD);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let k = 0, before = 0, segments = 0;
  paths.forEach((p, pi) => {
    for (let i = 0; i < p.n; i++) {
      const s = i * STRIDE, o = (k + i) * 8;
      pf[o] = p.a[s]; pf[o + 1] = p.a[s + 1]; pf[o + 2] = p.a[s + 2]; pf[o + 3] = p.a[s + 8]; pf[o + 4] = p.a[s + 3];
      pu[o + 5] = pi;
      pu[o + 6] = toHalf(p.a[s + 4]) | (toHalf(p.a[s + 5]) << 16);
      pu[o + 7] = toHalf(p.a[s + 6]) | (toHalf(p.a[s + 7]) << 16);
      if (!(p.dot && i === 1)) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p.a[s + c]); hi[c] = Math.max(hi[c], p.a[s + c]); }
    }
    if (p.cap != null && !(p.cap in CAPS)) throw new Error(`strokes: cap must be butt, round or square, got "${p.cap}"`);
    const own = p.color != null, col = own ? rgba(p.color) : [1, 1, 1, 1], q = pi * 12, cap = p.cap == null ? 0 : CAPS[p.cap] + 1;
    qf[q] = col[0]; qf[q + 1] = col[1]; qf[q + 2] = col[2]; qf[q + 3] = col[3] * (p.opacity ?? 1);
    qu[q + 4] = k; qu[q + 5] = p.n; qu[q + 6] = (p.closed ? FLAG_CLOSED : 0) | (own ? FLAG_COLOR : 0) | (p.dot ? FLAG_DOT : 0) | (cap << 3);
    qf[q + 7] = p.width ?? 0; qf[q + 8] = p.len; qf[q + 9] = before; qf[q + 10] = pi; qf[q + 11] = p.el?.g ?? 0;
    k += p.n; before += p.len; segments += p.n - 1;
  });
  return {
    points, paths: pathBytes, pointCount, pathCount: paths.length, segments, triangles: 2 * segments, totalLength: before,
    bounds: pointCount ? (world ? [...lo, ...hi] : [lo[0], lo[1], hi[0], hi[1]]) : null,
    list: paths.map((p) => ({ points: p.n, closed: p.closed, length: p.len, dot: !!p.dot })),
    elements, dots: paths.reduce((s, p) => s + (p.dot ? 1 : 0), 0),
  };
}

// ---- join geometry (the CPU twin of the shader's join_at; the unit tests hold the two to the same formulas) ----
// du: unit direction into the joint, dv: unit direction out. h: the normal of the mirror line (the outgoing segment
// owns dot(q − joint, h) ≥ 0); cosHalf = cos(turn / 2); miter: SVG's miter length / stroke width = 1 / cosHalf.
export function joinInfo(du, dv, { join = 'round', miterLimit = 4 } = {}) {
  const sx = du[0] + dv[0], sy = du[1] + dv[1], ls = Math.hypot(sx, sy), cosHalf = ls / 2;
  const h = ls > 1e-5 ? [sx / ls, sy / ls] : [-du[1], du[0]];
  const mx = du[0] - dv[0], my = du[1] - dv[1], lm = Math.hypot(mx, my), m = lm > 1e-6 ? [mx / lm, my / lm] : [0, 0];
  const ratio = 1 / Math.max(cosHalf, 1e-6);
  const kind = join === 'round' ? 'round' : cosHalf > 0.99995 ? 'miter' : join === 'miter' && ratio <= miterLimit ? 'miter' : 'bevel';
  return { h, m, cosHalf, ratio, kind };
}

// ---- per-path motion (the CPU side) --------------------------------------------------------------------------------
// Every element has a motion record on the GPU (80 bytes): where it sits (offset, then rotate and scale about its origin),
// its pen (width, opacity, colour) and how much of it is drawn (trim). A value comes from the element's item (paths[k],
// svg[k], generate[k], dots[k]: the key itself or under "motion"), else from what a generator gave that path (staff and
// notes give engraving weights), else from the system's `each`. Values may be formulas, "=7 * cos(TAU * (phase - 0.55 * i
// / n))" (the driver expression language, evaluated once per element: i, n, the clock, the piece's params and the `per`
// tables), drivers or "$params" (evaluated per element with i and n among the parameters), or functions (i, n, t, row)
// (code pieces). In an item, i counts the paths the item made (a generator's rings) and n is how many; in `each`, i counts
// every element of the system and n is their number. `per: { amp: [6.3, 6.3, …], lag: […] }` gives measured values per
// element, read at i: names in formulas ("=amp * cos(TAU * (phase - lag))"), "$amp" anywhere, `row` for functions.
// (A document resolves driver objects once for the whole system too, with i = 0, n = 1 and no per tables: use formulas
// for per-element values that read per tables.)
export const MOTION_KEYS = ['offset', 'rotate', 'scale', 'origin', 'width', 'opacity', 'trim', 'color'];
const MOTION_FLOATS = 20, MOTION_BYTES = MOTION_FLOATS * 4;
const ITEM_KINDS = ['paths', 'svg', 'generate', 'dots'];
const ZERO_CLOCK = { frame: 0, time: 0, dt: 1 / 30, phase: 0, params: {} };
// the keys an item kind keeps for its own drawing (SVG placement; a generator's own options: hatch's offset, flow's scale,
// rays' origin); move such an item with "motion": { … } or `each`
function ownKeys(kind, item) {
  if (kind === 'svg') return ['rotate', 'scale', 'origin', 'translate'];
  if (kind === 'generate') { const g = GENERATORS[item?.shape]; return g ? Object.keys(g.defaults) : []; }
  return [];
}
function checkMotionKeys(obj, where) {
  if (obj == null) return;
  if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error(`strokes: ${where} must be an object of ${MOTION_KEYS.join(', ')}, got ${JSON.stringify(obj)?.slice(0, 80)}`);
  for (const k of Object.keys(obj)) if (!MOTION_KEYS.includes(k)) throw new Error(`strokes: ${where} takes ${MOTION_KEYS.join(', ')}; "${k}" is not one of them`);
}
// an item's own motion values: its motion keys (those its kind doesn't draw with) and its "motion" block (which wins);
// a dots item's size is its width
function itemMotion(kind, item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const own = ownKeys(kind, item);
  let out = null;
  for (const k of MOTION_KEYS) if (item[k] !== undefined && !own.includes(k)) (out ??= {})[k] = item[k];
  if (kind === 'dots' && item.size !== undefined && item.width === undefined) (out ??= {}).width = item.size;
  if (item.motion != null) { checkMotionKeys(item.motion, `${kind}[…].motion`); for (const k of MOTION_KEYS) if (item.motion[k] !== undefined) (out ??= {})[k] = item.motion[k]; }
  return out;
}
// a per-element expression: "=amp * cos(TAU * (phase - lag))" (the driver language of drivers.js, evaluated once per element)
const isFormula = (v) => typeof v === 'string' && v[0] === '=';
// does a value change with the frame or the element (a driver, a "$param", "=formula", a function), anywhere inside it?
function isDynamic(v) {
  if (typeof v === 'function' || isFormula(v)) return true;
  if (Array.isArray(v)) return v.some(isDynamic);
  if (isLive(v)) return true;
  return !!v && typeof v === 'object' && Object.values(v).some(isDynamic);
}
const FORMULAS = new Map();
function formula(src) {
  let f = FORMULAS.get(src);
  if (!f) {
    try { f = compileExpr(src.slice(1)); } catch (err) { throw new Error(`strokes: the formula "${src}": ${err.message}`); }
    FORMULAS.set(src, f);
  }
  return f;
}
function motionIsLive(src) {
  if (!src) return false;
  if (isDynamic(src.each)) return true;
  return ITEM_KINDS.some((kind) => list(src[kind]).some((it) => { const m = itemMotion(kind, it); return !!m && isDynamic(m); }));
}
// one value for element i of n; `per` tables are read at i into the parameters a driver or formula sees
function evalMotion(v, i, n, ctx) {
  if (typeof v === 'function') return v(i, n, ctx.clock, ctx.row(i));
  if (Array.isArray(v)) return v.some(isDynamic) ? v.map((x) => evalMotion(x, i, n, ctx)) : v;
  if (isFormula(v)) {
    ctx.cur.i = i; ctx.cur.n = n;
    const out = formula(v)(ctx.env);
    if (!Number.isFinite(out)) throw new Error(`strokes: the formula "${v}" gave ${out} for element ${i} of ${n}`);
    return out;
  }
  if (isLive(v)) {
    ctx.P.i = i; ctx.P.n = n;
    for (const [k, list] of ctx.per) ctx.P[k] = list[Math.min(i, list.length - 1)];
    if (ctx.vars) Object.assign(ctx.P, ctx.vars);
    return ctx.drivers.value(v, ctx.clock, ctx.P);
  }
  return v;
}
// what a formula's names read: the element (i, n), its per tables, the names its generator gave it (text: letter,
// letters, line, lines), the clock, the piece's parameters
function formulaEnv(ctx) {
  const c = ctx.clock, params = c.params ?? {}, per = new Map(ctx.per);
  return { get(name) {
    switch (name) {
      case 'i': return ctx.cur.i;
      case 'n': return ctx.cur.n;
      case 'phase': return c.phase ?? 0;
      case 'time': case 't': return c.time ?? 0;
      case 'frame': return c.frame ?? 0;
      case 'dt': return c.dt ?? 0;
      case 'fps': return c.fps ?? (c.dt ? 1 / c.dt : 0);
      case 'loop': return c.loop ?? 0;
      case 'seed': return c.seed ?? 0;
    }
    const key = name[0] === '$' ? name.slice(1) : name;
    const list = per.get(key);
    if (list) return list[Math.min(ctx.cur.i, list.length - 1)];
    if (ctx.vars && key in ctx.vars) return ctx.vars[key];
    if (key in params) { const p = params[key], x = p && typeof p === 'object' && 'value' in p ? p.value : p; if (Number.isFinite(+x)) return +x; }
    throw new Error(`strokes: a formula reads an unknown name "${name}" (i, n, phase, time, frame, dt, fps, loop, seed${per.size ? `, per tables ${[...per.keys()].join(', ')}` : ''}${ctx.vars ? `, ${Object.keys(ctx.vars).join(', ')}` : ''}${Object.keys(params).length ? `, params ${Object.keys(params).join(', ')}` : ''})`);
  } };
}
const PER_RESERVED = ['i', 'n', 'phase', 'time', 't', 'frame', 'dt', 'fps', 'loop', 'seed', 'value', 'PI', 'TAU', 'E'];
// `per: { amp: [6.3, 6.3, 6.2, …], lag: [0.25, …] }`: a value per element, read at the element's i (the last repeats)
function perTables(per) {
  if (per == null) return [];
  if (typeof per !== 'object' || Array.isArray(per)) throw new Error(`strokes: per must be { name: [a value per element, …] }, got ${JSON.stringify(per)?.slice(0, 80)}`);
  return Object.entries(per).map(([k, list]) => {
    if (!/^[A-Za-z_]\w*$/.test(k) || PER_RESERVED.includes(k)) throw new Error(`strokes: per.${k}: a table needs a plain name that is not one of ${PER_RESERVED.join(', ')}`);
    if (!Array.isArray(list) || !list.length || !list.every((x) => isNum(x))) throw new Error(`strokes: per.${k} must be a list of numbers (one per element), got ${JSON.stringify(list)?.slice(0, 80)}`);
    return [k, list];
  });
}
const elName = (el) => `${el.kind}[${el.k}]${el.m > 1 ? ` path ${el.j}` : ''}`;
// an element's values → its record at f[o …]: three rows of the affine map (p' = origin + offset + R·S·(p − origin)), then
// width (−1: the item's or the system's), alpha (colour alpha × opacity), trim [from, to], colour (w 1 = its own)
export function writeMotion(f, o, v, el, world) {
  const bad = (what, val) => new Error(`strokes: ${elName(el)}: ${what}, got ${JSON.stringify(val)}`);
  const vec = (x, what) => { if (!Array.isArray(x) || x.length < 2 || x.length > 3 || !x.every(isNum)) throw bad(`${what} must be [x, y]${world ? ' or [x, y, z]' : ''} px`, x); return x; };
  const off = v.offset == null ? null : vec(v.offset, 'offset'), org = v.origin == null ? el.pivot ?? [0, 0, 0] : vec(v.origin, 'origin');
  const rot = v.rotate, sc = v.scale;
  let L;   // the linear part, row by row
  if (rot == null || isNum(rot)) {
    const a = (rot ?? 0) * D2R, c = Math.cos(a), s = Math.sin(a);
    let sx = 1, sy = 1, sz = 1;
    if (isNum(sc)) { sx = sy = sc; if (world) sz = sc; }
    else if (Array.isArray(sc) && sc.length >= 1 && sc.every(isNum)) { sx = sc[0]; sy = sc[1] ?? sc[0]; sz = sc[2] ?? 1; }
    else if (sc != null) throw bad('scale must be a number or [sx, sy]', sc);
    L = [c * sx, -s * sy, 0, s * sx, c * sy, 0, 0, 0, sz];
  } else if (Array.isArray(rot) && rot.every(isNum)) {
    if (sc != null && !isNum(sc) && !(Array.isArray(sc) && sc.every(isNum))) throw bad('scale must be a number or [sx, sy, sz]', sc);
    const m = strokeTransform({ rotate: rot, scale: sc ?? 1 }, true);
    L = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  } else throw bad('rotate must be degrees (or [x, y, z] degrees in world space)', rot);
  const O = [org[0], org[1], org[2] ?? 0], T = [off?.[0] ?? 0, off?.[1] ?? 0, off?.[2] ?? 0];
  for (let r = 0; r < 3; r++) {
    const a = L[3 * r], b = L[3 * r + 1], c = L[3 * r + 2];
    f[o + 4 * r] = a; f[o + 4 * r + 1] = b; f[o + 4 * r + 2] = c;
    f[o + 4 * r + 3] = O[r] + T[r] - (a * O[0] + b * O[1] + c * O[2]);
  }
  const w = Array.isArray(v.width) ? v.width[0] : v.width;
  if (w != null && !(isNum(w) && w >= 0)) throw bad('width must be px ≥ 0', v.width);
  const op = v.opacity ?? 1;
  if (!isNum(op)) throw bad('opacity must be a number', v.opacity);
  const tr = v.trim == null ? [0, 1] : isNum(v.trim) ? [0, v.trim] : v.trim;
  if (!Array.isArray(tr) || tr.length !== 2 || !tr.every(isNum)) throw bad('trim must be [from, to] (shares of the path) or a number (to)', v.trim);
  const col = v.color != null ? rgba(v.color) : null;
  f[o + 12] = w ?? -1; f[o + 13] = (col ? col[3] : 1) * op; f[o + 14] = tr[0]; f[o + 15] = tr[1];
  if (col) { f[o + 16] = col[0]; f[o + 17] = col[1]; f[o + 18] = col[2]; f[o + 19] = 1; }
  else { f[o + 16] = 1; f[o + 17] = 1; f[o + 18] = 1; f[o + 19] = 0; }
}
// what the system's items and `each` say for every element this frame → the motion floats (f, behind the guard)
export function computeMotion(f, elements, src, { world = false, clock = ZERO_CLOCK, drivers = null } = {}) {
  const N = elements.length, each = src?.each ?? null;
  checkMotionKeys(each, 'each');
  const per = perTables(src?.per);
  // row(i): the per tables at i and the element's own names, for functions (i, n, t, row)
  const row = (i) => ({ ...Object.fromEntries(per.map(([k, list]) => [k, list[Math.min(i, list.length - 1)]])), ...(ctx.vars ?? {}) });
  const ctx = { clock, drivers: drivers ?? new DriverSet({ seed: 0 }), P: { ...(clock.params ?? {}), i: 0, n: 1 }, per, row, cur: { i: 0, n: 1 }, vars: null };
  ctx.env = formulaEnv(ctx);
  const items = {}, cache = new Map();
  for (const kind of ITEM_KINDS) items[kind] = list(src?.[kind]);
  for (let e = 0; e < N; e++) {
    const el = elements[e], item = items[el.kind][el.k];
    if (ctx.vars && ctx.vars !== el.vars) for (const k in ctx.vars) { if (clock.params && k in clock.params) ctx.P[k] = clock.params[k]; else delete ctx.P[k]; }   // the element before keeps its names
    ctx.vars = el.vars ?? null;
    let im = cache.get(item);
    if (im === undefined) { im = itemMotion(el.kind, item); cache.set(item, im); }
    const v = {};
    for (const key of MOTION_KEYS) {
      if (im && im[key] !== undefined) v[key] = evalMotion(im[key], el.j, el.m, ctx);
      else if (el.pathStyle && el.pathStyle[key] != null) v[key] = el.pathStyle[key];
      else if (each && each[key] !== undefined) v[key] = evalMotion(each[key], e, N, ctx);
    }
    writeMotion(f, GUARD / 4 + e * MOTION_FLOATS, v, el, world);
  }
  if (!N) writeMotion(f, GUARD / 4, {}, { kind: 'none', k: 0, j: 0, m: 1, pivot: [0, 0, 0] }, world);   // the record an empty drawing binds
  return f;
}
// a list of items with what moves taken out: the drawing they make (so a live offset, width or trim rebuilds nothing;
// of a dots item's size only the ellipse's proportions shape the drawing)
function geometryView(kind, v) {
  return list(v).map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const own = ownKeys(kind, item), out = {};
    for (const [k, x] of Object.entries(item)) {
      if (k === 'motion' || (MOTION_KEYS.includes(k) && !own.includes(k))) continue;
      if (kind === 'dots' && k === 'size') { const [a, b] = pair(x); out.size = isNum(a) && isNum(b) && a > 0 ? b / a : x; continue; }
      out[k] = x;
    }
    return out;
  });
}

// ---- the GPU side ---------------------------------------------------------------------------------------
const JOINS = { round: 1, miter: 2, bevel: 3 };
const CAPS = { butt: 0, round: 1, square: 2 };
const BLENDS = { alpha: 'premultiplied', additive: 'additive', max: 'max' };
const SPACES = ['pixels', 'world'];
const GAMMAS = { linear: 0, srgb: 1 };
const GEOMETRY_KEYS = ['paths', 'svg', 'generate', 'dots', 'space', 'resample', 'tolerance', 'smooth', 'tension', 'bias', 'arrow', 'arrowSize', 'arrowAngle', 'arrowFill'];
// does a new value of a geometry key change the drawing? Item lists are compared without what moves (motion keys)
function sameGeometry(key, a, b) {
  if (a === b) return true;
  return ITEM_KINDS.includes(key) ? sameData(geometryView(key, a), geometryView(key, b)) : sameData(a, b);
}
export const STROKE_DEFAULTS = {
  space: 'pixels', width: 1.5, weight: 1, color: [1, 1, 1], opacity: 1, join: 'round', cap: 'round', miterLimit: 4,
  blend: 'alpha', hairline: 1, taper: 0, tremor: null, dash: null, dashOffset: 0, trim: [0, 1], stagger: 0, pace: 'even',
  seed: 0, transform: null, stage: null, depthBias: 0, format: 'rgba16float', gamma: 'linear', each: null, per: null,
};

export const STROKE_PARAMS = packParams({
  tsize: [0, 0], scale: 1, space: 0,
  color: [1, 1, 1], opacity: 1,
  width: 1.5, weight: 1, hairline: 1, join: 1,
  taper: [0, 0], cap: 1, miterLimit: 4,
  tremor: [0, 60, 0.25, 0],
  tremorWeight: 0, gamma: 0, pad2: 0, pad3: 0,
  dashA: [0, 0, 0, 0], dashB: [0, 0, 0, 0],
  dashN: 0, dashTotal: 0, dashOffset: 0, seed: 0,
  trim: [0, 1], stagger: 0, pace: 0,
  pathCount: 1, totalLength: 1, depthBias: 0, pad0: 0,
  xf0: [1, 0, 0, 0], xf1: [0, 1, 0, 0], xf2: [0, 0, 1, 0], xf3: [0, 0, 0, 1],
});

export const STROKES_WGSL = /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
#include <frame>
@group(0) @binding(0) var<uniform> F: Frame;
${STROKE_PARAMS.struct('StrokeParams')}
@group(1) @binding(0) var<uniform> U: StrokeParams;
struct Pt { pos: vec3f, s: f32, pressure: f32, path: u32, col: vec2u };
struct PathRec { color: vec4f, first: u32, count: u32, flags: u32, width: f32, len: f32, before: f32, index: f32, slot: f32 };
// an element's live state: the affine rows of its motion, then (width or −1, alpha, trim from, trim to), colour (w 1: its own)
struct Motion { r0: vec4f, r1: vec4f, r2: vec4f, style: vec4f, color: vec4f };
@group(1) @binding(1) var<storage, read> PTS: array<Pt>;
@group(1) @binding(2) var<storage, read> PATHS: array<PathRec>;
@group(1) @binding(3) var<storage, read> MOT: array<Motion>;

const KCAP: u32 = 0u;
const KROUND: u32 = 1u;
const KMITER: u32 = 2u;
const KBEVEL: u32 = 3u;
const WMIN: f32 = 1e-4;     // clip w below this is behind the camera
const CODE_DOT: u32 = 32u;  // info.w: end kinds (bits 0–3), closed (16), a dot (32), the cap (bits 6–7)

struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(flat) ab: vec4f,     // the segment's ends, target pixels (a dot: centre, radii)
  @location(1) @interpolate(flat) h: vec4f,      // mirror-line normals at a (xy) and b (zw) (a dot: cos, sin of its tilt)
  @location(2) @interpolate(flat) m: vec4f,      // outer miter directions at a and b (bevel planes)
  @location(3) @interpolate(flat) rs: vec4f,     // radius at a, b (px); arc length at a, b (path units)
  @location(4) @interpolate(flat) colA: vec4f,   // colour × opacity at a
  @location(5) @interpolate(flat) colB: vec4f,
  @location(6) @interpolate(flat) info: vec4f,   // cos(turn/2) at a, at b; path length; code (end kinds, closed, dot, cap)
  @location(7) @interpolate(flat) win: vec4f,    // trim window [from, to] in path units; clip w at a, b
  @location(8) @interpolate(flat) dir: vec4f,    // the segment's unit direction
};
struct Join { h: vec2f, m: vec2f, cosHalf: f32, kind: u32 };

fn target_px() -> vec2f { return select(U.tsize, F.res, U.tsize.x <= 0.0); }
fn xform(p: vec3f) -> vec3f { return (mat4x4f(U.xf0, U.xf1, U.xf2, U.xf3) * vec4f(p, 1.0)).xyz; }
// an element's own motion, before the system's transform
fn moved(p: vec3f, m: Motion) -> vec3f { return vec3f(dot(m.r0.xyz, p) + m.r0.w, dot(m.r1.xyz, p) + m.r1.w, dot(m.r2.xyz, p) + m.r2.w); }
// a point → target pixels (xy), depth (z), clip w
fn project(p_in: vec3f) -> vec4f {
  let p = xform(p_in);
  if (U.space < 0.5) { return vec4f(p.xy * U.scale, 1.0, 1.0); }
  let c = F.viewProj * vec4f(p, 1.0);
  let w = max(c.w, WMIN);
  let ts = target_px();
  return vec4f((c.x / w * 0.5 + 0.5) * ts.x, (0.5 - c.y / w * 0.5) * ts.y, c.z / w, c.w);
}
fn safe_dir(v: vec2f, fallback: vec2f) -> vec2f { let l = length(v); return select(fallback, v / l, l > 1e-6); }
// every segment computes a shared direction the same way, so neighbours agree bit for bit about their joint
fn seg_dir(qa: vec2f, qb: vec2f, pa: vec2f, pb: vec2f) -> vec2f { return safe_dir(qb - qa, safe_dir(pb - pa, vec2f(1.0, 0.0))); }
fn wrap_index(k: i32, first: i32, last: i32, closed: bool) -> u32 {
  if (closed) { let n = max(last - first, 1); return u32(first + (((k - first) % n) + n) % n); }
  return u32(clamp(k, first, last));
}
fn path_seed(pi: u32) -> f32 { return f32(pcg(pi * 747796405u + u32(abs(U.seed)) * 2891336453u + 1u) & 0xffffu) * 0.0131; }
fn unpack_col(c: vec2u) -> vec4f { return vec4f(unpack2x16float(c.x), unpack2x16float(c.y)); }

// the hand: a low wobble (wavelength along the path) plus a little fast jitter, in px along the normal.
// Closed paths read the noise round a circle, so the seam joins up.
fn tremor_at(s: f32, len: f32, closed: bool, pseed: f32) -> f32 {
  let amp = U.tremor.x;
  if (amp == 0.0) { return 0.0; }
  let wl = max(U.tremor.y, 1e-4);
  let jl = wl * 0.09;
  var sd = pseed;
  if (U.tremor.w > 0.0) { sd += floor(F.time * U.tremor.w) * 1.618; }   // boil: a fresh hand every 1/boil s
  var lo = 0.0;
  var hi = 0.0;
  if (closed && len > 0.0) {
    let su = select(s, 0.0, s >= len);
    let a = TAU * su / len;
    let ring = vec2f(cos(a), sin(a));
    let rl = len / (TAU * wl);
    lo = snoise2(ring * rl + vec2f(sd * 3.7, sd * 1.3)) + 0.5 * snoise2(ring * (rl * 2.1) + vec2f(sd * 2.9 + 5.0, 7.0));
    hi = snoise2(ring * (len / (TAU * jl)) + vec2f(11.0, sd * 4.1));
  } else {
    let x = s / wl;
    lo = snoise2(vec2f(x, sd * 3.7)) + 0.5 * snoise2(vec2f(x * 2.1 + 5.0, sd * 2.9 + 7.0));
    hi = snoise2(vec2f(s / jl + 11.0, sd * 4.1));
  }
  return amp * (lo * 0.667 + U.tremor.z * hi);
}
// the pen's weight wandering along the path (press harder, lighter; a letterpress line's squash): × (1 ± weight)
fn weight_at(s: f32, len: f32, closed: bool, pseed: f32) -> f32 {
  let wv = U.tremorWeight;
  if (wv == 0.0) { return 1.0; }
  let wl = max(U.tremor.y, 1e-4) * 1.7;
  var sd = pseed + 31.7;
  if (U.tremor.w > 0.0) { sd += floor(F.time * U.tremor.w) * 1.618; }
  var n = 0.0;
  if (closed && len > 0.0) {
    let a = TAU * select(s, 0.0, s >= len) / len;
    n = snoise2(vec2f(cos(a), sin(a)) * (len / (TAU * wl)) + vec2f(sd * 2.3, 5.1));
  } else {
    n = snoise2(vec2f(s / wl + 3.3, sd * 2.3));
  }
  return max(1.0 + wv * n, 0.0);
}
// half the pen's width at a point: the element's width (wp: its own or the system's), × weight × pressure, narrowed by
// the taper at open ends
fn radius_at(pressure: f32, s: f32, rec: PathRec, closed: bool, wp: f32) -> f32 {
  var r = 0.5 * wp * U.weight * max(pressure, 0.0) * U.scale;
  if (!closed && rec.len > 0.0) {
    let u = s / rec.len;
    if (U.taper.x > 0.0) { let k = saturate(u / U.taper.x); r *= 1.0 - (1.0 - k) * (1.0 - k); }
    if (U.taper.y > 0.0) { let k = saturate((1.0 - u) / U.taper.y); r *= 1.0 - (1.0 - k) * (1.0 - k); }
  }
  return r;
}
// the joint between unit directions du (in) and dv (out); see joinInfo() in strokes.js
fn join_at(du: vec2f, dv: vec2f) -> Join {
  var j: Join;
  let sum = du + dv;
  let ls = length(sum);
  j.cosHalf = ls * 0.5;
  j.h = select(vec2f(-du.y, du.x), sum / ls, ls > 1e-5);
  j.m = safe_dir(du - dv, vec2f(0.0));
  let jk = u32(U.join + 0.5);
  if (jk == KROUND) { j.kind = KROUND; }
  else if (j.cosHalf > 0.99995) { j.kind = KMITER; }
  else if (jk == KMITER && 1.0 / max(j.cosHalf, 1e-6) <= U.miterLimit) { j.kind = KMITER; }
  else { j.kind = KBEVEL; }
  return j;
}
// how far the quad reaches past a segment end: the cap (capk: 0 butt, 1 round, 2 square) or join, plus the antialiasing fringe
fn end_extent(j: Join, r: f32, capk: u32) -> f32 {
  if (j.kind == KMITER) { let c = max(j.cosHalf, 1e-3); return r * sqrt(max(1.0 - c * c, 0.0)) / c + 1.5; }
  if (j.kind == KCAP && capk == 0u) { return 1.5; }
  return r + 1.5;
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut;
  o.clip = vec4f(-4.0, -4.0, 0.0, 1.0);          // nothing (off screen, zero area)
  let pt = PTS[ii];
  let rec = PATHS[pt.path];
  let first = i32(rec.first);
  let last = first + i32(rec.count) - 1;
  let j = i32(ii);
  if (j >= last) { return o; }                   // the point after a path's last point starts no segment
  let closed = (rec.flags & 1u) != 0u;
  let mo = MOT[u32(rec.slot + 0.5)];             // the element's motion, pen and trim this frame
  let pc = (rec.flags >> 3u) & 3u;
  let capk = select(u32(U.cap + 0.5), pc - 1u, pc != 0u);
  // this path's share of the trim: stagger spreads the paths over trim's 0..1 (evenly, or by length: a plotter's pace);
  // the element's own trim cuts it further
  let np = max(U.pathCount, 1.0);
  var off = U.stagger * rec.index / np;
  var dur = 1.0 - U.stagger + U.stagger / np;
  if (U.pace > 0.5) {
    let tot = max(U.totalLength, 1e-9);
    off = U.stagger * rec.before / tot;
    dur = 1.0 - U.stagger + U.stagger * rec.len / tot;
  }
  let t0 = max(saturate((U.trim.x - off) / max(dur, 1e-9)), saturate(mo.style.z));
  let t1 = min(saturate((U.trim.y - off) / max(dur, 1e-9)), saturate(mo.style.w));
  if (t1 <= t0) { return o; }
  let wp = select(U.width, mo.style.x, mo.style.x >= 0.0);
  let base = select(U.color, mo.color.rgb, mo.color.w > 0.5);
  let op = U.opacity * mo.style.y;
  let ts = target_px();
  // a dot: one quad round an ellipse whose size is the pen's width (the aspect and tilt ride in its second point); the
  // tilt turns with the element's and the system's rotation, the size stays the pen's
  if ((rec.flags & 4u) != 0u) {
    let c = project(moved(pt.pos, mo));
    if (U.space > 0.5 && c.w <= WMIN) { return o; }
    let ex = PTS[u32(j + 1)].pos;
    let rx = 0.5 * wp * U.weight * max(pt.pressure, 0.0) * U.scale;
    let ry = rx * ex.x;
    var ang = ex.y;
    if (U.space < 0.5) {
      let d0 = vec2f(cos(ang), sin(ang));
      let d1 = vec2f(dot(mo.r0.xy, d0), dot(mo.r1.xy, d0));
      let d2 = U.xf0.xy * d1.x + U.xf1.xy * d1.y;
      if (dot(d2, d2) > 1e-12) { ang = atan2(d2.y, d2.x); }
    }
    let ext = max(rx, ry) + 1.0;
    let pxy = c.xy + vec2f(select(-ext, ext, (vi & 1u) == 1u), select(-ext, ext, (vi & 2u) == 2u));
    o.clip = vec4f(pxy.x / ts.x * 2.0 - 1.0, 1.0 - pxy.y / ts.y * 2.0, saturate(c.z + U.depthBias), 1.0);
    o.ab = vec4f(c.xy, max(rx, 1e-4), max(ry, 1e-4));
    o.h = vec4f(cos(ang), sin(ang), 0.0, 0.0);
    o.m = vec4f(0.0);
    o.rs = vec4f(0.0);
    let cd = unpack_col(pt.col);
    o.colA = vec4f(base * cd.rgb, op * cd.a);
    o.colB = o.colA;
    o.info = vec4f(1.0, 1.0, 0.0, f32(CODE_DOT));
    o.win = vec4f(-1e30, 1e30, 1.0, 1.0);
    o.dir = vec4f(1.0, 0.0, 0.0, 0.0);
    return o;
  }
  // the six points around this segment (j-2 .. j+3) in target pixels; the segment's own two ends keep their arc
  // length (at a closed path's seam one end is 0, the other the full length)
  var P: array<vec4f, 6>;
  var S: array<f32, 6>;
  var PR: array<f32, 6>;
  for (var k = 0; k < 6; k++) {
    var idx = wrap_index(j - 2 + k, first, last, closed);
    if (k == 2 || k == 3) { idx = u32(j - 2 + k); }
    let p = PTS[idx];
    P[k] = project(moved(p.pos, mo));
    S[k] = p.s;
    PR[k] = p.pressure;
  }
  if (U.space > 0.5 && (P[2].w <= WMIN || P[3].w <= WMIN)) { return o; }   // an end behind the camera
  // the hand moves each point along its own normal
  let pseed = path_seed(pt.path);
  var Q: array<vec2f, 6>;
  for (var k = 1; k < 5; k++) {
    let tg = safe_dir(P[k + 1].xy - P[k - 1].xy, vec2f(1.0, 0.0));
    Q[k] = P[k].xy + vec2f(-tg.y, tg.x) * (tremor_at(S[k], rec.len, closed, pseed) * U.scale);
  }
  let a = Q[2];
  let b = Q[3];
  let dseg = seg_dir(a, b, P[2].xy, P[3].xy);
  let du = seg_dir(Q[1], Q[2], P[1].xy, P[2].xy);
  let dv = seg_dir(Q[3], Q[4], P[3].xy, P[4].xy);
  var JA = Join(vec2f(0.0), vec2f(0.0), 1.0, KCAP);
  var JB = Join(vec2f(0.0), vec2f(0.0), 1.0, KCAP);
  let full = t0 <= 0.0 && t1 >= 1.0;
  // a joint is shared only when the neighbour exists, is in front of the camera and is not trimmed away
  if ((closed || j > first) && (U.space < 0.5 || P[1].w > WMIN) && (full || t0 * rec.len < S[2])) { JA = join_at(du, dseg); }
  if ((closed || j + 1 < last) && (U.space < 0.5 || P[4].w > WMIN) && (full || t1 * rec.len > S[3])) { JB = join_at(dseg, dv); }
  let ra = radius_at(PR[2], S[2], rec, closed, wp) * weight_at(S[2], rec.len, closed, pseed);
  let rb = radius_at(PR[3], S[3], rec, closed, wp) * weight_at(S[3], rec.len, closed, pseed);
  let rmin = 0.5 * U.hairline;
  let rq = max(max(ra, rb), rmin) + 1.5;
  let ea = end_extent(JA, max(ra, rmin), capk);
  let eb = end_extent(JB, max(rb, rmin), capk);
  let L = length(b - a);
  let cx = select(-ea, L + eb, (vi & 1u) == 1u);
  let cy = select(-rq, rq, (vi & 2u) == 2u);
  let pxy = a + dseg * cx + vec2f(-dseg.y, dseg.x) * cy;
  let zt = select(0.0, clamp(cx / L, 0.0, 1.0), L > 1e-6);
  o.clip = vec4f(pxy.x / ts.x * 2.0 - 1.0, 1.0 - pxy.y / ts.y * 2.0, saturate(mix(P[2].z, P[3].z, zt) + U.depthBias), 1.0);
  o.ab = vec4f(a, b);
  o.h = vec4f(JA.h, JB.h);
  o.m = vec4f(JA.m, JB.m);
  o.rs = vec4f(ra, rb, S[2], S[3]);
  let ca = unpack_col(pt.col);
  let cb = unpack_col(PTS[u32(j + 1)].col);
  o.colA = vec4f(base * ca.rgb, op * ca.a);
  o.colB = vec4f(base * cb.rgb, op * cb.a);
  o.info = vec4f(JA.cosHalf, JB.cosHalf, rec.len, f32(JA.kind + 4u * JB.kind + select(0u, 16u, closed) + 64u * capk));
  o.win = vec4f(select(t0 * rec.len, -1e30, full), t1 * rec.len, P[2].w, P[3].w);
  o.dir = vec4f(dseg, length(Q[2] - Q[1]), length(Q[4] - Q[3]));
  return o;
}

// the exact share of a pixel (a unit square, box filter) on the inside of a straight edge whose unit normal is n,
// the pixel's centre lying d px inside it. n·p over the square is the sum of two uniforms, so the share is a
// trapezoid's CDF: linear in the middle, quadratic near the corners. Axis-aligned edges reduce to 0.5 + d.
fn edge_cov(d: f32, n: vec2f) -> f32 {
  let ax = abs(n.x);
  let ay = abs(n.y);
  let a = max(max(ax, ay), 1e-6);
  let b = min(ax, ay);
  let h = 0.5 * (a + b);
  let k = 0.5 * (a - b);
  if (d >= h) { return 1.0; }
  if (d <= -h) { return 0.0; }
  if (abs(d) <= k) { return 0.5 + d / a; }
  let t = h - abs(d);
  let corner = t * t / (2.0 * a * max(b, 1e-6));
  return select(corner, 1.0 - corner, d > 0.0);
}
// a band of half-width r round a centreline c px away, measured along n: both edges, so a hairline is exact too
fn band_cov(c: f32, r: f32, n: vec2f) -> f32 { return saturate(edge_cov(r - c, n) + edge_cov(r + c, n) - 1.0); }

fn dash_len(k: u32) -> f32 { if (k < 4u) { return U.dashA[k]; } return U.dashB[k - 4u]; }
// signed distance along the path to the nearest dash (negative inside one); the pattern repeats every dashTotal
fn dash_sd(s: f32) -> f32 {
  let total = U.dashTotal;
  let ph = s + U.dashOffset;
  let n = u32(U.dashN + 0.5);
  var acc = 0.0;
  var best = 1e9;
  for (var k = 0u; k < 4u; k++) {
    if (2u * k >= n) { break; }
    let on = dash_len(2u * k);
    let c = acc + on * 0.5;
    let q = ph - total * round((ph - c) / total);
    best = min(best, abs(q - c) - on * 0.5);
    acc += on + dash_len(2u * k + 1u);
  }
  return best;
}

// ---- dots: the exact area of an ellipse inside a pixel ----
fn arg2(p: vec2f, q: vec2f) -> f32 { return atan2(p.x * q.y - p.y * q.x, dot(p, q)); }
// the signed area of the unit disc ∩ the triangle (0, p, q): sectors where the edge pq runs outside the disc, the
// triangle where it runs inside (the circle–polygon intersection of KACTL)
fn disc_tri(p: vec2f, q: vec2f) -> f32 {
  let pp = dot(p, p);
  let qq = dot(q, q);
  if (pp < 1e-14 || qq < 1e-14) { return 0.0; }
  let d = q - p;
  let dd = dot(d, d);
  let a = dot(d, p) / dd;
  let b = (pp - 1.0) / dd;
  let det = a * a - b;
  if (det <= 0.0) { return 0.5 * arg2(p, q); }
  let sq = sqrt(det);
  let s = max(0.0, -a - sq);
  let t = min(1.0, -a + sq);
  if (t < 0.0 || s >= 1.0) { return 0.5 * arg2(p, q); }
  let u = p + d * s;
  let v = p + d * t;
  return 0.5 * arg2(p, u) + 0.5 * (u.x * v.y - u.y * v.x) + 0.5 * arg2(v, q);
}
fn to_disc(v: vec2f, cs: vec2f, k: vec2f) -> vec2f { return vec2f(v.x * cs.x + v.y * cs.y, v.y * cs.x - v.x * cs.y) * k; }
// the share of the pixel round q an ellipse covers (centre e.xy, radii e.zw, tilt cs = (cos, sin)): the pixel's corners
// taken into the ellipse's own frame, where it is the unit disc, the disc ∩ quad area there, scaled back. Exact at any size.
fn dot_cov(q: vec2f, e: vec4f, cs: vec2f) -> f32 {
  let c = q - e.xy;
  if (length(c) > max(e.z, e.w) + 0.75) { return 0.0; }
  let k = vec2f(1.0 / e.z, 1.0 / e.w);
  let p0 = to_disc(c + vec2f(-0.5, -0.5), cs, k);
  let p1 = to_disc(c + vec2f(0.5, -0.5), cs, k);
  let p2 = to_disc(c + vec2f(0.5, 0.5), cs, k);
  let p3 = to_disc(c + vec2f(-0.5, 0.5), cs, k);
  if (max(max(dot(p0, p0), dot(p1, p1)), max(dot(p2, p2), dot(p3, p3))) <= 1.0) { return 1.0; }
  let area = disc_tri(p0, p1) + disc_tri(p1, p2) + disc_tri(p2, p3) + disc_tri(p3, p0);
  return saturate(abs(area) * e.z * e.w);
}

// ---- gamma: coverage as display-space alpha (Processing, Java2D, Canvas2D blend antialiased edges in sRGB) ----
fn pen_lin(s: f32) -> f32 { return select(pow((s + 0.055) / 1.055, 2.4), s / 12.92, s <= 0.04045); }
fn pen_srgb(l: f32) -> f32 { return select(1.055 * pow(max(l, 1e-9), 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308); }
// a light pen over a dark ground shows a × pen in sRGB; a dark pen over a light ground 1 − a × (1 − pen); the linear
// alpha that lands there
fn gamma_alpha(a: f32, c: vec3f) -> f32 {
  let m = saturate(max(max(c.r, c.g), c.b));
  let ms = pen_srgb(m);
  let x = saturate(a);
  if (m >= 0.214) { return pen_lin(x * ms) / max(m, 1e-6); }
  return (1.0 - pen_lin(1.0 - x * (1.0 - ms))) / max(1.0 - m, 1e-6);
}
// coverage × the pen → premultiplied colour
fn ink_out(cov: f32, col: vec4f) -> vec4f {
  var al = cov * col.a;
  if (U.gamma > 0.5) { al = gamma_alpha(al, col.rgb); }
  return vec4f(col.rgb * al, al);
}

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let q = i.clip.xy;
  let code = u32(i.info.w + 0.5);
  if ((code & CODE_DOT) != 0u) {
    let dc = dot_cov(q, i.ab, i.h.xy);
    if (dc <= 0.0) { discard; }
    return ink_out(dc, i.colA);
  }
  let a = i.ab.xy;
  let b = i.ab.zw;
  let kA = code & 3u;
  let kB = (code >> 2u) & 3u;
  let closed = (code & 16u) != 0u;
  let dir = i.dir.xy;
  let L = max(dot(b - a, dir), 0.0);
  let rel = q - a;
  let x = dot(rel, dir);
  let y = dot(rel, vec2f(-dir.y, dir.x));
  let tc = select(0.0, clamp(x / L, 0.0, 1.0), L > 1e-6);
  let rraw = mix(i.rs.x, i.rs.y, tc);
  let rmin = 0.5 * U.hairline;
  let fade = saturate(rraw / rmin);              // thinner than the hairline: drawn at the hairline, fainter
  let r = max(rraw, rmin);
  // at a join each segment leaves the far side of the mirror line to its neighbour wherever the neighbour lies (along
  // its span, or round the joint itself): overlapping ink is laid exactly once, and nothing is left undrawn when a
  // short neighbour ends early. (The neighbour's direction comes back from the mirror normal: du + dv = 2·cos(θ/2)·h.)
  if (kA != KCAP && dot(q - a, i.h.xy) < 0.0) {
    let du = 2.0 * i.info.x * i.h.xy - dir;
    let back = dot(a - q, du);
    let rj = select(r, r / max(i.info.x, 1e-3), kA == KMITER) + 1.5;
    if ((back >= 0.0 && back <= i.dir.z) || dot(q - a, q - a) <= rj * rj) { discard; }
  }
  if (kB != KCAP && dot(q - b, i.h.zw) >= 0.0) {
    let dv = 2.0 * i.info.y * i.h.zw - dir;
    let fwd = dot(q - b, dv);
    let rj = select(r, r / max(i.info.y, 1e-3), kB == KMITER) + 1.5;
    if ((fwd >= 0.0 && fwd <= i.dir.w) || dot(q - b, q - b) <= rj * rj) { discard; }
  }
  // distance from the centreline and the direction it is measured in: round joins measure from the joint itself
  let xc = clamp(x, 0.0, L);
  var c = abs(y);
  var nd = vec2f(-dir.y, dir.x);
  if ((x < 0.0 && kA == KROUND) || (x > L && kB == KROUND)) { let off = rel - dir * xc; c = length(off); nd = safe_dir(off, nd); }
  // arc length here (perspective-correct along a world segment, extrapolated past its ends)
  let ds = i.rs.w - i.rs.z;
  let tp = tc * i.win.z / max((1.0 - tc) * i.win.w + tc * i.win.z, 1e-12);
  let s = i.rs.z + ds * tp + (x - xc) * select(1.0, ds / L, L > 1e-6);
  // along the path: the open ends, the trim window, the dashes; each end takes the cap
  var da = -1e9;
  if (!closed) { da = max(-s, s - i.info.z); }
  if (i.win.x > -1e29) { da = max(da, max(i.win.x - s, s - i.win.y)); }
  if (U.dashN > 0.5 && U.dashTotal > 0.0) { da = max(da, dash_sd(s)); }
  // coverage: the band round the centreline, cut by the ends (butt: at the end, square: r past it, round: the
  // pen's disc; the path's own cap or the system's), and by bevel planes at bevelled joins
  let capk = (code >> 6u) & 3u;
  var cov: f32;
  if (capk == 1u && da > 0.0) { cov = band_cov(length(vec2f(da, c)), r, safe_dir(dir * da + nd * c, nd)); }
  else {
    cov = band_cov(c, r, nd);
    if (capk == 0u) { cov *= edge_cov(-da, dir); }
    else if (capk == 2u) { cov *= edge_cov(r - da, dir); }
  }
  if (x < 0.0 && kA == KBEVEL) { cov *= edge_cov(r * i.info.x - dot(q - a, i.m.xy), i.m.xy); }
  if (x > L && kB == KBEVEL) { cov *= edge_cov(r * i.info.y - dot(q - b, i.m.zw), i.m.zw); }
  cov *= fade;
  if (cov <= 0.0) { discard; }
  return ink_out(cov, mix(i.colA, i.colB, tc));
}
`;

// a read-only storage buffer behind a guard header, written once through a mapping, admitted against the tier's
// GPU budget, rebuilt after device loss
class StorageBytes {
  constructor(engine, label, bytes) {
    this.engine = engine; this.label = label; this.bytes = bytes;
    this.guardBytes = engine.guard ? engine.guard.admitBytes(bytes.byteLength, label) : 0;   // refused before allocating when over budget
    this.recreate(engine.device);
    engine.registry.track(this);
  }
  recreate(device) {
    this.gpu = device.createBuffer({ label: this.label, size: Math.ceil(this.bytes.byteLength / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    new Uint8Array(this.gpu.getMappedRange()).set(new Uint8Array(this.bytes));
    this.gpu.unmap();
  }
  destroy() { this.gpu?.destroy(); this.engine.registry.untrack(this); this.engine.guard?.releaseBytes(this.guardBytes); this.guardBytes = 0; }
}

const sameData = (a, b) => {
  if (a === b) return true;
  if (typeof a !== typeof b || a == null || b == null) return false;
  if (typeof a !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sameData(a[i], b[i])) return false; return true; }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!sameData(a[k], b[k])) return false;
  return true;
};
// even-length dash list (SVG repeats an odd one), at most 8 values; [] = solid
function dashPattern(dash) {
  if (dash == null || dash === 0) return [];
  let d = list(dash);
  if (!d.every((v) => isNum(v) && v >= 0)) throw new Error(`strokes: dash must be lengths ≥ 0, got ${JSON.stringify(dash)}`);
  if (d.length % 2) d = d.concat(d);
  if (d.length > 8) throw new Error(`strokes: dash takes at most 8 lengths (4 on/off pairs), got ${d.length}`);
  return d.reduce((s, v) => s + v, 0) > 0 ? d : [];
}
// { translate, rotate, scale, origin } (2D: rotate in degrees; 3D: rotate [x, y, z] degrees) or a 4×4 matrix
// (16 numbers, column-major) → column-major mat4
export function strokeTransform(t, world) {
  if (t == null) return mat4.create();
  if ((Array.isArray(t) || ArrayBuffer.isView(t)) && t.length === 16) return Float32Array.from(t);
  const tr = [t.translate?.[0] ?? 0, t.translate?.[1] ?? 0, t.translate?.[2] ?? 0];
  const sc = Array.isArray(t.scale) ? [t.scale[0], t.scale[1] ?? t.scale[0], t.scale[2] ?? 1] : [t.scale ?? 1, t.scale ?? 1, world ? t.scale ?? 1 : 1];
  const o = [t.origin?.[0] ?? 0, t.origin?.[1] ?? 0, t.origin?.[2] ?? 0];
  const q = quat.create();
  if (Array.isArray(t.rotate)) quat.fromEuler(q, (t.rotate[0] ?? 0) * D2R, (t.rotate[1] ?? 0) * D2R, (t.rotate[2] ?? 0) * D2R);
  else if (t.rotate) quat.fromAxisAngle(q, [0, 0, 1], t.rotate * D2R);
  const m = mat4.compose(mat4.create(), [o[0] + tr[0], o[1] + tr[1], o[2] + tr[2]], q, sc);
  return mat4.multiply(m, m, mat4.translation(mat4.create(), [-o[0], -o[1], -o[2]]));
}
function validate(o) {
  if (!SPACES.includes(o.space)) throw new Error(`strokes: space must be pixels or world, got "${o.space}"`);
  if (!(o.join in JOINS)) throw new Error(`strokes: join must be round, miter or bevel, got "${o.join}"`);
  if (!(o.cap in CAPS)) throw new Error(`strokes: cap must be butt, round or square, got "${o.cap}"`);
  if (!(o.blend in BLENDS)) throw new Error(`strokes: blend must be alpha, additive or max, got "${o.blend}"`);
  if (o.pace !== 'even' && o.pace !== 'length') throw new Error(`strokes: pace must be even or length, got "${o.pace}"`);
  for (const k of ['width', 'weight', 'opacity', 'hairline', 'miterLimit', 'stagger', 'dashOffset', 'seed', 'depthBias']) {
    if (o[k] != null && !isNum(o[k])) throw new Error(`strokes: ${k} must be a number, got ${JSON.stringify(o[k])}`);
  }
  if (o.width < 0) throw new Error(`strokes: width must be ≥ 0, got ${o.width}`);
  if (o.stage && !(o.stage[0] > 0 && o.stage[1] > 0)) throw new Error(`strokes: stage must be [width, height] in px, got ${JSON.stringify(o.stage)}`);
  if (!(o.gamma in GAMMAS)) throw new Error(`strokes: gamma must be linear or srgb, got "${o.gamma}"`);
  checkMotionKeys(o.each, 'each');
  perTables(o.per);
  dashPattern(o.dash);
}

// motion: { clock, drivers, source } for per-element values from the start (a document passes its first clock, its
// drivers and the spec as written)
export function strokes(engine, opts = {}, motion = {}) { return new Strokes(engine, opts, motion); }

export class Strokes {
  constructor(engine, opts = {}, { clock = null, drivers = null, source = null } = {}) {
    this.engine = engine;
    this.opts = { ...STROKE_DEFAULTS, ...opts };
    this.label = this.opts.label ?? 'strokes';
    validate(this.opts);
    this.pipes = new Map(); this.module = null; this._bg = null; this._bgGen = -1;
    this.layoutSpec = [{ buffer: 'uniform', dynamic: true, minSize: STROKE_PARAMS.size }, { buffer: 'read-only-storage', visibility: 'vertex' }, { buffer: 'read-only-storage', visibility: 'vertex' }, { buffer: 'read-only-storage', visibility: 'vertex' }];
    this.layout = engine.layouts.get(this.layoutSpec, 'strokes/layout');
    // per-element motion: read from the options (or, in a document, the spec as written), with this clock and drivers
    this.motionSource = source; this.motionDrivers = drivers; this.clock = clock; this.ownDrivers = null;
    this.motionLive = motionIsLive(source ?? this.opts);
    this.build();
    engine.onRestore?.(() => { this.pipes.clear(); this.module = null; this._bg = null; this.layout = engine.layouts.get(this.layoutSpec, 'strokes/layout'); });
  }

  // CPU geometry → storage buffers (only when the drawing itself changes): points, paths, and a motion record per element
  build() {
    const g = buildStrokeGeometry(this.opts);
    this.geometry = g;
    this.elements = g.elements;
    this.stats = { paths: g.pathCount, elements: g.elements.length, dots: g.dots, points: g.pointCount, segments: g.segments, triangles: g.triangles, length: +g.totalLength.toFixed(3) };
    this.bounds = g.bounds;
    this.motionBytes = new ArrayBuffer(GUARD + Math.max(1, g.elements.length) * MOTION_BYTES);
    this.motionF32 = new Float32Array(this.motionBytes);
    // live values wait for a clock (the first animate(t), or the first draw): until then every record is at rest
    if (this.motionLive && !this.clock) { computeMotion(this.motionF32, this.elements, {}, { world: this.opts.space === 'world' }); this.motionStale = true; }
    else this.updateMotion();
    this.pointsBuf?.destroy(); this.pathsBuf?.destroy(); this.motionBuf?.destroy();
    this.pointsBuf = new StorageBytes(this.engine, `${this.label}/points`, g.points);
    this.pathsBuf = new StorageBytes(this.engine, `${this.label}/paths`, g.paths);
    this.motionBuf = new StorageBytes(this.engine, `${this.label}/motion`, this.motionBytes);   // its bytes stay live: a restore uploads the latest
    this.motionDirty = false;
    this._bg = null;
  }

  // every element's motion record from the source, this clock and these drivers (the CPU side; draw() uploads it)
  updateMotion() {
    computeMotion(this.motionF32, this.elements, this.motionSource ?? this.opts, {
      world: this.opts.space === 'world', clock: this.clock ?? ZERO_CLOCK,
      drivers: this.motionDrivers ?? (this.ownDrivers ??= new DriverSet({ seed: this.opts.seed ?? 0 })),
    });
    this.motionStale = false;
    this.motionDirty = true;
  }

  // numbers change freely every frame; the drawing (paths, svg, generate, dots, space, resample, smoothing) rebuilds,
  // but not when only what moves changed (an item's offset, rotate, scale, origin, width, opacity, trim, colour)
  set(partial = {}) {
    if (!partial) return this;
    let rebuild = false;
    for (const k of GEOMETRY_KEYS) if (k in partial && !sameGeometry(k, this.opts[k], partial[k])) { rebuild = true; break; }
    const next = { ...this.opts, ...partial };
    if (partial.tremor && this.opts.tremor && typeof partial.tremor === 'object') next.tremor = { ...this.opts.tremor, ...partial.tremor };
    validate(next);
    this.opts = next;
    const moves = 'each' in partial || 'per' in partial || ITEM_KINDS.some((k) => k in partial);
    if (moves && !this.motionSource) this.motionLive = motionIsLive(next);
    if (rebuild) this.build();
    else if (moves) this.motionStale = true;
    return this;
  }

  // this frame's clock for the per-element drivers and functions (documents call it from render; a code piece whose
  // `each` or items hold drivers or functions of (i, n, t) calls it every frame); drivers: a DriverSet (the piece's)
  animate(clock, { drivers = null } = {}) {
    this.clock = clock ?? null;
    if (drivers) this.motionDrivers = drivers;
    if (this.motionLive) this.motionStale = true;
    return this;
  }
  // per-element values from the spec as written (a document's drivers unresolved) instead of the resolved options
  motionFrom(source) {
    this.motionSource = source ?? null;
    this.motionLive = motionIsLive(source ?? this.opts);
    this.motionStale = true;
    return this;
  }

  pipeline(format, depth) {
    const blend = this.opts.blend;
    const key = `${format}|${blend}|${depth ? 1 : 0}`;
    let p = this.pipes.get(key);
    if (p) return p;
    const e = this.engine;
    this.module ??= e.shaders.module(STROKES_WGSL, 'strokes');
    p = e.shaders.renderPipeline({
      label: `strokes/${blend}`, layouts: [e.frameLayout, this.layout],
      vertex: { module: this.module, entry: 'vs', buffers: [] },
      fragment: { module: this.module, entry: 'fs', targets: [{ format, blend: Blend[BLENDS[blend]] }] },
      primitive: { topology: 'triangle-strip', cullMode: 'none' },
      depthStencil: depth ? { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' } : undefined,
    });
    this.pipes.set(key, p);
    return p;
  }

  bindGroup() {
    const e = this.engine;
    if (this._bg && this._bgGen === e.bindGeneration) return this._bg;
    const g = this.geometry;
    this._bg = e.device.createBindGroup({ label: `${this.label}/bind`, layout: this.layout, entries: [
      { binding: 0, resource: { buffer: e.uniforms.gpu, offset: 0, size: STROKE_PARAMS.size } },
      { binding: 1, resource: { buffer: this.pointsBuf.gpu, offset: GUARD, size: Math.max(1, g.pointCount) * PT_BYTES } },
      { binding: 2, resource: { buffer: this.pathsBuf.gpu, offset: GUARD, size: Math.max(1, g.pathCount) * PATH_BYTES } },
      { binding: 3, resource: { buffer: this.motionBuf.gpu, offset: GUARD, size: Math.max(1, this.elements.length) * MOTION_BYTES } },
    ] });
    this._bgGen = e.bindGeneration;
    return this._bg;
  }

  // the uniform values for a target of W × H pixels
  uniformValues(W, H) {
    const o = this.opts, g = this.geometry;
    const scale = o.stage ? W / o.stage[0] : 1;
    const col = rgba(o.color), dash = dashPattern(o.dash), d8 = [...dash, 0, 0, 0, 0, 0, 0, 0, 0];
    const tr = { amp: 0, wavelength: 60, jitter: 0.25, boil: 0, weight: 0, ...(o.tremor ?? {}) };
    const tp = Array.isArray(o.taper) ? o.taper : [o.taper ?? 0, o.taper ?? 0];
    const trim = Array.isArray(o.trim) ? o.trim : [0, o.trim ?? 1];
    const m = strokeTransform(o.transform, o.space === 'world');
    return {
      tsize: [W, H], scale, space: o.space === 'world' ? 1 : 0,
      color: col.slice(0, 3), opacity: (o.opacity ?? 1) * col[3],
      width: o.width, weight: o.weight ?? 1, hairline: o.hairline ?? 1, join: JOINS[o.join],
      taper: tp, cap: CAPS[o.cap], miterLimit: o.miterLimit ?? 4,
      tremor: [tr.amp, tr.wavelength, tr.jitter, tr.boil], tremorWeight: tr.weight, gamma: GAMMAS[o.gamma] ?? 0, pad2: 0, pad3: 0,
      dashA: d8.slice(0, 4), dashB: d8.slice(4, 8), dashN: dash.length, dashTotal: dash.reduce((s, v) => s + v, 0), dashOffset: o.dashOffset ?? 0, seed: o.seed ?? 0,
      trim: [trim[0] ?? 0, trim[1] ?? 1], stagger: clamp(o.stagger ?? 0, 0, 1), pace: o.pace === 'length' ? 1 : 0,
      pathCount: g.pathCount, totalLength: g.totalLength, depthBias: o.depthBias ?? 0, pad0: 0,
      xf0: [m[0], m[1], m[2], m[3]], xf1: [m[4], m[5], m[6], m[7]], xf2: [m[8], m[9], m[10], m[11]], xf3: [m[12], m[13], m[14], m[15]],
    };
  }

  // record the draw inside a render pass. width / height: the pass's target (the graph's frame by default);
  // format: its texture format; depth: true when the pass has a depth attachment (world strokes are then hidden
  // behind nearer surfaces)
  draw(pass, { width, height, format = this.opts.format, depth = false } = {}) {
    const g = this.geometry;
    if (!g.pointCount) return;
    const e = this.engine;
    const W = width ?? e.width, H = height ?? e.height;
    // the elements' motion, when something moved: computed now and written ahead of this frame's draws
    if (this.motionStale) this.updateMotion();
    if (this.motionDirty) {
      e.device.queue.writeBuffer(this.motionBuf.gpu, GUARD, this.motionBytes, GUARD, Math.max(1, this.elements.length) * MOTION_BYTES);
      this.motionDirty = false;
    }
    // draw() runs while the frame is being recorded, after the ring's flush: write this slice directly, and refuse
    // to grow the ring mid-frame (that would destroy a buffer the frame already uses)
    if (e.uniforms.head + STROKE_PARAMS.size + 256 > e.uniforms.size) throw new Error(`${this.label}: the uniform ring is full this frame; draw fewer stroke systems`);
    const u = e.uniform(STROKE_PARAMS.size);
    STROKE_PARAMS.write(u.f32, this.uniformValues(W, H), u.u32);
    e.device.queue.writeBuffer(e.uniforms.gpu, u.offset, e.uniforms.cpu, u.offset, u.size);
    pass.setPipeline(this.pipeline(format, depth));
    pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]);
    pass.setBindGroup(1, this.bindGroup(), [u.offset]);
    pass.draw(4, g.pointCount);
    e.stats.draws++;
  }

  // a pass of its own: into target (a graph handle), over what is there (load) or cleared to `clear`. depth: a depth
  // handle drawn earlier (world strokes then hide behind nearer surfaces), or a depth attachment { handle, load, clear }
  render(graph, { target, depth = null, load = 'load', clear = [0, 0, 0, 0], name = null } = {}) {
    if (!target) throw new Error(`${this.label}.render: needs { target } (a graph texture handle)`);
    const c = Array.isArray(clear) ? { r: clear[0] ?? 0, g: clear[1] ?? 0, b: clear[2] ?? 0, a: clear[3] ?? 1 } : clear;
    const io = { color: [{ handle: target, load, clear: c }] };
    if (depth) io.depth = depth.handle ? { load: 'load', ...depth } : { handle: depth, load: 'load' };
    graph.pass(name ?? `strokes: ${this.label}`, io, (pass) => this.draw(pass, { width: target.width, height: target.height, format: target.format, depth: !!depth }));
    return target;
  }

  // the system as data (the drawing summarised, the numbers as they are)
  describe() {
    const { paths, svg, generate: gen, dots, ...rest } = this.opts;
    return { type: 'strokes', ...rest, paths: list(paths).length, svg: list(svg).length, dots: list(dots).length, generate: list(gen), moving: this.motionLive, stats: this.stats, bounds: this.bounds };
  }

  // one element's motion record as numbers (tests and tools): { rows, width, alpha, trim, color }
  motionOf(e) {
    const f = this.motionF32, o = GUARD / 4 + e * MOTION_FLOATS;
    if (this.motionStale) this.updateMotion();
    return { rows: [...f.slice(o, o + 12)], width: f[o + 12], alpha: f[o + 13], trim: [f[o + 14], f[o + 15]], color: f[o + 19] > 0.5 ? [f[o + 16], f[o + 17], f[o + 18]] : null };
  }

  destroy() { this.pointsBuf?.destroy(); this.pathsBuf?.destroy(); this.motionBuf?.destroy(); this.pointsBuf = this.pathsBuf = this.motionBuf = null; }
}

// The document system: registerSystemType('strokes', strokesSystem). The spec is strokes() options as data (plus
// "into" and the rest the document reads); the drawing is written in the document's pixels (stage = width × height,
// so every tier draws the same picture) and `occlude: true` hides world strokes behind nearer surfaces drawn before
// them. set() takes the live values (trim, dashOffset, width, opacity, color, tremor, transform …) every frame; the
// per-element values (`each`, an item's offset, rotate, scale, width, opacity, trim, colour) are read from the spec as
// written (raw) once per element in render, with i and n among the parameters, through the document's drivers.
export function strokesSystem(ctx, spec, { name = 'strokes', raw = null, t0 = null } = {}) {
  const { occlude = false, into, type, ...opts } = spec;
  let source = null;
  if (raw) { const { occlude: _o, into: _i, type: _t, ...src } = raw; source = src; }
  const s = strokes(ctx.engine, { stage: [ctx.baseWidth ?? ctx.width, ctx.baseHeight ?? ctx.height], label: name, ...opts }, { clock: t0, drivers: ctx.drivers ?? null, source });
  return {
    strokes: s,
    depth: !!occlude,
    set(live) { if (live) { const { occlude: _o, into: _i, type: _t, ...rest } = live; s.set(rest); } },
    render(graph, { target, depth = null, load = 'load', clear, t = null }) {
      if (t) s.animate(t, { drivers: ctx.drivers ?? null });
      s.render(graph, { target, depth, load, clear, name: `strokes: ${name}` });
    },
    describe: () => s.describe(),
    destroy: () => s.destroy(),
  };
}
