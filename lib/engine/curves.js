// Curves: the shapes behind easings, keyframed values and stroke paths. One evaluator (piecewise cubic
// Béziers), many ways to say the shape, from "three points, smooth" to every handle by hand:
//
//   smooth    through every point; each point's slope comes from its neighbours and never overshoots between
//             points (auto-clamped). Any point may override: tension (0 loose … 1 tight), bias (−1 lean on the
//             outgoing side … +1 lean on the incoming side), continuity (0 smooth … 1 a corner keeping both
//             sides' directions), slope (dy/dx, or [in, out]), weight (handle reach as a share of the
//             neighbouring span, 1/3 by default, or [in, out]), or explicit Bézier handles in / out ([dx, dy]).
//   natural   through every point with continuous curvature (C2): the smoothest, may overshoot near sharp turns.
//   monotone  through every point, strictly never overshooting (Steffen): measured data.
//   corners   the points are where the line turns, as you'd draw it; each bend is rounded by its tension
//             (0 = the loosest bend the shape allows, 1 = a sharp corner), shifted by its bias and shaped by its
//             flow (0 = an even, round arc; 1 = curvature fading to zero into the straight runs, so they join with
//             no jerk). By default flow follows tension: loose bends are round, tight ones flow.
//   fit       many points (a freehand trace, a measured motion): the fewest smooth cubics within `tolerance`.
//   linear, step
//
//   graphCurve([[0, 0], [0.08, 0.9], [1, 1]], { mode: 'corners', tension: 0.8 }).at(x)   steep rise, tight bend, flat run
//   graphCurve([{ x: 0, y: 0 }, { x: 0.5, y: 1, tension: 0.7, bias: 0.4 }, { x: 1, y: 0 }]).at(x)
//   graphCurve(trace, { mode: 'fit', tolerance: 0.004 }).at(x)
//   pathCurve(points, { mode: 'corners', tension: 0.5, closed: true, tolerance: 0.25 }) → [[x, y(, z)], …] for strokes
//
// Value curves (easing, keys) must move forward in x; handles are kept inside their segment's x-span (their
// direction kept) so a curve never loops back in time. Pure functions: no GPU, no DOM.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const clamp01 = (x) => clamp(x, 0, 1);
const lerpN = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const subN = (a, b) => a.map((x, i) => x - b[i]);
const addN = (a, b) => a.map((x, i) => x + b[i]);
const scaleN = (a, s) => a.map((x) => x * s);
const dotN = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const lenN = (a) => Math.sqrt(dotN(a, a));
const dist = (a, b) => lenN(subN(a, b));
const normN = (a) => { const l = lenN(a); return l > 1e-12 ? scaleN(a, 1 / l) : a.map(() => 0); };
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pair = (v, dflt) => (v == null ? [dflt, dflt] : Array.isArray(v) ? [v[0] ?? dflt, v[1] ?? v[0] ?? dflt] : [v, v]);

// ---- pieces: { kind: 'line', a, b } | { kind: 'cubic', p: [p0, p1, p2, p3] } -------------------------------
const pieceStart = (pc) => (pc.kind === 'line' ? pc.a : pc.p[0]);
const pieceEnd = (pc) => (pc.kind === 'line' ? pc.b : pc.p[3]);
function cubicAt(p, s) { const u = 1 - s, a = u * u * u, b = 3 * u * u * s, c = 3 * u * s * s, d = s * s * s; return p[0].map((_, i) => a * p[0][i] + b * p[1][i] + c * p[2][i] + d * p[3][i]); }
function cubicD1(p, s) { const u = 1 - s; return p[0].map((_, i) => 3 * u * u * (p[1][i] - p[0][i]) + 6 * u * s * (p[2][i] - p[1][i]) + 3 * s * s * (p[3][i] - p[2][i])); }
function cubicD2(p, s) { const u = 1 - s; return p[0].map((_, i) => 6 * u * (p[2][i] - 2 * p[1][i] + p[0][i]) + 6 * s * (p[3][i] - 2 * p[2][i] + p[1][i])); }
function cubicSplit(p, s = 0.5) {
  const ab = lerpN(p[0], p[1], s), bc = lerpN(p[1], p[2], s), cd = lerpN(p[2], p[3], s), abc = lerpN(ab, bc, s), bcd = lerpN(bc, cd, s), m = lerpN(abc, bcd, s);
  return [[p[0], ab, abc, m], [m, bcd, cd, p[3]]];
}
function segDist(q, a, b) {
  const ab = subN(b, a), L = dotN(ab, ab), t = L > 0 ? clamp01(dotN(subN(q, a), ab) / L) : 0;
  return dist(q, addN(a, scaleN(ab, t)));
}

