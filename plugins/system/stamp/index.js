// system/stamp (op-warp-1, for arena-35125526): one shape stamped along a drawn spine at even arc length, turned with
// the spine, each copy laid over the one before (an Illustrator blend, a slinky of outlines). The copies are handed to
// the shape system as data, one 6-number transform each, so their edges are the shape system's exact coverage.
// DESIGN.md has the process; test.mjs proves the spacing, the heading, the scale and the order.
//
// { "type": "stamp",
//   "path": [[x, y], …] | { "points": [[x, y], …], "smooth": "smooth" | "corners" | "linear", "tension": 0, "closed": false }
//           | { "d": "M … C …" },
//   "count": 100 (copies, ends included) or "spacing": px (wins over count),  "range": [0, 1] (share of the spine),
//   "shape": { "shape": "ellipse", "r": [12, 40], "fill": "#fff", "stroke": "#000", "strokeWidth": 2 }  (drawn about [0, 0]
//            in the copy's frame: +x along the spine, +y to its right on screen),
//   "align": true (turn with the heading) | false (keep the page's), "rotate": deg (added, clockwise),
//   "scale": 1 | [from, to] | [[u, s], …] (u: the share of the range, piecewise linear),
//   "order": "forward" (the spine's end on top) | "reverse" (its start on top),
//   …any other shape-system option (gamma, fill, stroke, blend, into) passes through }
import { pathCurve } from '../../../lib/engine/curves.js';
import { flattenSvg } from '../../../lib/engine/strokes.js';

