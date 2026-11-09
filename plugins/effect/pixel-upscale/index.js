// effect/pixel-upscale: pixel art at a fractional scale shown the way it was posted: exported big and shrunk by the
// site's tent filter ("export", the default) or bicubic filter ("export-cubic"), or upscaled straight by a bicubic
// ("cubic") or bilinear ("linear") resizer; each document pixel re-sampled from the art cells in display values at the
// art's own pitch per axis. DESIGN.md has the process and the measurements it was built from (arena-4351174, the tent;
// arena-4351190, the bicubic: export-cubic added by pixel-craft-2).
// post.js reads GPU enums when it loads and Node has none, so the gate's node test could not import this file with a
// plain import (bots 1-bit-stipple-1 and op-warp-1 hit that): load it only where a GPU exists, else leave the name empty.
const { screenPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/post.js') : { screenPass: null };

// ---- the CPU twins of the shader's arithmetic (the test checks them) ---------------------------------------------
// Keys' cubic convolution kernel: a = -0.5 is Catmull-Rom (Pillow, browsers), -0.75 Photoshop's older bicubic
export function keys(t, a = -0.5) {
  const x = Math.abs(t);
  if (x < 1) return ((a + 2) * x - (a + 3)) * x * x + 1;
  if (x < 2) return a * (((x - 5) * x + 8) * x - 4);
  return 0;
}
export const tent = (t) => Math.max(0, 1 - Math.abs(t));
// the integral of a unit tent from -infinity to u (0 … 1): what a tent filter collects of a step at distance u
export function tentCdf(u) {
  const x = Math.min(1, Math.max(-1, u));
  return x < 0 ? 0.5 * (1 + x) * (1 + x) : 1 - 0.5 * (1 - x) * (1 - x);
}
// "export": the art exported at a large whole scale (nearest) and shrunk to the document by a tent of `radius` document
// px (Pillow's bilinear shrink: radius 1). In the limit of a large export this is the cells' exact area under the tent:
// cell j covers [origin + j s, origin + (j + 1) s] and collects T((hi - c) / r) - T((lo - c) / r) of pixel centre c
export function exportWeights(c, scale, origin = 0, radius = 1) {
  const j0 = Math.floor((c - radius - origin) / scale);
  return [0, 1, 2, 3].map((k) => {
    const j = j0 + k, lo = origin + j * scale, hi = lo + scale;
    return { cell: j, w: tentCdf((hi - c) / radius) - tentCdf((lo - c) / radius) };
  });
}
// the integral of Keys' kernel from -infinity to u (in radius units): 0 at -2, 0.5 at 0, 1 at 2, past 1 a little on
// the way (the negative lobes): what a bicubic shrink collects of a step at distance u. Piecewise: g(x) = (a + 2) x^4 / 4
// - (a + 3) x^3 / 3 + x on 0 … 1 (g(1) = (6 - a) / 12), then the outer piece's integral up to 2, where g = 1 / 2
export function keysCdf(u, a = -0.5) {
  if (u <= -2) return 0;
  if (u >= 2) return 1;
  const x = Math.abs(u);
  const g = x <= 1
    ? (((a + 2) / 4 * x - (a + 3) / 3) * x * x + 1) * x
    : (6 - a) / 12 + a * ((x ** 4 - 1) / 4 - 5 * (x ** 3 - 1) / 3 + 4 * (x * x - 1) - 4 * (x - 1));
  return 0.5 + Math.sign(u) * g;
}
// "export-cubic": the same big export shrunk by a bicubic (Keys with `a`, support 2 radius: Pillow's bicubic shrink at
// radius 1, what arena-4351190's site did): cell j collects C((hi - c) / r) - C((lo - c) / r) of pixel centre c;
// four cells cover the support while 4 radius < 3 scale
export function exportCubicWeights(c, scale, origin = 0, radius = 1, a = -0.5) {
  const j0 = Math.floor((c - 2 * radius - origin) / scale);
  return [0, 1, 2, 3].map((k) => {
    const j = j0 + k, lo = origin + j * scale, hi = lo + scale;
    return { cell: j, w: keysCdf((hi - c) / radius, a) - keysCdf((lo - c) / radius, a) };
  });
}
// the art cell under a document pixel as the pixels system draws it (lib/engine/pixels.js: floor((doc + 0.5 - origin) / scale))
export const cellOf = (doc, scale, origin = 0) => Math.floor((doc + 0.5 - origin) / scale);
// where this step reads a cell: the document pixel holding the cell's centre (the shader's textureLoad of floor(p))
export const readPixelOf = (cell, scale, origin = 0) => Math.floor(origin + (cell + 0.5) * scale);
// one axis of the resample: art values (display, 0..1) → n document pixels at `scale` px per cell from `origin`;
// cells past either end repeat the end cell (what the shader's clamp to the image does when the art fills the image)
export function upscaleLine(cells, n, scale, { origin = 0, kernel = 'cubic', a = -0.5, radius = 1 } = {}) {
  const k = kernel === 'linear' ? tent : (t) => keys(t, a);
  const at = (j) => cells[Math.min(cells.length - 1, Math.max(0, j))];
  const out = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    if (kernel === 'export' || kernel === 'export-cubic') {
      const ws = kernel === 'export' ? exportWeights(x + 0.5, scale, origin, radius) : exportCubicWeights(x + 0.5, scale, origin, radius, a);
      out[x] = Math.min(1, Math.max(0, ws.reduce((s, { cell, w }) => s + w * at(cell), 0)));
      continue;
    }
    const u = (x + 0.5 - origin) / scale - 0.5, b = Math.floor(u), f = u - b;
    const w = [k(f + 1), k(f), k(f - 1), k(f - 2)], ws = w[0] + w[1] + w[2] + w[3];
    const v = (w[0] * at(b - 1) + w[1] * at(b) + w[2] * at(b + 1) + w[3] * at(b + 2)) / ws;
    out[x] = Math.min(1, Math.max(0, v));
  }
  return out;
}