// flatten pieces into a polyline staying within `tolerance` of the curve (same units as the points)
export function sample(pieces, { tolerance = 0.25, maxDepth = 16 } = {}) {
  if (!pieces.length) return [];
  const out = [pieceStart(pieces[0])];
  const flat = (p, depth) => {
    if (depth >= maxDepth || Math.max(segDist(p[1], p[0], p[3]), segDist(p[2], p[0], p[3])) <= tolerance) { out.push(p[3]); return; }
    const [l, r] = cubicSplit(p); flat(l, depth + 1); flat(r, depth + 1);
  };
  for (const pc of pieces) { if (pc.kind === 'line') out.push(pc.b); else flat(pc.p, 0); }
  return out;
}

// y(x) over pieces that move forward in x. A vertical run is a jump (the value after it wins at that x).
export function graph(pieces) {
  if (!pieces.length) throw new Error('graph: no pieces');
  for (const [i, pc] of pieces.entries()) {
    const xs = pc.kind === 'line' ? [pc.a[0], pc.b[0]] : pc.p.map((q) => q[0]);
    for (let k = 1; k < xs.length; k++) if (xs[k] < xs[k - 1] - 1e-9) throw new Error(`curve: the shape turns back in x at piece ${i}; as an easing or a value over time it must move forward (x never decreasing)`);
  }
  const first = pieceStart(pieces[0]), last = pieceEnd(pieces[pieces.length - 1]);
  const ends = pieces.map((pc) => pieceEnd(pc)[0]);
  const find = (x) => { let lo = 0, hi = pieces.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (ends[m] < x) lo = m + 1; else hi = m; } return pieces[lo]; };
  const solve = (p, x) => { let s0 = 0, s1 = 1; for (let k = 0; k < 44; k++) { const m = (s0 + s1) / 2; if (cubicAt(p, m)[0] < x) s0 = m; else s1 = m; } return (s0 + s1) / 2; };
  const at = (x) => {
    if (x <= first[0]) return first[1];
    if (x >= last[0]) return last[1];
    const pc = find(x);
    if (pc.kind === 'line') { const dx = pc.b[0] - pc.a[0]; return dx > 1e-12 ? pc.a[1] + (pc.b[1] - pc.a[1]) * clamp01((x - pc.a[0]) / dx) : pc.b[1]; }
    return cubicAt(pc.p, solve(pc.p, x))[1];
  };
  // dy/dx (the velocity of a value curve): what "smooth" means, and what tools/curve.mjs plots
  const slope = (x) => {
    if (x < first[0] || x > last[0]) return 0;
    const pc = find(clamp(x, first[0], last[0]));
    if (pc.kind === 'line') { const dx = pc.b[0] - pc.a[0]; return dx > 1e-12 ? (pc.b[1] - pc.a[1]) / dx : 0; }
    const d = cubicD1(pc.p, solve(pc.p, x));
    return Math.abs(d[0]) > 1e-12 ? d[1] / d[0] : (d[1] === 0 ? 0 : Math.sign(d[1]) * Infinity);
  };
  return { at, slope, pieces, x0: first[0], x1: last[0] };
}

