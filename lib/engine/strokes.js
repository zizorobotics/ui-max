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

// SVG path data → [{ points: [[x, y], …], closed }] in output pixels, within `tolerance` of the true curves
export function flattenSvg(d, { tolerance = 0.25, ...place } = {}) {
  const M = placementMatrix(place);
  const tol = Math.max(1e-6, tolerance / Math.max(affScale(M), 1e-12));
  return svgSubpaths(d).map((sp) => {
    const pts = [sp.start];
    let cur = sp.start;
    for (const g of sp.segs) {
      if (g.k === 'L') pts.push(g.p);
      else if (g.k === 'C') cubicPoints(cur, g.c1, g.c2, g.p, tol, pts);
      else if (g.k === 'Q') quadPoints(cur, g.c, g.p, tol, pts);
      else arcPoints(cur, g, tol, pts);
      cur = g.p;
    }
    return { points: pts.map((p) => affApply(M, p)), closed: sp.closed };
  });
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
    doc: 'concentric circles, count of them from inner (default radius/count) to radius',
    defaults: { center: [0, 0], count: 8, radius: 200, inner: null },
    make(o, tol) {
      const n = Math.max(1, Math.round(o.count)), r0 = o.inner ?? o.radius / n, out = [];
      for (let k = 0; k < n; k++) out.push(...GENERATORS.circle.make({ ...GENERATORS.circle.defaults, center: o.center, radius: n === 1 ? o.radius : r0 + (o.radius - r0) * k / (n - 1) }, tol));
      return out;
    },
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

// generate(spec) → [{ points, closed, layout, style }]: spec = { shape, …numbers, width?, color?, opacity? }
export function generate(spec, { tolerance = 0.25 } = {}) {
  const g = GENERATORS[spec?.shape];
  if (!g) throw new Error(`strokes.generate: unknown shape "${spec?.shape}" (known: ${Object.keys(GENERATORS).join(', ')})`);
  const o = { ...g.defaults, ...spec };
  const style = { width: spec.width, color: spec.color, opacity: spec.opacity, closed: spec.closed, arrow: spec.arrow, arrowSize: spec.arrowSize, arrowAngle: spec.arrowAngle, arrowFill: spec.arrowFill };
  return g.make(o, spec.tolerance ?? tolerance).map((p) => ({ ...p, style }));
}
// the vocabulary, for bots and tools: [{ shape, doc, defaults }]
export function listGenerators() { return Object.entries(GENERATORS).map(([shape, g]) => ({ shape, doc: g.doc, defaults: g.defaults })); }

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
  return { a, closed: !!closed, width: style.width, color: style.color, opacity: style.opacity };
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

// every input of the options → one list of finished paths (order: paths, svg, generate; arrowheads after their path)
export function collectPaths(opts = {}) {
  const world = opts.space === 'world';
  const tol = opts.tolerance ?? (world ? 0.002 : 0.25);
  const out = [];
  // a path, then its arrowheads (the item's arrow options over the system's)
  const add = (p, style = {}) => {
    out.push(p);
    const a = { arrow: style.arrow ?? opts.arrow, arrowSize: style.arrowSize ?? opts.arrowSize, arrowAngle: style.arrowAngle ?? opts.arrowAngle, arrowFill: style.arrowFill ?? opts.arrowFill };
    if (a.arrow && !world) out.push(...arrowPaths(p, a, { width: style.width, color: style.color, opacity: style.opacity }, style.width ?? opts.width ?? STROKE_DEFAULTS.width));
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
    add(p, obj ? item : {});
  });
  list(opts.svg).forEach((it, i) => {
    const items = typeof it === 'string' ? [{ d: it }] : list(it?.d).map((d) => ({ ...it, d }));
    for (const s of items) for (const sp of flattenSvg(s.d, { tolerance: tol, viewBox: s.viewBox, rect: s.rect, fit: s.fit, translate: s.translate, scale: s.scale, rotate: s.rotate, origin: s.origin, matrix: s.matrix })) {
      add(pathFrom(sp.points, { closed: sp.closed, layout: 'xy', world }, s, `svg[${i}]`), s);
    }
  });
  list(opts.generate).forEach((g, i) => {
    for (const p of generate(g, { tolerance: tol })) add(pathFrom(p.points, { closed: p.style.closed ?? p.closed, layout: p.layout ?? 'xy', world }, p.style, `generate[${i}] (${g.shape})`), p.style);
  });
  return out;
}

