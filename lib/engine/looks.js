// Finishing passes for looks the vibes ask for and nothing else covers:
//   relief       a heightfield under a raking lamp: lace, embossing, paper grain lit from the side (scan & relief)
//   gradientMap  luminance through a colour ramp: thermal and false-colour cameras, duotones and riso pairs, tints
//   drag         the image carried upstream-to-downstream like an endless feedback loop: slit-scan streaks,
//                datamosh smears, torn seams (signal & glitch)
//   ssao         ambient occlusion from the depth texture: creases and contacts darken (lit meshes, SDF, text3d)
//   pixelScale   exact integer upscaling: each art pixel becomes a k × k block, no drift (pixel craft)
// All follow the finishing-kit contract: (graph, src, params) → handle, params JSON-able, colours '#hex' (sRGB) or
// linear arrays, every number drivable.

import { screenPass } from './post.js';
import { packParams } from './params.js';
import { makeRng } from './random.js';

const tex = (graph, name, like) => graph.texture(name, { format: like.format ?? like.desc?.format ?? 'rgba16float', width: like.width, height: like.height });
function lin(c) {
  if (typeof c === 'string') {
    const h = c.replace('#', ''), n = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
    return n.map((x) => { const s = parseInt(x, 16) / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  }
  if (typeof c === 'number') return [c, c, c];
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
}

// relief(graph, src, { height, strength, azimuth, elevation, ambient, sheen, cavity, albedo, invert, radius })
//   height: a texture or handle whose luma is the height (default: src itself); strength: how tall a full step of luma
//   stands, in pixels; azimuth: where the lamp is, degrees (0 = right, 90 = top, 135 = top-left); elevation: degrees
//   above the paper (low = raking); ambient: light that reaches everything; sheen: a soft specular; cavity: darkening
//   in pits and creases; albedo: the surface colour (default: src's colour, so a scan keeps its tone); radius: the
//   gradient's reach in pixels (1 = crisp grain, 2–3 = softer, rounder forms). A flat area keeps its albedo exactly.
export function relief(graph, src, { height = null, strength = 4, azimuth = 135, elevation = 25, ambient = 0.35, sheen = 0.08, cavity = 0.35, albedo = null, invert = 0, radius = 1 } = {}) {
  const out = tex(graph, 'relief', src);
  const az = (azimuth * Math.PI) / 180, el = (Math.max(1, Math.min(89, elevation)) * Math.PI) / 180;
  const light = [Math.cos(az) * Math.cos(el), -Math.sin(az) * Math.cos(el), Math.sin(el)];   // uv space: y points down
  screenPass(graph, { name: 'relief', out, inputs: { src, h: height ?? src },
    params: { light, strength, ambient, sheen, cavity, albedo: albedo == null ? [-1, -1, -1] : lin(albedo), invert, radius },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = max(U.radius, 0.5) / vec2f(textureDimensions(h));
  let base = textureSampleLevel(src, linear, i.uv, 0.0).rgb;
  // height samples (luma), Sobel gradient, Laplacian for cavities
  var s: array<f32, 9>;
  for (var k = 0; k < 9; k++) {
    let o = vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0);
    let l = luma(textureSampleLevel(h, linear, i.uv + o * px, 0.0).rgb);
    s[k] = select(l, 1.0 - l, U.invert > 0.5);
  }
  let gx = (s[2] + 2.0 * s[5] + s[8]) - (s[0] + 2.0 * s[3] + s[6]);
  let gy = (s[6] + 2.0 * s[7] + s[8]) - (s[0] + 2.0 * s[1] + s[2]);
  let n = normalize(vec3f(-gx * U.strength * 0.25, -gy * U.strength * 0.25, 1.0));
  let L = normalize(U.light);
  // flat paper reads exactly 1: the light term is normalised by what a flat surface receives
  let flat = max(L.z, 1e-3);
  let diffuse = max(dot(n, L), 0.0) / flat;
  let H = normalize(L + vec3f(0.0, 0.0, 1.0));
  let spec = pow(max(dot(n, H), 0.0), 48.0) - pow(max(H.z, 0.0), 48.0);
  let lap = (s[1] + s[3] + s[5] + s[7]) - 4.0 * s[4];
  let occ = 1.0 - U.cavity * clamp(-lap * U.strength, 0.0, 1.0);
  let alb = select(U.albedo, base, U.albedo.x < 0.0);
  let shade = (U.ambient + (1.0 - U.ambient) * diffuse) * occ;
  return vec4f(max(alb * shade + vec3f(U.sheen * spec), vec3f(0.0)), 1.0);
}` });
  return out;
}

// colour ramps as sRGB stops (evenly spaced unless given as [position, colour])
export const PALETTES = {
  thermal: ['#000000', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4'],
  ironbow: ['#000000', '#1a0a5c', '#5a0a8a', '#a3108f', '#d92c5a', '#f2652a', '#f9a51c', '#fde26a', '#ffffff'],
  inferno: ['#000004', '#320a5e', '#781b6c', '#bb3654', '#ed6925', '#fbb61a', '#fcffa4'],
  magma: ['#000004', '#2c115f', '#721f81', '#b73779', '#f1605d', '#feb078', '#fcfdbf'],
  viridis: ['#440154', '#46327e', '#365c8d', '#277f8e', '#1fa187', '#4ac16d', '#a0da39', '#fde725'],
  nightvision: ['#000400', '#0a2a08', '#1e6b18', '#4fd23c', '#d9ffc8'],
  sepia: ['#140c06', '#5a3e24', '#a8825a', '#e9d6b4', '#fff8ea'],
  blueprint: ['#0b1f4b', '#1d4e9e', '#e8f0ff'],
  riso: ['#0078bf', '#ff48b0'],
  mono: ['#000000', '#ffffff'],
};
const MAX_STOPS = 8;
// stops: [colour, …] or [[position 0..1, colour], …]; up to 8 (longer ramps are resampled)
export function gradientStops(stops) {
  let list = stops.map((s, i, a) => (Array.isArray(s) && s.length === 2 && typeof s[0] === 'number' && (typeof s[1] === 'string' || Array.isArray(s[1])) ? [s[0], lin(s[1])] : [a.length > 1 ? i / (a.length - 1) : 0, lin(s)]));
  list.sort((x, y) => x[0] - y[0]);
  if (list.length > MAX_STOPS) {
    const at = (p) => { let k = 0; while (k < list.length - 2 && list[k + 1][0] < p) k++; const [p0, c0] = list[k], [p1, c1] = list[k + 1]; const t = p1 > p0 ? Math.min(1, Math.max(0, (p - p0) / (p1 - p0))) : 0; return c0.map((v, j) => v + (c1[j] - v) * t); };
    list = Array.from({ length: MAX_STOPS }, (_, k) => { const p = list[0][0] + ((list[list.length - 1][0] - list[0][0]) * k) / (MAX_STOPS - 1); return [p, at(p)]; });
  }
  return list;
}

// gradientMap(graph, src, { map | stops, mix, gamma, reverse, quantize, oklab })
//   luma (perceptual, after the sRGB curve) picks a colour along the ramp; quantize n > 0 bands it like a thermal camera;
//   mix blends with the source; interpolation runs in OKLab (oklab: 1) so ramps stay even to the eye.
export function gradientMap(graph, src, { map = 'thermal', stops = null, mix = 1, gamma = 1, reverse = 0, quantize = 0, oklab = 1 } = {}) {
  const ramp = gradientStops(stops ?? PALETTES[map] ?? (() => { throw new Error(`gradientMap: unknown map "${map}" (${Object.keys(PALETTES).join(', ')}, or stops: [...])`); })());
  const params = { n: ramp.length, mix, gamma, reverse, quantize, oklab };
  for (let k = 0; k < MAX_STOPS; k++) { const [p, c] = ramp[Math.min(k, ramp.length - 1)]; params[`s${k}`] = [c[0], c[1], c[2], p]; }
  const out = tex(graph, 'gradient-map', src);
  const sel = Array.from({ length: MAX_STOPS }, (_, k) => `    ${k === MAX_STOPS - 1 ? 'default' : `case ${k}u`}: { return U.s${k}; }`).join('\n');
  screenPass(graph, { name: 'gradient-map', out, inputs: { src }, params,
    extra: `fn stop(k: u32) -> vec4f {\n  switch (k) {\n${sel}\n  }\n}`,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = textureSampleLevel(src, linear, i.uv, 0.0).rgb;
  var l = pow(clamp(linear_to_srgb(vec3f(luma(max(c, vec3f(0.0))))).x, 0.0, 1.0), U.gamma);
  if (U.reverse > 0.5) { l = 1.0 - l; }
  if (U.quantize > 0.5) { l = min(floor(l * U.quantize) / max(U.quantize - 1.0, 1.0), 1.0); }
  var col = stop(0u).rgb;
  for (var k = 1u; k < ${MAX_STOPS}u; k++) {
    let a = stop(k - 1u); let b = stop(k);
    let inside = f32(k) < U.n && l > a.w;
    let t = clamp((l - a.w) / max(b.w - a.w, 1e-5), 0.0, 1.0);
    let lab = oklab_to_rgb(mix(rgb_to_oklab(max(a.rgb, vec3f(1e-6))), rgb_to_oklab(max(b.rgb, vec3f(1e-6))), t));
    let m = select(mix(a.rgb, b.rgb, t), max(lab, vec3f(0.0)), U.oklab > 0.5);
    col = select(col, m, inside);
  }
  return vec4f(mix(c, col, U.mix), 1.0);
}` });
  return out;
}