// ---- corners: a shape by its turning points -------------------------------------------------------------
// Any dimension. tension, bias and flow: one number for every bend, or one per point (index-aligned). A bend uses
// up to half of each neighbouring segment (the whole segment when it runs to an open end), times (1 − tension);
// bias moves the bend toward the incoming (−) or outgoing (+) segment, keeping at least a tenth on the other side.
// flow shapes the bend itself: 0 = round (an even, parabolic arc), 1 = flowing (curvature fades to zero where the
// bend meets the straight runs, so they join without a jerk; the turn gathers near the corner). By default flow
// follows tension: loose bends are round arcs, bends with straight runs between them flow (smoothstep 0 → 0.3).
export function corners(points, { tension = 0, bias = 0, flow = null, closed = false, halfEnds = false } = {}) {
  const P = points;
  const n = P.length;
  if (n < 2) throw new Error('corners: needs at least two points');
  const endShare = halfEnds ? 0.5 : 1;   // a periodic curve's seam bends like any other (half of each segment)
  const T = (i) => clamp01(Array.isArray(tension) ? (tension[i] ?? 0) : +tension || 0);
  const Bi = (i) => clamp(Array.isArray(bias) ? (bias[i] ?? 0) : +bias || 0, -1, 1);
  const Fi = (i, t) => { const f = Array.isArray(flow) ? flow[i] : flow; if (f != null) return clamp01(+f); const u = clamp01(t / 0.3); return u * u * (3 - 2 * u); };
  const bend = (prev, c, next, maxIn, maxOut, t, b, f) => {
    const r = 1 - t, kin = r * maxIn * (1 - 0.9 * Math.max(0, b)), kout = r * maxOut * (1 - 0.9 * Math.max(0, -b));
    const A = lerpN(c, prev, kin), B = lerpN(c, next, kout), k = 2 / 3 + f / 3;   // k = 2/3: the quadratic arc; 1: the corner doubled
    const toward = (from) => (k >= 1 ? c.slice() : lerpN(from, c, k));
    return { A, B, cubic: kin > 0 || kout > 0 ? { kind: 'cubic', p: [A, toward(A), toward(B), B] } : null };
  };
  const pieces = [];
  if (!closed) {
    let cur = P[0];
    for (let i = 1; i < n - 1; i++) {
      const { A, B, cubic } = bend(P[i - 1], P[i], P[i + 1], i === 1 ? endShare : 0.5, i === n - 2 ? endShare : 0.5, T(i), Bi(i), Fi(i, T(i)));
      if (dist(cur, A) > 1e-12) pieces.push({ kind: 'line', a: cur, b: A });
      if (cubic) pieces.push(cubic);
      cur = B;
    }
    if (dist(cur, P[n - 1]) > 1e-12 || !pieces.length) pieces.push({ kind: 'line', a: cur, b: P[n - 1] });
    return pieces;
  }
  if (n < 3) throw new Error('corners: a closed shape needs at least three points');
  const bends = P.map((c, i) => bend(P[(i - 1 + n) % n], c, P[(i + 1) % n], 0.5, 0.5, T(i), Bi(i), Fi(i, T(i))));
  for (let i = 0; i < n; i++) {
    const b = bends[i], next = bends[(i + 1) % n];
    if (b.cubic) pieces.push(b.cubic);
    if (dist(b.B, next.A) > 1e-12) pieces.push({ kind: 'line', a: b.B, b: next.A });
  }
  return pieces;
}

