// Distance fields from masks and text, letters in 3D, and two chrome-logo finishes.
//
//   jumpFlood(graph, mask, { spread })          → r16float handle: signed distance in px (+ outside), every frame
//   jumpFloodSDF(engine, mask, { spread })      → { texture, read() } the same, once (setup: a logo, an atlas)
//   textSDF(engine, { text, font, spread })     → { texture, mask, width, height, layout, ink, wgsl }
//   maskSDF(engine, source, { channel, invert })→ the same for any bitmap: a scanned letter, a logo PNG, an SVG drawn to a canvas
//   text3d(engine, { text | mask, depth, bevel, material, env, … })  → drawable: extruded, bevelled, raymarched letters
//   glint(graph, src, { threshold, points, length })  → star-filter streaks on the brightest highlights
//   amiga(graph, src, { bits | colors, dither })      → 12-bit / 32-colour palette with ordered dither (OCS/AGA logos)
//
// Jump flooding (Rong & Tan 2006, with the +1 pass): every pixel learns the offset to the nearest inked pixel and
// to the nearest not-fully-inked pixel in log2(spread) + 2 passes; the anti-aliased coverage of that pixel puts the
// edge between pixel centres (d = |offset| + 0.5 - coverage), so a canvas-drawn glyph reads 0 on its edge to a
// fraction of a pixel. Offsets are stored relative (rgba16float), exact at any texture size.

import { Texture, TextureUsage as T } from './resources.js';
import { screenPass } from './post.js';
import { fullscreenNow, color, envParams } from './shading.js';
import { sdfPass } from './sdf.js';
import { layoutText } from './text.js';

const DEG = Math.PI / 180;
const CHANNELS = { alpha: 0, a: 0, luma: 1, luminance: 1, red: 2, r: 2 };

// ---------------------------------------------------------------------------------------------
// jump flooding

const JFA_NONE = 30000;
const JFA_COMMON = /* wgsl */ `
const JFA_NONE: f32 = ${JFA_NONE}.0;
const JFA_HALF: f32 = ${JFA_NONE / 2}.0;
const JFA_EPS: f32 = 0.002;
// coverage 0..1 of a mask texel from the chosen channel (0 alpha, 1 luma, 2 red), inverted if asked; U.threshold is the edge
fn jfa_cover(c: vec4f) -> f32 {
  var v = c.a;
  if (U.channel > 0.5 && U.channel < 1.5) { v = dot(c.rgb, vec3f(0.2126, 0.7152, 0.0722)); }
  if (U.channel > 1.5) { v = c.r; }
  v = select(v, 1.0 - v, U.invert > 0.5);
  return clamp(v - U.threshold + 0.5, 0.0, 1.0);
}
`;
// seeds: xy = offset to the nearest pixel with any ink, zw = to the nearest pixel not fully inked
const JFA_SEED_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = jfa_cover(textureLoad(mask, vec2i(i.pos.xy), 0));
  let none = vec2f(JFA_NONE);
  return vec4f(select(none, vec2f(0.0), c > JFA_EPS), select(none, vec2f(0.0), c < 1.0 - JFA_EPS));
}`;
// nine taps at distance `step`, unrolled (no nested loops: this machine's pipeline compiler)
const jfaTap = (dx, dy) => `  { let q = clamp(p + vec2i(${dx}, ${dy}) * k, vec2i(0), lim); let s = textureLoad(src, q, 0); let o = vec2f(q - p);
    if (s.x < JFA_HALF) { let c = o + s.xy; let l = dot(c, c); if (l < di) { di = l; bi = c; } }
    if (s.z < JFA_HALF) { let c = o + s.zw; let l = dot(c, c); if (l < dd) { dd = l; bo = c; } } }`;
const JFA_FLOOD_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let lim = vec2i(textureDimensions(src)) - 1; let k = i32(U.step);
  var bi = vec2f(JFA_NONE); var bo = vec2f(JFA_NONE); var di = 1e30; var dd = 1e30;
${[-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => jfaTap(x, y))).join('\n')}
  return vec4f(bi, bo);
}`;
// distance: outside pixels from the nearest inked pixel, inside pixels from the nearest not-fully-inked one, each
// corrected by that pixel's coverage (the edge sits where coverage crosses 0.5); clamped to ±spread
const JFA_RESOLVE_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let lim = vec2i(textureDimensions(mask)) - 1;
  let s = textureLoad(seeds, p, 0);
  let c = jfa_cover(textureLoad(mask, p, 0));
  var d = U.spread;
  if (c >= 0.5) {
    d = -U.spread;
    if (s.z < JFA_HALF) { let q = clamp(p + vec2i(round(s.zw)), vec2i(0), lim); d = -(length(s.zw) + jfa_cover(textureLoad(mask, q, 0)) - 0.5); }
  } else if (s.x < JFA_HALF) {
    let q = clamp(p + vec2i(round(s.xy)), vec2i(0), lim); d = length(s.xy) + 0.5 - jfa_cover(textureLoad(mask, q, 0));
  }
  return vec4f(clamp(d, -U.spread, U.spread), 0.0, 0.0, 1.0);
}`;
function jfaParams({ spread = 32, channel = 'alpha', threshold = 0.5, invert = false }) {
  const ch = typeof channel === 'number' ? channel : CHANNELS[channel];
  if (ch == null) throw new Error(`jump flood: channel "${channel}" (alpha | luma | red)`);
  if (!(spread > 0) || spread > 1024) throw new Error(`jump flood: spread ${spread} px must be in (0, 1024]`);
  return { channel: ch, invert: invert ? 1 : 0, threshold, spread, step: 1 };
}
// step sizes: the first ≥ spread (reach 2·first − 1), halving to 1, then one more 1 (JFA+1)
export function jfaSteps(spread, w, h) {
  const reach = Math.min(Math.max(1, Math.ceil(spread)), Math.max(w, h));
  let k = 1; while (k < reach) k *= 2;
  const steps = []; for (; k >= 1; k >>= 1) steps.push(k);
  steps.push(1);
  return steps;
}

// every frame, through the graph: a mask handle (or Texture) → an r16float handle of signed distances in px
//   channel: 'alpha' (text, glyph layers) | 'luma' | 'red'; invert: ink is dark (a logo drawn black on white);
//   threshold: the coverage that counts as the edge (0.5); spread: the farthest distance kept (px, ≤ 1024);
//   smooth: tent-filter passes after the flood (0: the exact field; a mirror wants 1, see jumpFloodSDF)
export function jumpFlood(graph, mask, { spread = 32, channel = 'alpha', threshold = 0.5, invert = false, smooth = 0, name = 'jfa', out = null } = {}) {
  const P = jfaParams({ spread, channel, threshold, invert });
  const w = mask.width, h = mask.height, steps = jfaSteps(spread, w, h);
  let cur = graph.texture(`${name}: seeds`, { format: 'rgba16float', width: w, height: h });
  screenPass(graph, { name: `${name}: seed`, out: cur, inputs: { mask }, params: P, extra: JFA_COMMON, fs: JFA_SEED_FS });
  steps.forEach((step, i) => {
    const next = graph.texture(`${name}: flood`, { format: 'rgba16float', width: w, height: h });
    screenPass(graph, { name: `${name}: flood ${step}${i === steps.length - 1 ? '+' : ''}`, out: next, inputs: { src: cur }, params: { ...P, step }, extra: JFA_COMMON, fs: JFA_FLOOD_FS });
    cur = next;
  });
  const n = Math.max(0, Math.round(smooth));
  const field = (last) => (last && out) || graph.texture(last ? name : `${name}: unsmoothed`, { format: 'r16float', width: w, height: h });
  let res = field(n === 0);
  screenPass(graph, { name: `${name}: resolve`, out: res, inputs: { seeds: cur, mask }, params: P, extra: JFA_COMMON, fs: JFA_RESOLVE_FS });
  for (let k = 0; k < n; k++) {
    const next = field(k === n - 1);
    screenPass(graph, { name: `${name}: smooth ${k}`, out: next, inputs: { src: res }, params: P, extra: JFA_COMMON, fs: JFA_SMOOTH_FS });
    res = next;
  }
  return res;
}

// a 3×3 tent filter over a distance field: removes the per-row wobble jump flooding leaves along slanted edges
// (a mirror shows normal noise as streaks); straight edges keep their zero line, corners round by under a pixel
const JFA_SMOOTH_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let lim = vec2i(textureDimensions(src)) - 1;
  var s = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1);
    s += textureLoad(src, clamp(p + o, vec2i(0), lim), 0).r * f32((2 - abs(o.x)) * (2 - abs(o.y)));
  }
  return vec4f(s / 16.0, 0.0, 0.0, 1.0);
}`;

