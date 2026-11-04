// Scatter: many shapes thrown into a heap. Shreds of 1-bit pattern sheets, confetti, torn rags, a pile of torn
// paper, splinters flying out of it, long strips flung sideways; every throw a new heap ("reseed": "frame") or one
// heap that stays ("reseed": "none").
//
//   const heap = scatter(engine, {
//     stage: [593, 474], count: 560, reseed: 'frame', seed: 1,
//     place: { box: [310, 228, 162, 122], round: 0.6, wobble: 0.15 },        // centre and radii of the heap, px
//     shapes: [{ kind: 'rect', share: 0.62 }, { kind: 'splinter', share: 0.22 }, { kind: 'strip', share: 0.03 }, { kind: 'rag', share: 0.13 }],
//     fill: { patterns: { checker: 5, bayer: 4, diamonds: 2, 'rules45': 1, grain: 1 }, scale: [1, 3], tone: [0.5, 1],
//             invert: 0.7, stencil: 0.3, opacity: [0.5, 1], ink: '#ffffff', paper: '#000000' },
//     supersample: 2 });
//   heap.render(graph, { target: hdr, load: 'clear', clear: [0, 0, 0, 1], t });   // t: the frame clock (reseeding)
//
// A shape is a piece of paper printed with one bitmap fill (patterns.js): its marks are `ink`, its sheet `paper`;
// `invert` prints the pattern's negative, `stencil` lets only the marks land (the sheet is clear film), `opacity`
// lets the shapes under it through (where the greys of a 1-bit heap come from). Kinds:
//   rect      a block cut with scissors (`rough` px of wandering edge on a `ragged` share of them, `tilt` share turned)
//   sliver    a tall thin block
//   splinter  a thin shard tapering to points: flying out of the heap (`fly` share, `directions`), or lying in it
//   strip     a long thin strip flung sideways across the middle
//   rag       a torn rag: the edge wanders and frays by `rough` px
// Sizes are full widths and heights in the stage's pixels (the reference's), drawn from [min, max] leaning to the
// small end; angles in degrees, clockwise on screen. Bits of `scale` px (an integer step from the range, jittered by
// `fill.jitter`, so bits come out irregular like a resampled gif) sit square to the frame unless `turn: true`.
// `fill.image: "@layer"` makes each shape a window onto that image, its tone screened by the pattern (shreds torn
// from a dithered photograph; pattern 'flat' shows the image's own tones, `imageFilter: 'nearest'` keeps a 1-bit
// sheet's bits crisp); `imageAt: 'stage'` keeps the window where the shape lies, `imageScale` image px per px.
// Composition: in display values by default (space 'display', as Flash, canvas and paint programs compose: a 50 %
// white shred over black reads 50 % grey), or in linear light (space 'linear'). Supersampling: n × n samples a pixel.
// Everything is a pure function of (seed, throw): the same frame always gives the same heap. One draw call of
// instanced quads (each shape costs only the pixels it covers), one flat sample loop per pixel.

import { Buffer, BufferUsage, Texture, TextureUsage } from './resources.js';
import { Blend } from './shader.js';
import { screenPass } from './post.js';
import { patternId } from './patterns.js';

const DEG = Math.PI / 180;
const GUARD = 256;                    // the 256-byte guard header: records start 64 words into the buffer
export const RECORD_VEC4 = 7, RECORD_FLOATS = RECORD_VEC4 * 4;
export const SCATTER_KINDS = ['rect', 'sliver', 'splinter', 'strip', 'rag'];
const SDF_OF = { rect: 0, sliver: 0, strip: 0, splinter: 1, rag: 2 };
const MAX_COUNT = 20000;

