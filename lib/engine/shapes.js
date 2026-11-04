// Shapes: 2D shapes as data, drawn with exact antialiased edges.
//
//   const s = shapes(engine, {
//     stage: [640, 480],                                                   // the pixel frame the shapes are written in
//     shapes: [
//       { shape: 'rays', at: [320, 260], n: 18, fill: '#f2c14e' },        // a sunburst (flat editorial)
//       { shape: 'box', rect: [40, 420, 560, 6], fill: '#111' },           // a rule
//       { shape: 'capsule', from: [120, 120], to: [300, 210], r: [60, 24], fill: '#4a2bd8', feather: 40 },   // a soft orb run
//       { shape: 'circle', at: [470, 140], r: 70, fill: { radial: {}, stops: ['#fff8', '#e8442e00'] } },
//       { shape: 'polygon', points: [[60, 300], [300, 260], [420, 330]], smooth: 'smooth', fill: '#fff',
//         edge: { scallop: [14, 5] }, fringe: { period: 3, length: 9, jitter: 0.4 } },          // lace: scallops and an eyelash fringe
//     ],
//   });
//   s.render(graph, { target: hdr });                   // a pass of its own, over what is there
//   s.set({ shapes: [...] });                            // any value, every frame: buffers only grow when the count does
//
// Every shape is a signed distance (the sd2_* library of wgsl/sdf.js plus the shapes below) and an arc length along
// its edge, evaluated per pixel on one instanced quad per shape (thousands of shapes cost only the pixels they
// cover; blending keeps document order). Coverage is the exact box-filtered area of the pixel on the inside of the
// edge's tangent line (the same trapezoid as strokes), so straight edges are exact at any angle and curves within
// ~1/(12 r); `feather` replaces the box with a Gaussian (soft orbs, colour bloom). The arc length makes edges a
// place to work: scallops, pinking, waves, eyelash fringes and dashes run along any outline, and `output: 'field'`
// writes distance and arc length into a layer for a shader to read.
//
// Coordinates: the document's pixels, y down; angles in degrees, clockwise from 12 o'clock; transforms rotate
// clockwise on screen (CSS). Pure parts (spec → records) run in node: tests/unit/systems.test.mjs.

import { Buffer, BufferUsage } from './resources.js';
import { Blend } from './shader.js';
import { rgba, flattenSvg } from './strokes.js';
import { pathCurve } from './curves.js';
import { makeRng } from './random.js';

const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const pair = (v, where) => {
  if (isNum(v)) return [v, v];
  if (Array.isArray(v) && v.length >= 2 && isNum(v[0]) && isNum(v[1])) return [v[0], v[1]];
  throw new Error(`${where} must be [x, y] (numbers), got ${JSON.stringify(v)}`);
};
const point = (v, where) => { if (Array.isArray(v) && v.length >= 2 && isNum(v[0]) && isNum(v[1])) return [v[0], v[1]]; throw new Error(`${where} must be [x, y] in px, got ${JSON.stringify(v)}`); };
const num = (v, where, { min = -Infinity, dflt } = {}) => {
  if (v == null && dflt !== undefined) return dflt;
  if (!isNum(v) || v < min) throw new Error(`${where} must be a number${min > -Infinity ? ` ≥ ${min}` : ''}, got ${JSON.stringify(v)}`);
  return v;
};

// ---- a storage buffer behind the 256-byte guard header -------------------------------------------------------
// On this machine stray words land at the start of freshly used buffers, so every buffer the GPU reads keeps its data
// past a guard. Grown by doubling; written whole when its contents change; re-uploaded by the owner after device loss.
export const GUARD = 256;
export class GuardedBuffer {
  constructor(engine, label, usage = BufferUsage.STORAGE | BufferUsage.COPY_DST) {
    this.engine = engine; this.label = label; this.usage = usage; this.buf = null; this.capacity = 0; this.bytes = 0; this.generation = 0;
  }
  // make room for `bytes` (a multiple of 16 is kept); true when the buffer was replaced (bind groups must be rebuilt)
  ensure(bytes) {
    const need = Math.max(16, Math.ceil(bytes / 16) * 16);
    if (this.buf && need <= this.capacity) return false;
    this.capacity = Math.max(need, this.capacity * 2);
    this.buf?.destroy();
    this.buf = new Buffer(this.engine, { label: this.label, size: GUARD + this.capacity, usage: this.usage });
    this.generation++;
    return true;
  }
  write(view) {
    const replaced = this.ensure(view.byteLength);
    this.bytes = view.byteLength;
    if (view.byteLength) this.engine.device.queue.writeBuffer(this.buf.gpu, GUARD, view.buffer, view.byteOffset, view.byteLength);
    return replaced;
  }
  get gpu() { return this.buf.gpu; }
  binding() { return { buffer: this.buf.gpu, offset: GUARD, size: Math.max(16, Math.ceil(this.bytes / 16) * 16) }; }
  destroy() { this.buf?.destroy(); this.buf = null; this.capacity = 0; }
}

// ---- 2D affine maps: [a, b, c, d, e, f] (x' = a x + c y + e, y' = b x + d y + f), SVG's matrix() ----------------
export const aff = {
  identity: () => [1, 0, 0, 1, 0, 0],
  mul: (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]],
  apply: (M, p) => [M[0] * p[0] + M[2] * p[1] + M[4], M[1] * p[0] + M[3] * p[1] + M[5]],
  invert(M) {
    const det = M[0] * M[3] - M[1] * M[2];
    if (!(Math.abs(det) > 1e-12)) throw new Error(`shape: a transform that flattens the shape (determinant ${det}) cannot be drawn; check scale and skew`);
    const a = M[3] / det, b = -M[1] / det, c = -M[2] / det, d = M[0] / det;
    return [a, b, c, d, -(a * M[4] + c * M[5]), -(b * M[4] + d * M[5])];
  },
  // { rotate (deg, clockwise on screen), scale (k | [sx, sy]), skew ([ax, ay] deg), translate [dx, dy], origin [x, y] }
  // → translate(origin + translate) · rotate · skew · scale · translate(−origin); a 6-number array passes through
  from(t, origin = [0, 0], where = 'transform') {
    if (t == null) return aff.identity();
    if (Array.isArray(t)) { if (t.length === 6 && t.every(isNum)) return t.slice(); throw new Error(`${where} as an array must be the six numbers of matrix(a b c d e f), got ${JSON.stringify(t)}`); }
    const o = t.origin != null ? point(t.origin, `${where}.origin`) : origin;
    const tr = t.translate != null ? point(t.translate, `${where}.translate`) : [0, 0];
    const sc = t.scale != null ? pair(t.scale, `${where}.scale`) : [1, 1];
    const sk = t.skew != null ? pair(t.skew, `${where}.skew`) : [0, 0];
    const r = (t.rotate ?? 0) * D2R, c = Math.cos(r), s = Math.sin(r);
    if (!isNum(t.rotate ?? 0)) throw new Error(`${where}.rotate must be degrees, got ${JSON.stringify(t.rotate)}`);
    let M = [1, 0, 0, 1, -o[0], -o[1]];
    M = aff.mul([sc[0], 0, 0, sc[1], 0, 0], M);
    M = aff.mul([1, Math.tan(sk[1] * D2R), Math.tan(sk[0] * D2R), 1, 0, 0], M);
    M = aff.mul([c, s, -s, c, 0, 0], M);
    return aff.mul([1, 0, 0, 1, o[0] + tr[0], o[1] + tr[1]], M);
  },
  // how much the map stretches lengths at most / at least (singular values of the linear part)
  stretch(M) {
    const a = M[0], b = M[1], c = M[2], d = M[3];
    const s1 = a * a + b * b + c * c + d * d, s2 = Math.sqrt(Math.max(0, (a * a + b * b - c * c - d * d) ** 2 + 4 * (a * c + b * d) ** 2));
    return [Math.sqrt(Math.max(0, (s1 + s2) / 2)), Math.sqrt(Math.max(0, (s1 - s2) / 2))];
  },
};

// ---- colour: '#hex' (sRGB, '#rrggbbaa' with alpha), [r, g, b(, a)] linear, a grey number → straight linear rgba --
const color4 = (c, where) => { try { return rgba(c); } catch (e) { throw new Error(`${where}: ${e.message.replace(/^strokes: /, '')}`); } };
// linear rgb → OKLab (the same matrices as <color>'s rgb_to_oklab)
export function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
const linearToSrgb = (v) => v.map((x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(Math.max(x, 0), 1 / 2.4) - 0.055));
const SPACES = { linear: 0, srgb: 1, oklab: 2 };
const GRADS = { linear: 1, radial: 2, conic: 3, distance: 4 };