// once, outside the frame graph (setup): a Texture (or canvas / ImageBitmap / image) → { texture: r16float, width,
// height, spread, read(), destroy() }. smooth: tent-filter passes after the flood (0: the exact field; text3d uses 1).
// Never call it inside frame(): use jumpFlood(graph, …) there.
export function jumpFloodSDF(engine, mask, { spread = 32, channel = 'alpha', threshold = 0.5, invert = false, smooth = 0, label = 'jfa' } = {}) {
  const e = engine, P = jfaParams({ spread, channel, threshold, invert });
  const src = mask instanceof Texture ? mask : uploadSource(e, mask, `${label}/mask`);
  const w = src.width, h = src.height;
  const make = (format, part) => new Texture(e, { label: `${label}/${part}`, width: w, height: h, format, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC });
  const a = make('rgba16float', 'seeds a'), b = make('rgba16float', 'seeds b'), texture = make('r16float', 'sdf');
  const passes = [{ label: `${label}: seed`, inputs: { mask: src }, out: a, params: P, fs: JFA_SEED_FS }];
  let cur = a, nxt = b;
  for (const step of jfaSteps(spread, w, h)) { passes.push({ label: `${label}: flood ${step}`, inputs: { src: cur }, out: nxt, params: { ...P, step }, fs: JFA_FLOOD_FS }); [cur, nxt] = [nxt, cur]; }
  const n = Math.max(0, Math.round(smooth));
  const r1 = n ? make('r16float', 'unsmoothed') : null, r2 = n > 1 ? make('r16float', 'smoothing') : null;
  passes.push({ label: `${label}: resolve`, inputs: { seeds: cur, mask: src }, out: n ? r1 : texture, params: P, fs: JFA_RESOLVE_FS });
  for (let k = 0; k < n; k++) {
    const from = k % 2 === 0 ? r1 : r2, to = k === n - 1 ? texture : (k % 2 === 0 ? r2 : r1);
    passes.push({ label: `${label}: smooth ${k}`, inputs: { src: from }, out: to, params: P, fs: JFA_SMOOTH_FS });
  }
  fullscreenNow(e, passes, { label, extra: JFA_COMMON });
  e.device.queue.onSubmittedWorkDone().then(() => { a.destroy(); b.destroy(); r1?.destroy(); r2?.destroy(); if (src !== mask) src.destroy(); }, () => {});
  return { texture, width: w, height: h, spread, read: () => readChannel(e, texture), destroy() { texture.destroy(); } };
}

function uploadSource(e, source, label) {
  if (!source || !(source.width > 0) || !(source.height > 0)) throw new Error(`${label}: expected a Texture, canvas, ImageBitmap or loaded image with a size`);
  const t = new Texture(e, { label, width: source.width, height: source.height, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT | T.COPY_SRC });
  t.upload(source);
  return t;
}
const halfToFloat = (h) => { const s = h & 0x8000 ? -1 : 1, x = (h >> 10) & 0x1f, m = h & 0x3ff; return x === 0 ? s * 2 ** -14 * (m / 1024) : x === 31 ? (m ? NaN : s * Infinity) : s * 2 ** (x - 15) * (1 + m / 1024); };
// the first channel of a texture as floats, row-major (tests and tools: slow path)
export async function readChannel(engine, texture) {
  const e = engine, w = texture.width, h = texture.height, fmt = texture.format ?? texture.desc?.format;
  const bpt = { r16float: 2, rgba16float: 8, r32float: 4, rgba8unorm: 4, rgba32float: 16 }[fmt];
  if (!bpt) throw new Error(`readChannel: format ${fmt}`);
  const bpr = Math.ceil(w * bpt / 256) * 256;
  const buf = e.device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = e.device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: texture.gpu }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
  e.device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(buf.getMappedRange()), data = new Float32Array(w * h);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * bpr + x * bpt;
    data[y * w + x] = fmt.includes('16float') ? halfToFloat(dv.getUint16(o, true)) : fmt.includes('32float') ? dv.getFloat32(o, true) : bytes[o] / 255;
  }
  buf.unmap(); buf.destroy();
  return { width: w, height: h, data, at: (x, y) => data[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))] };
}

// ---------------------------------------------------------------------------------------------
// text and bitmaps → distance fields

// WGSL for any shader that samples these fields (needs nothing else)
export const TEXTSDF_WGSL = /* wgsl */ `
// signed distance in texture px (+ outside) at uv (0..1, top-left); textureSampleLevel: safe inside loops
fn tsdf_at(t: texture_2d<f32>, s: sampler, uv: vec2f) -> f32 { return textureSampleLevel(t, s, uv, 0.0).r; }
// coverage of a pixel w distance-units wide (w = fwidth(d) in a fragment shader, or texture px per screen px)
fn tsdf_fill(d: f32, w: f32) -> f32 { return clamp(0.5 - d / max(w, 1e-6), 0.0, 1.0); }
// a line of the given width centred on the edge
fn tsdf_outline(d: f32, w: f32, width: f32) -> f32 { return clamp(0.5 - (abs(d) - 0.5 * width) / max(w, 1e-6), 0.0, 1.0); }
// light outside the letters: 1 at the edge, falling off over radius (same units as d)
fn tsdf_glow(d: f32, radius: f32) -> f32 { return exp(-max(d, 0.0) / max(radius, 1e-6)); }
// world distance of a point p in the text's plane (x right, y up, world units; the ink centre at the origin).
// texPx: the texture size; centrePx: the ink centre in texture px; worldPerPx: world units per texture px. Off the
// texture it returns a bound that never overshoots (the distance to the texture's box, or the edge value minus it).
fn tsdf_world(t: texture_2d<f32>, s: sampler, p: vec2f, texPx: vec2f, centrePx: vec2f, worldPerPx: f32) -> f32 {
  return tsdf_world_m(t, s, p, texPx, centrePx, worldPerPx, 0.0);
}
// the same, knowing that no ink lies within margin px of the texture's border (textSDF and maskSDF pad their ink):
// off the texture the bound is then outside + margin, so a field grown by up to the margin never turns falsely inside
fn tsdf_world_m(t: texture_2d<f32>, s: sampler, p: vec2f, texPx: vec2f, centrePx: vec2f, worldPerPx: f32, margin: f32) -> f32 {
  let px = centrePx + vec2f(p.x, -p.y) / worldPerPx;
  let d = textureSampleLevel(t, s, clamp(px / texPx, vec2f(0.0), vec2f(1.0)), 0.0).r;
  let q = abs(px - 0.5 * texPx) - 0.5 * texPx;
  let outside = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  return select(d, max(outside + margin, d - outside), outside > 0.0) * worldPerPx;
}
// a 2D distance extruded to half depth h along z with bevelled front and back edges of size b:
// shape 0 square edges, 1 round (quarter circle), 2 chamfer (45°). The silhouette stays sharp.
fn tsdf_extrude(d2: f32, z: f32, h: f32, b_in: f32, shape: f32) -> f32 {
  let b = clamp(b_in, 0.0, h * 0.98);
  if (shape > 0.5 && shape < 1.5 && b > 0.0) {
    let w = vec2f(d2 + b, abs(z) - (h - b));
    return min(max(w.x, w.y), 0.0) + length(max(w, vec2f(0.0))) - b;
  }
  let w = vec2f(d2, abs(z) - h);
  let e = min(max(w.x, w.y), 0.0) + length(max(w, vec2f(0.0)));
  return select(e, max(e, (d2 + abs(z) - h + b) * 0.70710678), shape > 1.5 && b > 0.0);
}
`;