// ---- fit: Schneider's algorithm (Graphics Gems, 1990): the fewest cubics within a tolerance --------------
export function fit(points, { tolerance = 0.5, closed = false } = {}) {
  const P = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-12);
  if (closed && P.length > 2 && dist(P[0], P[P.length - 1]) > 1e-12) P.push(P[0]);
  if (P.length < 2) throw new Error('fit: needs at least two distinct points');
  const out = [];
  const B0 = (u) => (1 - u) ** 3, B1 = (u) => 3 * u * (1 - u) ** 2, B2 = (u) => 3 * u * u * (1 - u), B3 = (u) => u ** 3;
  const chordParams = (first, last) => {
    const u = [0];
    for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1] + dist(P[i], P[i - 1]));
    const L = u[u.length - 1] || 1; return u.map((x) => x / L);
  };
  const generate = (first, last, u, t1, t2) => {
    const p0 = P[first], p3 = P[last];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < u.length; i++) {
      const a1 = scaleN(t1, B1(u[i])), a2 = scaleN(t2, B2(u[i]));
      c00 += dotN(a1, a1); c01 += dotN(a1, a2); c11 += dotN(a2, a2);
      const tmp = subN(P[first + i], addN(scaleN(p0, B0(u[i]) + B1(u[i])), scaleN(p3, B2(u[i]) + B3(u[i]))));
      x0 += dotN(a1, tmp); x1 += dotN(a2, tmp);
    }
    const det = c00 * c11 - c01 * c01, seg = dist(p0, p3);
    let al = det !== 0 ? (x0 * c11 - x1 * c01) / det : 0, ar = det !== 0 ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(al > seg * 1e-6) || !(ar > seg * 1e-6)) al = ar = seg / 3;   // degenerate system: the Wu/Barsky heuristic
    return [p0, addN(p0, scaleN(t1, al)), addN(p3, scaleN(t2, ar)), p3];
  };
  const maxError = (first, last, bez, u) => {
    let max = 0, split = Math.floor((last - first + 1) / 2) + first;
    for (let i = first + 1; i < last; i++) { const d = dist(cubicAt(bez, u[i - first]), P[i]); if (d > max) { max = d; split = i; } }
    return { max, split };
  };
  const reparam = (first, bez, u) => u.map((s, i) => {
    const d = subN(cubicAt(bez, s), P[first + i]), d1 = cubicD1(bez, s), d2 = cubicD2(bez, s);
    const den = dotN(d1, d1) + dotN(d, d2);
    return den !== 0 ? clamp01(s - dotN(d, d1) / den) : s;
  });
  const fitCubic = (first, last, t1, t2, depth) => {
    if (last - first === 1) { const d = dist(P[first], P[last]) / 3; out.push({ kind: 'cubic', p: [P[first], addN(P[first], scaleN(t1, d)), addN(P[last], scaleN(t2, d)), P[last]] }); return; }
    let u = chordParams(first, last), bez = generate(first, last, u, t1, t2), err = maxError(first, last, bez, u);
    if (err.max <= tolerance) { out.push({ kind: 'cubic', p: bez }); return; }
    if (err.max <= tolerance * 4) {
      for (let k = 0; k < 20; k++) {
        u = reparam(first, bez, u); bez = generate(first, last, u, t1, t2); err = maxError(first, last, bez, u);
        if (err.max <= tolerance) { out.push({ kind: 'cubic', p: bez }); return; }
      }
    }
    if (depth > 24) { out.push({ kind: 'cubic', p: bez }); return; }
    const s = err.split, tc = normN(subN(P[s - 1], P[s + 1]));
    fitCubic(first, s, t1, tc, depth + 1);
    fitCubic(s, last, scaleN(tc, -1), t2, depth + 1);
  };
  const n = P.length;
  const t1 = normN(subN(P[1], P[0])), t2 = normN(subN(P[n - 2], P[n - 1]));
  fitCubic(0, n - 1, t1, t2, 0);
  return out;
}

// ---- value curves: y(x) through or around points ------------------------------------------------------
// a point: [x, y], [x, y, tension] or { x | t, y | v | value, tension, bias, continuity, slope, weight, in, out }
export function graphPoint(p, i = 0, where = 'curve') {
  let o;
  if (Array.isArray(p)) o = { x: p[0], y: p[1], tension: p[2] };
  else if (p && typeof p === 'object') o = { ...p, x: p.x ?? p.t, y: p.y ?? p.v ?? p.value };
  else throw new Error(`${where}: point ${i} must be [x, y] or { x, y, … }, got ${JSON.stringify(p)}`);
  if (!isNum(o.x) || !isNum(o.y)) throw new Error(`${where}: point ${i} needs numbers for x and y, got ${JSON.stringify(p)}`);
  return o;
}

export const CURVE_MODES = ['smooth', 'natural', 'monotone', 'corners', 'fit', 'linear', 'step'];