// a paint: a flat colour, or { linear | radial | conic | distance: geometry, stops: [...], space } → { flat } | { grad }
function paintOf(v, where, box) {
  if (v == null || v === false || v === 'none') return null;
  if (typeof v === 'string' || isNum(v) || Array.isArray(v)) return { flat: color4(v, where) };
  if (typeof v !== 'object') throw new Error(`${where} must be a colour ('#hex', [r, g, b]) or a gradient object, got ${JSON.stringify(v)}`);
  const kind = Object.keys(GRADS).find((k) => k in v);
  if (!kind) throw new Error(`${where}: a gradient names its kind: linear, radial, conic or distance (e.g. { "radial": {}, "stops": ["#fff", "#000"] }), got keys ${Object.keys(v).join(', ')}`);
  const space = v.space ?? 'oklab';
  if (!(space in SPACES)) throw new Error(`${where}.space must be oklab, srgb or linear, got "${space}"`);
  const raw = list(v.stops);
  if (raw.length < 1 || raw.length > 16) throw new Error(`${where}.stops: 1 to 16 stops, got ${raw.length}`);
  const stops = raw.map((s, i) => {
    const pos = Array.isArray(s) && s.length === 2 && isNum(s[0]) && !isNum(s[1]) ? s : null;   // [t, colour]
    const t = pos ? pos[0] : raw.length === 1 ? 0 : i / (raw.length - 1);
    const c = color4(pos ? pos[1] : s, `${where}.stops[${i}]`);
    const inSpace = space === 'oklab' ? linearToOklab(c) : space === 'srgb' ? linearToSrgb(c.slice(0, 3)) : c.slice(0, 3);
    return { t, c: [inSpace[0] * c[3], inSpace[1] * c[3], inSpace[2] * c[3], c[3]] };   // premultiplied in its space (CSS)
  });
  for (let i = 1; i < stops.length; i++) if (stops[i].t < stops[i - 1].t) throw new Error(`${where}.stops: positions must not go back (${stops[i - 1].t} then ${stops[i].t})`);
  const g = v[kind] ?? {};
  const [x0, y0, x1, y1] = box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0;
  let geo;
  if (kind === 'linear') {
    if (Array.isArray(g)) { if (g.length !== 4 || !g.every(isNum)) throw new Error(`${where}.linear must be [x0, y0, x1, y1] or { angle }, got ${JSON.stringify(g)}`); geo = g.slice(); }
    else {   // CSS: 0deg = towards the top, 90deg = towards the right, the line long enough to reach the box's corners
      const a = num(g.angle ?? 180, `${where}.linear.angle`) * D2R, dx = Math.sin(a), dy = -Math.cos(a), half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
      geo = [cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half];
    }
  } else if (kind === 'radial') {
    const at = Array.isArray(g) ? [g[0], g[1]] : g.at ?? [cx, cy], r = Array.isArray(g) ? g[2] : g.r ?? Math.hypot(w, h) / 2;
    geo = [...point(at, `${where}.radial centre`), num(r, `${where}.radial radius`, { min: 1e-6 }), 0];
  } else if (kind === 'conic') {
    const at = Array.isArray(g) ? [g[0], g[1]] : g.at ?? [cx, cy], a = Array.isArray(g) ? g[2] ?? 0 : g.angle ?? 0;
    geo = [...point(at, `${where}.conic centre`), num(a, `${where}.conic angle`) * D2R, 0];
  } else {
    const r = Array.isArray(g) ? g : g.range ?? [0, Math.max(1e-3, Math.min(w, h) / 2)];
    geo = [num(r[0], `${where}.distance[0]`), num(r[1], `${where}.distance[1]`), 0, 0];
    if (geo[1] === geo[0]) geo[1] = geo[0] + 1e-3;
  }
  return { grad: { kind: GRADS[kind], space: SPACES[space], stops, geo } };
}

// ---- geometry: one shape spec → its local geometry (document px, before its transform) ---------------------------
// kind ids shared with the WGSL below
const K = { circle: 0, ellipse: 1, box: 2, roundBox: 3, capsule: 4, ring: 5, arc: 6, arcButt: 7, pie: 8, poly: 9, rays: 10 };
const SHAPE_KINDS = {
  circle: 'at, r', ellipse: 'at, r: [rx, ry]', box: 'rect: [x, y, w, h] | at + size: [w, h] (+ radius for rounded corners)', rect: 'alias of box',
  roundBox: 'box with radius (number or [tl, tr, br, bl])', capsule: 'from, to, r (or r: [r1, r2]: an uneven capsule)', line: 'from, to (a stroked segment)',
  ring: 'at, r, width', arc: 'at, r, width, start, sweep, cap: butt | round', pie: 'at, r, start, sweep', ngon: 'at, r, n', star: 'at, r, n, inner (0..1 of r)',
  polygon: 'points (a contour or a list of contours; holes by even-odd), smooth: corners | smooth, tension', polyline: 'points (open), smooth', path: 'd: SVG path data',
  rays: 'at, n, duty (0..1), angle, r (outer, default: past the frame), inner',
};
export function listShapes() { return Object.entries(SHAPE_KINDS).map(([shape, keys]) => ({ shape, keys })); }

const COMMON = ['shape', 'type', 'fill', 'stroke', 'strokeWidth', 'align', 'opacity', 'feather', 'blend', 'dash', 'dashOffset', 'edge', 'fringe',
  'rotate', 'scale', 'skew', 'translate', 'origin', 'transform', 'repeat', 'palette', 'paletteBy', 'visible', 'id', 'seed', 'note', 'tolerance'];
const KEYS = {
  circle: ['at', 'center', 'r', 'radius'], ellipse: ['at', 'center', 'r', 'rx', 'ry'], box: ['at', 'center', 'size', 'rect', 'radius', 'round'],
  rect: ['at', 'center', 'size', 'rect', 'radius', 'round'], roundBox: ['at', 'center', 'size', 'rect', 'radius', 'round'],
  capsule: ['from', 'to', 'r', 'radius'], line: ['from', 'to', 'points'], ring: ['at', 'center', 'r', 'radius', 'width'],
  arc: ['at', 'center', 'r', 'radius', 'width', 'start', 'sweep', 'cap'], pie: ['at', 'center', 'r', 'radius', 'start', 'sweep'],
  ngon: ['at', 'center', 'r', 'radius', 'n', 'sides', 'round'], star: ['at', 'center', 'r', 'radius', 'n', 'points', 'inner', 'round'],
  polygon: ['points', 'smooth', 'tension', 'round'], polyline: ['points', 'smooth', 'tension', 'closed'], path: ['d', 'round'],
  rays: ['at', 'center', 'n', 'duty', 'angle', 'r', 'radius', 'inner'],
};
const near2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
// a polyline's cumulative lengths
function cumulative(pts, closed) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = s[s.length - 1] + (closed && pts.length > 1 ? Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) : 0);
  return { s, total };
}
// signed area in y-down coordinates: > 0 when the points run clockwise on screen
const area = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const clockwise = (pts) => (area(pts) < 0 ? pts.slice().reverse() : pts);
const arcPts = (c, r, a0, a1, tol) => {   // clockwise angles from 12 o'clock, a0 → a1
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (2 * Math.acos(Math.max(-1, 1 - tol / Math.max(r, 1e-9))) || 1)));
  return Array.from({ length: n + 1 }, (_, k) => { const a = a0 + (a1 - a0) * k / n; return [c[0] + r * Math.sin(a), c[1] - r * Math.cos(a)]; });
};
const dropRepeats = (pts, closed) => { const out = []; for (const p of pts) if (!out.length || !near2(out.at(-1), p)) out.push(p); if (closed && out.length > 1 && near2(out[0], out.at(-1))) out.pop(); return out; };