export const KIND_DEFAULTS = {
  rect: { share: 1, size: [[5, 93], [4, 73]], lean: 2, angle: [-34, 34], tilt: 0.25, rough: [0.4, 2], ragged: 0.5, spread: 0.95 },
  sliver: { share: 1, size: [[2, 9], [27, 107]], lean: 1, angle: [-34, 34], tilt: 0.25, rough: [0.4, 1.5], ragged: 0.3, spread: 0.95 },
  splinter: { share: 1, length: [16, 120], width: [0.8, 3.3], taper: 0.6, fly: 0.45, directions: { sideways: 0.5, vertical: 0.2, any: 0.3 },
    inside: { length: [10, 60], width: [0.8, 2.7] }, spread: 0.85 },
  strip: { share: 1, length: [160, 500], width: [1.2, 3.2], angle: [-1.2, 1.2], spread: [50, 45] },
  rag: { share: 1, size: [[13, 80], [11, 67]], lean: 1, angle: [-34, 34], tilt: 1, rough: [2, 8], spread: 0.8 },
};
export const FILL_DEFAULTS = { patterns: ['checker'], scale: [1, 2], jitter: 0.15, tone: [0.3, 0.7], invert: 0, stencil: 0, opacity: [1, 1], tint: [1, 1],
  ink: '#000000', paper: '#ffffff', turn: false, image: null, imageScale: 1, imageAt: 'random', imageFilter: 'linear' };
export const SCATTER_DEFAULTS = { count: 300, seed: 1, reseed: 'none', throws: 0, stage: null, place: { box: null, round: 0.6, wobble: 0.15, jitter: 0.06 },
  shapes: [{ kind: 'rect' }], fill: FILL_DEFAULTS, fixed: [], supersample: 2, space: 'display' };

// ---- pure helpers (node-testable) ---------------------------------------------------------------------------------
function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
// a stream of uniforms 0..1 for one shape of one throw: depends on (seed, throw, k) only, so changing the count keeps
// every other shape where it was
function stream(seed, th, k) {
  let s = pcg((pcg((seed >>> 0) ^ 0x51ed27) + Math.imul(th + 1, 0x9e3779b1) + pcg(k + 0x2545f491)) >>> 0);
  return () => { s = pcg((s + 0x6d2b79f5) >>> 0); return s / 4294967296; };
}
const range = (v, r) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * r : +v);
const small = (v, r) => range(v, r * r);                       // [min, max] leaning to the small end
const pair = (v) => (Array.isArray(v) ? [+v[0], +(v[1] ?? v[0])] : [+v, +v]);
const enc = (x) => { const v = Math.min(1, Math.max(0, x)); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; };
const dec = (s) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));
// '#hex' (sRGB) or a linear [r, g, b] → the composition space's values ('display': sRGB-encoded, 'linear')
export function colourIn(c, space) {
  if (typeof c === 'string') {
    const h = c.replace('#', '');
    if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) throw new Error(`scatter: colour must be '#rrggbb' or a linear [r, g, b], got ${JSON.stringify(c)}`);
    const n = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
    const s = n.map((x) => parseInt(x, 16) / 255);
    return space === 'linear' ? s.map(dec) : s;
  }
  if (typeof c === 'number') c = [c, c, c];
  if (!Array.isArray(c) || c.length < 3 || !c.every((x) => typeof x === 'number' && Number.isFinite(x))) throw new Error(`scatter: colour must be '#rrggbb' or a linear [r, g, b], got ${JSON.stringify(c)}`);
  return space === 'linear' ? c.slice(0, 3) : c.slice(0, 3).map(enc);
}
// a choice: a value, a list (equal weights) or { value: weight } → [[value, cumulative share], …]
function choices(v, where) {
  let list;
  if (Array.isArray(v) && !(v.length === 3 && v.every((x) => typeof x === 'number'))) list = v.map((x) => [x, 1]);
  else if (v && typeof v === 'object' && !Array.isArray(v)) list = Object.entries(v).map(([k, w]) => [k, +w]);
  else list = [[v, 1]];
  const total = list.reduce((a, [, w]) => a + Math.max(0, w), 0);
  if (!(total > 0)) throw new Error(`scatter: ${where} needs at least one choice with a weight above 0, got ${JSON.stringify(v)}`);
  let acc = 0;
  return list.map(([x, w]) => { acc += Math.max(0, w) / total; return [x, acc]; });
}
const pick = (cs, r) => { for (const [x, c] of cs) if (r < c) return x; return cs[cs.length - 1][0]; };
// the heap's outline breathes differently in every throw: three slow harmonics of the angle with seeded phases
function outline(seed, th) {
  const h = (i) => pcg((pcg(seed >>> 0) + Math.imul(th + 7, 0x632be5ab) + i * 0x9e3779b9) >>> 0) / 4294967296 * Math.PI * 2;
  const ph = [h(1), h(2), h(3)];
  return (a) => (Math.sin(a + ph[0]) + Math.sin(2 * a + ph[1]) / 2 + Math.sin(3 * a + ph[2]) / 3) / 1.8333;
}
const gauss = (r1, r2) => { const r = Math.sqrt(-2 * Math.log(Math.max(r1, 1e-7))), a = 2 * Math.PI * r2; return [r * Math.cos(a), r * Math.sin(a)]; };