// =====================================================================================================================
// A full-screen pass for what screenPass cannot bind. An input in a depth or 32-bit float format is declared
// texture_2d<f32> with the unfilterable sample type (read it with textureLoad); every other input is filterable, as in
// screenPass. Samplers: `linear` and `nearest` (clamp to edge, as in screenPass) and `wrapped` (linear, repeat).
// out: a handle, or a list of handles written at @location(0), @location(1), … (fs returns a struct).
const formatOf = (v) => { const h = v?.handle ?? v; return h?.format ?? h?.desc?.format ?? 'rgba16float'; };
const unfilterable = (f) => /^depth|32float$|[su]int$/.test(f);
function fxPass(graph, { name, out, inputs = {}, params = {}, fs, extra = '' }) {
  const e = graph.engine;
  const names = Object.keys(inputs), P = packParams(params), nb = names.length;
  const spec = names.map((n) => ({ texture: unfilterable(formatOf(inputs[n])) ? 'unfilterable-float' : 'float', visibility: 'fragment' }))
    .concat([{ sampler: 'filtering', visibility: 'fragment' }, { sampler: 'non-filtering', visibility: 'fragment' }, { sampler: 'filtering', visibility: 'fragment' },
      { buffer: 'uniform', dynamic: true, visibility: 'fragment', minSize: P.size }]);
  const layout = e.layouts.get(spec, `${name}/layout`);
  const decl = names.map((n, i) => `@group(1) @binding(${i}) var ${n}: texture_2d<f32>;`).join('\n') +
    `\n@group(1) @binding(${nb}) var linear: sampler;\n@group(1) @binding(${nb + 1}) var nearest: sampler;\n@group(1) @binding(${nb + 2}) var wrapped: sampler;\n` +
    `${P.struct('Params')}\n@group(1) @binding(${nb + 3}) var<uniform> U: Params;\n`;
  const src = `#include <math>\n#include <hash>\n#include <noise>\n#include <color>\n#include <frame>\n@group(0) @binding(0) var<uniform> F: Frame;\n${decl}${extra}\n${fs}`;
  const u = e.uniform(P.size); P.write(u.f32, params, u.u32);
  const outs = Array.isArray(out) ? out : [out];
  const targets = outs.map(formatOf);
  const reads = Object.values(inputs).map((v) => v?.handle ?? v).filter((v) => v?.graph);
  graph.pass(name, { color: outs.map((h) => ({ handle: h, load: 'clear', clear: { r: 0, g: 0, b: 0, a: 0 } })), reads }, (pass, ctx) => {
    pass.setPipeline(e.shaders.fullscreen({ label: name, fs: src, targets, layouts: [e.frameLayout, layout] }));
    pass.setBindGroup(0, ctx.frameBindGroup, [ctx.frameOffset]);
    pass.setBindGroup(1, graph.bindGroup(layout, [...Object.values(inputs), e.samplers.linear, e.samplers.nearest, e.samplers.repeat,
      { buffer: e.uniforms.buf, offset: 0, size: P.size }], name), [u.offset]);
    pass.draw(3);
    e.stats.draws++;
  });
  return outs[0];
}
// a texture parameter: a Texture, a graph handle, { handle, mip }, or nothing
function texParam(fx, key, v) {
  if (v == null) return null;
  if (typeof v === 'object' && (v.graph || v.gpu || v.desc || v.handle)) return v;
  throw new Error(`${fx}: ${key} must be a texture or a layer handle (in a document: "@name"), got ${JSON.stringify(v)}`);
}
const warned = new WeakMap();
function warnOnce(engine, msg) { const s = warned.get(engine) ?? new Set(); warned.set(engine, s); if (!s.has(msg)) { s.add(msg); console.warn(msg); } }
const num = (v, d) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
// WGSL: fn <fnName>(uv) → the texture's bilinear value at uv (0..1); 32-bit float textures by four loads
function bilinearWGSL(fnName, t, unfilt, wrap = false) {
  if (!unfilt) return `fn ${fnName}(uv: vec2f) -> vec4f { return textureSampleLevel(${t}, ${wrap ? 'wrapped' : 'linear'}, uv, 0.0); }`;
  const idx = (v) => (wrap ? `((${v} % n) + n) % n` : `clamp(${v}, vec2i(0), n - vec2i(1))`);
  return `fn ${fnName}(uv: vec2f) -> vec4f {
  let n = vec2i(textureDimensions(${t}));
  let f = uv * vec2f(n) - 0.5; let i0 = vec2i(floor(f)); let w = f - floor(f);
  let a = textureLoad(${t}, ${idx('i0')}, 0); let b = textureLoad(${t}, ${idx('(i0 + vec2i(1, 0))')}, 0);
  let c = textureLoad(${t}, ${idx('(i0 + vec2i(0, 1))')}, 0); let d = textureLoad(${t}, ${idx('(i0 + vec2i(1, 1))')}, 0);
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}`;
}

