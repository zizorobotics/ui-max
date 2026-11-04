// Finishing passes for looks the vibes ask for and nothing else covers:
//   relief       a heightfield under a raking lamp: lace, embossing, paper grain lit from the side (scan & relief)
//   gradientMap  luminance through a colour ramp: thermal and false-colour cameras, duotones and riso pairs, tints
// Both follow the finishing-kit contract: (graph, src, params) → handle, params JSON-able, colours '#hex' (sRGB) or
// linear arrays, every number drivable.

import { screenPass } from './post.js';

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