// the throw a frame shows: reseed 'none' → 0; 'frame' → the frame within the loop; N → one throw per N frames
export function throwOf(reseed, { frame = 0, loop = 0 } = {}, throws = 0) {
  if (reseed == null || reseed === 'none' || reseed === false || reseed === 0) return 0;
  const hold = reseed === 'frame' || reseed === true ? 1 : Math.max(1, Math.round(+reseed));
  if (!Number.isFinite(hold)) throw new Error(`scatter: reseed must be "frame", "none" or a number of frames, got ${JSON.stringify(reseed)}`);
  const f = loop > 0 ? ((frame % loop) + loop) % loop : frame;
  const th = Math.floor(f / hold);
  const n = throws > 0 ? throws : loop > 0 ? Math.ceil(loop / hold) : 0;
  return n > 0 ? th % n : th;
}

function normalise(o) {
  const opts = { ...SCATTER_DEFAULTS, ...o };
  const count = Math.round(+opts.count);
  if (!(count >= 0 && count <= MAX_COUNT)) throw new Error(`scatter: count must be 0 to ${MAX_COUNT}, got ${JSON.stringify(opts.count)}`);
  if (!['display', 'linear'].includes(opts.space)) throw new Error(`scatter: space must be 'display' or 'linear', got "${opts.space}"`);
  const ss = Math.round(+(typeof opts.supersample === 'object' && opts.supersample ? Math.sqrt(opts.supersample.samples ?? 4) : opts.supersample));
  if (!(ss >= 1 && ss <= 4)) throw new Error(`scatter: supersample is samples per side, 1 to 4 (2 = 4 samples a pixel), got ${JSON.stringify(opts.supersample)}`);
  const shapes = (Array.isArray(opts.shapes) ? opts.shapes : [opts.shapes]).map((s, i) => {
    const kind = typeof s === 'string' ? s : s?.kind;
    if (!SCATTER_KINDS.includes(kind)) throw new Error(`scatter: shapes[${i}].kind must be one of ${SCATTER_KINDS.join(', ')}, got ${JSON.stringify(kind)}`);
    return { ...KIND_DEFAULTS[kind], ...(typeof s === 'object' ? s : {}), kind };
  });
  return { ...opts, count, ss, shapes, place: { ...SCATTER_DEFAULTS.place, ...(opts.place ?? {}) }, fill: { ...FILL_DEFAULTS, ...(opts.fill ?? {}) } };
}

// one fill, resolved for a shape: { pattern, bit, tone, flags, opacity, ink, paper, offset }
function fillFor(f, rnd, space, cache) {
  const key = f;
  let c = cache.get(key);
  if (!c) {
    const pats = choices(f.patterns ?? 'checker', 'fill.patterns').map(([p, w]) => [patternId(p), w]);
    c = { pats, ink: choices(f.ink, 'fill.ink').map(([x, w]) => [colourIn(x, space), w]), paper: choices(f.paper, 'fill.paper').map(([x, w]) => [colourIn(x, space), w]) };
    cache.set(key, c);
  }
  const [s0, s1] = pair(f.scale).map((v) => Math.max(1, Math.round(v)));
  const steps = Math.max(0, s1 - s0), r = rnd();
  const bit = (s0 + Math.min(steps, Math.floor(r * r * (steps + 1)))) * (1 + (+f.jitter || 0) * (2 * rnd() - 1));
  const tint = range(f.tint ?? 1, rnd());
  const flags = (rnd() < (+f.invert || 0) ? 1 : 0) | (rnd() < (+f.stencil || 0) ? 2 : 0) | (f.turn ? 4 : 0);
  return { pattern: pick(c.pats, rnd()), bit, tone: range(f.tone, rnd()), flags, opacity: range(f.opacity, rnd()),
    ink: pick(c.ink, rnd()).map((v) => v * tint), paper: pick(c.paper, rnd()).map((v) => v * tint), offset: [Math.floor(rnd() * 64), Math.floor(rnd() * 64)], wu: rnd(), wv: rnd(),
    image: !!f.image, imageAt: f.imageAt, imageScale: f.imageScale, imageFilter: f.imageFilter };
}