// =====================================================================================================================
// drag: the smear signal & glitch is made of (slit-scan streaks, datamosh, feedback trails). Every pixel takes its colour
// from upstream: the image is carried along a direction (`angle`) or a field (`flow`) by `length` pixels, the way an
// endless feedback loop carries it. The mode is the texture of the carry:
//   random   one upstream pixel at an exponentially distributed distance, nearest-sampled: the closed form of an endless
//            nearest-sampled feedback drag. Colour stays saturated and breaks into speckle; the palette stays exactly
//            the source's.
//   mean     the exponentially weighted mean along the drag: the closed form of a linear feedback trail (smooth
//            smudges). Exact, in log2(6 · length) passes that each double the reach, along curved fields too.
//   strands  column-coherent: the drag runs in strands `width` px across, each cut into segments (mean `length`) that
//            repeat the colour picked up where the segment starts (stretched pixels, comb streaks).
// drag(graph, src, { mode, angle, length, flow, flowAs, speed, jitter, grain, width, wrap, mask, maskInvert,
//   maskChannel, seed, animate, tears }) → handle
//   angle    degrees, the way colour is carried (0 = right, 90 = up): the analyzer's orientation angle, or it + 180
//   length   px: the mean carry (random: the exponential's mean; mean: its e-folding length; strands: the mean segment)
//   flow     a texture or layer whose rg is a direction per pixel (x right, y down, any length: a fluid's velocity) or,
//            with flowAs: 'angle', whose r is the direction in turns (0 = right, 0.25 = up); it replaces angle
//   speed    0: only the flow's direction counts; s > 0: the carry is length × min(1, |flow| × s)
//   jitter   px: each pickup lands up to ±jitter/2 off (breaks the drag into speckle); grain: px, the speckle's cell
//   wrap     the upstream side wraps round (a tiled field keeps its edge fed); off, the edge pixels streak in
//   mask     a texture or layer: where to drag (0 leaves the image untouched, 1 drags the full length; read from
//            maskChannel 'luma' | 'alpha' | 'r'); maskInvert: 1 swaps
//   seed     another draw of the randomness; animate: 1 re-rolls it every frame (0 keeps a still frame still)
//   tears    seams that tear the drag: a count, or { at: [[x, y], …] (a point each tear passes through, px) | count,
//            length (px along the drag, 0 = endless), wobble (px sideways), wavelength (px), crack (0..1, the line's
//            darkness), crackWidth (px), lip (0..2, how much brighter and more saturated the fresh colour just
//            downstream of a cut is), fold (−1..1: a ridge, light on the left of the drag and shadow on the right;
//            negative swaps them), foldWidth (px), seed }. A tear is a barrier: colour cannot be carried across it, so
//            where it wobbles across the drag the colour just downstream is fresh (the lip); its line is a dark crack.
const DRAG_MODES = ['random', 'mean', 'strands'];
const DRAG_CAP = 1 - Math.exp(-7);          // random pickups reach at most 7 lengths upstream (the mean stays within 1 %)
const MAX_TEARS = 8;

export function drag(graph, src, { mode = 'random', angle = -90, length = 48, flow = null, flowAs = 'vector', speed = 0, jitter = 0, grain = 1, width = 2,
  wrap = false, mask = null, maskInvert = 0, maskChannel = 'luma', seed = 0, animate = 0, tears = null } = {}) {
  if (!DRAG_MODES.includes(mode)) throw new Error(`drag: unknown mode "${mode}" (${DRAG_MODES.join(', ')})`);
  if (!['vector', 'angle'].includes(flowAs)) throw new Error(`drag: flowAs is 'vector' (rg = a direction) or 'angle' (r = turns), got "${flowAs}"`);
  if (!['luma', 'alpha', 'r'].includes(maskChannel)) throw new Error(`drag: maskChannel is 'luma', 'alpha' or 'r', got "${maskChannel}"`);
  texParam('drag', 'flow', flow); texParam('drag', 'mask', mask);
  const L = Math.max(0, num(length, 0));
  const th = (num(angle, 0) * Math.PI) / 180;
  const dir = [Math.cos(th), -Math.sin(th)];                     // pixels, y down: where the colour goes
  const T = tearSpec(tears, dir, src.width, src.height);
  if (L < 1e-3 && !T) return src;
  const cfg = { mode, flow: !!flow, flowAs, mask: !!mask, maskChannel, wrap: !!wrap, nTears: T ? T.n : 0,
    flowUnf: !!flow && unfilterable(formatOf(flow)), maskUnf: !!mask && unfilterable(formatOf(mask)) };
  const base = { dir, len: Math.max(L, 1e-3), seed: Math.max(0, Math.round(num(seed, 0))), animate: animate ? 1 : 0, speed: Math.max(0, num(speed, 0)),
    maskInvert: maskInvert ? 1 : 0, jitter: Math.max(0, num(jitter, 0)), grain: Math.max(1, num(grain, 1)), width: Math.max(0.5, num(width, 2)), ...(T ? T.params : {}) };
  const fields = { ...(flow ? { flow } : {}), ...(mask ? { mask } : {}) };
  if (mode === 'mean') return dragMean(graph, src, L, dir, cfg, base, fields);
  const out = tex(graph, 'drag', src);
  fxPass(graph, { name: 'drag', out, inputs: { src, ...fields }, params: base, extra: dragWGSL(cfg, { local: true, march: cfg.flow, srcUnf: unfilterable(formatOf(src)) }),
    fs: mode === 'random' ? dragRandomFS(cfg) : dragStrandsFS(cfg) });
  return out;
}