function geometryOf(spec, where, stage) {
  const kind = spec.shape ?? spec.type;
  if (!(kind in KEYS)) throw new Error(`${where}: unknown shape "${kind}" (known: ${Object.keys(KEYS).join(', ')})`);
  const allowed = new Set([...COMMON, ...KEYS[kind]]);
  for (const k of Object.keys(spec)) if (!allowed.has(k)) throw new Error(`${where} (${kind}): unknown key "${k}" (it takes ${KEYS[kind].join(', ')} and ${COMMON.filter((x) => x !== 'shape' && x !== 'type').join(', ')})`);
  const at = () => point(spec.at ?? spec.center, `${where}.at`);
  const radius = (dflt) => num(spec.r ?? spec.radius ?? dflt, `${where}.r`, { min: 0 });
  const tol = num(spec.tolerance ?? 0.1, `${where}.tolerance`, { min: 1e-3 });
  const g = { id: 0, g0: [0, 0, 0, 0], g1: [0, 0, 0, 0], contours: null, outline: null, open: false, round: 0, L: 0, anchor: [0, 0], bounds: [0, 0, 0, 0], sAnalytic: true };
  const boxGeo = () => {
    let c, b;
    if (spec.rect != null) {
      const r = spec.rect;
      if (!Array.isArray(r) || r.length !== 4 || !r.every(isNum)) throw new Error(`${where}.rect must be [x, y, w, h] (top-left corner and size, px), got ${JSON.stringify(r)}`);
      c = [r[0] + r[2] / 2, r[1] + r[3] / 2]; b = [Math.abs(r[2]) / 2, Math.abs(r[3]) / 2];
    } else { c = at(); const s = pair(spec.size ?? 10, `${where}.size`); b = [Math.abs(s[0]) / 2, Math.abs(s[1]) / 2]; }
    return { c, b };
  };
  switch (kind) {
    case 'circle': { const c = at(), r = radius(10); Object.assign(g, { id: K.circle, g0: [c[0], c[1], r, 0], L: TAU * r, anchor: c, bounds: [c[0] - r, c[1] - r, c[0] + r, c[1] + r] }); break; }
    case 'ellipse': {
      const c = at(), r = spec.rx != null ? [num(spec.rx, `${where}.rx`, { min: 0 }), num(spec.ry ?? spec.rx, `${where}.ry`, { min: 0 })] : pair(spec.r ?? spec.radius ?? 10, `${where}.r`).map(Math.abs);
      const pts = arcPts([0, 0], 1, 0, TAU, tol / Math.max(r[0], r[1], 1e-9)).slice(0, -1).map(([x, y]) => [c[0] + x * r[0], c[1] + y * r[1]]);
      Object.assign(g, { id: K.ellipse, g0: [c[0], c[1], Math.max(r[0], 1e-6), Math.max(r[1], 1e-6)], anchor: c, bounds: [c[0] - r[0], c[1] - r[1], c[0] + r[0], c[1] + r[1]], outline: [pts], sAnalytic: false });
      break;
    }
    case 'box': case 'rect': case 'roundBox': {
      const { c, b } = boxGeo();
      const rad = spec.radius ?? spec.round ?? 0;
      const r4 = (isNum(rad) ? [rad, rad, rad, rad] : Array.isArray(rad) && rad.length === 4 && rad.every(isNum) ? rad : null);
      if (!r4) throw new Error(`${where}.radius must be a number or [tl, tr, br, bl], got ${JSON.stringify(rad)}`);
      const rr = r4.map((x) => Math.max(0, Math.min(x, b[0], b[1])));
      Object.assign(g, { anchor: c, bounds: [c[0] - b[0], c[1] - b[1], c[0] + b[0], c[1] + b[1]] });
      if (rr.every((x) => x === 0) && kind !== 'roundBox') Object.assign(g, { id: K.box, g0: [c[0], c[1], b[0], b[1]], L: 4 * (b[0] + b[1]) });
      else {
        const [tl, tr, br, bl] = rr, q = Math.PI / 2, x0 = c[0] - b[0], x1 = c[0] + b[0], y0 = c[1] - b[1], y1 = c[1] + b[1];
        const pts = [...arcPts([x0 + tl, y0 + tl], tl, -q, 0, tol), ...arcPts([x1 - tr, y0 + tr], tr, 0, q, tol), ...arcPts([x1 - br, y1 - br], br, q, 2 * q, tol), ...arcPts([x0 + bl, y1 - bl], bl, 2 * q, 3 * q, tol)];
        Object.assign(g, { id: K.roundBox, g0: [c[0], c[1], b[0], b[1]], g1: rr, outline: [dropRepeats(pts, true)], sAnalytic: false });
      }
      break;
    }
    case 'capsule': {
      const a = point(spec.from, `${where}.from`), b = point(spec.to, `${where}.to`);
      const [ra, rb] = pair(spec.r ?? spec.radius ?? 10, `${where}.r`).map(Math.abs);
      const h = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // the outline (for arc length): the two circles joined by their outer tangents
      let outline;
      if (h <= Math.abs(ra - rb) + 1e-6) { const [cc, rr] = ra >= rb ? [a, ra] : [b, rb]; outline = arcPts(cc, rr, 0, TAU, tol).slice(0, -1); }
      else {
        const u = [(b[0] - a[0]) / h, (b[1] - a[1]) / h], k = (ra - rb) / h, m = Math.sqrt(1 - k * k);
        const ang = (v) => Math.atan2(v[0], -v[1]);   // clockwise from 12 o'clock
        const v1 = [-u[1], u[0]], v2 = [u[1], -u[0]];   // the two sides
        const n1 = [m * v1[0] + k * u[0], m * v1[1] + k * u[1]], n2 = [m * v2[0] + k * u[0], m * v2[1] + k * u[1]];
        let a1 = ang(n1), a2 = ang(n2), au = ang(u);
        // around b from n1 to n2 through +u, then around a from n2 to n1 through −u
        const sweep = (from, to, via) => { let d = to - from; while (d <= 0) d += TAU; let dv = via - from; while (dv < 0) dv += TAU; return dv <= d ? [from, from + d] : [from, from - (TAU - d)]; };
        const [b0, b1] = sweep(a1, a2, au), [c0, c1] = sweep(a2, a1, au + Math.PI);
        outline = [...arcPts(b, rb, b0, b1, tol), ...arcPts(a, ra, c0, c1, tol)];
      }
      Object.assign(g, { id: K.capsule, g0: [a[0], a[1], b[0], b[1]], g1: [ra, rb, 0, 0], anchor: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        bounds: [Math.min(a[0] - ra, b[0] - rb), Math.min(a[1] - ra, b[1] - rb), Math.max(a[0] + ra, b[0] + rb), Math.max(a[1] + ra, b[1] + rb)], outline: [clockwise(dropRepeats(outline, true))], sAnalytic: false });
      break;
    }
    case 'ring': {
      const c = at(), r = radius(10), w = num(spec.width ?? 2, `${where}.width`, { min: 0 });
      Object.assign(g, { id: K.ring, g0: [c[0], c[1], r, w / 2], L: TAU * r, anchor: c, bounds: [c[0] - r - w / 2, c[1] - r - w / 2, c[0] + r + w / 2, c[1] + r + w / 2] });
      break;
    }
    case 'arc': case 'pie': {
      const c = at(), r = radius(10), a0 = num(spec.start ?? 0, `${where}.start`) * D2R, sw = num(spec.sweep ?? 90, `${where}.sweep`) * D2R;
      if (kind === 'arc') {
        const w = num(spec.width ?? 2, `${where}.width`, { min: 0 }), cap = spec.cap ?? 'butt';
        if (cap !== 'butt' && cap !== 'round') throw new Error(`${where}.cap must be butt or round, got "${cap}"`);
        Object.assign(g, { id: cap === 'round' ? K.arc : K.arcButt, g0: [c[0], c[1], r, w / 2], g1: [a0, Math.max(-TAU, Math.min(TAU, sw)), 0, 0], L: r * Math.abs(sw), anchor: c,
          bounds: [c[0] - r - w / 2, c[1] - r - w / 2, c[0] + r + w / 2, c[1] + r + w / 2] });
      } else {
        const s = Math.max(-TAU, Math.min(TAU, sw)), pts = Math.abs(s) >= TAU - 1e-9 ? arcPts(c, r, a0, a0 + TAU, tol).slice(0, -1) : [c, ...arcPts(c, r, a0, a0 + s, tol)];
        Object.assign(g, { id: K.pie, g0: [c[0], c[1], r, 0], g1: [a0, s, 0, 0], anchor: c, bounds: [c[0] - r, c[1] - r, c[0] + r, c[1] + r], outline: [clockwise(dropRepeats(pts, true))], sAnalytic: false });
      }
      break;
    }
    case 'rays': {
      const c = at(), n = Math.round(num(spec.n ?? 12, `${where}.n`, { min: 1 })), duty = num(spec.duty ?? 0.5, `${where}.duty`, { min: 0 });
      const outer = spec.r ?? spec.radius ?? 2 * Math.hypot(stage[0], stage[1]), inner = num(spec.inner ?? 0, `${where}.inner`, { min: 0 });
      Object.assign(g, { id: K.rays, g0: [c[0], c[1], inner, num(outer, `${where}.r`, { min: 0 })], g1: [n, Math.min(duty, 1), num(spec.angle ?? 0, `${where}.angle`) * D2R, 0], L: outer - inner, anchor: c,
        bounds: [c[0] - outer, c[1] - outer, c[0] + outer, c[1] + outer] });
      break;
    }
    default: {   // everything made of points: ngon, star, polygon, polyline, line, path
      let contours;   // [{ pts, closed }]
      if (kind === 'ngon' || kind === 'star') {
        const c = at(), r = radius(10), n = Math.round(num(spec.n ?? spec.sides ?? (kind === 'star' ? spec.points : null) ?? (kind === 'star' ? 5 : 6), `${where}.n`, { min: 3 }));
        const inner = kind === 'star' ? num(spec.inner ?? 0.5, `${where}.inner`, { min: 0 }) : 1;
        const m = kind === 'star' ? 2 * n : n;
        const pts = Array.from({ length: m }, (_, k) => { const a = k / m * TAU, rr = kind === 'star' && k % 2 ? r * inner : r; return [c[0] + rr * Math.sin(a), c[1] - rr * Math.cos(a)]; });
        contours = [{ pts, closed: true }];
        g.anchor = c;
      } else if (kind === 'path') {
        if (typeof spec.d !== 'string') throw new Error(`${where}.d must be SVG path data, got ${JSON.stringify(spec.d)}`);
        contours = flattenSvg(spec.d, { tolerance: tol }).map((sp) => ({ pts: dropRepeats(sp.points, sp.closed), closed: sp.closed }));
      } else {
        let raw = kind === 'line' && spec.points == null ? [point(spec.from, `${where}.from`), point(spec.to, `${where}.to`)] : spec.points;
        if (!Array.isArray(raw) || !raw.length) throw new Error(`${where}.points must be [[x, y], …] or a list of contours, got ${JSON.stringify(raw)}`);
        const nested = Array.isArray(raw[0]) && Array.isArray(raw[0][0]);
        const closed = kind === 'polygon' || (kind === 'polyline' && spec.closed === true);
        contours = (nested ? raw : [raw]).map((c, ci) => {
          let pts = c.map((p, i) => point(p, `${where}.points${nested ? `[${ci}]` : ''}[${i}]`));
          if (spec.smooth) {
            const mode = spec.smooth === true ? 'smooth' : spec.smooth;
            pts = pathCurve(pts, { mode, tension: spec.tension ?? 0, closed, tolerance: tol }).map((p) => [p[0], p[1]]);
          }
          return { pts: dropRepeats(pts, closed), closed };
        });
      }
      contours = contours.filter((c) => c.pts.length >= (c.closed ? 3 : 2));
      if (!contours.length) throw new Error(`${where} (${kind}): needs at least ${kind === 'polygon' ? 3 : 2} distinct points`);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of contours) for (const p of c.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const first = contours[0], open = contours.every((c) => !c.closed);
      // round: a closed point shape grows by this much and its corners round off (Quilez's rounding)
      const round = open ? 0 : num(spec.round ?? 0, `${where}.round`, { min: 0 });
      Object.assign(g, { id: K.poly, contours, open, round, L: cumulative(first.pts, first.closed).total, bounds: [x0 - round, y0 - round, x1 + round, y1 + round] });
      if (kind !== 'ngon' && kind !== 'star') g.anchor = [(x0 + x1) / 2, (y0 + y1) / 2];
      if (contours.some((c) => c.closed) && contours.some((c) => !c.closed)) throw new Error(`${where} (${kind}): mix of open and closed subpaths; draw them as two shapes`);
    }
  }
  if (g.outline) g.L = cumulative(g.outline[0], true).total;
  return g;
}