// scatterLayout(opts, throwIndex, { stage, image: { width, height } }) → { records: Float32Array (RECORD_FLOATS per
// shape: centre, half size, angle, sdf kind, rough, noise seed; pattern, bit px, tone, flags; opacity, taper, bit
// offset; ink; paper; image window), count, kinds: { rect: n, … } }. Fixed shapes under the heap come first, those
// with over: true last.
export function scatterLayout(o, th = 0, { stage = [640, 480], image = null } = {}) {
  const opts = o.ss ? o : normalise(o);
  const { count, place, shapes, space, seed } = opts;
  const [W, H] = opts.stage ?? stage;
  const box = place.box ?? [W / 2, H / 2, W * 0.3, H * 0.3];
  const C = [box[0], box[1]], R = [box[2], box[3] ?? box[2]];
  const wob = outline(seed, th), round = +place.round || 0, wobble = +place.wobble || 0, jit = +place.jitter || 0;
  const heap = (u, v) => {
    let bx = u * 2 - 1, by = v * 2 - 1;
    const l = Math.hypot(bx, by);
    if (l > 1) { const m = 1 + (1 / l - 1) * round; bx *= m; by *= m; }
    const k = 1 + wobble * wob(Math.atan2(by, bx));
    return [bx * k, by * k];
  };
  const kindCs = choices(Object.fromEntries(shapes.map((s, i) => [i, +s.share])), 'shapes[].share');
  const kindFill = shapes.map((s) => (s.fill ? { ...opts.fill, ...s.fill } : opts.fill));
  const cache = new Map();
  const fixed = (opts.fixed ?? []).map((s, i) => ({ ...s, i }));
  const under = fixed.filter((s) => !s.over), over = fixed.filter((s) => s.over);
  const n = count + fixed.length;
  const out = new Float32Array(Math.max(1, n) * RECORD_FLOATS);
  const kinds = Object.fromEntries(SCATTER_KINDS.map((k) => [k, 0]));
  const imgScale = image ? [1 / image.width, 1 / image.height] : [0, 0];
  let w = 0;
  const put = (g, f) => {
    const o2 = w * RECORD_FLOATS;
    const win = !f.image ? [0, 0, 0, 0] : f.imageAt === 'stage' ? [0, 0, 1, 1] : [f.wu, f.wv, imgScale[0] * (+f.imageScale || 1), imgScale[1] * (+f.imageScale || 1)];
    out.set([g.cx, g.cy, g.hx, g.hy, g.angle, SDF_OF[g.kind], g.rough, g.nz, f.pattern, f.bit, f.tone, f.flags | (f.image && f.imageAt === 'stage' ? 8 : 0) | (f.image && f.imageFilter === 'nearest' ? 16 : 0),
      f.opacity, g.taper ?? 0, f.offset[0], f.offset[1], ...f.ink, 0, ...f.paper, 0, ...win], o2);
    kinds[g.kind]++; w++;
  };
  const fixedRecord = (s) => {
    const rnd = stream(seed ^ 0x5bd1e995, th, s.i);
    const kind = SCATTER_KINDS.includes(s.kind) ? s.kind : (() => { throw new Error(`scatter: fixed[${s.i}].kind must be one of ${SCATTER_KINDS.join(', ')}, got ${JSON.stringify(s.kind)}`); })();
    if (!Array.isArray(s.at) || !Array.isArray(s.size)) throw new Error(`scatter: fixed[${s.i}] needs "at": [x, y] and "size": [w, h] (px)`);
    const f = fillFor({ ...opts.fill, ...(s.fill ?? {}), ...Object.fromEntries(['pattern', 'scale', 'tone', 'ink', 'paper', 'invert', 'stencil', 'opacity'].filter((k) => s[k] != null).map((k) => [k === 'pattern' ? 'patterns' : k, s[k]])) }, rnd, space, cache);
    put({ kind, cx: s.at[0], cy: s.at[1], hx: s.size[0] / 2, hy: s.size[1] / 2, angle: (s.angle ?? 0) * DEG, rough: s.rough ?? 0, nz: (s.i * 13.7) % 97, taper: s.taper ?? (kind === 'splinter' ? 0.6 : 0) }, f);
  };
  under.forEach(fixedRecord);
  for (let k = 0; k < count; k++) {
    const rnd = stream(seed, th, k);
    const si = +pick(kindCs, rnd()), s = shapes[si];
    const f = fillFor(kindFill[si], rnd, space, cache);
    const lean = (v, r) => range(v, Math.pow(r, s.lean ?? 2));
    const g = { kind: s.kind, nz: rnd() * 50 + k * 3.1, rough: 0, taper: 0, angle: 0 };
    if (s.kind === 'splinter') {
      const flies = rnd() < (+s.fly || 0);
      if (flies) {
        const dir = pick(choices(s.directions ?? 'sideways', 'splinter directions'), rnd()), r1 = rnd(), r2 = rnd();
        let a = dir === 'vertical' ? (r1 < 0.5 ? -Math.PI / 2 : Math.PI / 2) + (r2 - 0.5) * 0.3 : dir === 'any' ? Math.PI * 2 * r2 : (r1 < 0.5 ? Math.PI : 0) + (r2 - 0.5) * 0.3;
        const len = small(s.length, rnd()), d = [Math.cos(a), Math.sin(a)], side = 2 * rnd() - 1, reach = range([0.5, 0.95], rnd()) * (Math.abs(d[1]) > 0.5 ? 0.8 : 1);
        g.cx = C[0] + d[0] * R[0] * reach - d[1] * R[0] * 0.8 * side + d[0] * len / 2;
        g.cy = C[1] + d[1] * R[1] * reach + d[0] * R[1] * 0.8 * side + d[1] * len / 2;
        g.hx = len / 2; g.hy = range(s.width, rnd()) / 2; g.angle = a;
      } else {
        const [hu, hv] = heap(rnd(), rnd()), ins = { ...KIND_DEFAULTS.splinter.inside, ...(s.inside ?? {}) };
        g.cx = C[0] + R[0] * hu * (s.spread ?? 0.85); g.cy = C[1] + R[1] * hv * (s.spread ?? 0.85);
        g.hx = small(ins.length, rnd()) / 2; g.hy = range(ins.width, rnd()) / 2; g.angle = Math.PI * 2 * rnd();
      }
      g.taper = +s.taper || 0;
    } else if (s.kind === 'strip') {
      const [gx, gy] = gauss(rnd(), rnd()), sp = pair(s.spread ?? [50, 45]);
      g.cx = C[0] + gx * sp[0]; g.cy = C[1] + gy * sp[1];
      g.hx = range(s.length, rnd()) / 2; g.hy = range(s.width, rnd()) / 2; g.angle = range(s.angle ?? 0, rnd()) * DEG;
    } else {
      const [hu, hv] = heap(rnd(), rnd()), [gx, gy] = gauss(rnd(), rnd()), sp = s.spread ?? 0.95;
      g.cx = C[0] + R[0] * (hu * sp + gx * jit); g.cy = C[1] + R[1] * (hv * sp + gy * jit);
      const size = s.size ?? KIND_DEFAULTS[s.kind].size;
      g.hx = lean(size[0], rnd()) / 2; g.hy = lean(size[1] ?? size[0], rnd()) / 2;
      const tilted = rnd() < (s.tilt ?? 0);
      g.angle = tilted ? range(s.angle ?? 0, rnd()) * DEG : 0;
      if (s.kind === 'rag' || rnd() < (s.ragged ?? 0)) g.rough = range(s.rough ?? 0, rnd());
    }
    put(g, f);
  }
  over.forEach(fixedRecord);
  return { records: out, count: w, kinds };
}