// mean: C(p) = Σ aⁿ src(pₙ) / Σ aⁿ over the path p₀ = p, pₙ₊₁ = pₙ − h·dir, n < 2^K, a = e^(−h/length), span 6 · length.
// Level k merges a window of 2^k samples with the window that starts 2^k steps upstream (weight a^(2^k)). A uniform
// direction knows those starts; a field, a mask or tears keep them in a map (rg = the offset to the start of the next
// window, b = the share of the window held at a tear), which each level doubles (pointer jumping). Reaches ≥ 2 px
// read whole texels, so the drag adds no blur across itself. The levels run in 32-bit floats and round to half floats
// once, at the end (this GPU truncates on every half-float write: seven of them lost 0.3 % of the light).
function dragMean(graph, src, L, dir, cfg, base, fields) {
  const span = 6 * Math.max(L, 1e-3);
  const K = Math.max(1, Math.min(14, Math.ceil(Math.log2(Math.max(span, 2)))));
  const h = span / 2 ** K;
  const W = src.width, H = src.height, mapped = cfg.flow || cfg.mask || cfg.nTears > 0;
  let C = src, D = null;
  if (mapped) {
    D = graph.texture('drag-map', { format: 'rgba32float', width: W, height: H });
    fxPass(graph, { name: 'drag-map', out: D, inputs: { src, ...fields }, params: { ...base, h }, extra: dragWGSL(cfg, { local: true }), fs: dragMapFS(cfg) });
  }
  for (let k = 0; k < K; k++) {
    const reach = 2 ** k * h, w = L > 1e-3 ? Math.exp(-reach / L) : 0, snap = reach >= 2 ? 1 : 0;
    const Cn = graph.texture(`drag-mean${k}`, { format: k === K - 1 ? 'rgba16float' : 'rgba32float', width: W, height: H });
    const lib = dragWGSL(cfg, { srcUnf: unfilterable(formatOf(C)) });
    if (mapped) {
      const Dn = graph.texture(`drag-map${k + 1}`, { format: 'rgba32float', width: W, height: H });
      fxPass(graph, { name: `drag-mean${k}`, out: [Cn, Dn], inputs: { src: C, dmap: D }, params: { ...base, w, snap }, extra: `${lib}\n${bilinearWGSL('dmapAt', 'dmap', true, cfg.wrap)}`, fs: dragJumpFS(cfg) });
      D = Dn;
    } else {
      const off = [reach * dir[0], reach * dir[1]].map((v) => (snap ? Math.round(v) : v));
      fxPass(graph, { name: `drag-mean${k}`, out: Cn, inputs: { src: C }, params: { ...base, w, off }, extra: lib, fs: dragShiftFS(cfg) });
    }
    C = Cn;
  }
  if (base.jitter <= 0 && !cfg.nTears) return C;
  const out = tex(graph, 'drag', src);
  fxPass(graph, { name: 'drag', out, inputs: { src: C, ...(D ? { dmap: D } : {}), ...(cfg.mask ? { mask: fields.mask } : {}) }, params: base,
    extra: dragWGSL({ ...cfg, flow: false }, { local: cfg.mask }), fs: dragFinishFS(cfg) });
  return out;
}

// tears on the CPU: the points they pass through (given, or spread across the drag by a seed) and their parameters
function tearSpec(tears, dir, W, H) {
  if (tears == null || tears === false || tears === 0) return null;
  const o = typeof tears === 'number' ? { count: tears } : { ...tears };
  const rng = makeRng(Math.round(num(o.seed, 0)) * 7919 + 101);
  let pts = o.at;
  if (pts != null) {
    if (!Array.isArray(pts) || pts.some((p) => !Array.isArray(p) || p.length < 2)) throw new Error(`drag: tears.at is a list of [x, y] points in px, got ${JSON.stringify(pts)}`);
  } else {
    const n = Math.max(0, Math.round(num(o.count, 0)));
    const dp = [-dir[1], dir[0]], corners = [[0, 0], [W, 0], [0, H], [W, H]];
    const us = corners.map(([x, y]) => x * dp[0] + y * dp[1]), vs = corners.map(([x, y]) => x * dir[0] + y * dir[1]);
    const u0 = Math.min(...us), u1 = Math.max(...us), vc = (Math.min(...vs) + Math.max(...vs)) / 2, vr = Math.max(...vs) - Math.min(...vs);
    pts = Array.from({ length: n }, (_, k) => {
      const u = u0 + ((u1 - u0) * (k + 0.5 + (rng() - 0.5) * 0.7)) / n, v = vc + (rng() - 0.5) * 0.5 * vr;
      return [u * dp[0] + v * dir[0], u * dp[1] + v * dir[1]];
    });
  }
  if (pts.length > MAX_TEARS) throw new Error(`drag: at most ${MAX_TEARS} tears, got ${pts.length}`);
  if (!pts.length) return null;
  const half = Math.max(0, num(o.length, 0)) / 2;
  const params = { wobble: Math.max(0, num(o.wobble, 24)), wavelength: Math.max(8, num(o.wavelength, 240)), crack: num(o.crack, 0.85),
    crackWidth: Math.max(0, num(o.crackWidth, 3)), lip: num(o.lip, 0.6), fold: num(o.fold, 0), foldWidth: Math.max(0.5, num(o.foldWidth, 8)) };
  pts.forEach((p, k) => { params[`t${k}`] = [num(p[0], 0), num(p[1], 0), half, rng() * 6.2831853]; });
  return { n: pts.length, params };
}