// ---- styles ------------------------------------------------------------------------------------------------------
const ALIGN = { center: 0, centre: 0, inside: -1, inner: -1, outside: 1, outer: 1 };
const EDGES = { scallop: 1, zigzag: 2, wave: 3 };
export const SHAPE_BLENDS = {
  over: Blend.premultiplied, alpha: Blend.premultiplied, normal: Blend.premultiplied,
  add: Blend.additive, additive: Blend.additive, max: Blend.max,
  multiply: { color: { srcFactor: 'dst', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } },
  screen: { color: { srcFactor: 'one-minus-dst', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } },
  erase: { color: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha', operation: 'add' } },
};
const F_FILL = 1, F_STROKE = 2, F_OPEN = 4, F_SOUTLINE = 8, F_GRADSTROKE = 16, F_FILLGRAD = 32;

// the repeat block: copies of one shape, each its own instance, transformed in order
//   { count, step: [dx, dy], rotate (deg per copy), scale (factor per copy), origin, grid: [cols, rows], gap: [sx, sy],
//     jitter: { at: px, rotate: deg, scale: share, opacity: share }, seed }
function repeats(rep, where, seed, anchor = [0, 0]) {
  if (!rep) return [{ M: aff.identity(), k: 0, opacity: 1 }];
  const rng = makeRng((rep.seed ?? seed ?? 1) >>> 0 || 1);
  const out = [];
  const jit = rep.jitter ?? {};
  const add = (M, k) => {
    let J = M, op = 1;
    if (jit.at || jit.rotate || jit.scale) {   // each copy wobbles about its own anchor: a hand placing them
      const dx = (rng() * 2 - 1) * (jit.at ?? 0), dy = (rng() * 2 - 1) * (jit.at ?? 0), r = (rng() * 2 - 1) * (jit.rotate ?? 0), s = 1 + (rng() * 2 - 1) * (jit.scale ?? 0);
      J = aff.mul(aff.from({ rotate: r, scale: s, translate: [dx, dy], origin: aff.apply(M, anchor) }), M);
    }
    if (jit.opacity) op = Math.max(0, 1 - rng() * jit.opacity);
    out.push({ M: J, k, opacity: op });
  };
  if (rep.grid) {
    const [cols, rows] = pair(rep.grid, `${where}.repeat.grid`).map((v) => Math.max(1, Math.round(v)));
    const [gx, gy] = pair(rep.gap ?? rep.step ?? 10, `${where}.repeat.gap`);
    if (cols * rows > 1e6) throw new Error(`${where}.repeat: ${cols * rows} copies is more than a million`);
    let k = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) add([1, 0, 0, 1, i * gx, j * gy], k++);
  } else {
    const n = Math.round(num(rep.count ?? 1, `${where}.repeat.count`, { min: 0 }));
    if (n > 1e6) throw new Error(`${where}.repeat: ${n} copies is more than a million`);
    const step = rep.step != null ? point(rep.step, `${where}.repeat.step`) : [0, 0], rot = num(rep.rotate ?? 0, `${where}.repeat.rotate`), sc = num(rep.scale ?? 1, `${where}.repeat.scale`, { min: 0 });
    const o = rep.origin != null ? point(rep.origin, `${where}.repeat.origin`) : [0, 0];
    for (let k = 0; k < n; k++) add(aff.from({ translate: [step[0] * k, step[1] * k], rotate: rot * k, scale: Math.pow(sc, k), origin: o }), k);
  }
  return out;
}

// ---- packing: specs → GPU records ---------------------------------------------------------------------------------
export const RECORD_FLOATS = 76, RECORD_BYTES = RECORD_FLOATS * 4;
const SHAPE_DEFAULTS = { fill: undefined, stroke: null, strokeWidth: 1, align: 'center', opacity: 1, feather: 0, blend: 'over' };

// the shape list as plain data: one entry per instance (repeats expanded), local geometry, paints, transform, margins
export function buildShapes(opts = {}) {
  const stage = opts.stage ?? [1280, 720];
  const sysM = aff.from(opts.transform ?? null, [stage[0] / 2, stage[1] / 2], 'transform');
  const defaults = { ...SHAPE_DEFAULTS };
  for (const k of Object.keys(SHAPE_DEFAULTS)) if (opts[k] !== undefined) defaults[k] = opts[k];
  for (const k of ['edge', 'fringe', 'dash', 'dashOffset']) if (opts[k] !== undefined) defaults[k] = opts[k];
  const field = opts.output === 'field';
  const reach = field ? num(opts.reach ?? 32, 'reach', { min: 0 }) : 0;
  const items = [];
  const shapesIn = list(opts.shapes);
  shapesIn.forEach((raw, si) => {
    if (!raw || typeof raw !== 'object') throw new Error(`shapes[${si}] must be an object with "shape", got ${JSON.stringify(raw)}`);
    const where = `shapes[${si}]${raw.id ? ` "${raw.id}"` : ''}`;
    if (raw.visible === false || raw.visible === 0) return;
    const spec = { ...defaults, ...raw };
    const geo = geometryOf(spec, where, stage);
    const T = aff.from(spec.transform ?? { rotate: spec.rotate, scale: spec.scale, skew: spec.skew, translate: spec.translate, origin: spec.origin }, geo.anchor, `${where} transform`);
    const strokeOn = spec.stroke != null && spec.stroke !== false && spec.stroke !== 'none';
    const fillSpec = spec.fill === undefined ? (strokeOn ? null : '#ffffff') : spec.fill;
    const palette = spec.palette ? list(spec.palette).map((c, i) => color4(c, `${where}.palette[${i}]`)) : null;
    let fillPaint = paintOf(fillSpec, `${where}.fill`, geo.bounds);
    const strokePaint = strokeOn ? paintOf(spec.stroke, `${where}.stroke`, geo.bounds) : null;
    if (fillPaint?.grad && strokePaint?.grad) throw new Error(`${where}: one gradient per shape (fill or stroke); draw the other as a second shape`);
    const sw = num(spec.strokeWidth, `${where}.strokeWidth`, { min: 0 });
    const align = ALIGN[spec.align];
    if (align === undefined) throw new Error(`${where}.align must be center, inside or outside, got "${spec.align}"`);
    if (!(spec.blend in SHAPE_BLENDS)) throw new Error(`${where}.blend must be one of ${Object.keys(SHAPE_BLENDS).join(', ')}, got "${spec.blend}"`);
    const feather = num(spec.feather, `${where}.feather`, { min: 0 });
    const opacity = num(spec.opacity, `${where}.opacity`, { min: 0 });
    // the edge: scallops, pinking or a wave along the outline (or the line, for open paths)
    let edge = [0, 1, 0, 0], erange = [-1e30, 1e30];
    if (spec.edge) {
      const e = spec.edge, name = Object.keys(EDGES).find((k) => k in e);
      if (!name) throw new Error(`${where}.edge names one of scallop, zigzag, wave: { "scallop": [period, depth] }, got ${JSON.stringify(e)}`);
      const [period, depth] = Array.isArray(e[name]) ? e[name] : [e[name]?.period, e[name]?.depth ?? e[name]?.amp];
      let P = num(period, `${where}.edge.${name} period`, { min: 1e-3 });
      const closed = !geo.open;
      if (closed && e.fit !== false && geo.L > 0 && !(e.range)) P = geo.L / Math.max(1, Math.round(geo.L / P));   // whole bumps round a closed edge
      edge = [EDGES[name], P, num(depth ?? 2, `${where}.edge.${name} depth`), num(e.phase ?? 0, `${where}.edge.phase`)];
      if (e.range) erange = pair(e.range, `${where}.edge.range`);
    }
    // the fringe: hairs from the edge outward (eyelash lace, grass, fur)
    let fringe = [0, 0, 0, 0], fringeColor = [0, 0, 0, 0], taper = 0;
    if (spec.fringe) {
      const f = spec.fringe;
      fringe = [num(f.period ?? 4, `${where}.fringe.period`, { min: 0.05 }), num(f.length ?? 8, `${where}.fringe.length`, { min: 0 }), num(f.width ?? 1, `${where}.fringe.width`, { min: 0 }), Math.min(1, num(f.jitter ?? 0, `${where}.fringe.jitter`, { min: 0 }))];
      fringeColor = color4(f.color ?? (strokePaint?.flat ? spec.stroke : fillPaint?.flat ? fillSpec : '#ffffff'), `${where}.fringe.color`);
      taper = Math.min(1, num(f.taper ?? 0, `${where}.fringe.taper`, { min: 0 }));
    }
    // dashes along the stroke (up to two on / off pairs), whole periods round a closed edge
    let dash = [0, 0, 0, 0], dash2 = [0, 0, 0, 0];
    if (spec.dash != null && spec.dash !== 0) {
      let d = list(spec.dash);
      if (!d.every((x) => isNum(x) && x >= 0) || d.length > 4) throw new Error(`${where}.dash: up to four lengths ≥ 0 ([on, off] or [on, off, on, off]), got ${JSON.stringify(spec.dash)}`);
      if (d.length % 2) d = d.concat(d);
      let total = d.reduce((s, x) => s + x, 0);
      if (total > 0) {
        if (!geo.open && geo.L > 0) { const k = geo.L / Math.max(1, Math.round(geo.L / total)) / total; d = d.map((x) => x * k); total *= k; }
        dash = [d[0], d[1], d[2] ?? 0, d[3] ?? 0]; dash2 = [num(spec.dashOffset ?? 0, `${where}.dashOffset`), total, d.length, 0];
      }
    }
    const needS = !!(spec.edge || spec.fringe || dash2[2] || field);
    const reps = repeats(spec.repeat, where, spec.seed, aff.apply(T, geo.anchor));
    reps.forEach(({ M: R, k, opacity: jo }) => {
      let fill = fillPaint;
      if (palette && fill?.flat) fill = { flat: palette[(spec.paletteBy === 'random' ? Math.floor(makeRng(((spec.seed ?? 7) * 7919 + k * 104729) >>> 0 || 1)() * palette.length) : k) % palette.length] };
      items.push({ where, geo, M: aff.mul(sysM, aff.mul(R, T)), fill, stroke: strokePaint, sw: strokeOn ? sw : 0, align: geo.open ? 0 : align, feather, opacity: opacity * jo,
        blend: spec.blend, edge, erange, fringe, fringeColor, taper, dash, dash2, needS, seed: (spec.seed ?? si) + k * 0.6180339 });
    });
  });
  return { items, field, reach, stage };
}