const FS = /* wgsl */ `
fn pu_k(t: f32) -> f32 {
  let x = abs(t);
  if (U.kernel > 0.5) { return max(0.0, 1.0 - x); }
  let a = U.a;
  if (x < 1.0) { return ((a + 2.0) * x - (a + 3.0)) * x * x + 1.0; }
  if (x < 2.0) { return a * (((x - 5.0) * x + 8.0) * x - 4.0); }
  return 0.0;
}
// an art cell's value, read at the document pixel holding its centre (clamped to the image: edge cells repeat)
fn pu_cell(c: vec2f) -> vec3f {
  let p = clamp(U.origin + (c + vec2f(0.5)) * U.scale, vec2f(0.5), F.res - vec2f(0.5));
  let v = textureLoad(src, vec2i(p), 0).rgb;
  return select(v, linear_to_srgb(v), U.display > 0.5);
}
fn pu_row(c0: vec2f, w: vec4f) -> vec3f {
  return pu_cell(c0) * w.x + pu_cell(c0 + vec2f(1.0, 0.0)) * w.y + pu_cell(c0 + vec2f(2.0, 0.0)) * w.z + pu_cell(c0 + vec2f(3.0, 0.0)) * w.w;
}
// the integral of a unit tent up to u: what the shrink filter collects of a cell edge at distance u
fn pu_T(u: f32) -> f32 {
  let x = clamp(u, -1.0, 1.0);
  return select(1.0 - 0.5 * (1.0 - x) * (1.0 - x), 0.5 * (1.0 + x) * (1.0 + x), x < 0.0);
}
// "export": four cells from j0 along one axis, each the share of the tent (radius U.radius) its span collects
fn pu_ew(c: f32, s: f32, o: f32, j0: f32) -> vec4f {
  let r = U.radius;
  let e = o + j0 * s - c;
  let t0 = pu_T(e / r);
  let t1 = pu_T((e + s) / r);
  let t2 = pu_T((e + 2.0 * s) / r);
  let t3 = pu_T((e + 3.0 * s) / r);
  let t4 = pu_T((e + 4.0 * s) / r);
  return vec4f(t1 - t0, t2 - t1, t3 - t2, t4 - t3);
}
// the integral of Keys' kernel up to u (radius units): what a bicubic shrink collects of a cell edge at distance u
fn pu_C(u: f32) -> f32 {
  if (u <= -2.0) { return 0.0; }
  if (u >= 2.0) { return 1.0; }
  let a = U.a;
  let x = abs(u);
  var g = (((a + 2.0) * 0.25 * x - (a + 3.0) / 3.0) * x * x + 1.0) * x;
  if (x > 1.0) {
    g = (6.0 - a) / 12.0 + a * ((x * x * x * x - 1.0) * 0.25 - 5.0 * (x * x * x - 1.0) / 3.0 + 4.0 * (x * x - 1.0) - 4.0 * (x - 1.0));
  }
  return 0.5 + sign(u) * g;
}
// "export-cubic": four cells from j0, each the share of the Keys kernel (support 2 U.radius) its span collects
fn pu_ecw(c: f32, s: f32, o: f32, j0: f32) -> vec4f {
  let r = U.radius;
  let e = o + j0 * s - c;
  let t0 = pu_C(e / r);
  let t1 = pu_C((e + s) / r);
  let t2 = pu_C((e + 2.0 * s) / r);
  let t3 = pu_C((e + 3.0 * s) / r);
  let t4 = pu_C((e + 4.0 * s) / r);
  return vec4f(t1 - t0, t2 - t1, t3 - t2, t4 - t3);
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  var c0: vec2f;
  var wx: vec4f;
  var wy: vec4f;
  if (U.kernel > 2.5) {
    c0 = floor((i.pos.xy - vec2f(2.0 * U.radius) - U.origin) / U.scale);
    wx = pu_ecw(i.pos.x, U.scale.x, U.origin.x, c0.x);
    wy = pu_ecw(i.pos.y, U.scale.y, U.origin.y, c0.y);
  } else if (U.kernel > 1.5) {
    c0 = floor((i.pos.xy - vec2f(U.radius) - U.origin) / U.scale);
    wx = pu_ew(i.pos.x, U.scale.x, U.origin.x, c0.x);
    wy = pu_ew(i.pos.y, U.scale.y, U.origin.y, c0.y);
  } else {
    let u = (i.pos.xy - U.origin) / U.scale - vec2f(0.5);
    let b = floor(u);
    let f = u - b;
    wx = vec4f(pu_k(f.x + 1.0), pu_k(f.x), pu_k(f.x - 1.0), pu_k(f.x - 2.0));
    wy = vec4f(pu_k(f.y + 1.0), pu_k(f.y), pu_k(f.y - 1.0), pu_k(f.y - 2.0));
    c0 = b - vec2f(1.0);
  }
  var s = pu_row(c0, wx) * wy.x + pu_row(c0 + vec2f(0.0, 1.0), wx) * wy.y + pu_row(c0 + vec2f(0.0, 2.0), wx) * wy.z + pu_row(c0 + vec2f(0.0, 3.0), wx) * wy.w;
  s = clamp(s / (dot(wx, vec4f(1.0)) * dot(wy, vec4f(1.0))), vec3f(0.0), vec3f(1.0));
  let lin = select(s, srgb_to_linear(s), U.display > 0.5);
  let c = textureLoad(src, vec2i(i.pos.xy), 0);
  return vec4f(mix(c.rgb, lin, clamp(U.mix, 0.0, 1.0)), c.a);
}`;