// the WGSL every drag pass shares. local: dlocal() (the direction and share of the drag at a point: flow, mask);
// march: dmarch() (a pickup path along the flow)
function dragWGSL(cfg, { local = false, march = false, srcUnf = false } = {}) {
  const n = cfg.nTears, each = (f) => Array.from({ length: n }, (_, k) => f(k)).join('\n  ');
  let s = /* wgsl */ `
const DCAP: f32 = ${DRAG_CAP.toFixed(9)};
fn dsize() -> vec2f { return vec2f(textureDimensions(src)); }
fn dperp() -> vec2f { return vec2f(-U.dir.y, U.dir.x); }
fn dsalt() -> u32 {
  return (u32(U.seed) * 0x9E3779B9u) ^ (u32(max(F.seed, 0.0)) * 0x85EBCA6Bu) ^ select(0u, u32(max(F.frame, 0.0)) * 0xC2B2AE35u + 0x27D4EB2Fu, U.animate > 0.5);
}
fn drnd(c: vec2f, k: u32) -> vec3f { return rand3(vec3u(u32(c.x + 65536.0), u32(c.y + 65536.0), dsalt() + k * 0x632BE5ABu)); }
fn dwrapi(t: vec2i) -> vec2i { let n = vec2i(textureDimensions(src)); ${cfg.wrap ? 'return ((t % n) + n) % n;' : 'return clamp(t, vec2i(0), n - vec2i(1));'} }
fn dfetch(q: vec2f) -> vec4f { return textureLoad(src, dwrapi(vec2i(floor(q))), 0); }
${bilinearWGSL('csample', 'src', srcUnf, cfg.wrap)}
// how far upstream of p (along -d) the frame lasts
fn dexit(p: vec2f, d: vec2f) -> f32 {
  let sz = dsize();
  let tx = select(select(1e9, (p.x - sz.x) / d.x, d.x < -1e-6), p.x / d.x, d.x > 1e-6);
  let ty = select(select(1e9, (p.y - sz.y) / d.y, d.y < -1e-6), p.y / d.y, d.y > 1e-6);
  return max(min(tx, ty) - 0.001, 0.0);
}
// the fresh colour just downstream of a cut: brighter and more saturated by U.lip, in proportion a
fn dlip(c: vec4f, a: f32) -> vec4f {
  ${n ? 'let l = luma(c.rgb); let v = max(mix(vec3f(l), c.rgb, 1.0 + U.lip), vec3f(0.0)) * (1.0 + U.lip); return vec4f(mix(c.rgb, v, saturate(a)), c.a);' : 'return c;'}
}
`;
  if (local) {
    const ch = cfg.maskChannel === 'alpha' ? 'mc.a' : cfg.maskChannel === 'r' ? 'mc.r' : 'luma(mc.rgb)';
    s += `${cfg.flow ? bilinearWGSL('flowAt', 'flow', cfg.flowUnf) : ''}
${cfg.mask ? bilinearWGSL('maskAt', 'mask', cfg.maskUnf) : ''}
// the drag at q: xy the unit direction colour is carried (pixels, y down), z its share of the length (flow speed, mask)
fn dlocal(q: vec2f) -> vec3f {
  var d = U.dir; var k = 1.0;
  ${cfg.flow ? (cfg.flowAs === 'angle'
    ? 'let a = flowAt(q / dsize()).r * TAU; d = vec2f(cos(a), -sin(a));'
    : 'let v = flowAt(q / dsize()).xy; let m = length(v); d = select(U.dir, v / max(m, 1e-12), m > 1e-6); k = select(0.0, 1.0, m > 1e-6) * select(1.0, min(m * U.speed, 1.0), U.speed > 0.0);') : ''}
  ${cfg.mask ? `let mc = maskAt(q / dsize()); let mv = saturate(${ch}); k = k * select(mv, 1.0 - mv, U.maskInvert > 0.5);` : ''}
  return vec3f(d, k);
}
`;
  }
  if (n) s += /* wgsl */ `
// a tear: a seam through t.xy along the drag, wobbling sideways by W(v) (a sum of three sines, 0 at the point);
// t.z half its length (0: endless), t.w its phase. tw → (W, dW/dv)
fn tw(v: f32, t: vec4f) -> vec2f {
  let k = TAU / max(U.wavelength, 1.0); let x = v * k;
  let p1 = t.w; let p2 = t.w * 1.7 + 2.1; let p3 = t.w * 2.3 + 4.2;
  let W = U.wobble * (0.6 * (sin(x + p1) - sin(p1)) + 0.3 * (sin(2.31 * x + p2) - sin(p2)) + 0.15 * (sin(5.07 * x + p3) - sin(p3)));
  let dW = U.wobble * k * (0.6 * cos(x + p1) + 0.693 * cos(2.31 * x + p2) + 0.7605 * cos(5.07 * x + p3));
  return vec2f(W, dW);
}
fn tf(q: vec2f, t: vec4f) -> f32 { let r = q - t.xy; return dot(r, dperp()) - tw(dot(r, U.dir), t).x; }
fn tin(q: vec2f, t: vec4f) -> bool { return t.z <= 0.0 || abs(dot(q - t.xy, U.dir)) <= t.z; }
// signed distance in px from p to tear t (+ on the side dperp() points to: the left of the drag); far when p is past it
fn tdist(p: vec2f, t: vec4f) -> f32 {
  let r = p - t.xy; let w = tw(dot(r, U.dir), t);
  return select(1e6, (dot(r, dperp()) - w.x) / sqrt(1.0 + w.y * w.y), tin(p, t));
}
// the nearest tear marks the image: a dark crack along its line, and a fold (light on one side, shadow on the other)
fn tmark(c: vec4f, p: vec2f) -> vec4f {
  var d = 1e6;
  ${each((k) => `let d${k} = tdist(p, U.t${k}); if (abs(d${k}) < abs(d)) { d = d${k}; }`)}
  let crack = 1.0 - smoothstep(U.crackWidth * 0.5, U.crackWidth * 0.5 + 1.0, abs(d));
  let side = sign(d) * exp(-(d * d) / max(U.foldWidth * U.foldWidth, 0.25));     // a crease, gone by 3 widths
  return vec4f(c.rgb * ((1.0 - U.crack * crack) * max(1.0 + U.fold * side, 0.0)), c.a);
}
// the step from a to b crosses a tear
fn tcross(a: vec2f, b: vec2f) -> bool {
  let mid = 0.5 * (a + b);
  var c = false;
  ${each((k) => `c = c || (((tf(a, U.t${k}) > 0.0) != (tf(b, U.t${k}) > 0.0)) && tin(mid, U.t${k}));`)}
  return c;
}
// how far upstream of p along the straight drag the first tear is (smax + 1 when none is crossed within smax)
fn thit(p: vec2f, smax: f32) -> f32 {
  let up = dot(p, dperp()); let reach = 2.1 * U.wobble + 2.0;
  ${each((k) => `let on${k} = abs(up - dot(U.t${k}.xy, dperp())) <= reach; var f${k} = tf(p, U.t${k});`)}
  if (!(${Array.from({ length: n }, (_, k) => `on${k}`).join(' || ')})) { return smax + 1.0; }
  let ds = max(U.wavelength / 24.0, smax / 96.0);
  var s0 = 0.0;
  for (var j = 1; j <= 96; j++) {
    let s1 = min(f32(j) * ds, smax);
    let q1 = p - U.dir * s1;
    var hit = smax + 1.0;
    ${each((k) => `if (on${k}) { let g = tf(q1, U.t${k}); if ((g > 0.0) != (f${k} > 0.0)) { let sh = s0 + (s1 - s0) * f${k} / (f${k} - g); if (tin(p - U.dir * sh, U.t${k})) { hit = min(hit, sh); } } f${k} = g; }`)}
    if (hit <= smax) { return hit; }
    if (s1 >= smax) { break; }
    s0 = s1;
  }
  return smax + 1.0;
}
`;
  if (march) s += /* wgsl */ `
// a pickup path upstream along the field for a distance s (midpoint steps of at most 2 px, 48 at most); it stops at the
// frame's edge (without wrap) and before a tear (cut = 1)
struct DPath { q: vec2f, cut: f32 };
fn dmarch(p: vec2f, s: f32) -> DPath {
  var o: DPath; o.q = p; o.cut = 0.0;
  let steps = clamp(ceil(s / 2.0), 1.0, 48.0);
  let hs = s / steps;
  for (var j = 0; j < 48; j++) {
    if (f32(j) >= steps) { break; }
    let a = dlocal(o.q).xy;
    let b = dlocal(o.q - a * (hs * 0.5)).xy;
    var q1 = o.q - b * hs;
    ${cfg.wrap ? '' : 'q1 = clamp(q1, vec2f(0.001), dsize() - vec2f(0.001));'}
    ${n ? 'if (tcross(o.q, q1)) { o.cut = 1.0; break; }' : ''}
    o.q = q1;
  }
  return o;
}
`;
  return s;
}