// records for the GPU: the quads in target pixels (scale = target px per document px)
export function packShapes(built, { scale = 1, width = Infinity, height = Infinity } = {}) {
  const { items, reach, field } = built;
  const rec = new Float32Array(Math.max(1, items.length) * RECORD_FLOATS), recU = new Uint32Array(rec.buffer);
  const pts = [], stops = [];
  const groups = [];
  let n = 0;
  for (const it of items) {
    const { geo, M } = it;
    if (!it.fill && !it.stroke && !it.fringe[0] && !field) continue;
    const inv = aff.invert(M);
    // how far past the outline anything can reach (local units): stroke, feather, the edge's bumps, the fringe
    const outward = it.align > 0 ? it.sw : it.align < 0 ? 0 : it.sw / 2;
    const margin = outward + it.feather + Math.abs(it.edge[0] ? it.edge[2] : 0) + it.fringe[1] + reach;
    const [bx0, by0, bx1, by1] = geo.bounds;
    const corners = [[bx0 - margin, by0 - margin], [bx1 + margin, by0 - margin], [bx1 + margin, by1 + margin], [bx0 - margin, by1 + margin]].map((p) => aff.apply(M, p));
    let qx0 = Math.min(...corners.map((p) => p[0])) * scale - 2, qy0 = Math.min(...corners.map((p) => p[1])) * scale - 2;
    let qx1 = Math.max(...corners.map((p) => p[0])) * scale + 2, qy1 = Math.max(...corners.map((p) => p[1])) * scale + 2;
    qx0 = Math.max(qx0, -1); qy0 = Math.max(qy0, -1); qx1 = Math.min(qx1, width + 1); qy1 = Math.min(qy1, height + 1);
    if (!(qx1 > qx0 && qy1 > qy0)) continue;   // off the frame
    const o = n * RECORD_FLOATS;
    rec.set([qx0, qy0, qx1, qy1], o);
    rec.set([inv[0], inv[2], inv[4], 0], o + 4);
    rec.set([inv[1], inv[3], inv[5], 0], o + 8);
    rec.set(geo.g0, o + 12); rec.set(geo.g1, o + 16);
    // points: the polygon itself, or the outline that gives an analytic shape its arc length
    let flags = 0, first = 0, count = 0;
    const contours = geo.contours ?? (it.needS && !geo.sAnalytic && geo.outline ? geo.outline.map((p) => ({ pts: p, closed: true })) : null);
    if (contours) {
      first = pts.length / 4;
      for (const c of contours) {
        const base = pts.length / 4, m = c.pts.length, { s } = cumulative(c.pts, c.closed);
        c.pts.forEach((p, i) => {
          // w: the next point's absolute index; a closing edge (fill only, never stroked) is stored as −(index + 1)
          const nextIdx = i + 1 < m ? base + i + 1 : base;
          const w = i + 1 < m || c.closed ? nextIdx : -(nextIdx + 1);
          pts.push(p[0], p[1], s[i], w);
        });
      }
      count = pts.length / 4 - first;
      if (!geo.contours) flags |= F_SOUTLINE;
    }
    if (it.fill) flags |= F_FILL;
    if (it.stroke && it.sw > 0) flags |= F_STROKE;
    if (geo.open) flags |= F_OPEN;
    recU.set([geo.id | (flags << 8), first, count, 0], o + 20);
    const flat = (p) => p?.flat ?? [1, 1, 1, 1];
    rec.set(flat(it.fill), o + 24); rec.set(flat(it.stroke), o + 28);
    rec.set([it.sw, it.align, it.feather, it.opacity], o + 32);
    rec.set(it.edge, o + 36); rec.set([it.erange[0], it.erange[1], geo.L, 0], o + 40);
    rec.set(it.fringe, o + 44); rec.set(it.fringeColor, o + 48);
    rec.set(it.dash, o + 52); rec.set(it.dash2, o + 56);
    const grad = it.fill?.grad ?? it.stroke?.grad;
    if (grad) {
      recU[o + 20] |= (it.fill?.grad ? F_FILLGRAD : F_GRADSTROKE) << 8;
      rec.set([grad.kind, grad.space, stops.length / 8, grad.stops.length], o + 60);
      rec.set(grad.geo, o + 64);
      for (const s of grad.stops) stops.push(...s.c, s.t, 0, 0, 0);
    }
    rec.set([it.taper, it.seed % 1000, geo.round, 0], o + 68);
    // the transform's metric: local units per document px at least / at most, and the local → document scale
    const [smax, smin] = aff.stretch(M);
    rec.set([1 / Math.max(smax, 1e-12), 1 / Math.max(smin, 1e-12), Math.sqrt(Math.max(smax * smin, 0)), 0], o + 72);
    if (!groups.length || groups.at(-1).blend !== it.blend) groups.push({ blend: it.blend, first: n, count: 0 });
    groups.at(-1).count++;
    n++;
  }
  return { records: rec.subarray(0, Math.max(1, n) * RECORD_FLOATS), count: n, points: new Float32Array(pts.length ? pts : [0, 0, 0, 0]), stops: new Float32Array(stops.length ? stops : [0, 0, 0, 0, 0, 0, 0, 0]), groups };
}

// ---- WGSL ----------------------------------------------------------------------------------------------------------
// The binding-free part: distances with arc length for the shapes the sd2_* library lacks, coverage. Any screenPass
// can use it through `extra` (all coordinates y down, angles clockwise from 12 o'clock, like the documents).
export const SHAPES_WGSL = /* wgsl */ `
// clockwise angle from 12 o'clock of a y-down vector, in [0, TAU)
fn shp_cw_angle(v: vec2f) -> f32 { let a = atan2(v.x, -v.y); return select(a, a + TAU, a < 0.0); }
// v turned so that the clockwise angle m points straight up
fn shp_unturn(v: vec2f, m: f32) -> vec2f { let c = cos(m); let s = sin(m); return vec2f(v.x * c + v.y * s, -v.x * s + v.y * c); }
// circle: (distance, arc length clockwise from 12 o'clock)
fn shp_circle(v: vec2f, r: f32) -> vec2f { return vec2f(sd2_circle(v, r), shp_cw_angle(v) * r); }
// box of half size b: (distance, arc length clockwise from the top-left corner)
fn shp_box(v: vec2f, b: vec2f) -> vec2f {
  let d = sd2_box(v, b);
  let q = abs(v) - b;
  var s = 0.0;
  if (q.y >= q.x) {
    let x = clamp(v.x, -b.x, b.x);
    s = select(x + b.x, 2.0 * b.x + 2.0 * b.y + (b.x - x), v.y > 0.0);
  } else {
    let y = clamp(v.y, -b.y, b.y);
    s = select(4.0 * b.x + 2.0 * b.y + (b.y - y), 2.0 * b.x + (y + b.y), v.x > 0.0);
  }
  return vec2f(d, s);
}
// box with a radius per corner (tl, tr, br, bl; y down)
fn shp_round_box(v: vec2f, b: vec2f, r4: vec4f) -> f32 {
  let r = select(select(r4.w, r4.z, v.x > 0.0), select(r4.x, r4.y, v.x > 0.0), v.y < 0.0);
  let q = abs(v) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - r;
}
// ellipse: the closest point's parameter by Newton from a good start (unrolled), exact distance
fn shp_ell_step(t: f32, p: vec2f, ab: vec2f) -> f32 {
  let c = cos(t); let s = sin(t); let k = ab.x * ab.x - ab.y * ab.y;
  let f = k * s * c - p.x * ab.x * s + p.y * ab.y * c;
  let df = k * (c * c - s * s) - p.x * ab.x * c - p.y * ab.y * s;
  return clamp(t - f / select(df, -1e-9, abs(df) < 1e-12), 0.0, 1.5707964);
}
fn shp_ellipse(v: vec2f, ab: vec2f) -> f32 {
  if (abs(ab.x - ab.y) <= 1e-5 * max(ab.x, ab.y)) { return length(v) - ab.x; }
  let p = abs(v);
  var t = atan2(ab.x * p.y, ab.y * p.x);
  t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab);
  let e = p / ab;
  return length(p - ab * vec2f(cos(t), sin(t))) * select(1.0, -1.0, dot(e, e) < 1.0);
}
// capsule from a to b, radius ra at a and rb at b (Quilez's uneven capsule, any direction)
fn shp_capsule(p: vec2f, a: vec2f, b: vec2f, ra: f32, rb: f32) -> f32 {
  let ba = b - a; let h = length(ba);
  if (h <= abs(ra - rb) + 1e-5) { return min(length(p - a) - ra, length(p - b) - rb); }
  let u = ba / h;
  let w = p - a;
  let q = vec2f(abs(dot(w, vec2f(-u.y, u.x))), dot(w, u));
  let k = (ra - rb) / h; let m = sqrt(max(1.0 - k * k, 0.0));
  let kk = dot(q, vec2f(-k, m));
  if (kk < 0.0) { return length(q) - ra; }
  if (kk > m * h) { return length(q - vec2f(0.0, h)) - rb; }
  return dot(q, vec2f(m, k)) - ra;
}
// arc of radius r, half width hw, from angle a0 sweeping sw (clockwise, radians): (distance, arc length from the start)
fn shp_arc(v: vec2f, r: f32, hw: f32, a0: f32, sw: f32, butt: bool) -> vec2f {
  let h = min(0.5 * abs(sw), PI);
  let u = shp_unturn(v, a0 + 0.5 * sw);
  let p = vec2f(abs(u.x), -u.y);              // the arc symmetric about +y (y up)
  var d = 0.0;
  if (butt) {                                 // an annular sector (Quilez, exact)
    let ch = cos(h); let sh = sin(h);
    let q = vec2f(ch * p.x - sh * p.y, sh * p.x + ch * p.y);
    d = max(abs(length(q) - r) - hw, length(vec2f(q.x, max(0.0, abs(r - q.y) - hw))) * sign(q.x));
  } else {
    let sc = vec2f(sin(h), cos(h));
    d = select(abs(length(p) - r), length(p - sc * r), sc.y * p.x > sc.x * p.y) - hw;
  }
  var rel = (shp_cw_angle(v) - a0) * sign(sw);
  rel = rel - TAU * floor(rel / TAU);
  let span = abs(sw);
  var s = rel;
  if (rel > span) { s = select(0.0, span, rel - span < TAU - rel); }
  return vec2f(d, s * r);
}
// pie (a filled sector), Quilez
fn shp_pie(v: vec2f, r: f32, a0: f32, sw: f32) -> f32 {
  let h = min(0.5 * abs(sw), PI);
  let u = shp_unturn(v, a0 + 0.5 * sw);
  let p = vec2f(abs(u.x), -u.y);
  let c = vec2f(sin(h), cos(h));
  let l = length(p) - r;
  let m = length(p - c * clamp(dot(p, c), 0.0, r));
  return max(l, m * sign(c.y * p.x - c.x * p.y));
}
// a sunburst: n rays, each a duty share of its period, from inner to outer radius: (distance, radius)
fn shp_rays(v: vec2f, inner: f32, outer: f32, n: f32, duty: f32, a0: f32) -> vec2f {
  let rho = length(v);
  let per = TAU / max(n, 1.0);
  let th = shp_cw_angle(v) - a0;
  let phi = th - per * round(th / per);
  let dl = abs(phi) - 0.5 * duty * per;
  let dw = rho * sin(clamp(dl, -0.5 * PI, 0.5 * PI));
  return vec2f(max(max(dw, rho - outer), inner - rho), rho);
}
// the exact box-filtered share of a pixel on the inside of a straight edge with unit normal n, the pixel's centre d px
// inside it (the trapezoid of strokes.js)
fn shp_edge_cov(d: f32, n: vec2f) -> f32 {
  let ax = abs(n.x); let ay = abs(n.y);
  let a = max(max(ax, ay), 1e-6); let b = min(ax, ay);
  let h = 0.5 * (a + b); let k = 0.5 * (a - b);
  if (d >= h) { return 1.0; }
  if (d <= -h) { return 0.0; }
  if (abs(d) <= k) { return 0.5 + d / a; }
  let t = h - abs(d);
  let corner = t * t / (2.0 * a * max(b, 1e-6));
  return select(corner, 1.0 - corner, d > 0.0);
}
fn shp_erf(x: f32) -> f32 {   // Abramowitz–Stegun 7.1.26 (|error| < 1.5e-7)
  let a = abs(x);
  let t = 1.0 / (1.0 + 0.3275911 * a);
  let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  return sign(x) * y;
}
// coverage of the side x < 0 of an edge whose pixel-centre distance is x px (x > 0: outside): crisp (sig 0) or a
// Gaussian edge of standard deviation sig px
fn shp_cov(x: f32, n: vec2f, sig: f32) -> f32 {
  if (sig <= 0.0) { return shp_edge_cov(-x, n); }
  return 0.5 - 0.5 * shp_erf(x / (sig * 1.4142135));
}
`;