const D2R = Math.PI / 180;
const MAX_COPIES = 20000;
const STAMP_KEYS = ['path', 'count', 'spacing', 'range', 'shape', 'align', 'rotate', 'scale', 'order'];
const OWN_PLACEMENT = ['transform', 'rotate', 'scale', 'skew', 'translate', 'origin', 'repeat'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// shapes placed by a centre: drawn about [0, 0] in the copy's frame unless the stamp names its own `at`
const CENTRED = ['circle', 'ellipse', 'ring', 'arc', 'pie', 'ngon', 'star', 'rays'];

// the spine as a polyline in the document's pixels
export function spinePoints(path) {
  if (Array.isArray(path)) return pathCurve(path, { mode: 'smooth', tolerance: 0.1 }).map((p) => [p[0], p[1]]);
  if (path && typeof path === 'object' && typeof path.d === 'string') {
    const subs = flattenSvg(path.d, { tolerance: 0.1 });
    if (!subs.length) throw new Error('stamp: path.d draws nothing');
    return subs[0].points.map((p) => [p[0], p[1]]);
  }
  if (path && typeof path === 'object' && Array.isArray(path.points)) {
    const mode = path.smooth ?? 'smooth';
    if (!['smooth', 'corners', 'linear', 'fit'].includes(mode)) throw new Error(`stamp: path.smooth must be smooth, corners, linear or fit, got "${mode}"`);
    const pts = pathCurve(path.points, { mode, tension: path.tension ?? 0, closed: !!path.closed, tolerance: 0.1 }).map((p) => [p[0], p[1]]);
    if (path.closed && pts.length > 1) pts.push(pts[0].slice());
    return pts;
  }
  throw new Error(`stamp: path must be a list of [x, y] points, { points, smooth, tension, closed } or { d: "M …" }, got ${JSON.stringify(path)?.slice(0, 80)}`);
}

// the value of scale at u (0..1 over the range)
function scaleAt(scale, u) {
  if (scale == null) return 1;
  if (isNum(scale)) return scale;
  if (Array.isArray(scale) && scale.length === 2 && scale.every(isNum)) return scale[0] + (scale[1] - scale[0]) * u;
  if (Array.isArray(scale) && scale.every((k) => Array.isArray(k) && k.length === 2 && k.every(isNum))) {
    const ks = [...scale].sort((a, b) => a[0] - b[0]);
    if (u <= ks[0][0]) return ks[0][1];
    for (let k = 1; k < ks.length; k++) if (u <= ks[k][0]) { const [u0, s0] = ks[k - 1], [u1, s1] = ks[k]; return s0 + (s1 - s0) * (u - u0) / Math.max(u1 - u0, 1e-9); }
    return ks[ks.length - 1][1];
  }
  throw new Error(`stamp: scale must be a number, [from, to] or [[u, s], …], got ${JSON.stringify(scale)}`);
}

// the copies: [{ ...shape, transform: [a, b, c, d, e, f] }] in drawing order (pure: no GPU)
export function stampShapes(spec) {
  const shape = spec.shape;
  if (!shape || typeof shape !== 'object' || typeof shape.shape !== 'string') throw new Error('stamp: "shape" must be one shape of the shape system, e.g. { "shape": "ellipse", "r": [12, 40] }');
  for (const k of OWN_PLACEMENT) if (k in shape) throw new Error(`stamp: the stamp shape cannot carry "${k}" (its frame is the spine's): put a turn or a size in the system's "rotate" / "scale"`);
  const stamp = CENTRED.includes(shape.shape) && shape.at == null && shape.center == null ? { ...shape, at: [0, 0] } : shape;
  const P = spinePoints(spec.path);
  if (P.length < 2) throw new Error('stamp: the spine needs at least two points');
  const cum = [0];
  for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
  const L = cum[cum.length - 1];
  if (!(L > 0)) throw new Error('stamp: the spine has no length');
  const [r0, r1] = spec.range ?? [0, 1];
  if (!isNum(r0) || !isNum(r1) || r0 < 0 || r1 > 1 || r1 < r0) throw new Error(`stamp: range must be [from, to] within 0..1, got ${JSON.stringify(spec.range)}`);
  const s0 = r0 * L, s1 = r1 * L;
  let n;
  if (spec.spacing != null) {
    if (!isNum(spec.spacing) || spec.spacing <= 0) throw new Error(`stamp: spacing must be px > 0, got ${JSON.stringify(spec.spacing)}`);
    n = Math.floor((s1 - s0) / spec.spacing + 1e-9) + 1;
  } else {
    n = spec.count ?? 100;
    if (!Number.isInteger(n) || n < 1) throw new Error(`stamp: count must be a whole number >= 1, got ${JSON.stringify(spec.count)}`);
  }
  if (n > MAX_COPIES) throw new Error(`stamp: ${n} copies asked, at most ${MAX_COPIES}`);
  const step = spec.spacing != null ? spec.spacing : (n > 1 ? (s1 - s0) / (n - 1) : 0);
  const align = spec.align ?? true, rot = spec.rotate ?? 0;
  if (!isNum(rot)) throw new Error(`stamp: rotate must be degrees, got ${JSON.stringify(spec.rotate)}`);
  // the point at arc length s (and the segment it lies on)
  let seg = 1;
  const at = (s) => {
    s = Math.min(Math.max(s, 0), L);
    if (s < cum[seg - 1]) seg = 1;
    while (seg < P.length - 1 && cum[seg] < s) seg++;
    const a = P[seg - 1], b = P[seg], t = (s - cum[seg - 1]) / Math.max(cum[seg] - cum[seg - 1], 1e-12);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const h = Math.min(2, L / 4);
  const out = [];
  for (let k = 0; k < n; k++) {
    const s = s0 + step * k, u = n > 1 ? k / (n - 1) : 0;
    const p = at(s);
    const a = at(s - h), b = at(s + h);
    const heading = align ? Math.atan2(b[1] - a[1], b[0] - a[0]) : 0;
    const th = heading + rot * D2R, sc = scaleAt(spec.scale, u);
    if (!(sc > 0)) throw new Error(`stamp: scale must stay above 0, got ${sc} at u = ${u.toFixed(3)}`);
    const c = Math.cos(th) * sc, sn = Math.sin(th) * sc;
    out.push({ ...stamp, transform: [c, sn, -sn, c, p[0], p[1]] });
  }
  const order = spec.order ?? 'forward';
  if (order !== 'forward' && order !== 'reverse') throw new Error(`stamp: order must be forward or reverse, got "${order}"`);
  return order === 'reverse' ? out.reverse() : out;
}

const passThrough = (spec) => Object.fromEntries(Object.entries(spec).filter(([k]) => !STAMP_KEYS.includes(k) && k !== 'type' && k !== 'into' && k !== 'plugins'));

export default {
  name: 'system/stamp',
  systems: {
    // (ctx, spec, { name }) → the shape system drawing the copies; the spine, count and stamp are set once (a live
    // change of them rebuilds the copies), the shape system's own options stay live
    async stamp(ctx, spec, opts = {}) {
      const { shapeSystem } = await import('../../../lib/engine/shapes.js');
      let key = JSON.stringify(STAMP_KEYS.map((k) => spec[k]));
      const inner = shapeSystem(ctx, { ...passThrough(spec), shapes: stampShapes(spec) }, { name: opts.name ?? 'stamp' });
      return {
        shapes: inner.shapes,
        set(live) {
          if (!live) return;
          const k2 = JSON.stringify(STAMP_KEYS.map((k) => live[k]));
          const rest = passThrough(live);
          if (k2 !== key) { key = k2; rest.shapes = stampShapes({ ...spec, ...live }); }
          inner.set(rest);
        },
        render: (graph, io) => inner.render(graph, io),
        describe: () => inner.describe(),
        destroy: () => inner.destroy(),
      };
    },
  },
};