// random and strands share their ending: a pickup at distance s upstream of p (cut at tears and the frame's edge), off by
// the jitter, nearest-sampled; then the lip and the crack
function dragPickupWGSL(cfg, jit) {
  const n = cfg.nTears;
  const path = cfg.flow
    ? 'let m = dmarch(p, s); var q = m.q; cut = m.cut;'
    : `${n ? 'let hit = thit(p, s); if (hit <= s) { s = max(hit - 1.0, 0.0); cut = 1.0; }' : ''}
  ${cfg.wrap ? '' : 's = min(s, dexit(p, dl.xy));'}
  var q = p - dl.xy * s;`;
  return `${path}
  q = q + ${jit} * (U.jitter * dl.z);
  var c = dfetch(q);
  ${n ? 'c = tmark(dlip(c, cut), p);' : ''}
  return c;`;
}
const dragRandomFS = (cfg) => /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let r = drnd(floor(p / U.grain), 0u);
  let dl = dlocal(p);
  var s = -U.len * dl.z * log(1.0 - r.x * DCAP);
  var cut = 0.0;
  ${dragPickupWGSL(cfg, '(r.yz - 0.5)')}
}`;
// strands: across the drag, columns `width` px wide; along it, segment starts at (j + β + ζⱼ)·length (β per column,
// ζ per segment): every pixel of a segment picks up at its start, so the segment repeats one cross-section
const dragStrandsFS = (cfg) => /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let u = dot(p, dperp()); let v = dot(p, U.dir);
  let col = floor(u / U.width);
  let beta = drnd(vec2f(col, -7.0), 2u).x;
  let j0 = floor(v / U.len - beta);
  var seg = j0;
  var vb = (j0 + beta + drnd(vec2f(col, j0), 3u).x) * U.len;
  if (vb > v) { seg = j0 - 1.0; vb = (seg + beta + drnd(vec2f(col, seg), 3u).x) * U.len; }
  let dl = dlocal(p);
  var s = max(v - vb, 0.0) * dl.z;
  var cut = 0.0;
  ${dragPickupWGSL(cfg, '(drnd(vec2f(col, seg), 4u).xy - 0.5)')}
}`;
// mean, a uniform direction: level k reads its upstream window at a fixed offset
const dragShiftFS = (cfg) => /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let cp = textureLoad(src, vec2i(floor(p)), 0);
  var e = p - U.off;
  ${cfg.wrap ? '' : 'e = clamp(e, vec2f(0.5), dsize() - vec2f(0.5));'}
  let ce = csample(e / dsize());
  return (cp + U.w * ce) / (1.0 + U.w);
}`;
// mean with a map: the first step of every pixel's path (zero where the mask or the flow stops it, and in the 1–2 px
// just downstream of a tear, which holds the paths that reach it)
const dragMapFS = (cfg) => /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let dl = dlocal(p);
  var st = -dl.xy * (U.h * dl.z);
  var held = 0.0;
  ${cfg.nTears ? 'if (dl.z > 0.0 && tcross(p, p - dl.xy * (U.h + 1.5))) { st = vec2f(0.0); held = 1.0; }' : ''}
  var e = p + st;
  ${cfg.wrap ? '' : 'e = clamp(e, vec2f(0.5), dsize() - vec2f(0.5));'}
  return vec4f(e - p, held, 0.0);
}`;
// mean with a map: one doubling. C' = (C(p) + w·C(e)) / (1 + w) and the map jumps to the start of the next window
const dragJumpFS = (cfg) => /* wgsl */ `struct DOut { @location(0) c: vec4f, @location(1) d: vec4f };
@fragment fn fs(i: VSOut) -> DOut {
  let p = i.pos.xy;
  let pi = vec2i(floor(p));
  let d0 = textureLoad(dmap, pi, 0);
  let e = p + d0.xy;
  let de = dmapAt(e / dsize());
  let cp = textureLoad(src, pi, 0);
  let ce = select(csample(e / dsize()), dfetch(e), U.snap > 0.5);
  var o: DOut;
  // a path that does not move (masked, held) keeps its value bit for bit
  o.c = select((cp + U.w * ce) / (1.0 + U.w), cp, all(d0.xy == vec2f(0.0)));
  var e2 = e + de.xy;
  ${cfg.wrap ? '' : 'e2 = clamp(e2, vec2f(0.5), dsize() - vec2f(0.5));'}
  o.d = vec4f(e2 - p, (d0.z + U.w * de.z) / (1.0 + U.w), 0.0);
  return o;
}`;
// mean: jitter (a nearest pickup off by up to ±jitter/2 per grain cell), then the lip and the crack of the tears
const dragFinishFS = (cfg) => /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let k = ${cfg.mask ? 'dlocal(p).z' : '1.0'};
  let q = p + (drnd(floor(p / U.grain), 1u).xy - 0.5) * (U.jitter * k);
  var c = dfetch(q);
  ${cfg.nTears ? 'c = tmark(dlip(c, textureLoad(dmap, vec2i(floor(p)), 0).z), p);' : ''}
  return c;
}`;

// =====================================================================================================================
// ssao: ambient occlusion from the depth texture, the way games do it (ground-truth AO, Jimenez et al. 2016, after
// XeGTAO). For every pixel the view-space position comes from the reversed-Z depth and the frame's camera, the normal
// from its neighbours' positions (on each axis the neighbour nearer in depth, so silhouettes stay sharp). In `slices`
// directions across the screen it walks `samples` steps each way within `radius`, keeps the highest horizon on each
// side and integrates the cosine-weighted sky left between them. A 4 × 4 rotation pattern is averaged away by a
// depth-aware 4 × 4 blur, and the image is multiplied by visibility^(2 · strength): creases and contacts darken, an open
// flat area keeps its colour, and a pixel without depth (background, or a frame nothing drew depth into) is untouched.
// ssao(graph, src, { depth, radius, units, strength, samples, slices, bias, maxPixels, output }) → handle
//   depth      the depth texture (code: the handle you drew with; documents: "@z"). Default: this frame's 'z'.
//   radius     how far occluders count, in world units (units: 'world') or pixels (units: 'px')
//   strength   0 none, 1 the usual, 2 heavy; samples: steps per side per slice; slices: directions per pixel
//   bias       a share of the radius the surface is lifted before testing (keeps flat areas clean)
//   maxPixels  the radius on screen is capped here (close-ups); output: 'ao' shows the occlusion itself
export function ssao(graph, src, { depth = null, radius = 0.5, units = 'world', strength = 1, samples = 8, slices = 4, bias = 0.03, maxPixels = 192, output = 'image' } = {}) {
  if (!['world', 'px'].includes(units)) throw new Error(`ssao: units is 'world' or 'px', got "${units}"`);
  if (!['image', 'ao'].includes(output)) throw new Error(`ssao: output is 'image' or 'ao', got "${output}"`);
  const z = texParam('ssao', 'depth', depth) ?? graph.find?.('z') ?? null;
  const drawn = z && (!z.graph || z.external || graph.passes.some((p) => p.allWrites.includes(z)));
  if (!drawn) { warnOnce(graph.engine, 'ssao: nothing drew into a depth texture this frame (draw with depth, or pass depth); the image passes through unchanged'); return src; }
  if (!/^depth/.test(formatOf(z))) throw new Error(`ssao: depth must be a depth texture (depth32float), got ${formatOf(z)}`);
  const ao = graph.texture('ssao', { format: 'rgba16float', width: z.width, height: z.height });
  fxPass(graph, { name: 'ssao', out: ao, inputs: { depth: z }, params: { radius: Math.max(0, num(radius, 0.5)), units: units === 'px' ? 1 : 0, bias: num(bias, 0.03),
    samples: Math.max(1, Math.min(32, Math.round(num(samples, 8)))), slices: Math.max(1, Math.min(8, Math.round(num(slices, 4)))), maxPx: Math.max(2, num(maxPixels, 192)) },
  extra: SSAO_WGSL, fs: SSAO_FS });
  const out = tex(graph, 'ssao-apply', src);
  fxPass(graph, { name: 'ssao-apply', out, inputs: { src, depth: z, ao }, params: { strength: Math.max(0, num(strength, 1)), output: output === 'ao' ? 1 : 0 }, extra: SSAO_WGSL, fs: SSAO_APPLY_FS });
  return out;
}
const SSAO_WGSL = /* wgsl */ `
fn ss_depth(t: vec2i) -> f32 { return textureLoad(depth, t, 0).x; }
// view-space position of texel t at reversed-Z depth d; IP = view · invViewProj (the inverse projection)
fn ss_view(IP: mat4x4f, t: vec2i, sz: vec2f, d: f32) -> vec3f {
  let uv = (vec2f(t) + 0.5) / sz;
  let h = IP * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  return h.xyz / h.w;
}
fn ss_inside(t: vec2i, n: vec2i) -> bool { return all(t >= vec2i(0)) && all(t < n); }
`;
const SSAO_FS = /* wgsl */ `
// a 4 × 4 ordered pattern (0..15, each once per 4 × 4 block)
fn ss_bayer(t: vec2i) -> u32 {
  let x = u32(t.x) & 3u; let y = u32(t.y) & 3u;
  let lo = (((x & 1u) ^ (y & 1u)) << 1u) | (y & 1u);
  let hi = ((((x >> 1u) ^ (y >> 1u)) & 1u) << 1u) | ((y >> 1u) & 1u);
  return lo * 4u + hi;
}
fn ss_nb(IP: mat4x4f, t: vec2i, n: vec2i, sz: vec2f) -> vec4f {
  if (!ss_inside(t, n)) { return vec4f(0.0); }
  let d = ss_depth(t);
  if (d <= 0.0) { return vec4f(0.0); }
  return vec4f(ss_view(IP, t, sz, d), 1.0);
}
// the normal from the neighbours' positions: on each axis the side nearer in depth
fn ss_normal(IP: mat4x4f, pc: vec2i, n: vec2i, sz: vec2f, P: vec3f, V: vec3f) -> vec3f {
  let l = ss_nb(IP, pc - vec2i(1, 0), n, sz); let r = ss_nb(IP, pc + vec2i(1, 0), n, sz);
  let a = ss_nb(IP, pc - vec2i(0, 1), n, sz); let b = ss_nb(IP, pc + vec2i(0, 1), n, sz);
  var dx = vec3f(0.0); var dy = vec3f(0.0);
  if (l.w > 0.5 && (r.w < 0.5 || abs(l.z - P.z) < abs(r.z - P.z))) { dx = P - l.xyz; } else if (r.w > 0.5) { dx = r.xyz - P; } else { return V; }
  if (a.w > 0.5 && (b.w < 0.5 || abs(a.z - P.z) < abs(b.z - P.z))) { dy = P - a.xyz; } else if (b.w > 0.5) { dy = b.xyz - P; } else { return V; }
  let c = cross(dy, dx);
  let lc = length(c);
  if (lc < 1e-20) { return V; }
  let nn = c / lc;
  return select(nn, -nn, dot(nn, V) < 0.0);
}
// the horizon cosine one sample offers: 'low' when it is off the frame, background, or beyond the radius
fn ss_side(IP: mat4x4f, t: vec2i, n: vec2i, sz: vec2f, Pb: vec3f, V: vec3f, R: f32, low: f32) -> f32 {
  if (!ss_inside(t, n)) { return low; }
  let d = ss_depth(t);
  if (d <= 0.0) { return low; }
  let dv = ss_view(IP, t, sz, d) - Pb;
  let dist = length(dv);
  return mix(low, dot(dv, V) / max(dist, 1e-12), saturate((R - dist) / (0.615 * R)));
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let n = vec2i(textureDimensions(depth));
  let sz = vec2f(n);
  let pc = vec2i(floor(i.pos.xy));
  let d0 = ss_depth(pc);
  if (d0 <= 0.0) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  let IP = F.view * F.invViewProj;
  let P = ss_view(IP, pc, sz, d0);
  let persp = F.proj[2][3] != 0.0;
  let V = select(vec3f(0.0, 0.0, 1.0), normalize(-P), persp);
  let N = ss_normal(IP, pc, n, sz, P, V);
  // the radius in view units and in pixels at this depth
  let pxs = 2.0 * select(1.0, -P.z, persp) / (abs(F.proj[1][1]) * sz.y);
  var R = select(U.radius, U.radius * pxs, U.units > 0.5);
  var Rpx = R / max(pxs, 1e-20);
  if (Rpx > U.maxPx) { Rpx = U.maxPx; R = Rpx * pxs; }
  if (Rpx < 1.0) { return vec4f(1.0, N); }
  let Pb = P + N * (U.bias * R);
  let bn = ss_bayer(pc);
  let nSlice = (f32(bn) + 0.5) / 16.0;
  let nStep = (f32((bn * 7u + 3u) & 15u) + 0.5) / 16.0;
  let slices = u32(U.slices); let steps = u32(U.samples);
  var vis = 0.0;
  var omega = vec2f(1.0, 0.0);
  var nAng = 0.0; var cosN = 1.0; var pnl = 1.0;
  var low0 = 0.0; var low1 = 0.0; var hc0 = -1.0; var hc1 = -1.0;
  // one flat loop over slices × steps (nested loops have failed pipeline creation on this machine)
  for (var j = 0u; j < slices * steps; j++) {
    let si = j / steps; let st = j - si * steps;
    if (st == 0u) {
      let phi = (f32(si) + nSlice) * PI / f32(slices);
      let cs = vec2f(cos(phi), sin(phi));
      omega = vec2f(cs.x, -cs.y);                 // on screen (y down); in view space the direction is (cs, 0)
      let dirV = vec3f(cs, 0.0);
      let ortho = dirV - dot(dirV, V) * V;
      let axis = normalize(cross(ortho, V));
      let pn = N - axis * dot(N, axis);
      pnl = length(pn);
      cosN = saturate(dot(pn, V) / max(pnl, 1e-6));
      nAng = select(-1.0, 1.0, dot(ortho, pn) >= 0.0) * acos(cosN);
      low0 = cos(nAng + PI * 0.5); low1 = cos(nAng - PI * 0.5);
      hc0 = low0; hc1 = low1;
    }
    let s = (f32(st) + nStep) / f32(steps);
    let o = vec2i(round(omega * (s * s * Rpx + 1.3)));
    hc0 = max(hc0, ss_side(IP, pc + o, n, sz, Pb, V, R, low0));
    hc1 = max(hc1, ss_side(IP, pc - o, n, sz, Pb, V, R, low1));
    if (st == steps - 1u) {
      let h0 = nAng + clamp(-acos(clamp(hc1, -1.0, 1.0)) - nAng, -PI * 0.5, PI * 0.5);
      let h1 = nAng + clamp(acos(clamp(hc0, -1.0, 1.0)) - nAng, -PI * 0.5, PI * 0.5);
      let sn = sin(nAng);
      vis += pnl * ((cosN + 2.0 * h0 * sn - cos(2.0 * h0 - nAng)) + (cosN + 2.0 * h1 * sn - cos(2.0 * h1 - nAng))) * 0.25;
    }
  }
  return vec4f(saturate(vis / f32(slices)), N);
}`;
const SSAO_APPLY_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = textureLoad(src, vec2i(floor(i.pos.xy)), 0);
  let n = vec2i(textureDimensions(depth));
  let sz = vec2f(n);
  let pc = clamp(vec2i(floor(i.pos.xy * sz / vec2f(textureDimensions(src)))), vec2i(0), n - vec2i(1));
  let d0 = ss_depth(pc);
  if (d0 <= 0.0) { return select(c, vec4f(1.0), U.output > 0.5); }
  let IP = F.view * F.invViewProj;
  let P = ss_view(IP, pc, sz, d0);
  let N = textureLoad(ao, pc, 0).yzw;
  // a depth-aware 4 × 4 mean: the taps on this pixel's plane (within 4 % of its depth) count
  let tol = 0.04 * abs(P.z) + 1e-6;
  var acc = 0.0; var wsum = 0.0;
  for (var k = 0; k < 16; k++) {
    let t = pc + vec2i(k % 4 - 2, k / 4 - 2);
    if (!ss_inside(t, n)) { continue; }
    let dt = ss_depth(t);
    if (dt <= 0.0) { continue; }
    let wgt = saturate(1.0 - abs(dot(ss_view(IP, t, sz, dt) - P, N)) / tol);
    acc += textureLoad(ao, t, 0).x * wgt; wsum += wgt;
  }
  let vis = select(textureLoad(ao, pc, 0).x, acc / wsum, wsum > 1e-6);
  let a = pow(max(vis, 1e-4), 2.0 * U.strength);
  return select(vec4f(c.rgb * a, c.a), vec4f(vec3f(a), 1.0), U.output > 0.5);
}`;