// textSDF(engine, { text, font, letterSpacing, lineHeight, align, maxWidth, kerning, spread, padding }) →
//   { texture (r16float: px, + outside), mask (rgba8 white ink), canvas, width, height, spread, padding, layout,
//     ink: [x0, y0, x1, y1] (texture px), wgsl: TEXTSDF_WGSL, read(), destroy() }
// Each glyph is drawn at its laid-out pen position (kerning included); the texture is the text block plus padding.
export function textSDF(engine, opts = {}) {
  const o = { text: '', font: '900 160px "Arial Black", sans-serif', letterSpacing: 0, lineHeight: 1.2, align: 'center', maxWidth: null, kerning: true, spread: null, padding: null, smooth: 0, label: 'textsdf', ...opts };
  const layout = layoutText(o);
  const spread = Math.max(2, Math.round(o.spread ?? Math.max(8, layout.metrics.size * 0.15)));
  const pad = Math.ceil(o.padding ?? spread + 2);
  const max = engine.limits?.maxTextureDimension2D ?? 8192;
  const W = Math.ceil(layout.width + 2 * pad), H = Math.ceil(layout.height + 2 * pad);
  if (W > max || H > max) throw new Error(`textSDF: ${W}×${H} px is larger than this GPU's ${max}; use a smaller font size`);
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, W); canvas.height = Math.max(1, H);
  const ctx = canvas.getContext('2d');
  ctx.font = o.font; ctx.fontKerning = 'none'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
  for (const g of layout.glyphs) if (!g.space) ctx.fillText(g.ch, pad + g.x, pad + g.y);
  const mask = uploadSource(engine, canvas, `${o.label}/mask`);
  const sdf = jumpFloodSDF(engine, mask, { spread, channel: 'alpha', smooth: o.smooth, label: o.label });
  const ink = layout.glyphs.some((g) => !g.space) ? layout.ink.map((v) => v + pad) : [W / 2, H / 2, W / 2, H / 2];
  return { texture: sdf.texture, mask, canvas, width: canvas.width, height: canvas.height, spread, padding: pad, layout, ink, wgsl: TEXTSDF_WGSL,
    read: sdf.read, destroy() { sdf.destroy(); mask.destroy(); } };
}