const SHAPE_U = 32;   // tsize (2), scale, fieldPeriod, gamma (0 linear, 1 srgb), pad (3)
export const SHAPES_SYSTEM_WGSL = /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
#include <color>
#include <sdf>
#include <frame>
@group(0) @binding(0) var<uniform> F: Frame;
struct ShapeU { tsize: vec2f, scale: f32, fieldPeriod: f32, gamma: f32, pad0: f32, pad1: f32, pad2: f32 };
@group(1) @binding(0) var<uniform> U: ShapeU;
// gamma 'srgb': coverage laid on as display-space alpha, as Illustrator, browsers and 2D canvases composite edges (a dark
// shape on a light ground shows 1 − a × (1 − ink) in sRGB, a light one on dark a × ink): the linear alpha that lands there
fn shp_lin(s: f32) -> f32 { return select(pow((s + 0.055) / 1.055, 2.4), s / 12.92, s <= 0.04045); }
fn shp_srgb(l: f32) -> f32 { return select(1.055 * pow(max(l, 1e-9), 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308); }
fn shp_gamma_alpha(a: f32, c: vec3f) -> f32 {
  let m = saturate(max(max(c.r, c.g), c.b));
  let ms = shp_srgb(m);
  let x = saturate(a);
  if (m >= 0.214) { return shp_lin(x * ms) / max(m, 1e-6); }
  return (1.0 - shp_lin(1.0 - x * (1.0 - ms))) / max(1.0 - m, 1e-6);
}
struct Shape {
  quad: vec4f, inv0: vec4f, inv1: vec4f, g0: vec4f, g1: vec4f, info: vec4u,
  fill: vec4f, stroke: vec4f, style: vec4f, edge: vec4f, edge2: vec4f, fringe: vec4f, fringeColor: vec4f,
  dash: vec4f, dash2: vec4f, grad: vec4f, gradA: vec4f, extra: vec4f, metric: vec4f,
};
struct Stop { c: vec4f, t: vec4f };
@group(1) @binding(1) var<storage, read> SH: array<Shape>;
@group(1) @binding(2) var<storage, read> PTS: array<vec4f>;
@group(1) @binding(3) var<storage, read> STOPS: array<Stop>;
${SHAPES_WGSL}
const F_FILL: u32 = ${F_FILL}u;
const F_STROKE: u32 = ${F_STROKE}u;
const F_OPEN: u32 = ${F_OPEN}u;
const F_SOUTLINE: u32 = ${F_SOUTLINE}u;
const F_GRADSTROKE: u32 = ${F_GRADSTROKE}u;
const F_FILLGRAD: u32 = ${F_FILLGRAD}u;

struct VOut { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) idx: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let q = SH[ii].quad;
  let x = select(q.x, q.z, (vi & 1u) == 1u);
  let y = select(q.y, q.w, (vi & 2u) == 2u);
  var o: VOut;
  o.pos = vec4f(x / U.tsize.x * 2.0 - 1.0, 1.0 - y / U.tsize.y * 2.0, 0.0, 1.0);
  o.idx = ii;
  return o;
}

// points: (distance signed by even-odd over every edge, arc length along the nearest drawn edge, the distance to
// the drawn edges signed by side: + on the left of travel, the outside of a clockwise outline)
fn shp_poly(p: vec2f, first: u32, count: u32) -> vec3f {
  var dAll = 1e30;
  var dStr = 1e30;
  var sBest = 0.0;
  var side = 1.0;
  var inside = false;
  for (var k = 0u; k < count; k++) {
    let a = PTS[first + k];
    let closing = a.w < 0.0;
    let b = PTS[u32(select(a.w, -a.w - 1.0, closing))];
    let e = b.xy - a.xy;
    let w = p - a.xy;
    let t = clamp(dot(w, e) / max(dot(e, e), 1e-12), 0.0, 1.0);
    let dv = w - e * t;
    let d2 = dot(dv, dv);
    dAll = min(dAll, d2);
    if (!closing && d2 < dStr) { dStr = d2; sBest = a.z + t * length(e); side = select(1.0, -1.0, e.x * w.y - e.y * w.x > 0.0); }
    if ((a.y > p.y) != (b.y > p.y)) {
      let xc = a.x + (p.y - a.y) * e.x / e.y;
      if (p.x < xc) { inside = !inside; }
    }
  }
  return vec3f(select(1.0, -1.0, inside) * sqrt(dAll), sBest, side * sqrt(dStr));
}

// (distance for the fill, arc length, distance for the stroke)
fn shp_eval(sh: Shape, p: vec2f) -> vec3f {
  let kind = sh.info.x & 255u;
  let flags = sh.info.x >> 8u;
  var r = vec3f(1e9, 0.0, 1e9);
  let v = p - sh.g0.xy;
  switch (kind) {
    case 0u: { let c = shp_circle(v, sh.g0.z); r = vec3f(c.x, c.y, c.x); }
    case 1u: { let d = shp_ellipse(v, sh.g0.zw); r = vec3f(d, 0.0, d); }
    case 2u: { let c = shp_box(v, sh.g0.zw); r = vec3f(c.x, c.y, c.x); }
    case 3u: { let d = shp_round_box(v, sh.g0.zw, sh.g1); r = vec3f(d, 0.0, d); }
    case 4u: { let d = shp_capsule(p, sh.g0.xy, sh.g0.zw, sh.g1.x, sh.g1.y); r = vec3f(d, 0.0, d); }
    case 5u: { let d = abs(length(v) - sh.g0.z) - sh.g0.w; r = vec3f(d, shp_cw_angle(v) * sh.g0.z, d); }
    case 6u, 7u: { let c = shp_arc(v, sh.g0.z, sh.g0.w, sh.g1.x, sh.g1.y, kind == 7u); r = vec3f(c.x, c.y, c.x); }
    case 8u: { let d = shp_pie(v, sh.g0.z, sh.g1.x, sh.g1.y); r = vec3f(d, 0.0, d); }
    case 9u: { r = shp_poly(p, sh.info.y, sh.info.z); if ((flags & F_OPEN) == 0u) { r.z = r.x; } }
    default: { let c = shp_rays(v, sh.g0.z, sh.g0.w, sh.g1.x, sh.g1.y, sh.g1.z); r = vec3f(c.x, c.y, c.x); }
  }
  if ((flags & F_SOUTLINE) != 0u) { r.y = shp_poly(p, sh.info.y, sh.info.z).y; }
  return r;
}