// ---- the GPU part --------------------------------------------------------------------------------------------------
export const SCATTER_WGSL = /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
#include <color>
#include <pattern>
struct SP { tsize: vec2f, stage: vec2f, scale: f32, ss: f32, pad0: f32, pad1: f32 };
@group(0) @binding(0) var<uniform> U: SP;
@group(0) @binding(1) var<storage, read> rec: array<vec4f>;
@group(0) @binding(2) var img: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var smpNearest: sampler;
struct VOut { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) k: u32 };

// signed distance-like edge test of a shape in its own frame l (px): < 0 inside. kind 0 a cut (scissors that
// wander by rough px), 1 a shard tapering to points, 2 a torn rag (the edge wanders and frays by rough px)
fn shape_sd(l: vec2f, hs: vec2f, kind: f32, rough: f32, nz: f32, taper: f32) -> f32 {
  var e = abs(l) - hs;
  if (kind > 1.5) {
    e.x -= rough * (0.65 * snoise2(vec2f(l.y * 0.09, nz)) + 0.35 * snoise2(vec2f(l.y * 0.37, nz + 5.3)));
    e.y -= rough * (0.65 * snoise2(vec2f(l.x * 0.09, nz + 11.0)) + 0.35 * snoise2(vec2f(l.x * 0.37, nz + 17.0)));
  } else if (kind > 0.5) {
    e.y = abs(l.y) - hs.y * (1.0 - taper * saturate(abs(l.x) / max(hs.x, 1e-3)));
  } else if (rough > 0.0) {
    e.x -= rough * snoise2(vec2f(l.y * 0.06, nz));
    e.y -= rough * snoise2(vec2f(l.x * 0.06, nz + 17.0));
  }
  return max(e.x, e.y);
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let r0 = rec[ii * ${RECORD_VEC4}u];
  let r1 = rec[ii * ${RECORD_VEC4}u + 1u];
  let corner = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let m = r0.zw + vec2f(r1.z * 1.05 + 1.5 / U.scale);
  let t = (r0.xy + rot2(corner * m, r1.x)) * U.scale;
  var o: VOut;
  o.pos = vec4f(t.x / U.tsize.x * 2.0 - 1.0, 1.0 - t.y / U.tsize.y * 2.0, 0.0, 1.0);
  o.k = ii;
  return o;
}