// =====================================================================================================================
// pixelScale: exact integer upscaling for pixel art. Every output pixel shows exactly one art pixel:
// out[x, y] = art[floor((x − offset.x) / k), floor((y − offset.y) / k)], so each art pixel becomes a k × k block and
// nothing drifts when the output is not an exact multiple (a 169-px drawing at k = 3 in a 506-px frame), where a
// nearest-filtered blit, mapping through uv, would slip a pixel every few blocks.
// pixelScale(graph, src, { scale, offset, crop, size, background, edge, from }) → handle
//   scale       k, or [kx, ky] for wide pixels ([2, 1])
//   offset      [x, y] px where the art's top-left corner lands
//   crop        [x, y, w, h] the art inside the source (default all of it): draw a small sprite into a corner of a
//               document layer, crop to it, scale it up
//   size        [w, h] of the output (default the frame)
//   background  outside the art ('#hex' or [r, g, b(, a)]; default transparent black)
//   edge        'background' | 'clamp' (the border pixels run on) | 'repeat' (the art tiles)
//   from        a texture or layer to scale instead of the chain's image
const PIXEL_EDGES = { background: 0, clamp: 1, repeat: 2 };
export function pixelScale(graph, src, { scale = 2, offset = [0, 0], crop = null, size = null, background = [0, 0, 0, 0], edge = 'background', from = null } = {}) {
  const art = texParam('pixelScale', 'from', from) ?? src;
  const k = Array.isArray(scale) ? [num(scale[0], 1), num(scale[1] ?? scale[0], 1)] : [num(scale, 1), num(scale, 1)];
  if (!(k[0] > 0 && k[1] > 0)) throw new Error(`pixelScale: scale must be above 0, got ${JSON.stringify(scale)}`);
  if (!(edge in PIXEL_EDGES)) throw new Error(`pixelScale: edge is ${Object.keys(PIXEL_EDGES).join(', ')}, got "${edge}"`);
  const c = crop ?? [0, 0, art.width, art.height];
  if (!Array.isArray(c) || c.length < 4 || !(c[2] > 0 && c[3] > 0)) throw new Error(`pixelScale: crop is [x, y, w, h] in source pixels, got ${JSON.stringify(crop)}`);
  const [w, h] = size ?? [graph.width, graph.height];
  const bg = typeof background === 'string' ? [...lin(background), 1] : Array.isArray(background) ? [num(background[0], 0), num(background[1], 0), num(background[2], 0), num(background[3], background.length >= 4 ? 0 : 1)] : [0, 0, 0, 0];
  const f = formatOf(art);
  const out = graph.texture('pixel-scale', { format: /^rgba(16|32)float$/.test(f) ? f : 'rgba16float', width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  fxPass(graph, { name: 'pixel-scale', out, inputs: { art }, params: { k, offset: [num(offset?.[0], 0), num(offset?.[1], 0)], crop: c.map((v) => Math.round(num(v, 0))), bg, edge: PIXEL_EDGES[edge] },
    fs: /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let q = floor((floor(i.pos.xy) - U.offset) / U.k);          // the art pixel: whole numbers, so no drift
  var a = q;
  if (U.edge > 1.5) { a = q - floor(q / U.crop.zw) * U.crop.zw; }
  else if (U.edge > 0.5) { a = clamp(q, vec2f(0.0), U.crop.zw - 1.0); }
  else if (any(q < vec2f(0.0)) || any(q >= U.crop.zw)) { return U.bg; }
  let t = clamp(vec2i(a + U.crop.xy), vec2i(0), vec2i(textureDimensions(art)) - vec2i(1));
  return textureLoad(art, t, 0);
}` });
  return out;
}