// how far the edge moves out at arc length s: scallops (round arcs meeting in cusps), zigzag (pinking), wave
fn shp_edge(sh: Shape, s: f32) -> f32 {
  let kind = sh.edge.x;
  if (kind < 0.5 || s < sh.edge2.x || s > sh.edge2.y) { return 0.0; }
  let u = fract((s + sh.edge.w) / sh.edge.y);
  var b = 0.0;
  if (kind < 1.5) { let x = 2.0 * u - 1.0; b = sqrt(max(0.0, 1.0 - x * x)); }
  else if (kind < 2.5) { b = 1.0 - abs(2.0 * u - 1.0); }
  else { b = sin(TAU * u); }
  return sh.edge.z * b;
}
// dashes along the stroke: coverage across the dash ends (butt), gs: arc length per pixel
fn shp_dash(sh: Shape, s: f32, gs: f32) -> f32 {
  let n = u32(sh.dash2.z + 0.5);
  if (n == 0u) { return 1.0; }
  let total = sh.dash2.y;
  let ph = s + sh.dash2.x;
  let c0 = sh.dash.x * 0.5;
  var q = ph - total * round((ph - c0) / total);
  var best = abs(q - c0) - sh.dash.x * 0.5;
  if (n > 2u) {
    let c1 = sh.dash.x + sh.dash.y + sh.dash.z * 0.5;
    q = ph - total * round((ph - c1) / total);
    best = min(best, abs(q - c1) - sh.dash.z * 0.5);
  }
  return saturate(0.5 - best / max(gs, 1e-6));
}
// one hair per period of arc length, from the edge (d = 0) outward to its length; gd, gs: distance and arc length per pixel
fn shp_fringe(sh: Shape, d: f32, s: f32, gd: f32, gs: f32) -> f32 {
  let per = sh.fringe.x;
  if (per <= 0.0 || sh.fringe.y <= 0.0) { return 0.0; }
  let k = floor(s / per);
  let len = sh.fringe.y * (1.0 - sh.fringe.w * hash12(vec2f(k, sh.extra.y)));
  let along = saturate((len - d) / gd + 0.5) * saturate(d / gd + 0.5);
  let hw = 0.5 * sh.fringe.z * (1.0 - sh.extra.x * saturate(d / max(len, 1e-6))) / max(gs, 1e-6);
  let c = abs(s - (k + 0.5) * per) / max(gs, 1e-6);
  let across = saturate(saturate(0.5 + hw - c) + saturate(0.5 + hw + c) - 1.0);
  return along * across;
}
// a gradient's colour at local point lp (dIn: distance inside the edge, for "distance" gradients): straight rgb, alpha
fn shp_grad(sh: Shape, lp: vec2f, dIn: f32) -> vec4f {
  let kind = sh.grad.x;
  var t = 0.0;
  if (kind < 1.5) { let e = sh.gradA.zw - sh.gradA.xy; t = dot(lp - sh.gradA.xy, e) / max(dot(e, e), 1e-12); }
  else if (kind < 2.5) { t = length(lp - sh.gradA.xy) / max(sh.gradA.z, 1e-6); }
  else if (kind < 3.5) { let a = shp_cw_angle(lp - sh.gradA.xy) - sh.gradA.z; t = a / TAU - floor(a / TAU); }
  else { t = (dIn - sh.gradA.x) / (sh.gradA.y - sh.gradA.x); }
  t = saturate(t);
  let first = u32(sh.grad.z);
  let n = u32(sh.grad.w);
  var c = STOPS[first].c;
  for (var k = 1u; k < n; k++) {
    let a = STOPS[first + k - 1u];
    let b = STOPS[first + k];
    if (t > a.t.x && t <= b.t.x) { c = mix(a.c, b.c, (t - a.t.x) / max(b.t.x - a.t.x, 1e-9)); }
    if (t > b.t.x) { c = b.c; }
  }
  let al = c.a;
  let v = select(c.rgb / al, vec3f(0.0), al <= 1e-6);
  var rgb = v;
  if (sh.grad.y > 1.5) { rgb = oklab_to_rgb(v); } else if (sh.grad.y > 0.5) { rgb = srgb_to_linear(v); }
  return vec4f(max(rgb, vec3f(0.0)), al);
}

struct Cov { fill: f32, under: f32, band: f32, dash: f32, hair: f32, s: f32, df: f32, dk: f32, lF: f32, nF: vec2f, sigF: f32, lp: vec2f };
// everything one pixel needs: coverages of the fill (outside the stroke band), of the band, of the fill under the
// band, of the fringe. The screen gradients come first, in uniform control flow.
fn shp_cover(sh: Shape, pos: vec2f) -> Cov {
  let q = pos / U.scale;
  let lp = vec2f(dot(sh.inv0.xy, q) + sh.inv0.z, dot(sh.inv1.xy, q) + sh.inv1.z);
  let flags = sh.info.x >> 8u;
  let open = (flags & F_OPEN) != 0u;
  let ev = shp_eval(sh, lp);
  let off = shp_edge(sh, ev.y) + sh.extra.z;          // the edge's bumps, plus any rounding (point shapes grow by it)
  let df = select(ev.x - off, ev.x - sh.extra.z, open);
  let dk = ev.z - off;                                 // open paths: signed by side, so a thin band stays exact
  let gF = vec2f(dpdxFine(df), dpdyFine(df));
  let gK = vec2f(dpdxFine(dk), dpdyFine(dk));
  let gS = vec2f(dpdxFine(ev.y), dpdyFine(ev.y));
  // an exact distance changes at the transform's rate (between its two stretches); finite differences across a medial
  // axis, a cap or a seam say otherwise, so the measured rate is held to that range (bumpy edges may be steeper)
  let gLo = sh.metric.x / U.scale;
  let gHi = sh.metric.y / U.scale * select(1.05, 4.0, sh.edge.x > 0.5);
  let mF = length(gF); let mK = length(gK);
  let lF = clamp(mF, 0.95 * gLo, gHi);
  let lK = clamp(mK, 0.95 * gLo, gHi);
  let nF = select(vec2f(1.0, 0.0), gF / mF, mF > 1e-12);
  let nK = select(vec2f(1.0, 0.0), gK / mK, mK > 1e-12);
  var lS = length(gS);
  if (lS > 0.25 * max(sh.edge2.z, 1.0) || lS < 1e-9) { lS = lF; }   // across a closed outline's seam: the distance's rate
  lS = clamp(lS, 0.25 * gLo, 4.0 * gHi);
  let fe = sh.style.z;
  let sigF = select(0.0, sqrt(0.0625 * fe * fe / (lF * lF) + 0.083333), fe > 0.0);
  let sigK = select(0.0, sqrt(0.0625 * fe * fe / (lK * lK) + 0.083333), fe > 0.0);
  let w = sh.style.x;
  let al = sh.style.y;
  var a = -0.5 * w;
  var b = 0.5 * w;
  if (!open && al < -0.5) { a = -w; b = 0.0; } else if (!open && al > 0.5) { a = 0.0; b = w; }
  var c: Cov;
  c.s = ev.y; c.df = df; c.dk = dk; c.lF = lF; c.nF = nF; c.sigF = sigF; c.lp = lp;
  c.fill = shp_cov(df / lF, nF, sigF);
  c.under = 0.0; c.band = 0.0; c.hair = 0.0; c.dash = 1.0;
  if ((flags & F_STROKE) != 0u && w > 0.0) {
    c.band = max(shp_cov((dk - b) / lK, nK, sigK) - shp_cov((dk - a) / lK, nK, sigK), 0.0);
    c.dash = shp_dash(sh, ev.y, lS);
    if (!open) {
      let top = min(b, 0.0);
      c.under = select(0.0, max(shp_cov((df - top) / lF, nF, sigF) - shp_cov((df - a) / lF, nF, sigF), 0.0), a < top);
      c.fill = shp_cov((df - min(a, 0.0)) / lF, nF, sigF);
    }
  }
  if (sh.fringe.x > 0.0) { c.hair = shp_fringe(sh, select(df, dk, open), ev.y, lF, lS); }
  // a plain box: the product of its two slabs, exact at the corners when it is axis-aligned (square joins, like SVG's
  // rect) and an exact Gaussian blur when feathered (a Gaussian is separable)
  if ((sh.info.x & 255u) == 2u && sh.edge.x < 0.5) {
    let v = lp - sh.g0.xy;
    let gx = max(length(sh.inv0.xy) / U.scale, 1e-9);
    let gy = max(length(sh.inv1.xy) / U.scale, 1e-9);
    let nx = sh.inv0.xy / max(length(sh.inv0.xy), 1e-12);
    let ny = sh.inv1.xy / max(length(sh.inv1.xy), 1e-12);
    let sx = select(0.0, sqrt(0.0625 * fe * fe / (gx * gx) + 0.083333), fe > 0.0);
    let sy = select(0.0, sqrt(0.0625 * fe * fe / (gy * gy) + 0.083333), fe > 0.0);
    let f0 = shp_box_cov(v, sh.g0.zw, min(a, 0.0), gx, gy, nx, ny, sx, sy);
    if ((flags & F_STROKE) != 0u && w > 0.0) {
      let fa_ = shp_box_cov(v, sh.g0.zw, a, gx, gy, nx, ny, sx, sy);
      c.band = max(shp_box_cov(v, sh.g0.zw, b, gx, gy, nx, ny, sx, sy) - fa_, 0.0);
      c.under = select(0.0, max(shp_box_cov(v, sh.g0.zw, min(b, 0.0), gx, gy, nx, ny, sx, sy) - fa_, 0.0), a < min(b, 0.0));
      c.fill = f0;
    } else { c.fill = shp_box_cov(v, sh.g0.zw, 0.0, gx, gy, nx, ny, sx, sy); }
  }
  return c;
}
// coverage of a slab |u| < e (exact for thin slabs too), u in local units, g local units per pixel
fn shp_slab(u: f32, e: f32, g: f32, n: vec2f, sig: f32) -> f32 {
  if (e <= 0.0) { return 0.0; }
  return max(shp_cov((u - e) / g, n, sig) - shp_cov((u + e) / g, n, sig), 0.0);
}
// a box of half size b grown by off (square corners)
fn shp_box_cov(v: vec2f, b: vec2f, off: f32, gx: f32, gy: f32, nx: vec2f, ny: vec2f, sx: f32, sy: f32) -> f32 {
  return shp_slab(v.x, b.x + off, gx, nx, sx) * shp_slab(v.y, b.y + off, gy, ny, sy);
}

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let sh = SH[i.idx];
  let c = shp_cover(sh, i.pos.xy);
  let flags = sh.info.x >> 8u;
  var fp = sh.fill;
  var sp = sh.stroke;
  if ((flags & F_FILLGRAD) != 0u) { fp = shp_grad(sh, c.lp, -c.df); }
  if ((flags & F_GRADSTROKE) != 0u) { sp = shp_grad(sh, c.lp, -c.df); }
  let hasFill = (flags & F_FILL) != 0u;
  let fa = select(0.0, fp.a, hasFill);
  let sa = sp.a;
  var col = vec4f(0.0);
  if ((flags & F_OPEN) != 0u) {
    let cs = c.band * c.dash * sa;
    col = vec4f(sp.rgb * cs, cs) + vec4f(fp.rgb * fa * c.fill, fa * c.fill) * (1.0 - cs);
  } else {
    // three disjoint parts of the pixel: the fill outside the band, the band over the fill (the fill shows through
    // the stroke's transparency and its dash gaps), the band outside the fill
    let fillCov = c.fill + c.under * (1.0 - sa * c.dash);
    let cs = c.band * c.dash * sa;
    col = vec4f(sp.rgb * cs + fp.rgb * fa * fillCov, cs + fa * fillCov);
  }
  if (c.hair > 0.0) { let h = c.hair * sh.fringeColor.a; col = col + vec4f(sh.fringeColor.rgb * h, h) * (1.0 - col.a); }
  col = col * sh.style.w;
  if (U.gamma > 0.5 && col.a > 0.0 && col.a < 1.0) { let rgb = col.rgb / col.a; let a2 = saturate(shp_gamma_alpha(col.a, rgb)); col = vec4f(rgb * a2, a2); }
  if (col.a <= 0.0 && dot(col.rgb, vec3f(1.0)) <= 0.0) { discard; }
  return col;
}