// graphCurve(points, { mode, tension, bias, continuity, weight, wrap, period, tolerance }) → { at(x), slope(x), pieces }
// wrap: the curve is periodic (keys over a loop): it runs from the first point to the first point + period,
// tangents computed across the seam, so the end flows into the start with no jump in value or velocity.
export function graphCurve(points, opts = {}) {
  const { mode = 'smooth', wrap = false, where = 'curve' } = opts;
  if (!CURVE_MODES.includes(mode)) throw new Error(`${where}: mode must be one of ${CURVE_MODES.join(', ')}, got "${mode}"`);
  let pts = points.map((p, i) => graphPoint(p, i, where));
  if (!pts.length) throw new Error(`${where}: needs at least one point`);
  for (let i = 1; i < pts.length; i++) if (pts[i].x < pts[i - 1].x) throw new Error(`${where}: x must never decrease (point ${i}: ${pts[i].x} after ${pts[i - 1].x})`);
  if (pts.length === 1) { const y = pts[0].y; return { at: () => y, slope: () => 0, pieces: [], x0: pts[0].x, x1: pts[0].x }; }
  const period = +(opts.period ?? 1);
  if (wrap && !(period > pts[pts.length - 1].x - pts[0].x)) throw new Error(`${where}: wrap needs a period longer than the points' span (period ${period})`);

  // a periodic curve is built over one extra point on each side and read through x wrapped into one period
  const shifted = (p, k) => ({ ...p, x: p.x + k * period });
  const ext = wrap ? [shifted(pts[pts.length - 1], -1), ...pts, shifted(pts[0], 1), shifted(pts[1 % pts.length], 1)] : pts;
  if (mode === 'fit') {
    const ys = pts.map((p) => p.y), range = Math.max(...ys) - Math.min(...ys);
    const P = (wrap ? [...pts, shifted(pts[0], 1)] : pts).map((p) => [p.x, p.y]);
    return finish(graph(clampHandles(fit(P, { tolerance: opts.tolerance ?? 0.002 * Math.max(1, range) }))), wrap, pts[0].x, period);
  }
  if (mode === 'corners') {
    const pieces = corners(ext.map((p) => [p.x, p.y]), { tension: ext.map((p) => p.tension ?? opts.tension ?? 0), bias: ext.map((p) => p.bias ?? opts.bias ?? 0), flow: ext.map((p) => p.flow ?? opts.flow ?? null), halfEnds: wrap });
    return finish(graph(pieces), wrap, pts[0].x, period);
  }
  if (mode === 'linear' || mode === 'step') {
    const P = wrap ? [...pts, { ...pts[0], x: pts[0].x + period }] : pts, pieces = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = [P[i].x, P[i].y], b = [P[i + 1].x, P[i + 1].y];
      if (mode === 'linear') pieces.push({ kind: 'line', a, b });
      else { pieces.push({ kind: 'line', a, b: [b[0], a[1]] }); pieces.push({ kind: 'line', a: [b[0], a[1]], b }); }
    }
    return finish(graph(pieces), wrap, pts[0].x, period);
  }
  // smooth / natural / monotone: Bézier segments through the points; a repeated x is a jump that splits the run.
  // A looping natural spline is periodic (C2 across the seam): its slopes come from the cyclic system.
  if (mode === 'natural' && wrap) {
    const m = periodicNaturalSlopes(pts, period), k = pts.length;
    const ms = [m[k - 1], ...m, m[0], m[1 % k]];
    return finish(graph(hermiteRun(ext, mode, { ...opts, slopes: ms }, where)), wrap, pts[0].x, period);
  }
  const runs = [[]];
  for (let i = 0; i < ext.length; i++) { if (i > 0 && ext[i].x === ext[i - 1].x) runs.push([]); runs[runs.length - 1].push(ext[i]); }
  const pieces = [];
  for (const [ri, run] of runs.entries()) {
    if (ri > 0) { const a = pieces.length ? pieceEnd(pieces[pieces.length - 1]) : [runs[ri - 1][0].x, runs[ri - 1][0].y]; pieces.push({ kind: 'line', a, b: [run[0].x, run[0].y] }); }
    if (run.length > 1) pieces.push(...hermiteRun(run, mode, opts, where));
  }
  return finish(graph(pieces), wrap, pts[0].x, period);
}
function finish(g, wrap, x0, period) {
  if (!wrap) return g;
  const w = (x) => ((((x - x0) % period) + period) % period) + x0;
  return { ...g, at: (x) => g.at(w(x)), slope: (x) => g.slope(w(x)) };
}
// keep every cubic's handles inside its x-span, directions kept, so a value curve never runs back in time:
// a handle pointing backwards is dropped, and when the two handles together reach past each other in x both
// shrink by the same factor (control x's in order ⇒ x(s) never decreases)
function clampHandles(pieces) {
  return pieces.map((pc) => {
    if (pc.kind !== 'cubic') return pc;
    const [p0, p1, p2, p3] = pc.p, h = p3[0] - p0[0];
    if (h <= 0) return { kind: 'line', a: p0, b: p3 };
    let out = subN(p1, p0), inn = subN(p2, p3);
    if (out[0] < 0) out = out.map(() => 0);
    if (inn[0] > 0) inn = inn.map(() => 0);
    const reach = out[0] - inn[0];
    if (reach > h) { const s = h / reach; out = scaleN(out, s); inn = scaleN(inn, s); }
    return { kind: 'cubic', p: [p0, addN(p0, out), addN(p3, inn), p3] };
  });
}