// maskSDF(engine, source, { channel, invert, threshold, spread, padding }) → the textSDF shape for any bitmap.
// source: a canvas, ImageBitmap or loaded <img> (an SVG: draw it into a canvas first), or a Texture (ctx.image /
// loadImage: then the ink box is the whole image). Either way the mask gets `padding` px of empty border (paper for
// luma masks, transparent for alpha) so the field has room outside the ink.
export function maskSDF(engine, source, { channel = 'luma', invert = false, threshold = 0.5, spread = 24, padding = null, smooth = 0, label = 'masksdf' } = {}) {
  const pad = Math.ceil(padding ?? spread + 2), W = source.width + 2 * pad, H = source.height + 2 * pad;
  const alpha = channel === 'alpha' || channel === 'a' || channel === 0;
  if (source instanceof Texture) {
    const mask = new Texture(engine, { label: `${label}/mask`, width: W, height: H, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC });
    fullscreenNow(engine, [{ label: `${label}: pad`, inputs: { src: source }, out: mask, params: { pad, paper: invert ? 1 : 0, alpha: alpha ? 1 : 0 },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy) - vec2i(i32(U.pad));
  if (any(p < vec2i(0)) || any(p >= vec2i(textureDimensions(src)))) { return select(vec4f(vec3f(U.paper), 1.0), vec4f(0.0), U.alpha > 0.5); }
  return textureLoad(src, p, 0);
}` }], { label });
    const sdf = jumpFloodSDF(engine, mask, { spread, channel, threshold, invert, smooth, label });
    return { texture: sdf.texture, mask, width: W, height: H, spread, padding: pad, layout: null, ink: [pad, pad, pad + source.width, pad + source.height], wgsl: TEXTSDF_WGSL,
      read: sdf.read, destroy() { sdf.destroy(); mask.destroy(); } };
  }
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // the border must read as "no ink": paper colour for luma masks (white, or black when inverted), transparent for alpha
  if (channel !== 'alpha' && channel !== 'a') { ctx.fillStyle = invert ? '#fff' : '#000'; ctx.fillRect(0, 0, W, H); }
  ctx.drawImage(source, pad, pad);
  const img = ctx.getImageData(0, 0, W, H).data, ch = typeof channel === 'number' ? channel : CHANNELS[channel];
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    let v = ch === 0 ? img[i + 3] / 255 : ch === 2 ? img[i] / 255 : (0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2]) / 255;
    if (invert) v = 1 - v;
    if (v >= threshold) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error(`${label}: the mask has no ink (channel ${channel}, invert ${invert}, threshold ${threshold})`);
  const mask = uploadSource(engine, canvas, `${label}/mask`);
  const sdf = jumpFloodSDF(engine, mask, { spread, channel, threshold, invert, smooth, label });
  return { texture: sdf.texture, mask, canvas, width: W, height: H, spread, padding: pad, layout: null, ink: [x0, y0, x1 + 1, y1 + 1], wgsl: TEXTSDF_WGSL,
    read: sdf.read, destroy() { sdf.destroy(); mask.destroy(); } };
}

// ---------------------------------------------------------------------------------------------
// text3d: letters extruded through the raymarcher, bevelled, in a studio

// linear albedo (F0 for metals); "chrome" is the 90s mirror, brighter than real chromium (≈ 0.55)
export const MATERIAL_PRESETS = {
  chrome: { albedo: [0.92, 0.93, 0.95], metallic: 1, roughness: 0.03 },
  blackChrome: { albedo: [0.18, 0.19, 0.21], metallic: 1, roughness: 0.05 },
  silver: { albedo: [0.97, 0.96, 0.91], metallic: 1, roughness: 0.08 },
  gold: { albedo: [1.0, 0.78, 0.34], metallic: 1, roughness: 0.12 },
  copper: { albedo: [0.95, 0.64, 0.54], metallic: 1, roughness: 0.15 },
  brushed: { albedo: [0.9, 0.9, 0.92], metallic: 1, roughness: 0.3 },
  plastic: { albedo: [0.75, 0.08, 0.06], metallic: 0, roughness: 0.25 },
  matte: { albedo: [0.7, 0.7, 0.7], metallic: 0, roughness: 0.85 },
  ice: { albedo: [0.55, 0.75, 0.92], metallic: 0.4, roughness: 0.1 },
  ink: { albedo: [0.01, 0.01, 0.012], metallic: 0, roughness: 0.2 },
};
// a material option → numbers: { preset, albedo ('#hex' sRGB or linear array), roughness, metallic, emissive }
export function materialOf(m = {}, fallback = 'chrome') {
  const p = MATERIAL_PRESETS[m?.preset ?? (m?.albedo ? null : fallback)] ?? {};
  if (m?.preset && !MATERIAL_PRESETS[m.preset]) throw new Error(`material: unknown preset "${m.preset}" (known: ${Object.keys(MATERIAL_PRESETS).join(', ')})`);
  return { albedo: color(m?.albedo ?? p.albedo, [0.8, 0.8, 0.8]), roughness: m?.roughness ?? p.roughness ?? 0.3, metallic: m?.metallic ?? p.metallic ?? 0, emissive: color(m?.emissive, [0, 0, 0]) };
}
// Euler degrees, applied X then Y then Z (world axes) → the rows of R (= the columns of R⁻¹)
function rotationRows([rx = 0, ry = 0, rz = 0] = []) {
  const [a, b, c] = [rx * DEG, ry * DEG, rz * DEG];
  const cx = Math.cos(a), sx = Math.sin(a), cy = Math.cos(b), sy = Math.sin(b), cz = Math.cos(c), sz = Math.sin(c);
  // R = Rz · Ry · Rx
  return [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]];
}
const BEVEL = { flat: 0, none: 0, round: 1, chamfer: 2 };
const PROP_SHAPES = ['sphere', 'box', 'slab', 'plane'];
const AXES = { x: 0, y: 1, z: 2 };
const MATERIAL_KEYS = ['preset', 'albedo', 'roughness', 'metallic', 'emissive'];
export const MAX_STRIPE_COLORS = 8;
// snoise3's gradient never exceeds this (per unit of its input): the noise deform's step bound
const NOISE_SLOPE = 4;
export const TEXT3D_DEFAULTS = {
  text: '', font: '900 200px "Arial Black", sans-serif', letterSpacing: 0, lineHeight: 1.1, align: 'center', kerning: true,
  mask: null, channel: 'luma', invert: false, threshold: 0.5,           // a bitmap instead of text (maskSDF); '@layer': a layer, every frame
  spread: null, size: 1,             // size: world height of one em (of the mask's height for a bitmap or a layer)
  smooth: 1,                         // tent passes over the field: mirrors show the flood's per-row wobble as streaks
  grow: 0,                           // px of the letters' source (font px, mask px, the document's px for a layer): d − grow; negative thins
  depth: 0.3, bevel: 0.04, bevelShape: 'round',
  position: [0, 0, 0], rotate: [0, 0, 0], scale: 1,
  deform: null,                      // { twist (deg per unit), axis 'x' | 'y' | 'z', center, angle (deg), bend (deg per unit), bendAxis 'y' | 'z', noise: { amp, freq, speed, seed } }
  material: { preset: 'chrome' }, side: null, faceEdge: [0.55, 0.85],   // side: the walls' material and/or { stripes, colors, offset, into }
  ramp: null,                        // colour across the faces: { stops: [[0, '#000'], [1, '#999']] (2–4), axis: 'x' | 'y', into: 'albedo' | 'emissive' }
  env: { preset: 'chrome90s' }, reflections: 1,
  lights: null, ambient: [0, 0, 0],
  floor: null,                       // { y, tile, colors: ['#..', '#..'], roughness, metallic, grain }
  props: [],                         // ≤ 6: { shape: 'sphere' | 'box' | 'slab' | 'plane', position, size | radius, rotate, round, material }
  steps: 160, stepScale: 0.9, shadows: 'soft', ao: true, aoDistance: 0.2, shadowBias: 0.01, background: 'transparent',
  maxDist: null,                     // how far a ray marches: null = 1000 (a distant, near-orthographic camera still reaches the
                                     // letters; a miss leaves in a few long steps), 40 with a floor (where the floor fades out)
  writeDepth: true,                  // ask a document for the shared depth attachment (reversed-Z): meshes and particles drawn later composite
  stage: null,                       // [w, h]: the document's pixels (text3dSystem sets it): a layer mask's `grow` is in these px
  label: 'text3d',
};
const T3_GEOMETRY = ['text', 'font', 'letterSpacing', 'lineHeight', 'align', 'kerning', 'mask', 'channel', 'invert', 'threshold', 'spread', 'smooth'];
// a mask that arrives every frame: '@name' (a document layer, or render({ mask }) in code) or a frame-graph handle
const isLiveMask = (m) => (typeof m === 'string' && m[0] === '@') || !!m?.graph;
const roundUp8 = (x) => Math.ceil(x / 8) * 8;
const fontSizePx = (font) => +(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 200);

// text3d(engine, opts) → { render(graph, { target, depth, load, mask, ref }), set(o), describe(), destroy(), sdf }
// A chrome title in a few lines:
//   const logo = text3d(ctx.engine, { text: 'HAVOK', font: '900 200px Impact', depth: 0.35, bevel: 0.06, env: { preset: 'chrome90s' } });
//   logo.render(graph, { target: hdr, depth: graph.depthTexture('z') });
// Letters drawn every frame (brush strokes into a layer, a draw-on): text3d(engine, { mask: '@ink', … }) and
//   logo.render(graph, { target: hdr, depth, mask: inkHandle })   // jump-flooded each frame, framed like a full-frame image mask
export function text3d(engine, opts = {}) { return new Text3D(engine, opts); }

// The document system (registerSystemType('text3d', text3dSystem)): text3d() with the document's pixels as its stage, so a
// layer mask's `grow` reads in the piece's pixels at every tier. "@layer" masks resolve through render's ref each frame.
export function text3dSystem(ctx, spec, { name = 'text3d' } = {}) {
  const { into: _i, type: _t, ...opts } = spec;
  return text3d(ctx.engine, { label: name, stage: [ctx.baseWidth ?? ctx.width, ctx.baseHeight ?? ctx.height], ...opts });
}

export class Text3D {
  constructor(engine, opts = {}) {
    this.engine = engine; this.o = { ...TEXT3D_DEFAULTS, ...opts }; this.label = this.o.label;
    this.channelGiven = opts.channel != null;   // layer masks read alpha unless a channel is named
    this.depth = !!this.o.writeDepth;    // the document drawable contract: true → render() gets the shared depth attachment
    this.frameMask = null; this.live = null;
    this.build();
  }
  // the field's reach in px: past the bevel (inside) and the grow (either side), so neither is clamped
  wantedSpread(pxSize = this.pxSize) {
    const o = this.o, bevelPx = Math.max(0, +o.bevel || 0) * pxSize / o.size, grow = Math.abs(+o.grow || 0);
    const growReach = grow ? roundUp8(grow + bevelPx + 4) : 0;
    if (o.spread != null) return o.spread;
    if (o.mask) return Math.min(1024, Math.max(24, Math.ceil(bevelPx + 2), growReach));
    // text: a wide reach also lets the march take long steps near the letters
    return Math.min(256, Math.max(16, Math.ceil(bevelPx * 2 + 4), Math.round(pxSize * 0.18), growReach));
  }
  build() {
    const o = this.o;
    this.sdf?.destroy(); this.sdf = null;
    if (isLiveMask(o.mask)) { this.pxSize = null; this.centrePx = null; return; }
    if (o.mask) {
      const make = (spread) => maskSDF(this.engine, o.mask, { channel: o.channel, invert: o.invert, threshold: o.threshold, spread, smooth: o.smooth, label: `${this.label}/sdf` });
      this.sdf = make(o.spread ?? 24);
      this.pxSize = this.sdf.ink[3] - this.sdf.ink[1];
      const want = this.wantedSpread();
      if (want !== this.sdf.spread) { this.sdf.destroy(); this.sdf = make(want); }
    } else {
      this.pxSize = fontSizePx(o.font);
      this.sdf = textSDF(this.engine, { text: o.text, font: o.font, letterSpacing: o.letterSpacing, lineHeight: o.lineHeight, align: o.align, kerning: o.kerning,
        spread: this.wantedSpread(), smooth: o.smooth, label: `${this.label}/sdf` });
    }
    const s = this.sdf;
    this.centrePx = [(s.ink[0] + s.ink[2]) / 2, (s.ink[1] + s.ink[3]) / 2];
  }
  set(partial = {}) {
    if (!partial) return this;
    const p = { ...partial };
    // a mask handle is this frame's only (graph handles live one frame): it is used by the next render
    if (p.mask?.graph) { this.frameMask = p.mask; delete p.mask; }
    let rebuild = false;
    for (const k of T3_GEOMETRY) {
      if (!(k in p)) continue;
      const a = p[k], b = this.o[k];
      if (a !== b && (typeof a !== 'object' || a === null || a instanceof Texture || JSON.stringify(a) !== JSON.stringify(b))) { rebuild = true; break; }
    }
    if ('channel' in p) this.channelGiven = p.channel != null;
    const prevGrow = +this.o.grow || 0;
    const reshaped = ('grow' in p && (+p.grow || 0) !== prevGrow) || ('bevel' in p && +p.bevel !== +this.o.bevel);
    Object.assign(this.o, p);
    // a layer mask is flooded every frame: nothing to build; a static field is rebuilt when grow (or a bevel past its reach)
    // asks for another reach: the reach is a function of the values, so seeking to a frame equals playing up to it
    if (isLiveMask(this.o.mask)) { if (this.sdf) { this.sdf.destroy(); this.sdf = null; } return this; }
    if (!rebuild && reshaped && this.sdf) {
      const grow = Math.abs(+this.o.grow || 0), short = this.sdf.spread < grow + Math.max(0, +this.o.bevel || 0) * this.pxSize / this.o.size + 2;
      rebuild = (grow > 0 || prevGrow !== 0 || short) && this.wantedSpread() !== this.sdf.spread;
    }
    if (rebuild || !this.sdf) this.build();
    return this;
  }
  // the field this frame: the static one, or (a layer mask) the flooded layer; null before a layer mask's first frame
  field() {
    if (this.live) return this.live;
    if (!this.sdf) return null;
    return { texPx: [this.sdf.width, this.sdf.height], centrePx: this.centrePx, pxSize: this.pxSize, ink: this.sdf.ink, growPx: +this.o.grow || 0 };
  }
  // world size of the letters' ink box (x, y) and the depth: for placing a camera or a floor (a layer mask: its frame)
  get bounds() {
    const f = this.field(), stage = this.o.stage;
    if (!f) return stage ? { width: this.o.size * stage[0] / stage[1], height: this.o.size, depth: this.o.depth } : { width: 0, height: this.o.size, depth: this.o.depth };
    const wpp = this.o.size / f.pxSize;
    return { width: (f.ink[2] - f.ink[0]) * wpp, height: (f.ink[3] - f.ink[1]) * wpp, depth: this.o.depth };
  }
  // the uniform values for this frame (every number here may change per frame)
  params(f = this.field()) {
    const o = this.o, wpp = o.size / f.pxSize;
    const scl = Array.isArray(o.scale) ? o.scale : [o.scale, o.scale, o.scale];
    const rows = rotationRows(o.rotate);
    const face = materialOf(o.material);
    const sideOwn = o.side && MATERIAL_KEYS.some((k) => o.side[k] != null);
    const side = sideOwn ? materialOf(o.side) : face;
    const inkSize = [(f.ink[2] - f.ink[0]) * wpp, (f.ink[3] - f.ink[1]) * wpp];
    const v = {
      r0: [...rows[0], 0], r1: [...rows[1], 0], r2: [...rows[2], 0], origin: o.position, scl, minScale: Math.min(...scl.map(Math.abs)),
      texPx: f.texPx, centrePx: f.centrePx, worldPerPx: wpp,
      halfDepth: Math.max(1e-4, o.depth / 2), bevel: Math.max(0, o.bevel ?? 0), faceEdge: o.faceEdge,
      albedo: face.albedo, rough: face.roughness, metal: face.metallic, emissive: face.emissive,
      sideAlbedo: side.albedo, sideRough: side.roughness, sideMetal: side.metallic, sideEmissive: side.emissive,
      inkSize,
      rampOn: 0, rampAxis: 0, rampInto: 0, rampT: [0, 1, 1, 1], rampC0: [0, 0, 0], rampC1: [0, 0, 0], rampC2: [0, 0, 0], rampC3: [0, 0, 0],
      grow: f.growPx * wpp, nEps: 0.75 * wpp,
      // how far the ink stays from the field texture's border (px): the off-texture bound's head start
      inkMargin: Math.max(0, Math.min(f.ink[0], f.ink[1], f.texPx[0] - f.ink[2], f.texPx[1] - f.ink[3]) - 1),
    };
    if (o.deform) Object.assign(v, deformParams(o.deform, { inkSize, grow: Math.abs(f.growPx * wpp) + Math.max(0, o.bevel ?? 0), halfDepth: v.halfDepth }));
    if (o.side?.stripes) Object.assign(v, stripeParams(o.side));
    if (o.ramp?.stops?.length) {
      const st = o.ramp.stops.slice(0, 4);
      if (st.length < 2) throw new Error('text3d: a ramp needs 2 to 4 stops [[t, colour], …]');
      const full = [...st, ...Array(4 - st.length).fill(st[st.length - 1])];
      Object.assign(v, { rampOn: 1, rampAxis: o.ramp.axis === 'y' ? 1 : 0, rampInto: o.ramp.into === 'emissive' ? 1 : 0, rampT: full.map((s) => s[0]),
        rampC0: color(full[0][1]), rampC1: color(full[1][1]), rampC2: color(full[2][1]), rampC3: color(full[3][1]) });
    }
    if (o.floor) {
      const f = o.floor, cols = f.colors ?? ['#3a2412', '#0b0a0a'];
      Object.assign(v, { floorY: f.y ?? -0.6, floorTile: f.tile ?? 0.5, floorA: color(cols[0]), floorB: color(cols[1] ?? cols[0]), floorRough: f.roughness ?? 0.15, floorMetal: f.metallic ?? 0, floorGrain: f.grain ?? 0 });
    }
    (o.props ?? []).forEach((p, k) => {
      const m = materialOf(p.material, 'matte'), r = rotationRows(p.rotate);
      const sz = p.shape === 'sphere' ? [p.radius ?? p.size ?? 0.5, 0, 0] : Array.isArray(p.size) ? p.size : [p.size ?? 0.5, p.size ?? 0.5, p.size ?? 0.5];
      Object.assign(v, { [`p${k}pos`]: p.position ?? [0, 0, 0], [`p${k}size`]: [...sz, p.round ?? 0], [`p${k}r0`]: [...r[0], 0], [`p${k}r1`]: [...r[1], 0], [`p${k}r2`]: [...r[2], 0],
        [`p${k}alb`]: m.albedo, [`p${k}rgh`]: m.roughness, [`p${k}met`]: m.metallic, [`p${k}emi`]: m.emissive });
    });
    return v;
  }
  // the scene WGSL (only the shape of the scene: which props, floor or not, the bevel profile)
  wgsl() {
    const o = this.o, props = o.props ?? [];
    if (props.length > 6) throw new Error('text3d: at most 6 props');
    const shape = BEVEL[o.bevelShape] ?? (() => { throw new Error(`text3d: bevelShape "${o.bevelShape}" (round | chamfer | flat)`); })();
    const propCode = props.map((p, k) => {
      if (!PROP_SHAPES.includes(p.shape)) throw new Error(`text3d: prop shape "${p.shape}" (${PROP_SHAPES.join(' | ')})`);
      const q = `(mat3x3f(U.p${k}r0.xyz, U.p${k}r1.xyz, U.p${k}r2.xyz) * (p - U.p${k}pos))`;
      const d = p.shape === 'sphere' ? `length(p - U.p${k}pos) - U.p${k}size.x`
        : p.shape === 'plane' ? `${q}.y`
        : `sd_box(${q}, U.p${k}size.xyz - vec3f(U.p${k}size.w)) - U.p${k}size.w`;
      return `  r = op_u2(r, vec2f(${d}, ${3 + k}.0));`;
    }).join('\n');
    const df = o.deform ? deformShape(o.deform) : null;
    const stripes = !!o.side?.stripes;
    const scene = /* wgsl */ `
fn t3_local(p: vec3f) -> vec3f { return (mat3x3f(U.r0.xyz, U.r1.xyz, U.r2.xyz) * (p - U.origin)) / U.scl; }
// the flat letters (local units): the field grown by U.grow, extruded and bevelled
fn t3_flat(f: vec3f) -> f32 { return tsdf_extrude(tsdf_world_m(tsdf, linear, f.xy, U.texPx, U.centrePx, U.worldPerPx, U.inkMargin) - U.grow, f.z, U.halfDepth, U.bevel, ${shape}.0); }
${df ? deformWGSL(df) : ''}
fn t3_letters(p: vec3f) -> f32 {
  let q = t3_local(p);
${df ? `  let D = t3_deform(q);
  let d = t3_flat(D.f);
  var s = d / t3_lip(D, abs(d));                                       // shortened by the deform's stretch: never overshoots
  // outside the cylinder round the twist axis that holds every letter, nothing is nearer than its wall (a distant camera
  // would otherwise crawl: the twist's stretch grows with the distance from its axis)
  if (abs(U.dbK) <= 1e-6) { s = max(s, D.rho - U.twR - U.dnAmpMax); }
  return s * U.minScale;` : '  return t3_flat(q) * U.minScale;'}
}
fn map(p: vec3f) -> vec2f {
  var r = vec2f(t3_letters(p), 1.0);
${o.floor ? '  r = op_u2(r, vec2f(p.y - U.floorY, 2.0));' : ''}
${propCode}
  return r;
}`;
    const propMat = props.map((p, k) => `  if (id > ${2.5 + k} && id < ${3.5 + k}) { m.albedo = U.p${k}alb; m.roughness = U.p${k}rgh; m.metallic = U.p${k}met; m.emissive = U.p${k}emi; }`).join('\n');
    // which part of the letters a hit is on, in the flat letters' own space (faces vs walls, depth for the stripes)
    const where = df ? `    let fq = t3_deform(t3_local(p)).f;                                 // the hit on the flat letters
    let e = U.nEps;
    let g = vec3f(t3_flat(fq + vec3f(e, 0.0, 0.0)) - t3_flat(fq - vec3f(e, 0.0, 0.0)), t3_flat(fq + vec3f(0.0, e, 0.0)) - t3_flat(fq - vec3f(0.0, e, 0.0)),
                  t3_flat(fq + vec3f(0.0, 0.0, e)) - t3_flat(fq - vec3f(0.0, 0.0, e)));
    let face = smoothstep(U.faceEdge.x, U.faceEdge.y, abs(g.z) / max(length(g), 1e-9));   // 1 on the front and back faces, 0 on the walls`
      : `    let no = mat3x3f(U.r0.xyz, U.r1.xyz, U.r2.xyz) * n;
    let face = smoothstep(U.faceEdge.x, U.faceEdge.y, abs(no.z));      // 1 on the front and back faces, 0 on the walls`;
    const stripeCode = stripes ? `
    {                                                                    // the walls sliced along depth, front to back, colours in turn
      let sz = ${df ? 'fq.z' : 't3_local(p).z'};
      let k = i32(floor(clamp((U.halfDepth - sz) / (2.0 * U.halfDepth), 0.0, 0.99999) * U.stN + U.stOff));
      let nc = max(i32(U.stM), 1);
      let j = ((k % nc) + nc) % nc;
      var sc = U.sc0;
${Array.from({ length: MAX_STRIPE_COLORS - 1 }, (_, k) => `      if (j == ${k + 1}) { sc = U.sc${k + 1}; }`).join('\n')}
      if (U.stInto > 0.5) { se = sc; } else { sa = sc; }
    }` : '';
    const material = /* wgsl */ `
fn t3_checker(p: vec2f, w: f32) -> f32 {
  let ww = vec2f(max(w, 1e-4));
  let i = 2.0 * (abs(fract((p - 0.5 * ww) * 0.5) - 0.5) - abs(fract((p + 0.5 * ww) * 0.5) - 0.5)) / ww;
  return 0.5 - 0.5 * i.x * i.y;
}
fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.albedo = vec3f(0.8); m.roughness = 0.5; m.metallic = 0.0;
  if (id < 1.5) {
${where}
    var fa = U.albedo; var fe = U.emissive;
    if (U.rampOn > 0.5) {                                                // a colour ramp across the faces (0 → 1 over the ink box)
      let q = ${df ? 'fq' : 't3_local(p)'};
      let u = clamp(select(q.x / max(U.inkSize.x, 1e-5), q.y / max(U.inkSize.y, 1e-5), U.rampAxis > 0.5) + 0.5, 0.0, 1.0);
      var rc = U.rampC0;
      rc = mix(rc, U.rampC1, smoothstep(U.rampT.x, max(U.rampT.y, U.rampT.x + 1e-4), u));
      rc = mix(rc, U.rampC2, smoothstep(U.rampT.y, max(U.rampT.z, U.rampT.y + 1e-4), u) * step(U.rampT.y, U.rampT.z - 1e-5));
      rc = mix(rc, U.rampC3, smoothstep(U.rampT.z, max(U.rampT.w, U.rampT.z + 1e-4), u) * step(U.rampT.z, U.rampT.w - 1e-5));
      if (U.rampInto > 0.5) { fe = rc; } else { fa = rc; }
    }
    var sa = U.sideAlbedo; var se = U.sideEmissive;${stripeCode}
    m.albedo = mix(sa, fa, face); m.roughness = mix(U.sideRough, U.rough, face);
    m.metallic = mix(U.sideMetal, U.metal, face); m.emissive = mix(se, fe, face);
  }
${o.floor ? `  else if (id < 2.5) {
    let px = max(length(p - F.camPos) * 2.0 / (abs(F.proj[1][1]) * F.res.y), 1e-5);   // one pixel's footprint
    let k = t3_checker(p.xz / U.floorTile, px / U.floorTile);
    let grain = 1.0 + U.floorGrain * (fbm2(p.xz * vec2f(3.0, 11.0) + vec2f(k * 7.0, 0.0), 3) * 0.6 + fbm2(p.xz * 17.0, 2) * 0.25);
    m.albedo = mix(U.floorA, U.floorB, k) * max(grain, 0.0); m.roughness = U.floorRough; m.metallic = U.floorMetal;
  }` : ''}
${propMat}
  return m;
}`;
    return { scene, material };
  }
  // render(graph, { target, depth, load, clear, name, mask, ref }) → { color, depth }: the letters (and floor, props) into
  // target. depth: a depth handle, or the document's { handle, load }; on a clearing load the target clears to `clear`.
  // mask: this frame's mask handle (strokes drawn into a layer, any coverage texture), jump-flooded now and framed whole:
  // its centre at `position`, `size` = its world height. ref(name): how a document hands over the "@name" layer.
  render(graph, { target, depth = null, load, depthLoad, clear = null, name = null, debug = 'none', mask = null, ref = null } = {}) {
    if (!target) throw new Error('text3d.render: `target` (a colour handle) is required');
    const o = this.o;
    let live = mask ?? this.frameMask ?? (o.mask?.graph ? o.mask : null);
    this.frameMask = null; this.live = null;
    if (!live && typeof o.mask === 'string' && o.mask[0] === '@') {
      if (!ref) throw new Error(`text3d "${this.label}": mask "${o.mask}" is a layer, drawn every frame: pass this frame's handle, render(graph, { mask: handle }) (a document passes it itself)`);
      live = ref(o.mask.slice(1));
    }
    let tsdf;
    if (live) {
      const W = live.width, H = live.height, growPx = (+o.grow || 0) * H / (o.stage?.[1] ?? H), bevelPx = Math.max(0, +o.bevel || 0) * H / o.size;
      // a frame-sized layer has no padding: past its border the field only bounds by spread / 2, so it reaches 2 × grow
      const spread = o.spread ?? Math.min(1024, Math.max(24, Math.ceil(bevelPx + 2), Math.ceil(2 * Math.abs(growPx) + bevelPx + 4)));
      tsdf = jumpFlood(graph, live, { spread, channel: this.channelGiven ? o.channel : 'alpha', threshold: o.threshold, invert: o.invert, smooth: o.smooth, name: `${this.label}: mask` });
      this.live = { texPx: [W, H], centrePx: [W / 2, H / 2], pxSize: H, ink: [0, 0, W, H], growPx, spread };
    } else {
      if (!this.sdf) throw new Error(`text3d "${this.label}": no letters: give text, a mask image, or a mask handle at render`);
      tsdf = this.sdf.texture;
    }
    const f = this.field(), wpp = o.size / f.pxSize;
    const { scene, material } = this.wgsl(), v = this.params(f);
    const lights = o.lights ?? [{ pos: [-3, 4, 6], color: [1, 0.97, 0.92], intensity: 30, radius: 0.6 }];
    const zHandle = depth?.handle ?? depth, zLoad = depthLoad ?? depth?.load;
    const background = o.background === 'transparent' && load === 'clear' && clear?.a > 0 ? [clear.r, clear.g, clear.b] : o.background;
    // a deformed field is shortened by its stretch, so the march gets that many more steps (at most 4×)
    const steps = o.deform ? Math.min(1024, Math.round(o.steps * Math.min(4, deformStretch(v)))) : o.steps;
    return sdfPass(graph, {
      name: name ?? `text3d: ${this.label}`, out: target, depth: zHandle ?? null, scene, material, extra: TEXTSDF_WGSL,
      lights, ambient: o.ambient ?? [0, 0, 0], params: v, resources: { tsdf },
      env: o.env ?? null, reflections: o.reflections ?? 0, normalStep: 0.75 * wpp * Math.min(...[].concat(o.scale).map(Math.abs)),
      steps, maxDist: o.maxDist ?? (o.floor ? 40 : 1000), epsilon: Math.max(1e-4, 0.1 * wpp), ao: o.ao, aoDistance: o.aoDistance, shadows: o.shadows, shadowBias: o.shadowBias,
      stepScale: o.stepScale ?? 0.9, background, load, depthLoad: zLoad, debug,
    });
  }
  describe() {
    const m = this.o.mask, o = { ...this.o, mask: typeof m === 'string' ? m : m?.graph ? '(handle)' : m ? '(bitmap)' : null };
    const sdf = this.sdf ? { width: this.sdf.width, height: this.sdf.height, spread: this.sdf.spread } : this.live ? { width: this.live.texPx[0], height: this.live.texPx[1], spread: this.live.spread, perFrame: true } : null;
    return { type: 'text3d', ...JSON.parse(JSON.stringify(o)), bounds: this.bounds, sdf };
  }
  destroy() { this.sdf?.destroy(); this.sdf = null; }
}

// ---- deform: the letters bent, twisted and stirred as a domain map (a point of the deformed letters → the flat ones) ----
// Forward order: twist (each slice along `axis` turned by twist·distance + angle, right-handed), then bend (the line curved
// about the vertical axis, 'y': its ends go back, away from a front camera; 'z': an arch in the letters' plane), then
// noise (a displacement of up to `amp` world units, `freq` cycles per unit, drifting at `speed` per second of the clock).
// The field is divided by the map's largest stretch over the step's reach, so the march never steps through a letter.
function deformShape(df) {
  if (typeof df !== 'object') throw new Error(`text3d: deform takes { twist, axis, center, angle, bend, bendAxis, noise }, got ${JSON.stringify(df)}`);
  const axis = df.axis ?? 'x', bendAxis = df.bendAxis ?? 'y';
  if (AXES[axis] == null) throw new Error(`text3d: deform.axis "${axis}" (x | y | z)`);
  if (bendAxis !== 'y' && bendAxis !== 'z') throw new Error(`text3d: deform.bendAxis "${bendAxis}" (y: wrap round a vertical cylinder | z: an arch in the plane)`);
  return { axis, bendAxis, noise: !!df.noise };
}
function deformWGSL({ axis, bendAxis, noise }) {
  // the untwist: turn the two other components back by the slice's angle (rot2 turns counter-clockwise)
  const tw = { x: ['x', 'yz', '-a', (r) => `vec3f(c.x, ${r}.x, ${r}.y)`], y: ['y', 'xz', 'a', (r) => `vec3f(${r}.x, c.y, ${r}.y)`], z: ['z', 'xy', '-a', (r) => `vec3f(${r}.x, ${r}.y, c.z)`] }[axis];
  const bend = bendAxis === 'y'
    ? `let rel = vec2f(q.x, q.z * sg + R); let rr = length(rel); q = vec3f(R * atan2(rel.x, rel.y), q.y, (rr - R) * sg);`
    : `let rel = vec2f(q.x, q.y * sg + R); let rr = length(rel); q = vec3f(R * atan2(rel.x, rel.y), (rr - R) * sg, q.z);`;
  return /* wgsl */ `
struct T3Def { f: vec3f, rb: f32, rho: f32 };
fn t3_deform(q_in: vec3f) -> T3Def {
  var o: T3Def; var q = q_in; o.rb = 1e9; o.rho = 0.0;
${noise ? `  let s = q * U.dnFreq + U.dnSeed + vec3f(0.0, 0.0, F.time * U.dnSpeed);
  q += U.dnAmp * vec3f(snoise3(s), snoise3(s + vec3f(17.3, 5.1, 9.7)), snoise3(s + vec3f(41.9, 23.3, 3.1)));` : ''}
  if (abs(U.dbK) > 1e-6) {
    let R = 1.0 / abs(U.dbK); let sg = sign(U.dbK);
    ${bend}
    o.rb = rr / R;
  }
  let c = q - U.twC;
  let a = U.twRate * c.${tw[0]} + U.twAngle;
  let r = rot2(c.${tw[1]}, ${tw[2]});
  o.rho = length(c.${tw[1]});
  o.f = U.twC + ${tw[3]('r')};
  return o;
}
// the largest stretch of the map within d of the point (twist: a shear of τρ; bend: R / r inside the curve; noise: 1 + slope)
fn t3_lip(D: T3Def, d: f32) -> f32 {
  var L = U.dnL;
  if (abs(U.dbK) > 1e-6) { L *= clamp(1.0 / max(D.rb - d * abs(U.dbK), 0.125), 1.0, 8.0); }
  let k = 0.5 * abs(U.twRate) * min(D.rho + d, max(D.rho, U.twR));
  return L * (k + sqrt(1.0 + k * k));
}`;
}
// the deform's numbers; ext: the flat letters' half extents (ink box plus grow and bevel, half depth)
function deformParams(df, { inkSize, grow, halfDepth }) {
  const n = df.noise ?? null, c = df.center ?? [0, 0, 0];
  if (!Array.isArray(c) || c.length !== 3) throw new Error(`text3d: deform.center takes [x, y, z], got ${JSON.stringify(c)}`);
  const amp = n ? (Array.isArray(n.amp) ? [0, 1, 2].map((k) => +n.amp[k] || 0) : [+n.amp || 0, +n.amp || 0, +n.amp || 0]) : [0, 0, 0];
  const freq = n ? +(n.freq ?? 1) : 1, seed = +(n?.seed ?? 0);
  const ext = [inkSize[0] / 2 + grow, inkSize[1] / 2 + grow, halfDepth];
  const far = (k) => Math.max(Math.abs(ext[k] - c[k]), Math.abs(ext[k] + c[k]));
  const [b, cc] = { x: [1, 2], y: [0, 2], z: [0, 1] }[df.axis ?? 'x'];
  return {
    twRate: (+df.twist || 0) * DEG, twC: c, twAngle: (+df.angle || 0) * DEG, twR: Math.hypot(far(b), far(cc)), dbK: (+df.bend || 0) * DEG,
    dnAmp: amp, dnFreq: freq, dnSpeed: +(n?.speed ?? 0), dnSeed: [(seed * 13.17) % 289, (seed * 7.31) % 289, (seed * 3.77) % 289],
    dnL: 1 + NOISE_SLOPE * Math.max(...amp.map(Math.abs)) * Math.abs(freq), dnAmpMax: Math.hypot(...amp),
  };
}
// the deform's largest stretch over the letters: how much shorter the march's steps get
function deformStretch(v) {
  const k = 0.5 * Math.abs(v.twRate) * v.twR;
  const bend = v.dbK ? Math.min(8, 1 / Math.max(1 - Math.abs(v.dbK) * (v.halfDepth + Math.max(...v.dnAmp.map(Math.abs))), 0.125)) : 1;
  return v.dnL * bend * (k + Math.sqrt(1 + k * k));
}
// side: { stripes: n, colors: ['#..', …] (≤ 8, in turn front to back), offset (bands, may move), into: 'albedo' | 'emissive' }
function stripeParams(side) {
  const n = Math.max(1, Math.round(+side.stripes || 0)), cols = side.colors ?? ['#ffffff', '#000000'];
  if (!Array.isArray(cols) || !cols.length || cols.length > MAX_STRIPE_COLORS) throw new Error(`text3d: side.colors takes 1 to ${MAX_STRIPE_COLORS} colours, got ${JSON.stringify(cols)}`);
  if (side.into != null && side.into !== 'albedo' && side.into !== 'emissive') throw new Error(`text3d: side.into "${side.into}" (albedo | emissive)`);
  const v = { stN: n, stOff: +side.offset || 0, stInto: side.into === 'emissive' ? 1 : 0, stM: cols.length };
  for (let k = 0; k < MAX_STRIPE_COLORS; k++) v[`sc${k}`] = color(cols[k % cols.length]);
  return v;
}

// ---------------------------------------------------------------------------------------------
// finishing: glint (star filter) and the Amiga palette

// glint(graph, src, { threshold, knee, points, length, angle, strength, tint, scale }) → handle
// A star filter: light above `threshold` streaks along `points` rays (4: a cross, 6, 8) of `length` px (to 1%),
// the first ray at `angle` degrees (counter-clockwise from +x). Each ray is a few passes of Kawase's light streak
// (taps 4^n texels apart, weights a^(k·4^n): an exact exponential), at `scale` of the frame's resolution.
// knee 0 cuts hard at the threshold (only highlights glint); a knee > 0 lets a little of the light below it in.
export function glint(graph, src, { threshold = 2, knee = 0, points = 4, length = 120, angle = 45, strength = 0.6, tint = [1, 1, 1], scale = 0.5 } = {}) {
  const W = src.width, H = src.height, w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
  const lowres = (name) => graph.texture(name, { format: 'rgba16float', width: w, height: h });
  const bright = lowres('glint-bright');
  screenPass(graph, { name: 'glint-bright', out: bright, inputs: { src }, params: { threshold, knee },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 0.5 / vec2f(textureDimensions(src));
  var c = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1) - 0.5, f32(k >> 1) - 0.5) * px * 2.0;
    let s = textureSampleLevel(src, linear, i.uv + o, 0.0).rgb;
    let br = max(s.r, max(s.g, s.b));
    let soft = clamp(br - U.threshold + U.knee, 0.0, 2.0 * U.knee);
    let contrib = max(soft * soft / (4.0 * U.knee + 1e-4), br - U.threshold) / max(br, 1e-4);
    c += s * contrib;
  }
  return vec4f(c * 0.25, 1.0);
}` });
  const L = Math.max(1, length * scale), att = Math.pow(0.01, 1 / L);
  const passes = Math.max(1, Math.ceil(Math.log(L + 1) / Math.log(4)));
  const n = Math.max(1, Math.round(points));
  const rays = lowres('glint-rays');
  for (let j = 0; j < n; j++) {
    const a = (angle + j * 360 / n) * DEG, dir = [Math.cos(a) / w, -Math.sin(a) / h];
    let cur = bright;
    for (let p = 0; p < passes; p++) {
      const step = 4 ** p, last = p === passes - 1;
      const out = last ? rays : lowres('glint-ray');
      screenPass(graph, { name: `glint-ray ${j}.${p}`, out, inputs: { src: cur }, params: { dir: [dir[0] * step, dir[1] * step], w1: att ** step },
        blend: last ? 'additive' : 'opaque', load: last && j > 0 ? 'load' : 'clear', reads: last && j > 0 ? [rays] : [],
        fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  var c = vec3f(0.0); var wk = 1.0;
  for (var k = 0; k < 4; k++) { c += textureSampleLevel(src, linear, i.uv - U.dir * f32(k), 0.0).rgb * wk; wk *= U.w1; }
  return vec4f(c, 1.0);
}` });
      cur = out;
    }
  }
  const out = graph.texture('glint', { format: src.format ?? src.desc?.format ?? 'rgba16float', width: W, height: H });
  screenPass(graph, { name: 'glint', out, inputs: { src, rays }, params: { strength, tint: color(tint) },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(textureSample(src, nearest, i.uv).rgb + textureSample(rays, linear, i.uv).rgb * U.tint * U.strength, 1.0); }` });
  return out;
}

// amiga(graph, src, { bits, colors, dither, spread, cell, filter }) → handle
// The OCS / AGA look: every channel quantised to 2^bits display levels (4 → the 4096-colour OCS palette), or every
// pixel snapped to the nearest of `colors` (≤ 32 '#hex', the logo's palette from trace.json), after an ordered dither
// (bayer2 | bayer4 | bayer8 | none) of `spread` levels; `cell` px per pixel of the low-res picture (2: a 320/352-wide
// screen shown at 2×). filter 'nearest' takes one sample per cell (pixel art has no anti-aliasing), 'box' averages it.
export function amiga(graph, src, { bits = 4, colors = null, dither = 'bayer4', spread = 1, cell = 1, filter = 'nearest' } = {}) {
  const pal = colors?.length ? colors.slice(0, 32).map((c) => (typeof c === 'string' ? hexToSrgb(c) : linearToSrgb(c))) : null;
  const order = { none: 0, bayer2: 1, bayer4: 2, bayer8: 3 }[dither];
  if (order == null) throw new Error(`amiga: dither "${dither}" (none | bayer2 | bayer4 | bayer8)`);
  const out = graph.texture('amiga', { format: src.format ?? src.desc?.format ?? 'rgba16float', width: src.width, height: src.height });
  const palWGSL = pal ? `const PAL_N: u32 = ${pal.length}u;\nconst PAL = array<vec3f, ${pal.length}>(${pal.map((c) => `vec3f(${c.map((v) => v.toFixed(5)).join(', ')})`).join(', ')});` : '';
  if (filter !== 'nearest' && filter !== 'box') throw new Error(`amiga: filter "${filter}" (nearest | box)`);
  screenPass(graph, { name: 'amiga', out, inputs: { src }, params: { levels: 2 ** bits - 1, order, spread, cell: Math.max(1, cell), usePal: pal ? 1 : 0, box: filter === 'box' ? 1 : 0 },
    extra: `${palWGSL}
fn bayer2(a_in: vec2f) -> f32 { let a = floor(a_in); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
fn ordered(p: vec2f) -> f32 {
  if (U.order < 0.5) { return 0.5; }
  if (U.order < 1.5) { return bayer2(p) + 0.125; }
  if (U.order < 2.5) { return bayer2(0.5 * p) * 0.25 + bayer2(p) + 0.03125; }
  return bayer2(0.25 * p) * 0.0625 + bayer2(0.5 * p) * 0.25 + bayer2(p) + 0.0078125;
}`,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = floor(i.pos.xy / U.cell);
  let dims = vec2f(textureDimensions(src));
  let one = textureSampleLevel(src, nearest, (p * U.cell + 0.5 * min(U.cell, 1.0) + floor(0.5 * (U.cell - 1.0))) / dims, 0.0).rgb;
  let avg = textureSampleLevel(src, linear, (p + 0.5) * U.cell / dims, 0.0).rgb;
  let c = linear_to_srgb(select(one, avg, U.box > 0.5));
  let d = fract(ordered(p)) - 0.5;
  ${pal ? `var best = PAL[0]; var bd = 1e9;
  let q = c + d * U.spread * 0.12;
  for (var k = 0u; k < PAL_N; k++) { let e = (q - PAL[k]) * vec3f(1.4, 2.0, 1.7); let l = dot(e, e); if (l < bd) { bd = l; best = PAL[k]; } }
  return vec4f(srgb_to_linear(best), 1.0);` : `let q = floor(c * U.levels + 0.5 + d * U.spread) / U.levels;
  return vec4f(srgb_to_linear(clamp(q, vec3f(0.0), vec3f(1.0))), 1.0);`}
}` });
  return out;
}
const hexToSrgb = (s) => { const h = s.replace('#', ''), n = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)]; return n.map((x) => parseInt(x, 16) / 255); };
const linearToSrgb = (c) => [0, 1, 2].map((k) => { const x = Math.min(1, Math.max(0, c[k] ?? 0)); return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; });

// effects a document names in its post chain (post.js re-exports these)
export const TEXTSDF_EFFECTS = { glint, amiga };
// keep envParams reachable for tools that describe a text3d's environment
export { envParams };
