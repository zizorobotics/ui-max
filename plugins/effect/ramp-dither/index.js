// effect/ramp-dither: hand-shaded pixel art in colour ranges. Each cell finds the ramp segment its colour lies on (two
// neighbouring entries of one material's range, OKLab) and takes one of those two entries by an ordered Bayer screen,
// never a third colour and never another ramp's. DESIGN.md has the process and why amiga's global snap is not enough.
// The contract is lib/engine/plugins.js; post.js (screenPass) says what a finishing step may do.
// post.js reads GPU enums when it loads and Node has none: load it only where a GPU exists (the gate's node test imports
// this file in plain Node).
const { screenPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/post.js') : { screenPass: null };

export const MAX_ENTRIES = 64;
const ORDERS = { none: 0, bayer2: 1, bayer4: 2, bayer8: 3 };

// '#rrggbb' (sRGB, as a picker or a trace gives it) or [r, g, b] (linear, the engine's own) → linear [r, g, b]
export function linearColour(c) {
  if (Array.isArray(c) && c.length >= 3 && c.every((v) => Number.isFinite(Number(v)))) return c.slice(0, 3).map(Number);
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c));
  if (!m) throw new Error(`rampDither: a colour is '#rrggbb' or [r, g, b], got ${JSON.stringify(c)}`);
  return [0, 2, 4].map((k) => { const v = parseInt(m[1].slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
}

// linear rgb → OKLab (the same matrices as lib/engine/wgsl/lib.js rgb_to_oklab)
export function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}

// ramps: [[colour, colour, …], …] (a colour alone is a ramp of one) → the entries (linear and OKLab) and the segments,
// each segment the indices of two neighbouring entries of one ramp (a ramp of one: a segment from the entry to itself)
export function buildRamps(ramps) {
  if (!Array.isArray(ramps) || !ramps.length) throw new Error('rampDither: `ramps` is a list of ramps, each a list of colours (dark to light), e.g. [["#131727", "#1f1f2f"], ["#f3f3ff"]]');
  const linear = [], lab = [], segments = [];
  for (const [r, ramp] of ramps.entries()) {
    const list = typeof ramp === 'string' || (Array.isArray(ramp) && ramp.length === 3 && ramp.every((v) => typeof v === 'number')) ? [ramp] : ramp;
    if (!Array.isArray(list) || !list.length) throw new Error(`rampDither: ramp ${r} is empty`);
    const first = linear.length;
    for (const c of list) { const lin = linearColour(c); linear.push(lin); lab.push(oklab(lin)); }
    if (linear.length > MAX_ENTRIES) throw new Error(`rampDither: at most ${MAX_ENTRIES} entries over all ramps, got ${linear.length}`);
    if (list.length === 1) segments.push([first, first]);
    for (let k = first; k < linear.length - 1; k++) segments.push([k, k + 1]);
  }
  return { linear, lab, segments };
}

// the ordered threshold of cell p (integers), in (0, 1): the same as the WGSL below (amiga's Bayer, half a step up)
export function threshold(p, order) {
  const b2 = (x, y) => { const fx = Math.floor(x), fy = Math.floor(y); const v = fx / 2 + fy * fy * 0.75; return v - Math.floor(v); };
  if (order === 0) return 0.5;
  if (order === 1) return b2(p[0], p[1]) + 0.125;
  if (order === 2) return b2(p[0] / 2, p[1] / 2) * 0.25 + b2(p[0], p[1]) + 0.03125;
  return b2(p[0] / 4, p[1] / 4) * 0.0625 + b2(p[0] / 2, p[1] / 2) * 0.25 + b2(p[0], p[1]) + 0.0078125;
}

// one cell on the CPU, exactly as the pass does it: the index of the entry it takes (the test checks the GPU's logic here)
export function ditherCell(lin, p, table, { dither = 'bayer2', hold = 0, bias = 0, reach = Infinity } = {}) {
  const x = oklab(lin.map((v) => Math.max(0, v)));
  let bd = Infinity, bt = 0, bs = 0;
  table.segments.forEach(([ia, ib], k) => {
    const a = table.lab[ia], b = table.lab[ib], ab = b.map((v, j) => v - a[j]), l2 = ab.reduce((s, v) => s + v * v, 0);
    const t = l2 > 1e-12 ? Math.min(1, Math.max(0, x.reduce((s, v, j) => s + (v - a[j]) * ab[j], 0) / l2)) : 0;
    const d = x.reduce((s, v, j) => s + (v - a[j] - ab[j] * t) ** 2, 0);
    if (d < bd) { bd = d; bt = t; bs = k; }
  });
  if (Math.sqrt(bd) > reach) return -1;
  const t = Math.min(1, Math.max(0, Math.min(1, Math.max(0, (bt - hold) / Math.max(1 - 2 * hold, 1e-4))) + bias));
  return t > threshold(p, ORDERS[dither]) ? table.segments[bs][1] : table.segments[bs][0];
}

const vec3 = (v) => `vec3f(${v.map((x) => x.toFixed(6)).join(', ')})`;

export default {
  name: 'effect/ramp-dither',
  effects: {
    // ["rampDither", { ramps: [["#131727", "#1f1f2f"], ["#2f334f", …, "#6b6ba7"], ["#f3f3ff"]], dither, cell, offset, hold, bias, reach, filter }]
    rampDither(graph, src, { ramps, dither = 'bayer2', cell = 1, offset = [0, 0], hold = 0, bias = 0, reach = 1e3, filter = 'nearest' } = {}) {
      const order = ORDERS[dither];
      if (order == null) throw new Error(`rampDither: dither "${dither}" (none | bayer2 | bayer4 | bayer8)`);
      if (filter !== 'nearest' && filter !== 'box') throw new Error(`rampDither: filter "${filter}" (nearest | box)`);
      const T = buildRamps(ramps);
      if (!screenPass) throw new Error('rampDither: needs WebGPU (post.js did not load here)');
      const out = graph.texture('rampDither', { format: src.format ?? src.desc?.format ?? 'rgba16float', width: src.width, height: src.height });
      const extra = `const ENT_N: u32 = ${T.linear.length}u;
const LAB = array<vec3f, ${T.lab.length}>(${T.lab.map(vec3).join(', ')});
const LIN = array<vec3f, ${T.linear.length}>(${T.linear.map(vec3).join(', ')});
const SEG_N: u32 = ${T.segments.length}u;
const SEG = array<vec2u, ${T.segments.length}>(${T.segments.map(([a, b]) => `vec2u(${a}u, ${b}u)`).join(', ')});
fn rd_bayer2(a_in: vec2f) -> f32 { let a = floor(a_in); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
fn rd_ordered(p: vec2f) -> f32 {
  if (U.order < 0.5) { return 0.5; }
  if (U.order < 1.5) { return rd_bayer2(p) + 0.125; }
  if (U.order < 2.5) { return rd_bayer2(0.5 * p) * 0.25 + rd_bayer2(p) + 0.03125; }
  return rd_bayer2(0.25 * p) * 0.0625 + rd_bayer2(0.5 * p) * 0.25 + rd_bayer2(p) + 0.0078125;
}`;
      screenPass(graph, { name: 'rampDither', out, inputs: { src },
        params: { order, cell: Math.max(1, cell), offset, hold: Math.min(0.49, Math.max(0, hold)), bias, reach, box: filter === 'box' ? 1 : 0 },
        extra,
        fs: /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = floor((i.pos.xy - U.offset) / U.cell);
  let dims = vec2f(textureDimensions(src));
  let one = textureSampleLevel(src, nearest, (p * U.cell + U.offset + 0.5) / dims, 0.0);
  let avg = textureSampleLevel(src, linear, (p * U.cell + U.offset + 0.5 * U.cell) / dims, 0.0);
  let c = select(one, avg, U.box > 0.5);
  if (c.a <= 1e-5) { return vec4f(0.0); }
  let x = rgb_to_oklab(max(c.rgb / c.a, vec3f(0.0)));
  var bd = 1e9; var bt = 0.0; var bs = 0u;
  for (var k = 0u; k < SEG_N; k++) {
    let a = LAB[SEG[k].x]; let ab = LAB[SEG[k].y] - a; let l2 = dot(ab, ab);
    let t = select(0.0, clamp(dot(x - a, ab) / max(l2, 1e-12), 0.0, 1.0), l2 > 1e-12);
    let e = x - (a + ab * t);
    let d = dot(e, e);
    if (d < bd) { bd = d; bt = t; bs = k; }
  }
  if (sqrt(bd) > U.reach) { return c; }
  let t = clamp(clamp((bt - U.hold) / max(1.0 - 2.0 * U.hold, 1e-4), 0.0, 1.0) + U.bias, 0.0, 1.0);
  let pick = select(SEG[bs].x, SEG[bs].y, t > rd_ordered(p));
  return vec4f(LIN[pick] * c.a, c.a);
}` });
      return out;
    },
  },
};