// the field: signed distance in document px (negative inside; an open path's is signed by side, + on its left), arc
// length along the edge (local px), its phase within U.fieldPeriod (precise even in a half-float layer), the fill's coverage
@fragment fn fs_field(i: VOut) -> @location(0) vec4f {
  let sh = SH[i.idx];
  let c = shp_cover(sh, i.pos.xy);
  let open = ((sh.info.x >> 8u) & F_OPEN) != 0u;
  return vec4f(select(c.df, c.dk, open) * sh.metric.z, c.s, fract(c.s / U.fieldPeriod), c.fill);
}
`;

// ---- the GPU side --------------------------------------------------------------------------------------------------
export const SHAPES_DEFAULTS = { stage: null, shapes: [], output: 'color', fieldPeriod: 16, reach: 32, transform: null, format: 'rgba16float', gamma: 'linear' };
const GEOMETRY = ['shapes', 'transform', 'stage', 'output', 'reach', 'fill', 'stroke', 'strokeWidth', 'align', 'opacity', 'feather', 'blend', 'edge', 'fringe', 'dash', 'dashOffset'];

export function shapes(engine, opts = {}) { return new Shapes(engine, opts); }

const SYSTEM_KEYS = [...Object.keys(SHAPES_DEFAULTS), ...Object.keys(SHAPE_DEFAULTS), 'edge', 'fringe', 'dash', 'dashOffset', 'label', 'note', 'id'];
function checkSystemKeys(o, label) {
  for (const k of Object.keys(o)) if (!SYSTEM_KEYS.includes(k)) throw new Error(`${label}: unknown key "${k}" (a shape system takes shapes, output, fieldPeriod, reach, transform and defaults for its shapes: ${[...Object.keys(SHAPE_DEFAULTS), 'edge', 'fringe', 'dash', 'dashOffset'].join(', ')})`);
}

export class Shapes {
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.label = opts.label ?? 'shapes';
    checkSystemKeys(opts, this.label);
    this.opts = { ...SHAPES_DEFAULTS, ...opts };
    if (this.opts.output !== 'color' && this.opts.output !== 'field') throw new Error(`${this.label}: output must be color or field, got "${this.opts.output}"`);
    if (this.opts.gamma !== 'linear' && this.opts.gamma !== 'srgb') throw new Error(`${this.label}: gamma must be linear or srgb, got "${this.opts.gamma}"`);
    this.layoutSpec = [{ buffer: 'uniform', dynamic: true, minSize: SHAPE_U }, { buffer: 'read-only-storage' }, { buffer: 'read-only-storage' }, { buffer: 'read-only-storage' }];
    this.layout = engine.layouts.get(this.layoutSpec, 'shapes/layout');
    this.shapesBuf = new GuardedBuffer(engine, `${this.label}/shapes`);
    this.pointsBuf = new GuardedBuffer(engine, `${this.label}/points`);
    this.stopsBuf = new GuardedBuffer(engine, `${this.label}/stops`);
    this.pipes = new Map(); this.module = null; this._bg = null; this._bgKey = '';
    this.built = null; this.packedFor = '';
    this.rebuild();
    engine.onRestore?.(() => { this.pipes.clear(); this.module = null; this._bg = null; this.packedFor = ''; this.layout = engine.layouts.get(this.layoutSpec, 'shapes/layout'); });
  }
  get stage() { return this.opts.stage ?? [this.engine.width, this.engine.height]; }
  rebuild() { this.built = buildShapes({ ...this.opts, stage: this.stage }); this.packedFor = ''; this.stats = { shapes: this.built.items.length }; }

  // every value may change every frame; the shape list is re-packed (cheap), buffers only grow
  set(partial = {}) {
    if (!partial) return this;
    checkSystemKeys(partial, this.label);
    const next = { ...this.opts, ...partial };
    if (next.gamma !== 'linear' && next.gamma !== 'srgb') throw new Error(`${this.label}: gamma must be linear or srgb, got "${next.gamma}"`);
    const changed = GEOMETRY.some((k) => k in partial) || 'fieldPeriod' in partial;
    this.opts = next;
    if (changed) this.rebuild();
    return this;
  }

  // records for a W × H target (re-packed when the drawing or the target size changes)
  pack(W, H) {
    const scale = W / this.stage[0], key = `${W}x${H}`;
    if (this.packedFor === key) return this.packed;
    const p = packShapes(this.built, { scale, width: W, height: H });
    this.shapesBuf.write(p.records); this.pointsBuf.write(p.points); this.stopsBuf.write(p.stops);
    this.packed = p; this.packedFor = key; this.scale = scale;
    this.stats = { shapes: this.built.items.length, drawn: p.count, points: p.points.length / 4, stops: p.stops.length / 8, draws: p.groups.length };
    return p;
  }

  pipeline(format, blend, field) {
    const key = `${format}|${field ? 'field' : blend}`;
    let p = this.pipes.get(key);
    if (p) return p;
    const e = this.engine;
    this.module ??= e.shaders.module(SHAPES_SYSTEM_WGSL, 'shapes');
    p = e.shaders.renderPipeline({
      label: `shapes/${field ? 'field' : blend}`, layouts: [e.frameLayout, this.layout],
      vertex: { module: this.module, entry: 'vs', buffers: [] },
      fragment: { module: this.module, entry: field ? 'fs_field' : 'fs', targets: [{ format, blend: field ? undefined : SHAPE_BLENDS[blend] }] },
      primitive: { topology: 'triangle-strip', cullMode: 'none' },
    });
    this.pipes.set(key, p);
    return p;
  }

  bindGroup() {
    const e = this.engine;
    const key = `${e.bindGeneration}|${this.shapesBuf.generation}|${this.pointsBuf.generation}|${this.stopsBuf.generation}|${this.shapesBuf.bytes}|${this.pointsBuf.bytes}|${this.stopsBuf.bytes}`;
    if (this._bg && this._bgKey === key) return this._bg;
    this._bg = e.device.createBindGroup({ label: `${this.label}/bind`, layout: this.layout, entries: [
      { binding: 0, resource: { buffer: e.uniforms.gpu, offset: 0, size: SHAPE_U } },
      { binding: 1, resource: this.shapesBuf.binding() }, { binding: 2, resource: this.pointsBuf.binding() }, { binding: 3, resource: this.stopsBuf.binding() },
    ] });
    this._bgKey = key;
    return this._bg;
  }

  // record the draws inside a render pass over a W × H target of `format`
  draw(pass, { width, height, format = this.opts.format } = {}) {
    const e = this.engine;
    const W = width ?? e.width, H = height ?? e.height;
    const p = this.pack(W, H);
    if (!p.count) return;
    if (e.uniforms.head + 512 > e.uniforms.size) throw new Error(`${this.label}: the uniform ring is full this frame; draw fewer shape systems`);
    const u = e.uniform(SHAPE_U);
    u.f32[0] = W; u.f32[1] = H; u.f32[2] = this.scale; u.f32[3] = this.opts.fieldPeriod ?? 16; u.f32[4] = this.opts.gamma === 'srgb' ? 1 : 0;
    e.device.queue.writeBuffer(e.uniforms.gpu, u.offset, e.uniforms.cpu, u.offset, u.size);
    const field = this.opts.output === 'field';
    pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]);
    pass.setBindGroup(1, this.bindGroup(), [u.offset]);
    for (const g of field ? [{ blend: 'field', first: 0, count: p.count }] : p.groups) {
      pass.setPipeline(this.pipeline(format, g.blend, field));
      pass.draw(4, g.count, 0, g.first);
      e.stats.draws++;
    }
  }

  // a pass of its own: into target (a graph handle), over what is there (load) or cleared to `clear`
  render(graph, { target, load = 'load', clear = [0, 0, 0, 0], name = null } = {}) {
    if (!target) throw new Error(`${this.label}.render: needs { target } (a graph texture handle)`);
    const c = Array.isArray(clear) ? { r: clear[0] ?? 0, g: clear[1] ?? 0, b: clear[2] ?? 0, a: clear[3] ?? 1 } : clear;
    // pack now (declaration time) so a bad shape fails here with its message, not inside the frame's execution
    this.pack(target.width, target.height);
    graph.pass(name ?? `shape: ${this.label}`, { color: [{ handle: target, load, clear: c }] }, (pass) => this.draw(pass, { width: target.width, height: target.height, format: target.format }));
    return target;
  }

  describe() {
    const kinds = {};
    for (const it of this.built.items) { const k = Object.keys(K).find((n) => K[n] === it.geo.id); kinds[k] = (kinds[k] ?? 0) + 1; }
    return { type: 'shape', output: this.opts.output, kinds, stats: this.stats };
  }
  destroy() { this.shapesBuf.destroy(); this.pointsBuf.destroy(); this.stopsBuf.destroy(); }
}

// The document system: registerSystemType('shape', shapeSystem). The spec is shapes() options as data; shapes are
// written in the document's pixels (stage = width × height, so every tier draws the same picture). set() takes the
// live values (any number in any shape: positions, radii, colours, opacity, the edge's phase …) every frame.
export function shapeSystem(ctx, spec, { name = 'shape' } = {}) {
  const { into, type, ...opts } = spec;
  const s = shapes(ctx.engine, { stage: [ctx.baseWidth ?? ctx.width, ctx.baseHeight ?? ctx.height], label: name, ...opts });
  return {
    shapes: s,
    set(live) { if (live) { const { into: _i, type: _t, ...rest } = live; s.set(rest); } },
    render(graph, { target, load = 'load', clear }) { s.render(graph, { target, load, clear, name: `shape: ${name}` }); },
    describe: () => s.describe(),
    destroy: () => s.destroy(),
  };
}