// slopes of the periodic cubic spline (C2 across the seam) through points spanning less than one period:
// the cyclic tridiagonal system, solved by Sherman–Morrison on top of the Thomas algorithm
function periodicNaturalSlopes(pts, period) {
  const n = pts.length, x = (i) => pts[((i % n) + n) % n].x + Math.floor(i / n) * period, y = (i) => pts[((i % n) + n) % n].y;
  const h = (i) => x(i + 1) - x(i), s = (i) => (y(i + 1) - y(i)) / h(i);
  if (n < 3) { const m = (s(0) * h(-1) + s(-1) * h(0)) / (h(-1) + h(0)); return pts.map((_, i) => { const a = s(i - 1), b = s(i); return (a * h(i) + b * h(i - 1)) / (h(i - 1) + h(i)) || m; }); }
  // rows i = 0..n−1: h(i−1) M(i−1) + 2(h(i−1) + h(i)) M(i) + h(i) M(i+1) = 6 (s(i) − s(i−1)), indices mod n
  const a = [], b = [], c = [], d = [];
  for (let i = 0; i < n; i++) { a.push(h(i - 1)); b.push(2 * (h(i - 1) + h(i))); c.push(h(i)); d.push(6 * (s(i) - s(i - 1))); }
  const thomas = (aa, bb, cc, dd) => {
    const m = bb.length, cp = new Array(m), dp = new Array(m);
    cp[0] = cc[0] / bb[0]; dp[0] = dd[0] / bb[0];
    for (let i = 1; i < m; i++) { const den = bb[i] - aa[i] * cp[i - 1]; cp[i] = cc[i] / den; dp[i] = (dd[i] - aa[i] * dp[i - 1]) / den; }
    const out = new Array(m); out[m - 1] = dp[m - 1];
    for (let i = m - 2; i >= 0; i--) out[i] = dp[i] - cp[i] * out[i + 1];
    return out;
  };
  const gamma = -b[0], bb = b.slice();
  bb[0] = b[0] - gamma; bb[n - 1] = b[n - 1] - (c[n - 1] * a[0]) / gamma;
  const yv = thomas(a, bb, c, d);
  const u = new Array(n).fill(0); u[0] = gamma; u[n - 1] = c[n - 1];
  const z = thomas(a, bb, c, u);
  const fact = (yv[0] + (a[0] * yv[n - 1]) / gamma) / (1 + z[0] + (a[0] * z[n - 1]) / gamma);
  const M = yv.map((v, i) => v - fact * z[i]);
  return pts.map((_, i) => s(i) - (h(i) * (2 * M[i] + M[(i + 1) % n])) / 6);
}