const GUARD = 256;                  // bytes in front of each storage buffer: on this machine stray words land at the start of fresh buffers
const PT_BYTES = 32, PATH_BYTES = 48;
const FLAG_CLOSED = 1, FLAG_COLOR = 2;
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
//   points: 32 bytes each (x, y, z, s, pressure, path index, colour as 4 halves); paths: 48 bytes each (colour,
//   first point, count, flags, width, length, length before it, index); both behind a 256-byte guard.
export function buildStrokeGeometry(opts = {}) {
  const world = opts.space === 'world';
  const tr = opts.tremor;
  const spacing = opts.resample ?? (tr ? (world ? (tr.wavelength ?? 60) / 12 : clamp((tr.wavelength ?? 60) / 12, 1, 8)) : 0);
  const paths = collectPaths(opts).map((p) => finishPath(p, spacing)).filter(Boolean);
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
      for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p.a[s + c]); hi[c] = Math.max(hi[c], p.a[s + c]); }
    }
    const own = p.color != null, col = own ? rgba(p.color) : [1, 1, 1, 1], q = pi * 12;
    qf[q] = col[0]; qf[q + 1] = col[1]; qf[q + 2] = col[2]; qf[q + 3] = col[3] * (p.opacity ?? 1);
    qu[q + 4] = k; qu[q + 5] = p.n; qu[q + 6] = (p.closed ? FLAG_CLOSED : 0) | (own ? FLAG_COLOR : 0);
    qf[q + 7] = p.width ?? 0; qf[q + 8] = p.len; qf[q + 9] = before; qf[q + 10] = pi; qf[q + 11] = 0;
    k += p.n; before += p.len; segments += p.n - 1;
  });
  return {
    points, paths: pathBytes, pointCount, pathCount: paths.length, segments, triangles: 2 * segments, totalLength: before,
    bounds: pointCount ? (world ? [...lo, ...hi] : [lo[0], lo[1], hi[0], hi[1]]) : null,
    list: paths.map((p) => ({ points: p.n, closed: p.closed, length: p.len })),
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

// ---- the GPU side ---------------------------------------------------------------------------------------
const JOINS = { round: 1, miter: 2, bevel: 3 };
const CAPS = { butt: 0, round: 1, square: 2 };
const BLENDS = { alpha: 'premultiplied', additive: 'additive', max: 'max' };
const SPACES = ['pixels', 'world'];
const GEOMETRY_KEYS = ['paths', 'svg', 'generate', 'space', 'resample', 'tolerance', 'smooth', 'tension', 'bias', 'arrow', 'arrowSize', 'arrowAngle', 'arrowFill'];
export const STROKE_DEFAULTS = {
  space: 'pixels', width: 1.5, weight: 1, color: [1, 1, 1], opacity: 1, join: 'round', cap: 'round', miterLimit: 4,
  blend: 'alpha', hairline: 1, taper: 0, tremor: null, dash: null, dashOffset: 0, trim: [0, 1], stagger: 0, pace: 'even',
  seed: 0, transform: null, stage: null, depthBias: 0, format: 'rgba16float',
};

export const STROKE_PARAMS = packParams({
  tsize: [0, 0], scale: 1, space: 0,
  color: [1, 1, 1], opacity: 1,
  width: 1.5, weight: 1, hairline: 1, join: 1,
  taper: [0, 0], cap: 1, miterLimit: 4,
  tremor: [0, 60, 0.25, 0],
  tremorWeight: 0, pad1: 0, pad2: 0, pad3: 0,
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
struct PathRec { color: vec4f, first: u32, count: u32, flags: u32, width: f32, len: f32, before: f32, index: f32, pad: f32 };
@group(1) @binding(1) var<storage, read> PTS: array<Pt>;
@group(1) @binding(2) var<storage, read> PATHS: array<PathRec>;

const KCAP: u32 = 0u;
const KROUND: u32 = 1u;
const KMITER: u32 = 2u;
const KBEVEL: u32 = 3u;
const WMIN: f32 = 1e-4;     // clip w below this is behind the camera

struct VOut {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(flat) ab: vec4f,     // the segment's ends, target pixels
  @location(1) @interpolate(flat) h: vec4f,      // mirror-line normals at a (xy) and b (zw)
  @location(2) @interpolate(flat) m: vec4f,      // outer miter directions at a and b (bevel planes)
  @location(3) @interpolate(flat) rs: vec4f,     // radius at a, b (px); arc length at a, b (path units)
  @location(4) @interpolate(flat) colA: vec4f,   // colour × opacity at a
  @location(5) @interpolate(flat) colB: vec4f,
  @location(6) @interpolate(flat) info: vec4f,   // cos(turn/2) at a, at b; path length; end kinds + closed
  @location(7) @interpolate(flat) win: vec4f,    // trim window [from, to] in path units; clip w at a, b
  @location(8) @interpolate(flat) dir: vec4f,    // the segment's unit direction
};
struct Join { h: vec2f, m: vec2f, cosHalf: f32, kind: u32 };

fn target_px() -> vec2f { return select(U.tsize, F.res, U.tsize.x <= 0.0); }
fn xform(p: vec3f) -> vec3f { return (mat4x4f(U.xf0, U.xf1, U.xf2, U.xf3) * vec4f(p, 1.0)).xyz; }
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
// half the pen's width at a point: system or path width, × weight × pressure, narrowed by the taper at open ends
fn radius_at(pressure: f32, s: f32, rec: PathRec, closed: bool) -> f32 {
  let w = select(U.width, rec.width, rec.width > 0.0) * U.weight;
  var r = 0.5 * w * max(pressure, 0.0) * U.scale;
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
// how far the quad reaches past a segment end: the cap or join, plus the antialiasing fringe
fn end_extent(j: Join, r: f32) -> f32 {
  if (j.kind == KMITER) { let c = max(j.cosHalf, 1e-3); return r * sqrt(max(1.0 - c * c, 0.0)) / c + 1.5; }
  if (j.kind == KCAP && u32(U.cap + 0.5) == 0u) { return 1.5; }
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
  // this path's share of the trim: stagger spreads the paths over trim's 0..1 (evenly, or by length: a plotter's pace)
  let np = max(U.pathCount, 1.0);
  var off = U.stagger * rec.index / np;
  var dur = 1.0 - U.stagger + U.stagger / np;
  if (U.pace > 0.5) {
    let tot = max(U.totalLength, 1e-9);
    off = U.stagger * rec.before / tot;
    dur = 1.0 - U.stagger + U.stagger * rec.len / tot;
  }
  let t0 = saturate((U.trim.x - off) / max(dur, 1e-9));
  let t1 = saturate((U.trim.y - off) / max(dur, 1e-9));
  if (t1 <= t0) { return o; }
  // the six points around this segment (j-2 .. j+3) in target pixels; the segment's own two ends keep their arc
  // length (at a closed path's seam one end is 0, the other the full length)
  var P: array<vec4f, 6>;
  var S: array<f32, 6>;
  var PR: array<f32, 6>;
  for (var k = 0; k < 6; k++) {
    var idx = wrap_index(j - 2 + k, first, last, closed);
    if (k == 2 || k == 3) { idx = u32(j - 2 + k); }
    let p = PTS[idx];
    P[k] = project(p.pos);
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
  let ra = radius_at(PR[2], S[2], rec, closed) * weight_at(S[2], rec.len, closed, pseed);
  let rb = radius_at(PR[3], S[3], rec, closed) * weight_at(S[3], rec.len, closed, pseed);
  let rmin = 0.5 * U.hairline;
  let rq = max(max(ra, rb), rmin) + 1.5;
  let ea = end_extent(JA, max(ra, rmin));
  let eb = end_extent(JB, max(rb, rmin));
  let L = length(b - a);
  let cx = select(-ea, L + eb, (vi & 1u) == 1u);
  let cy = select(-rq, rq, (vi & 2u) == 2u);
  let pxy = a + dseg * cx + vec2f(-dseg.y, dseg.x) * cy;
  let ts = target_px();
  let zt = select(0.0, clamp(cx / L, 0.0, 1.0), L > 1e-6);
  o.clip = vec4f(pxy.x / ts.x * 2.0 - 1.0, 1.0 - pxy.y / ts.y * 2.0, saturate(mix(P[2].z, P[3].z, zt) + U.depthBias), 1.0);
  o.ab = vec4f(a, b);
  o.h = vec4f(JA.h, JB.h);
  o.m = vec4f(JA.m, JB.m);
  o.rs = vec4f(ra, rb, S[2], S[3]);
  let base = select(U.color, rec.color.rgb, (rec.flags & 2u) != 0u);
  let op = U.opacity * rec.color.a;
  let ca = unpack_col(pt.col);
  let cb = unpack_col(PTS[u32(j + 1)].col);
  o.colA = vec4f(base * ca.rgb, op * ca.a);
  o.colB = vec4f(base * cb.rgb, op * cb.a);
  o.info = vec4f(JA.cosHalf, JB.cosHalf, rec.len, f32(JA.kind + 4u * JB.kind + select(0u, 16u, closed)));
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

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let q = i.clip.xy;
  let a = i.ab.xy;
  let b = i.ab.zw;
  let code = u32(i.info.w + 0.5);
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
  // pen's disc), and by bevel planes at bevelled joins
  let capk = u32(U.cap + 0.5);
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
  let col = mix(i.colA, i.colB, tc);
  let al = cov * col.a;
  return vec4f(col.rgb * al, al);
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
  dashPattern(o.dash);
}

export function strokes(engine, opts = {}) { return new Strokes(engine, opts); }

export class Strokes {
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.opts = { ...STROKE_DEFAULTS, ...opts };
    this.label = this.opts.label ?? 'strokes';
    validate(this.opts);
    this.pipes = new Map(); this.module = null; this._bg = null; this._bgGen = -1;
    this.layoutSpec = [{ buffer: 'uniform', dynamic: true, minSize: STROKE_PARAMS.size }, { buffer: 'read-only-storage', visibility: 'vertex' }, { buffer: 'read-only-storage', visibility: 'vertex' }];
    this.layout = engine.layouts.get(this.layoutSpec, 'strokes/layout');
    this.build();
    engine.onRestore?.(() => { this.pipes.clear(); this.module = null; this._bg = null; this.layout = engine.layouts.get(this.layoutSpec, 'strokes/layout'); });
  }

  // CPU geometry → two storage buffers (only when the drawing itself changes)
  build() {
    const g = buildStrokeGeometry(this.opts);
    this.geometry = g;
    this.stats = { paths: g.pathCount, points: g.pointCount, segments: g.segments, triangles: g.triangles, length: +g.totalLength.toFixed(3) };
    this.bounds = g.bounds;
    this.pointsBuf?.destroy(); this.pathsBuf?.destroy();
    this.pointsBuf = new StorageBytes(this.engine, `${this.label}/points`, g.points);
    this.pathsBuf = new StorageBytes(this.engine, `${this.label}/paths`, g.paths);
    this._bg = null;
  }

  // numbers change freely every frame; the drawing (paths, svg, generate, space, resample, smoothing) rebuilds
  set(partial = {}) {
    if (!partial) return this;
    let rebuild = false;
    for (const k of GEOMETRY_KEYS) if (k in partial && !sameData(this.opts[k], partial[k])) { rebuild = true; break; }
    const next = { ...this.opts, ...partial };
    if (partial.tremor && this.opts.tremor && typeof partial.tremor === 'object') next.tremor = { ...this.opts.tremor, ...partial.tremor };
    validate(next);
    this.opts = next;
    if (rebuild) this.build();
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
      tremor: [tr.amp, tr.wavelength, tr.jitter, tr.boil], tremorWeight: tr.weight, pad1: 0, pad2: 0, pad3: 0,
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
    const { paths, svg, generate: gen, ...rest } = this.opts;
    return { type: 'strokes', ...rest, paths: list(paths).length, svg: list(svg).length, generate: list(gen), stats: this.stats, bounds: this.bounds };
  }

  destroy() { this.pointsBuf?.destroy(); this.pathsBuf?.destroy(); this.pointsBuf = this.pathsBuf = null; }
}

// The document system: registerSystemType('strokes', strokesSystem). The spec is strokes() options as data (plus
// "into" and the rest the document reads); the drawing is written in the document's pixels (stage = width × height,
// so every tier draws the same picture) and `occlude: true` hides world strokes behind nearer surfaces drawn before
// them. set() takes the live values (trim, dashOffset, width, opacity, color, tremor, transform …) every frame.
export function strokesSystem(ctx, spec, { name = 'strokes' } = {}) {
  const { occlude = false, into, type, ...opts } = spec;
  const s = strokes(ctx.engine, { stage: [ctx.baseWidth ?? ctx.width, ctx.baseHeight ?? ctx.height], label: name, ...opts });
  return {
    strokes: s,
    depth: !!occlude,
    set(live) { if (live) { const { occlude: _o, into: _i, type: _t, ...rest } = live; s.set(rest); } },
    render(graph, { target, depth = null, load = 'load', clear }) { s.render(graph, { target, depth, load, clear, name: `strokes: ${name}` }); },
    describe: () => s.describe(),
    destroy: () => s.destroy(),
  };
}