const KERNELS = { cubic: 0, linear: 1, export: 2, 'export-cubic': 3 };
const SPACES = { display: 1, linear: 0 };

export default {
  name: 'effect/pixel-upscale',
  effects: {
    // ["pixelUpscale", { scale, origin, kernel, a, radius, space, mix }]
    //   scale   document px per art pixel: the sprite's scale, or [sx, sy] measured per axis (the rug: [1080 / 395, 1200 / 439])
    //   origin  [x, y] document px of art pixel (0, 0)'s corner (the sprite's origin)
    //   kernel  "export": the art exported big (nearest) and shrunk to the document by a tent of `radius` px (Pillow's
    //           bilinear shrink, a site's resizer: the rug, edges 1.6 px); "export-cubic": the same export shrunk by a
    //           bicubic (Keys with a, support 2 radius: Pillow's bicubic shrink, arena-4351190, edges 1.4 px); "cubic":
    //           the small art upscaled directly by Keys (with a); "linear": upscaled directly by a tent (the softest)
    //   a       Keys' sharpness for "cubic" and "export-cubic": -0.5 Catmull-Rom (Pillow, browsers), -0.75 Photoshop's older bicubic
    //   radius  the shrink filter's radius in document px for "export" (1 = Pillow's bilinear; at most the scale) and
    //           "export-cubic" (1 = Pillow's bicubic; under 0.75 of the scale, so four cells cover its support)
    //   space   "display" (what resizers do: sRGB numbers mixed as they are) or "linear"
    //   mix     1 the resample, 0 the nearest drawing (for a part-way look)
    pixelUpscale(graph, src, { scale = 1, origin = [0, 0], kernel = 'export', a = -0.5, radius = 1, space = 'display', mix = 1 } = {}) {
      if (!screenPass) throw new Error('pixelUpscale: needs WebGPU (post.js did not load here)');
      const s = Array.isArray(scale) ? scale : [scale, scale];
      if (s.length !== 2 || !s.every((v) => Number.isFinite(v) && v > 1)) throw new Error(`pixelUpscale: scale must be a number or [sx, sy], each > 1 document px per art pixel (an upscale), got ${JSON.stringify(scale)}`);
      if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite)) throw new Error(`pixelUpscale: origin must be [x, y] in document px, got ${JSON.stringify(origin)}`);
      if (!(kernel in KERNELS)) throw new Error(`pixelUpscale: kernel must be ${Object.keys(KERNELS).join(' or ')}, got ${JSON.stringify(kernel)}`);
      if (!(space in SPACES)) throw new Error(`pixelUpscale: space must be ${Object.keys(SPACES).join(' or ')}, got ${JSON.stringify(space)}`);
      if (!(a >= -1 && a <= 0)) throw new Error(`pixelUpscale: a must be -1 … 0 (Keys' sharpness; -0.5 Catmull-Rom), got ${a}`);
      if (!(radius > 0 && radius <= Math.min(s[0], s[1]))) throw new Error(`pixelUpscale: radius must be > 0 and at most the scale (${Math.min(s[0], s[1])}: four cells per axis cover the tent), got ${radius}`);
      if (kernel === 'export-cubic' && !(4 * radius < 3 * Math.min(s[0], s[1]))) throw new Error(`pixelUpscale: with "export-cubic" the radius must be under 0.75 of the scale (${0.75 * Math.min(s[0], s[1])}: four cells per axis cover the bicubic's 4 radius), got ${radius}`);
      const out = graph.texture('pixelUpscale', src);
      screenPass(graph, { name: 'pixelUpscale', out, inputs: { src },
        params: { scale: s, origin, kernel: KERNELS[kernel], a, radius, display: SPACES[space], mix }, fs: FS });
      return out;
    },
  },
};