// slopes for one run of strictly increasing x, then Bézier handles from slope × weight (or explicit handles)
function hermiteRun(run, mode, opts, where) {
  const n = run.length, x = run.map((p) => p.x), y = run.map((p) => p.y), h = [], s = [];
  for (let i = 0; i < n - 1; i++) { h[i] = x[i + 1] - x[i]; s[i] = (y[i + 1] - y[i]) / h[i]; }
  const mIn = new Array(n), mOut = new Array(n);
  if (opts.slopes) for (let i = 0; i < n; i++) mIn[i] = mOut[i] = opts.slopes[i];
  else if (mode === 'natural') {
    const M = naturalSecondDerivatives(h, s, n);
    for (let i = 0; i < n; i++) {
      const m = i < n - 1 ? s[i] - (h[i] * (2 * M[i] + M[i + 1])) / 6 : s[n - 2] + (h[n - 2] * (M[n - 2] + 2 * M[n - 1])) / 6;
      mIn[i] = mOut[i] = m;
    }
  } else {
    for (let i = 0; i < n; i++) {
      let m;
      if (n === 2) m = s[0];
      else if (i === 0) m = endSlope(s[0], s[1], h[0], h[1]);
      else if (i === n - 1) m = endSlope(s[n - 2], s[n - 3], h[n - 2], h[n - 3]);
      else if (mode === 'monotone') m = (Math.sign(s[i - 1]) + Math.sign(s[i])) * Math.min(Math.abs(s[i - 1]), Math.abs(s[i]), 0.5 * Math.abs((s[i - 1] * h[i] + s[i] * h[i - 1]) / (h[i - 1] + h[i])));
      else {
        // the parabola through three points, flat at a local extremum, limited so it can't overshoot (Fritsch–Carlson)
        m = (s[i - 1] * h[i] + s[i] * h[i - 1]) / (h[i - 1] + h[i]);
        if (s[i - 1] * s[i] <= 0) m = 0;
        else { const lim = 3 * Math.min(Math.abs(s[i - 1]), Math.abs(s[i])); if (Math.abs(m) > lim) m = Math.sign(m) * lim; }
      }
      // bias leans the slope toward one chord; continuity pulls each side toward its own chord (a soft corner)
      const p = run[i], b = clamp(+(p.bias ?? opts.bias ?? 0), -1, 1), c = clamp01(+(p.continuity ?? opts.continuity ?? 0));
      const sin = i > 0 ? s[i - 1] : m, sout = i < n - 1 ? s[i] : m;
      if (b) m = b > 0 ? m + (sin - m) * b : m + (sout - m) * -b;
      mIn[i] = m + (sin - m) * c; mOut[i] = m + (sout - m) * c;
    }
  }
  const pieces = [];
  for (let i = 0; i < n - 1; i++) {
    const a = run[i], b = run[i + 1], span = h[i];
    const out = handle(a, 'out', mOut[i], span, opts, where), inn = handle(b, 'in', mIn[i + 1], span, opts, where);
    pieces.push({ kind: 'cubic', p: [[a.x, a.y], [a.x + out[0], a.y + out[1]], [b.x + inn[0], b.y + inn[1]], [b.x, b.y]] });
  }
  return clampHandles(pieces);
}
// a handle vector [dx, dy]: explicit (in / out), else slope × reach, reach = weight × span × (1 − tension)
function handle(p, side, autoSlope, span, opts, where) {
  const explicit = p[side];
  if (explicit != null) {
    if (!Array.isArray(explicit) || explicit.length !== 2 || !explicit.every(isNum)) throw new Error(`${where}: handle "${side}" must be [dx, dy], got ${JSON.stringify(explicit)}`);
    return explicit;
  }
  const [sIn, sOut] = pair(p.slope, null), slope = (side === 'in' ? sIn : sOut) ?? autoSlope;
  const [wIn, wOut] = pair(p.weight ?? opts.weight, 1 / 3), w = side === 'in' ? wIn : wOut;
  const t = clamp01(+(p.tension ?? opts.tension ?? 0));
  const reach = clamp(w, 0, 1) * span * (1 - t), dx = side === 'in' ? -reach : reach;
  return [dx, slope * dx];
}
function endSlope(s0, s1, h0, h1) { const p = s0 * (1 + h0 / (h0 + h1)) - (s1 * h0) / (h0 + h1); return p * s0 <= 0 ? 0 : Math.abs(p) > 2 * Math.abs(s0) ? 2 * s0 : p; }
function naturalSecondDerivatives(h, s, n) {
  const M = new Array(n).fill(0);
  if (n <= 2) return M;
  const a = [], b = [], c = [], d = [];
  for (let i = 1; i < n - 1; i++) { a.push(h[i - 1]); b.push(2 * (h[i - 1] + h[i])); c.push(h[i]); d.push(6 * (s[i] - s[i - 1])); }
  const m = b.length;
  for (let i = 1; i < m; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; }
  const sol = new Array(m); sol[m - 1] = d[m - 1] / b[m - 1];
  for (let i = m - 2; i >= 0; i--) sol[i] = (d[i] - c[i] * sol[i + 1]) / b[i];
  for (let i = 0; i < m; i++) M[i + 1] = sol[i];
  return M;
}