@fragment fn fs(v: VOut) -> @location(0) vec4f {
  let b0 = v.k * ${RECORD_VEC4}u;
  let r0 = rec[b0];
  let r1 = rec[b0 + 1u];
  let r2 = rec[b0 + 2u];
  let r3 = rec[b0 + 3u];
  let ink = rec[b0 + 4u].rgb;
  let paper = rec[b0 + 5u].rgb;
  let win = rec[b0 + 6u];
  let flags = u32(r2.w + 0.5);
  let turn = (flags & 4u) != 0u;
  let n = u32(U.ss + 0.5);
  let nn = n * n;
  var acc = vec4f(0.0);
  for (var j = 0u; j < nn; j++) {
    let sub = (vec2f(f32(j % n), f32(j / n)) + 0.5) / f32(n) - 0.5;
    let p = (v.pos.xy + sub) / U.scale;
    let l = rot2(p - r0.xy, -r1.x);
    let inside = 1.0 - step(0.0, shape_sd(l, r0.zw, r1.y, r1.z, r1.w, r3.y));
    let cell = floor(select(p - r0.xy, l, turn) / r2.y + r3.zw);
    var tone = r2.z;
    if (win.z > 0.0) {
      let cq = (cell + 0.5 - r3.zw) * r2.y;
      let pc = r0.xy + select(cq, rot2(cq, r1.x), turn);
      let uv = select(win.xy + rot2(pc - r0.xy, -r1.x) * win.zw, pc / U.stage, (flags & 8u) != 0u);
      let c = select(textureSampleLevel(img, smp, uv, 0.0).rgb, textureSampleLevel(img, smpNearest, uv, 0.0).rgb, (flags & 16u) != 0u);
      tone = saturate(1.0 - linear_to_srgb(vec3f(max(luma(c), 0.0))).x + r2.z - 0.5);
    }
    var b = pattern(u32(r2.x + 0.5), cell, tone, l / (2.0 * r0.zw) + 0.5);
    b = select(b, 1.0 - b, (flags & 1u) != 0u);
    let a = inside * select(1.0, b, (flags & 2u) != 0u) * r3.x;
    acc += vec4f(mix(paper, ink, b) * a, a);
  }
  return acc / f32(nn);
}`;

const SP_BYTES = 32;
// a storage buffer behind the guard header, grown by doubling
class Records {
  constructor(engine, label) { this.engine = engine; this.label = label; this.buf = null; this.capacity = 0; this.bytes = 0; }
  write(f32) {
    const need = Math.max(16, f32.byteLength);
    if (!this.buf || need > this.capacity) {
      this.capacity = Math.max(need, this.capacity * 2);
      this.buf?.destroy();
      this.buf = new Buffer(this.engine, { label: this.label, size: GUARD + this.capacity, usage: BufferUsage.STORAGE | BufferUsage.COPY_DST });
    }
    this.bytes = f32.byteLength;
    this.engine.device.queue.writeBuffer(this.buf.gpu, GUARD, f32.buffer, f32.byteOffset, f32.byteLength);
  }
  binding() { return { buffer: this.buf.gpu, offset: GUARD, size: Math.max(16, this.bytes) }; }
  destroy() { this.buf?.destroy(); this.buf = null; this.capacity = 0; }
}

export function scatter(engine, opts = {}) { return new Scatter(engine, opts); }

export class Scatter {
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.label = opts.label ?? 'scatter';
    this.raw = { ...opts };
    this.opts = normalise(this.raw);
    this.records = new Records(engine, `${this.label}/records`);
    this.layout = engine.layouts.get([{ buffer: 'uniform', dynamic: true, minSize: SP_BYTES }, { buffer: 'read-only-storage' }, { texture: 'float' }, { sampler: 'filtering' }, { sampler: 'non-filtering' }], 'scatter/layout');
    this.key = null; this.last = null; this.pipes = new Map();
    engine.onRestore?.(() => { this.pipes.clear(); this.module = null; this.key = null; this.blank = null; this.layout = engine.layouts.get(this.layout.spec, 'scatter/layout'); });
  }
  // any option, any frame: the next render rebuilds the layout (cheap: a few hundred shapes on the CPU)
  set(partial = {}) {
    if (!partial) return this;
    this.raw = { ...this.raw, ...partial };
    this.opts = normalise(this.raw);
    this.key = null;
    return this;
  }
  blankTexture() {
    if (!this.blank) {
      this.blank = new Texture(this.engine, { label: 'scatter blank', width: 1, height: 1, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
      this.engine.device.queue.writeTexture({ texture: this.blank.gpu }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]);
    }
    return this.blank;
  }
  // the layout of the throw this clock shows, uploaded when it changed
  update(t = {}, image = null) {
    const th = throwOf(this.opts.reseed, { frame: t.frame ?? 0, loop: t.loop ?? 0 }, +this.opts.throws || 0);
    const iw = image?.width ?? 0, ih = image?.height ?? 0;
    const key = `${th}|${iw}x${ih}`;
    if (key !== this.key) {
      const stage = this.opts.stage ?? [this.engine.width ?? 640, this.engine.height ?? 480];
      this.last = scatterLayout(this.opts, th, { stage, image: image ? { width: iw, height: ih } : null });
      this.last.throw = th;
      this.records.write(this.last.records.subarray(0, Math.max(1, this.last.count) * RECORD_FLOATS));
      this.key = key;
    }
    return this.last;
  }
  pipeline(format) {
    let p = this.pipes.get(format);
    if (p) return p;
    const e = this.engine;
    this.module ??= e.shaders.module(SCATTER_WGSL, 'scatter');
    p = e.shaders.renderPipeline({ label: 'scatter', layouts: [this.layout],
      vertex: { module: this.module, entry: 'vs', buffers: [] },
      fragment: { module: this.module, entry: 'fs', targets: [{ format, blend: Blend.premultiplied }] },
      primitive: { topology: 'triangle-strip', cullMode: 'none' } });
    this.pipes.set(format, p);
    return p;
  }
  // the draw pass into `sheet` (premultiplied over what is there); image: the texture or handle fill.image names
  drawPass(graph, sheet, { name, load, clear, image }) {
    const e = this.engine, o = this.opts;
    const stage = o.stage ?? [sheet.width, sheet.height];
    const u = e.uniform(SP_BYTES);
    u.f32.set([sheet.width, sheet.height, stage[0], stage[1], sheet.width / stage[0], o.ss, 0, 0]);
    const count = this.last.count;
    const img = image ?? this.blankTexture();
    const reads = image?.graph ? [image] : [];
    graph.pass(name, { color: [{ handle: sheet, load, clear }], reads }, (pass) => {
      if (!count) return;
      pass.setPipeline(this.pipeline(sheet.format));
      pass.setBindGroup(0, graph.bindGroup(this.layout, [{ buffer: e.uniforms.buf, offset: 0, size: SP_BYTES }, this.records.binding(), img, e.samplers.linear, e.samplers.nearest], name), [u.offset]);
      pass.draw(4, count);
      e.stats.draws++;
    });
  }
  // render(graph, { target, load, clear, t, image, name }): the heap of the throw t shows, over what is there (load) or a
  // cleared target. In display space the heap and what is under it are composed in display values, then written back.
  render(graph, { target, load = 'load', clear = null, t = {}, image = null, name = null } = {}) {
    if (!target) throw new Error(`${this.label}.render: needs { target } (a graph texture handle)`);
    const nm = name ?? `scatter: ${this.label}`;
    const imgTex = image && !image.graph && !(image instanceof Texture) && image.texture ? image.texture : image;
    this.update(t, imgTex);
    const cl = Array.isArray(clear) ? { r: clear[0] ?? 0, g: clear[1] ?? 0, b: clear[2] ?? 0, a: clear[3] ?? 1 } : (clear ?? { r: 0, g: 0, b: 0, a: 0 });
    if (this.opts.space === 'linear') { this.drawPass(graph, target, { name: nm, load, clear: cl, image: imgTex }); return target; }
    const sheet = graph.texture(`${nm} (display)`, { format: 'rgba16float', width: target.width, height: target.height });
    if (load === 'load') {
      screenPass(graph, { name: `${nm}: under`, out: sheet, inputs: { src: target },
        fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let c = textureLoad(src, vec2i(i.pos.xy), 0); return vec4f(linear_to_srgb(max(c.rgb, vec3f(0.0))), c.a); }' });
      this.drawPass(graph, sheet, { name: nm, load: 'load', clear: cl, image: imgTex });
    } else {
      const ec = [cl.r, cl.g, cl.b].map((x) => enc(x));
      this.drawPass(graph, sheet, { name: nm, load: 'clear', clear: { r: ec[0], g: ec[1], b: ec[2], a: cl.a }, image: imgTex });
    }
    screenPass(graph, { name: `${nm}: out`, out: target, inputs: { src: sheet },
      fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let c = textureLoad(src, vec2i(i.pos.xy), 0); return vec4f(srgb_to_linear(max(c.rgb, vec3f(0.0))), c.a); }' });
    return target;
  }
  describe() {
    const { label: _l, ...rest } = this.raw;
    return { type: 'scatter', ...JSON.parse(JSON.stringify(rest, (k, v) => (v && typeof v === 'object' && (v.gpu || v.graph) ? '<texture>' : v))),
      throw: this.last?.throw ?? null, shapes: this.last?.count ?? 0, kinds: this.last?.kinds ?? null };
  }
  destroy() { this.records.destroy(); this.blank?.destroy(); this.blank = null; }
}

// the one image a scatter's fills cut from (the top fill's or a kind's); two different ones are an error
export function scatterImage(opts) {
  const all = [opts.fill?.image, ...(opts.shapes ?? []).map((s) => s?.fill?.image)].filter((v) => v != null && v !== false);
  const distinct = [...new Set(all)];
  if (distinct.length > 1) throw new Error(`scatter: the fills name ${distinct.length} images (${distinct.map((v) => (typeof v === 'string' ? v : 'a texture')).join(', ')}); one scatter cuts from one image: use a scatter per image`);
  return distinct[0] ?? null;
}

// The document system: registerSystemType('scatter', scatterSystem). Sizes and places are the document's pixels
// (stage = width × height, so every tier draws the same heap); "reseed": "frame" throws a new heap every frame (the
// loop repeats them); "fill": { "image": "@layer" } cuts the shapes from a layer drawn earlier or a loaded image.
export function scatterSystem(ctx, spec, { name = 'scatter' } = {}) {
  const { into: _i, type: _t, ...opts } = spec;
  const s = scatter(ctx.engine, { stage: [ctx.baseWidth ?? ctx.width, ctx.baseHeight ?? ctx.height], label: name, ...opts });
  return {
    scatter: s,
    set(live) { if (live) { const { into: _a, type: _b, ...rest } = live; s.set(rest); } },
    render(graph, { target, load = 'load', clear, t, ref }) {
      const im = scatterImage(s.opts);
      const image = typeof im === 'string' && im[0] === '@' ? ref(im.slice(1)) : im ?? null;
      s.render(graph, { target, load, clear, t, image, name: `scatter: ${name}` });
    },
    describe: () => s.describe(),
    destroy: () => s.destroy(),
  };
}