// ---- easing as a drawn shape in the unit square --------------------------------------------------------
// { curve: [[x, y(, tension)] | { x, y, … }, …], mode = 'corners', tension, bias }. (0, 0) and (1, 1) are added
// when the points don't start at x = 0 / end at x = 1; y may leave 0..1 (overshoot, anticipation).
export function easeCurve(spec) {
  if (!spec || !Array.isArray(spec.curve) || !spec.curve.length) throw new Error('ease curve: { "curve": [[x, y], …] } needs at least one point');
  let pts = spec.curve.map((p, i) => graphPoint(p, i, 'ease curve'));
  if (pts[0].x > 0) pts = [{ x: 0, y: 0 }, ...pts];
  if (pts[pts.length - 1].x < 1) pts = [...pts, { x: 1, y: 1 }];
  const g = graphCurve(pts, { mode: spec.mode ?? 'corners', tension: spec.tension, bias: spec.bias, flow: spec.flow, continuity: spec.continuity, weight: spec.weight, tolerance: spec.tolerance, where: 'ease curve' });
  return g.at;
}

// ---- paths (strokes): any dimension, open or closed --------------------------------------------------------
// points: [[x, y(, z)], …] or { p: [x, y(, z)], tension, bias }; mode corners (default) | smooth (centripetal
// Catmull-Rom through the points, tension per point) | fit | linear. Returns a polyline within `tolerance`.
export function pathCurve(points, { mode = 'corners', tension = 0, bias = 0, flow = null, closed = false, tolerance = 0.25, fitTolerance } = {}) {
  const P = points.map((q, i) => { const p = Array.isArray(q) ? q : q?.p; if (!Array.isArray(p) || p.length < 2 || !p.every(isNum)) throw new Error(`path: point ${i} must be [x, y] / [x, y, z] or { p: […] }, got ${JSON.stringify(q)}`); return p; });
  const dim = P[0].length;
  if (P.some((p) => p.length !== dim)) throw new Error('path: every point needs the same number of coordinates');
  const tens = points.map((q) => (Array.isArray(q) ? tension : q.tension ?? tension)), bs = points.map((q) => (Array.isArray(q) ? bias : q.bias ?? bias));
  const fl = points.map((q) => (Array.isArray(q) ? flow : q.flow ?? flow));
  if (P.length < 2) return P.map((p) => [...p]);
  let pieces;
  if (mode === 'linear') pieces = P.slice(1).map((b, i) => ({ kind: 'line', a: P[i], b })).concat(closed ? [{ kind: 'line', a: P[P.length - 1], b: P[0] }] : []);
  else if (mode === 'corners') pieces = corners(P, { tension: tens, bias: bs, flow: fl, closed });
  else if (mode === 'fit') pieces = fit(P, { tolerance: fitTolerance ?? tolerance * 2, closed });
  else if (mode === 'smooth') pieces = catmullRom(P, tens, closed);
  else throw new Error(`path: mode must be corners, smooth, fit or linear, got "${mode}"`);
  return sample(pieces, { tolerance });
}
// centripetal Catmull-Rom (Yuksel et al. 2011: no cusps or self-loops) as Bézier pieces; tension shortens handles
function catmullRom(P, tens, closed) {
  const n = P.length, at = (i) => (closed ? P[((i % n) + n) % n] : P[clamp(i, 0, n - 1)]), pieces = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const d1 = Math.sqrt(dist(p0, p1)) || 1e-6, d2 = Math.sqrt(dist(p1, p2)) || 1e-6, d3 = Math.sqrt(dist(p2, p3)) || 1e-6;
    // tangents of the centripetal spline at p1 and p2, scaled to the segment (Barry–Goldman, as Bézier handles)
    const m1 = scaleN(addN(subN(scaleN(subN(p1, p0), 1 / d1), scaleN(subN(p2, p0), 1 / (d1 + d2))), scaleN(subN(p2, p1), 1 / d2)), d2);
    const m2 = scaleN(addN(subN(scaleN(subN(p2, p1), 1 / d2), scaleN(subN(p3, p1), 1 / (d2 + d3))), scaleN(subN(p3, p2), 1 / d3)), d2);
    const t1 = 1 - clamp01(tens[((i % n) + n) % n] ?? 0), t2 = 1 - clamp01(tens[((i + 1) % n + n) % n] ?? 0);
    const e1 = !closed && i === 0 ? scaleN(subN(p2, p1), 1 / 3) : scaleN(m1, 1 / 3), e2 = !closed && i === n - 2 ? scaleN(subN(p2, p1), 1 / 3) : scaleN(m2, 1 / 3);
    pieces.push({ kind: 'cubic', p: [p1, addN(p1, scaleN(e1, t1)), subN(p2, scaleN(e2, t2)), p2] });
  }
  return pieces;
}
