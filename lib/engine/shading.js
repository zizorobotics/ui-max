// Lit materials and lights for meshes. One physically based model (GGX specular, Smith visibility,
// Schlick Fresnel, Lambert diffuse, energy conserving), a plain Lambert variant for flat looks, up to
// four punctual lights (point / directional / spot) plus a hemisphere sky and a constant ambient.
// Linear HDR in, linear HDR out: tone-map with post.display. No shadow maps (a light reaches every
// surface it faces; fake occlusion with instance colour or a custom fs when a reference needs it).
//
//   const lit = litPipeline(engine, { material: { albedo: '#d8c9a8', roughness: 0.4 }, lights: lights.studio() });
//   graph.pass('scene', { color: [{ handle: hdr, clear: {...} }], depth: { handle: graph.depthTexture('z') } },
//     (pass) => lit.draw(pass, mesh, instances, { lights: [lights.key([3, 4, 5]), lights.hemi()] }));
//
// Light units ("Lambert units"): a white matte surface facing a light of intensity 1 outputs 1.0.
// Point and spot lights fall off with 1/d², so intensity is the value at 1 unit: a key light 5 units
// away wants intensity ≈ 25 to read as 1.0 on the subject (lights.studio() is tuned for a subject of
// radius ~1–2 at the origin). `dir` is the direction the light travels; lights.sun(from) takes where
// the sun is. Colours: arrays are linear, '#hex' strings are sRGB and get linearised.

//
// Environment reflections (off unless `env` is given): litPipeline(engine, { env: { preset: 'chrome90s' } }) and
// sdfPass(graph, { env }) reflect a procedural studio (sky gradient, hard horizon, glow line, softboxes, strips,
// sun, checkered floor, stars) or an equirectangular image. Rougher surfaces see it blurrier (each feature's edges
// widen with roughness, energy kept); metals reflect it tinted by their albedo, dielectrics Fresnel-weighted.
// `stops: [[elevation°, colour], …]` (1–8) replaces zenith / sky / ground / nadir with a vertical ramp: the airbrushed
// bands of Amiga chrome (two stops at one elevation make a hard edge; the ramp is box-filtered by roughness).
// WGSL: env_sample(dir, roughness) -> vec3f, env_light(n, v, albedo, roughness, metallic, occlusion) -> vec3f.

import { packParams } from './params.js';
import { MESH_VS, InstanceBuffer } from './mesh.js';
import { VertexLayouts, ReversedZ, ReversedZReadOnly, Blend } from './shader.js';
import { makeBindGroup, Buffer, BufferUsage, Texture, TextureUsage } from './resources.js';
import { mat4, alignTo } from './math.js';

export const MAX_LIGHTS = 4;
export const KIND = { point: 0, directional: 1, spot: 2, hemi: 3, ambient: 4 };

// '#rgb' / '#rrggbb' (sRGB) or [r, g, b] (linear) → [r, g, b] linear
export function color(c, fallback = [1, 1, 1]) {
  if (c == null) return fallback;
  if (typeof c === 'number') return [c, c, c];
  if (typeof c === 'string') {
    const h = c.replace('#', ''), n = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
    return n.map((x) => { const s = parseInt(x, 16) / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  }
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// light records: { pos, kind, color, intensity, dir, cone }
export const lights = {
  point(pos, col = [1, 1, 1], intensity = 10) { return { pos: [...pos], kind: KIND.point, color: color(col), intensity, dir: [0, 0, -1], cone: 0 }; },
  key(pos, col, intensity) { return lights.point(pos, col, intensity); },
  fill(pos, col = [0.7, 0.8, 1], intensity = 3) { return lights.point(pos, col, intensity); },
  rim(pos, col = [0.8, 0.9, 1], intensity = 20) { return lights.point(pos, col, intensity); },
  // from: where the sun is (direction toward it); intensity is the irradiance (no falloff)
  sun(from = [1, 2, 1], col = [1, 0.97, 0.9], intensity = 1) { const d = norm(from); return { pos: [0, 0, 0], kind: KIND.directional, color: color(col), intensity, dir: [-d[0], -d[1], -d[2]], cone: 0 }; },
  // cone: half-angle in degrees (stored as its cosine); the edge softens over the outer third
  spot(pos, target = [0, 0, 0], col = [1, 1, 1], intensity = 20, cone = 30) {
    return { pos: [...pos], kind: KIND.spot, color: color(col), intensity, dir: norm([target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]]), cone: Math.cos(cone * Math.PI / 180) };
  },
  // sky from above, ground from below, blended by the normal's y: the cheapest "environment"
  hemi(sky = [0.18, 0.2, 0.25], ground = [0.04, 0.035, 0.03]) { return { kind: KIND.hemi, color: color(sky), ground: color(ground), pos: [0, 0, 0], intensity: 1, dir: [0, 1, 0], cone: 0 }; },
  ambient(col = [0.05, 0.05, 0.05]) { return { kind: KIND.ambient, color: color(col), pos: [0, 0, 0], intensity: 1, dir: [0, 0, 0], cone: 0 }; },
  // a three-point rig for a subject at the origin seen from +Z: warm key high front-left, cool fill
  // low front-right, bright rim behind, a dim sky. distance scales the rig, intensity the whole rig.
  studio({ distance = 6, intensity = 1, warm = [1, 0.92, 0.8], cool = [0.7, 0.8, 1] } = {}) {
    const d = distance / 6, k = intensity * d * d;
    return [
      lights.key([-4 * d, 5 * d, 4 * d], warm, 45 * k),
      lights.fill([5 * d, 1 * d, 3 * d], cool, 8 * k),
      lights.rim([1.5 * d, 3 * d, -5 * d], [0.9, 0.95, 1], 40 * k),
      lights.hemi([0.12, 0.14, 0.18].map((x) => x * intensity), [0.03, 0.025, 0.02].map((x) => x * intensity)),
    ];
  },
};

// --- uniform layouts (packParams: no arrays, so lights are l0pos, l0kind, ... l3cone) ---------------
function lightsSpec() {
  const s = { count: 0, ambient: [0, 0, 0], sky: [0, 0, 0], ground: [0, 0, 0] };
  for (let i = 0; i < MAX_LIGHTS; i++) Object.assign(s, { [`l${i}pos`]: [0, 0, 0], [`l${i}kind`]: 0, [`l${i}col`]: [0, 0, 0], [`l${i}int`]: 0, [`l${i}dir`]: [0, 0, -1], [`l${i}cone`]: 0 });
  return s;
}
export const MATERIAL_DEFAULTS = { albedo: [0.8, 0.8, 0.8], roughness: 0.5, emissive: [0, 0, 0], metallic: 0 };
export const MATERIAL_PACK = packParams(MATERIAL_DEFAULTS);
export const LIGHTS_PACK = packParams(lightsSpec());

// a material option object → packed values
export function materialParams(m = {}) {
  return { albedo: color(m.albedo, MATERIAL_DEFAULTS.albedo), roughness: m.roughness ?? MATERIAL_DEFAULTS.roughness, emissive: color(m.emissive, MATERIAL_DEFAULTS.emissive), metallic: m.metallic ?? MATERIAL_DEFAULTS.metallic };
}
// a list of light records (hemi / ambient records fold into the sky, ground, ambient fields) → packed values
export function lightsParams(list = [], { ambient = null, sky = null, ground = null } = {}) {
  const v = lightsSpec();
  let n = 0;
  for (const l of Array.isArray(list) ? list : [list]) {
    if (!l) continue;
    if (l.kind === KIND.hemi) { v.sky = color(l.color); v.ground = color(l.ground, [0, 0, 0]); continue; }
    if (l.kind === KIND.ambient) { v.ambient = color(l.color); continue; }
    if (n >= MAX_LIGHTS) throw new Error(`lights: at most ${MAX_LIGHTS} point/sun/spot lights (plus hemi and ambient)`);
    v[`l${n}pos`] = [l.pos?.[0] ?? 0, l.pos?.[1] ?? 0, l.pos?.[2] ?? 0]; v[`l${n}kind`] = l.kind ?? 0; v[`l${n}col`] = color(l.color);
    v[`l${n}int`] = l.intensity ?? 1; v[`l${n}dir`] = [l.dir?.[0] ?? 0, l.dir?.[1] ?? 0, l.dir?.[2] ?? -1]; v[`l${n}cone`] = l.cone ?? 0;
    n++;
  }
  if (ambient) v.ambient = color(ambient); if (sky) v.sky = color(sky); if (ground) v.ground = color(ground);
  v.count = n;
  return v;
}

// --- WGSL ----------------------------------------------------------------------------------------
// needs <math> (PI) and <color>; the pipeline below includes both. L: Lights and M: Material are what
// litPipeline binds; the functions take them by value so a screenPass (deferred / SDF shading) can
// declare its own.
const lightAt = Array.from({ length: MAX_LIGHTS }, (_, i) => `    ${i === MAX_LIGHTS - 1 ? 'default' : `case ${i}u`}: { l.pos = L.l${i}pos; l.kind = L.l${i}kind; l.color = L.l${i}col; l.intensity = L.l${i}int; l.dir = L.l${i}dir; l.cone = L.l${i}cone; }`).join('\n');
export const LIT_WGSL = /* wgsl */ `
${MATERIAL_PACK.struct('Material')}
${LIGHTS_PACK.struct('Lights')}
struct Light { pos: vec3f, kind: f32, color: vec3f, intensity: f32, dir: vec3f, cone: f32 };   // kind 0 point, 1 directional, 2 spot
struct Incident { l: vec3f, radiance: vec3f };                                                   // l: unit vector toward the light
fn safe_nrm(v: vec3f) -> vec3f { let l2 = dot(v, v); return select(vec3f(0.0, 0.0, 1.0), v * inverseSqrt(l2), l2 > 1e-24); }
fn light_at(L: Lights, k: u32) -> Light {
  var l: Light;
  switch (k) {
${lightAt}
  }
  return l;
}
// what a light delivers at point p: direction to it and the radiance (inverse square for point / spot)
fn incident(li: Light, p: vec3f) -> Incident {
  var o: Incident;
  if (li.kind < 0.5 || li.kind > 1.5) {
    let d = li.pos - p; let d2 = max(dot(d, d), 1e-4);
    o.l = d * inverseSqrt(d2);
    var cone = 1.0;
    if (li.kind > 1.5) { let c = dot(-o.l, safe_nrm(li.dir)); cone = smoothstep(li.cone, li.cone + (1.0 - li.cone) * 0.35 + 1e-4, c); }
    o.radiance = li.color * (li.intensity * cone / d2);
  } else {
    o.l = -safe_nrm(li.dir); o.radiance = li.color * li.intensity;
  }
  return o;
}
fn hemisphere(n: vec3f, L: Lights) -> vec3f { return L.ambient + mix(L.ground, L.sky, n.y * 0.5 + 0.5); }
fn d_ggx(ndh: f32, a2: f32) -> f32 { let d = ndh * ndh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d + 1e-7); }
// height-correlated Smith visibility (Heitz 2014); the 1 / (4 n·l n·v) is folded in
fn v_smith_ggx(ndv: f32, ndl: f32, a2: f32) -> f32 { let gv = ndl * sqrt(ndv * ndv * (1.0 - a2) + a2); let gl = ndv * sqrt(ndl * ndl * (1.0 - a2) + a2); return 0.5 / max(gv + gl, 1e-5); }
fn f_schlick(u: f32, f0: vec3f) -> vec3f { let f = pow(1.0 - u, 5.0); return f0 + (1.0 - f0) * f; }
// the glancing-angle glow: 1 at the silhouette, 0 facing the camera
fn fresnel_rim(n: vec3f, v: vec3f, power: f32) -> f32 { return pow(1.0 - saturate(dot(n, v)), power); }
// n: unit normal, v: unit vector to the camera, p: world position
fn shade_pbr(n: vec3f, v: vec3f, p: vec3f, mat: Material, L: Lights) -> vec3f {
  let rough = clamp(mat.roughness, 0.045, 1.0);
  let a2 = rough * rough * rough * rough;                       // α = roughness², the GGX term wants α²
  let metal = saturate(mat.metallic);
  let f0 = mix(vec3f(0.04), mat.albedo, metal);
  let diff = mat.albedo * (1.0 - metal);
  let ndv = max(dot(n, v), 1e-4);
  var c = mat.emissive + hemisphere(n, L) * mix(diff, f0, metal);   // metals reflect the sky tinted by f0
  for (var k = 0u; k < ${MAX_LIGHTS}u; k++) {
    if (f32(k) >= L.count) { break; }
    let inc = incident(light_at(L, k), p);
    let ndl = dot(n, inc.l);
    if (ndl <= 0.0) { continue; }
    let h = safe_nrm(inc.l + v);
    let F = f_schlick(saturate(dot(v, h)), f0);
    let spec = d_ggx(saturate(dot(n, h)), a2) * v_smith_ggx(ndv, ndl, a2) * F;
    let kd = (1.0 - F) * (1.0 - metal);
    c += (kd * mat.albedo + PI * spec) * inc.radiance * ndl;    // Lambert units: diffuse is albedo, not albedo / π
  }
  return c;
}
// diffuse only (v unused, kept so the two are interchangeable)
fn shade_lambert(n: vec3f, v: vec3f, p: vec3f, mat: Material, L: Lights) -> vec3f {
  var c = mat.emissive + hemisphere(n, L) * mat.albedo;
  for (var k = 0u; k < ${MAX_LIGHTS}u; k++) {
    if (f32(k) >= L.count) { break; }
    let inc = incident(light_at(L, k), p);
    c += mat.albedo * inc.radiance * max(dot(n, inc.l), 0.0);
  }
  return c;
}
`;

// --- the environment --------------------------------------------------------------------------------
const DEG = Math.PI / 180;
// one parameter set describes every preset: the WGSL below is the same for all of them
export const ENV_DEFAULTS = {
  rot: 0, intensity: 1, horizon: 0, sharp: 0.5,
  zenith: [0.03, 0.035, 0.045], sky: [0.2, 0.21, 0.24], ground: [0.05, 0.048, 0.045], nadir: [0.015, 0.015, 0.015],
  glow: [0, 0, 0], glowWidth: 0.02,
  sun: [0, 0, 0], sunSize: 0.03, sunDir: [0.4, 0.5, 0.8],
  checker: 0, checkerColor: [0, 0, 0],
  box: [0, 0, 0], boxSize: [0.45, 0.25], boxDir: [-0.35, 0.75, 0.55],
  box2: [0, 0, 0], box2Dir: [0.85, 0.25, 0.45],
  strip: [0, 0, 0], stripWidth: 0.05,
  stars: 0, image: 0, imageMips: 0,
  // stops: a vertical ramp (rgb, elevation in degrees) in place of zenith / sky / ground / nadir; stopN 0 = off.
  // Unused slots repeat the last stop, so the shader always walks all eight (no runtime indexing).
  stopN: 0, st0: [0, 0, 0, 0], st1: [0, 0, 0, 0], st2: [0, 0, 0, 0], st3: [0, 0, 0, 0], st4: [0, 0, 0, 0], st5: [0, 0, 0, 0], st6: [0, 0, 0, 0], st7: [0, 0, 0, 0],
};
const ENV_COLORS = ['zenith', 'sky', 'ground', 'nadir', 'glow', 'sun', 'checkerColor', 'box', 'box2', 'strip'];
export const ENV_MAX_STOPS = 8;
// env.stops → { stopN, st0 … st7 }: [[elevation (degrees above the horizon, −90 … 90), colour ('#hex' sRGB, linear
// [r, g, b] or a grey number)], …] in any order (sorted here, ties keep their order: two stops at one elevation are a
// hard edge). Throws with the reason on anything else.
export function envStops(stops) {
  if (!Array.isArray(stops) || stops.length < 1 || stops.length > ENV_MAX_STOPS) throw new Error(`env: stops takes 1 to ${ENV_MAX_STOPS} [elevation, colour] pairs, got ${JSON.stringify(stops)?.slice(0, 80)}`);
  const list = stops.map((s, i) => {
    const [el, c] = Array.isArray(s) ? s : [s?.elevation ?? s?.at, s?.color];
    if (!Number.isFinite(+el)) throw new Error(`env: stop ${i} needs an elevation in degrees (−90 … 90), got ${JSON.stringify(s)}`);
    const rgb = color(c, null);
    if (!rgb || !rgb.every(Number.isFinite)) throw new Error(`env: stop ${i} needs a colour ('#hex' or linear [r, g, b]), got ${JSON.stringify(c)}`);
    return { el: Math.max(-90, Math.min(90, +el)), rgb, i };
  }).sort((a, b) => a.el - b.el || a.i - b.i);
  const v = { stopN: list.length };
  for (let k = 0; k < ENV_MAX_STOPS; k++) { const s = list[Math.min(k, list.length - 1)]; v[`st${k}`] = [...s.rgb, s.el]; }
  return v;
}
// linear HDR values; softboxes, strips and suns are brighter than 1 on purpose
export const ENV_PRESETS = {
  // a dark photo studio: overhead softbox, a fill box to the right, two tall strip lights, soft horizon
  studio: { zenith: [0.02, 0.02, 0.024], sky: [0.07, 0.07, 0.08], ground: [0.03, 0.03, 0.03], nadir: [0.008, 0.008, 0.008], horizon: -0.05, sharp: 0.15,
    box: [7, 7, 7], boxSize: [0.5, 0.28], boxDir: [-0.3, 0.8, 0.5], box2: [2.2, 2.2, 2.4], box2Dir: [0.9, 0.2, 0.35], strip: [3.5, 3.5, 3.5], stripWidth: 0.045 },
  // orange horizon under a violet sky, a low sun behind the viewer
  sunset: { zenith: [0.06, 0.04, 0.2], sky: [1.3, 0.48, 0.16], ground: [0.1, 0.05, 0.045], nadir: [0.015, 0.01, 0.015], horizon: 0, sharp: 0.9,
    glow: [1.1, 0.4, 0.1], glowWidth: 0.04, sun: [40, 18, 6], sunSize: 0.035, sunDir: [0.35, 0.07, 1] },
  // the 90s raytracer look: deep blue sky to a pale horizon, a hard white horizon line, a dark brown checkered floor
  chrome90s: { zenith: [0.015, 0.04, 0.3], sky: [0.5, 0.7, 1.15], ground: [0.32, 0.15, 0.05], nadir: [0.025, 0.012, 0.006], horizon: 0, sharp: 1,
    glow: [1.6, 1.5, 1.3], glowWidth: 0.006, checker: 1.5, checkerColor: [0.03, 0.02, 0.015], box: [4, 4, 4], boxSize: [0.14, 0.09], boxDir: [-0.45, 0.75, 0.5] },
  // a night sky: faint blue horizon, a moon, stars
  night: { zenith: [0.002, 0.003, 0.012], sky: [0.012, 0.018, 0.045], ground: [0.004, 0.004, 0.006], nadir: [0, 0, 0], horizon: 0, sharp: 0.6,
    glow: [0.03, 0.05, 0.12], glowWidth: 0.05, sun: [5, 5.2, 6], sunSize: 0.022, sunDir: [-0.4, 0.45, 0.8], stars: 0.6 },
  // even white light all round (paper, porcelain), and nothing (reflections of the scene only)
  white: { zenith: [1, 1, 1], sky: [0.9, 0.9, 0.9], ground: [0.6, 0.6, 0.6], nadir: [0.5, 0.5, 0.5], sharp: 0 },
  black: { zenith: [0, 0, 0], sky: [0, 0, 0], ground: [0, 0, 0], nadir: [0, 0, 0] },
};
export const ENV_PACK = packParams(ENV_DEFAULTS);

// an env option object → the packed values: { preset, intensity, rotate (degrees about Y), any ENV_DEFAULTS key
// to override ('#hex' colours or linear arrays), image (envImage(...) or a Texture: an equirectangular map) }
export function envParams(env = {}) {
  const name = env.preset ?? 'studio', preset = ENV_PRESETS[name];
  if (!preset) throw new Error(`env: unknown preset "${name}" (known: ${Object.keys(ENV_PRESETS).join(', ')})`);
  const v = { ...ENV_DEFAULTS, ...preset };
  for (const [k, x] of Object.entries(env)) if (k in ENV_DEFAULTS && k !== 'image' && k !== 'imageMips' && x != null) v[k] = x;
  for (const k of ENV_COLORS) v[k] = color(v[k], [0, 0, 0]);
  if (env.stops != null) Object.assign(v, envStops(env.stops));
  if (env.rotate != null) v.rot = env.rotate * DEG;
  const img = env.image?.texture ?? env.image ?? null;
  v.image = img ? 1 : 0; v.imageMips = img ? Math.max(0, (img.desc?.mipLevelCount ?? img.mips ?? 1) - 1) : 0;
  return v;
}
// the equirectangular texture an env option carries (envImage(...) result or a Texture), or null
export function envImageOf(env) { return env?.image?.texture ?? env?.image ?? null; }

// the WGSL for a host that declares `var<uniform> ENV: EnvParams` (and `env_img` + `linear` when image: true).
// Needs <math>, <hash> (stars) and basis() from <math>.
export function envWGSL({ image = false } = {}) {
  return /* wgsl */ `
${ENV_PACK.struct('EnvParams')}
fn env_turn(d: vec3f) -> vec3f { let c = cos(ENV.rot); let s = sin(ENV.rot); return vec3f(c * d.x - s * d.z, d.y, s * d.x + c * d.z); }
// a rectangular light around a direction: half sizes in radians, edges widened by blur (radians), energy kept
fn env_rect(d: vec3f, axis_in: vec3f, half: vec2f, blur: f32) -> f32 {
  let axis = normalize(axis_in);
  let c = dot(d, axis);
  let B = basis(axis);
  let q = abs(vec2f(dot(d, B[0]), dot(d, B[1])) / max(c, 1e-3));
  let h = tan(min(half, vec2f(1.3)));
  let w = vec2f(blur + 1e-3);
  let m = (vec2f(1.0) - smoothstep(h - w, h + w, q));
  return select(0.0, m.x * m.y * (h.x * h.y) / ((h.x + blur) * (h.y + blur)), c > 0.0);
}
// a box-filtered checkerboard (Inigo Quilez): 0 / 1 tiles, w = filter width in tiles
fn env_checker(p: vec2f, w: f32) -> f32 {
  let ww = vec2f(max(w, 1e-4));
  let i = 2.0 * (abs(fract((p - 0.5 * ww) * 0.5) - 0.5) - abs(fract((p + 0.5 * ww) * 0.5) - 0.5)) / ww;
  return 0.5 - 0.5 * i.x * i.y;
}
fn env_stars(d: vec3f) -> f32 {
  let p = d * 80.0; let c = floor(p); let h = hash33(c + 17.0);
  let q = p - c - (0.2 + 0.6 * h);
  return step(1.0 - ENV.stars * 0.12, h.x) * exp(-dot(q, q) * 60.0) * (0.4 + 2.0 * h.y * h.y);
}
// the integral over [a, b] of one ramp segment (c0 at elevation e0 → c1 at e1), clipped to the segment
fn env_seg(a: f32, b: f32, s0: vec4f, s1: vec4f) -> vec3f {
  let x0 = max(a, s0.w); let x1 = min(b, s1.w);
  if (x1 <= x0) { return vec3f(0.0); }
  let m = 0.5 * (x0 + x1);
  return (x1 - x0) * mix(s0.rgb, s1.rgb, clamp((m - s0.w) / max(s1.w - s0.w, 1e-6), 0.0, 1.0));
}
// the stops ramp at elevation el (degrees), averaged over el ± w (an exact box filter: hard edges blur with roughness)
fn env_ramp(el: f32, w_in: f32) -> vec3f {
  let w = max(w_in, 1e-3); let a = el - w; let b = el + w;
  var s = ENV.st0.rgb * max(min(b, ENV.st0.w) - a, 0.0) + ENV.st7.rgb * max(b - max(a, ENV.st7.w), 0.0);
  s += env_seg(a, b, ENV.st0, ENV.st1); s += env_seg(a, b, ENV.st1, ENV.st2); s += env_seg(a, b, ENV.st2, ENV.st3);
  s += env_seg(a, b, ENV.st3, ENV.st4); s += env_seg(a, b, ENV.st4, ENV.st5); s += env_seg(a, b, ENV.st5, ENV.st6);
  s += env_seg(a, b, ENV.st6, ENV.st7);
  return s / (b - a);
}
// what a mirror sees along dir; roughness 0..1 blurs every feature (the reflected lobe widens)
fn env_sample(dir_in: vec3f, rough_in: f32) -> vec3f {
  let d = env_turn(normalize(dir_in));
  let r = clamp(rough_in, 0.0, 1.0);
  let blur = r * r * 1.5;
  ${image ? `if (ENV.image > 0.5) {
    let uv = vec2f(atan2(d.x, -d.z) / TAU + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
    return textureSampleLevel(env_img, linear, uv, r * ENV.imageMips).rgb * ENV.intensity;
  }` : ''}
  let y = d.y - ENV.horizon;
  let hw = mix(0.06, 0.0015, ENV.sharp) + blur * 0.6;
  var sky = mix(ENV.sky, ENV.zenith, pow(saturate(y / max(1.0 - ENV.horizon, 1e-3)), 0.55));
  var ground = mix(ENV.ground, ENV.nadir, pow(saturate(-y / max(1.0 + ENV.horizon, 1e-3)), 0.45));
  if (ENV.stopN > 0.5) {                                                 // stops: one ramp over elevation, both sides of the horizon
    let el = degrees(asin(clamp(d.y, -1.0, 1.0))) - degrees(asin(clamp(ENV.horizon, -0.999, 0.999)));
    sky = env_ramp(el, max(0.1, degrees(blur * 0.6)));
    ground = sky;
  }
  if (ENV.checker > 0.0) {
    let t = 1.0 / max(-d.y, 0.02);                                       // a floor one unit below the eye
    var k = env_checker(d.xz * t * ENV.checker, (t * t * 0.004 + blur * t) * ENV.checker);
    k = mix(0.5, k, smoothstep(0.0, 0.06, -d.y));                        // too thin to resolve at the horizon: the average
    ground = mix(ground, ENV.checkerColor, k);
  }
  var c = mix(ground, sky, smoothstep(-hw, hw, y));
  c += ENV.glow * exp(-abs(y) / max(ENV.glowWidth + blur, 1e-4)) * (ENV.glowWidth / max(ENV.glowWidth + blur, 1e-4));
  let rad = max(ENV.sunSize, 1e-4) + blur;
  let ang = acos(clamp(dot(d, normalize(ENV.sunDir)), -1.0, 1.0));
  c += ENV.sun * (1.0 - smoothstep(rad * 0.85, rad, ang)) * (ENV.sunSize * ENV.sunSize) / (rad * rad);
  c += ENV.box * env_rect(d, ENV.boxDir, ENV.boxSize, blur);
  c += ENV.box2 * env_rect(d, ENV.box2Dir, ENV.boxSize * 0.8, blur);
  c += ENV.strip * (env_rect(d, vec3f(1.0, 0.08, 0.3), vec2f(ENV.stripWidth, 0.95), blur) + env_rect(d, vec3f(-1.0, 0.08, 0.3), vec2f(ENV.stripWidth, 0.95), blur));
  c += vec3f(select(0.0, env_stars(d) * (1.0 - r), ENV.stars > 0.0));
  return max(c, vec3f(0.0)) * ENV.intensity;
}
// the split-sum specular weight without a lookup texture (Karis 2014, "Physically Based Shading on Mobile")
fn env_brdf_approx(f0: vec3f, rough: f32, ndv: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
// image-based light at a surface: the environment's diffuse (its roughest view along n) and its specular
// (the mirror direction at the surface roughness, Fresnel by the split sum); occ scales both
fn env_light(n: vec3f, v: vec3f, albedo: vec3f, rough: f32, metal: f32, occ: f32) -> vec3f {
  let ndv = max(dot(n, v), 1e-4);
  let f0 = mix(vec3f(0.04), albedo, saturate(metal));
  let spec = env_sample(reflect(-v, n), rough) * env_brdf_approx(f0, clamp(rough, 0.0, 1.0), ndv);
  let diff = env_sample(n, 1.0) * albedo * (1.0 - saturate(metal));
  return (diff + spec) * occ;
}
`;
}

// litPipeline with env: the hemisphere sky is replaced by the environment (L.ambient still adds)
const LIT_ENV_WGSL = /* wgsl */ `
fn shade_pbr_env(n: vec3f, v: vec3f, p: vec3f, mat: Material, L: Lights) -> vec3f {
  let rough = clamp(mat.roughness, 0.045, 1.0);
  let a2 = rough * rough * rough * rough;
  let metal = saturate(mat.metallic);
  let f0 = mix(vec3f(0.04), mat.albedo, metal);
  let ndv = max(dot(n, v), 1e-4);
  var c = mat.emissive + L.ambient * mat.albedo * (1.0 - metal) + env_light(n, v, mat.albedo, rough, metal, 1.0);
  for (var k = 0u; k < ${MAX_LIGHTS}u; k++) {
    if (f32(k) >= L.count) { break; }
    let inc = incident(light_at(L, k), p);
    let ndl = dot(n, inc.l);
    if (ndl <= 0.0) { continue; }
    let h = safe_nrm(inc.l + v);
    let F = f_schlick(saturate(dot(v, h)), f0);
    let spec = d_ggx(saturate(dot(n, h)), a2) * v_smith_ggx(ndv, ndl, a2) * F;
    c += ((1.0 - F) * (1.0 - metal) * mat.albedo + PI * spec) * inc.radiance * ndl;
  }
  return c;
}
`;

// --- passes outside the frame graph -----------------------------------------------------------------
// fullscreenNow(engine, passes): full-screen fragment passes recorded and submitted at once, for setup-time work
// (baking a distance field, a mip chain). passes: [{ label, fs, inputs: { name: Texture | { texture, mip } }, out: Texture,
// mip, params }]: `fs` is `@fragment fn fs(i: VSOut) -> @location(0) vec4f`, inputs are texture_2d<f32> by name,
// `linear` is a sampler, U the params. Never call it between beginFrame and endFrame: it has its own encoder and buffers.
export function fullscreenNow(engine, passes, { label = 'now', extra = '' } = {}) {
  const e = engine, dev = e.device;
  const ubuf = new Buffer(e, { label: `${label}/params`, size: Math.max(1, passes.length) * 256, usage: BufferUsage.UNIFORM | BufferUsage.COPY_DST });
  const f32 = new Float32Array(Math.max(1, passes.length) * 64), u32 = new Uint32Array(f32.buffer);
  const packs = passes.map((p, k) => {
    const P = packParams(p.params ?? {});
    if (P.size > 256) throw new Error(`fullscreenNow: params of "${p.label}" exceed 256 bytes`);
    P.write(f32.subarray(k * 64, k * 64 + 64), p.params ?? {}, u32.subarray(k * 64, k * 64 + 64));
    return P;
  });
  ubuf.write(f32);
  const enc = dev.createCommandEncoder({ label });
  passes.forEach((p, k) => {
    const names = Object.keys(p.inputs ?? {}), P = packs[k];
    const layout = e.layouts.get(names.map(() => ({ texture: 'float', visibility: 'fragment' }))
      .concat([{ sampler: 'filtering', visibility: 'fragment' }, { buffer: 'uniform', dynamic: true, visibility: 'fragment', minSize: P.size }]), `${label}/layout`);
    const src = `#include <fullscreen>\n#include <math>\n#include <hash>\n#include <color>\n` +
      names.map((n, i) => `@group(0) @binding(${i}) var ${n}: texture_2d<f32>;`).join('\n') +
      `\n@group(0) @binding(${names.length}) var linear: sampler;\n${P.struct('Params')}\n@group(0) @binding(${names.length + 1}) var<uniform> U: Params;\n${extra}\n${p.fs}`;
    const format = p.out.format ?? p.out.desc?.format;
    const pipe = e.shaders.renderPipeline({ label: p.label ?? label, layouts: [layout], vertex: { src, entry: 'vs_fullscreen' }, fragment: { entry: 'fs', targets: [{ format }] } });
    const bg = makeBindGroup(e, layout, [...names.map((n) => p.inputs[n]), e.samplers.linear, { buffer: ubuf, offset: 0, size: P.size }], `${label}/bg`);
    const rp = enc.beginRenderPass({ label: p.label ?? label, colorAttachments: [{ view: p.mip != null ? p.out.mip(p.mip) : p.out.view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
    rp.setPipeline(pipe); rp.setBindGroup(0, bg, [k * 256]); rp.draw(3); rp.end();
    e.stats.draws++;
  });
  dev.queue.submit([enc.finish()]);
  dev.queue.onSubmittedWorkDone().then(() => ubuf.destroy(), () => {});
}

// envImage(engine, source, { srgb }) → { texture, mips }: an equirectangular panorama (ImageBitmap, canvas, image)
// with a mip chain, for env: { image }. LDR sources are sRGB: they are linearised when the mips are made.
export function envImage(engine, source, { srgb = true, label = 'env-image' } = {}) {
  const w = source.width, h = source.height, mips = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const raw = new Texture(engine, { label: `${label}/raw`, width: w, height: h, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT });
  raw.upload(source);
  const texture = new Texture(engine, { label, width: w, height: h, format: 'rgba16float', mipLevelCount: mips, usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_SRC });
  const passes = [{ label: `${label}: linear`, inputs: { src: raw }, out: texture, mip: 0, params: { srgb: srgb ? 1 : 0 },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let c = textureLoad(src, vec2i(i.pos.xy), 0).rgb; return vec4f(select(c, srgb_to_linear(c), U.srgb > 0.5), 1.0); }` }];
  for (let k = 1; k < mips; k++) passes.push({ label: `${label}: mip ${k}`, inputs: { src: { texture, mip: k - 1 } }, out: texture, mip: k, params: { k },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { c += textureSampleLevel(src, linear, i.uv + vec2f(-px.x, f32(y) * px.y), 0.0).rgb + textureSampleLevel(src, linear, i.uv + vec2f(px.x, f32(y) * px.y), 0.0).rgb; }
  return vec4f(c / 6.0, 1.0);
}` });
  fullscreenNow(engine, passes, { label });
  engine.device.queue.onSubmittedWorkDone().then(() => raw.destroy(), () => {});
  return { texture, mips };
}

// --- the pipeline ---------------------------------------------------------------------------------
// litPipeline(engine, { label, material, lights, ambient, sky, ground, targets, blend, depth, cull,
//   textures: { name: Texture | handle }, extra: more WGSL, vs: custom vertex, fs: custom fragment,
//   env: { preset, intensity, rotate, …overrides, image } — environment reflections, off when absent })
//   .draw(pass, mesh, instances = 1 | InstanceBuffer, { material, lights, ambient, sky, ground })
//   .set({ material, lights })      change the defaults between frames
// Custom fs sees: VOut (clip, world, nrm, uv, color, local), F, M (Material), L (Lights), lit(i, front)
// = the default shading, shade_pbr / shade_lambert / fresnel_rim, <math> <hash> <noise> <color>, any
// `textures` by name with samplers `linear` and `nearest`. Instance colour multiplies the albedo; its
// alpha is the output alpha. Depth is reversed-Z (pass `depth: { handle: graph.depthTexture('z') }`).
export function litPipeline(engine, opts = {}) { return new LitPipeline(engine, opts); }

export class LitPipeline {
  constructor(engine, { label = 'lit', material = {}, lights: lightList = null, ambient = null, sky = null, ground = null, targets = ['rgba16float'], blend = 'opaque', depth = true, cull = 'back', textures = {}, extra = '', vs = null, fs = null, env = null } = {}) {
    this.engine = engine; this.label = label; this.blend = blend; this.cull = cull; this.targets = targets;
    this.depthState = depth === true ? ReversedZ : depth === 'readonly' ? ReversedZReadOnly : depth ? depth : undefined;
    this.material = materialParams(material);
    this.lightList = lightList ?? lights.studio(); this.lightExtra = { ambient, sky, ground };
    this.lightValues = lightsParams(this.lightList, this.lightExtra);
    // env (optional): one more uniform at binding 2, the equirectangular image (if any) as the texture `env_img`
    this.env = env ? { ...env } : null; this.envValues = env ? envParams(env) : null;
    const envImg = env ? envImageOf(env) : null, base = env ? 3 : 2;
    this.texNames = Object.keys(textures).concat(envImg ? ['env_img'] : []); this.textures = Object.values(textures).concat(envImg ? [envImg] : []);
    const spec = [{ buffer: 'uniform', dynamic: true, minSize: MATERIAL_PACK.size }, { buffer: 'uniform', dynamic: true, minSize: LIGHTS_PACK.size }]
      .concat(env ? [{ buffer: 'uniform', dynamic: true, minSize: ENV_PACK.size }] : [])
      .concat(this.texNames.map(() => ({ texture: 'float', visibility: 'fragment' })))
      .concat(this.texNames.length ? [{ sampler: 'filtering', visibility: 'fragment' }, { sampler: 'non-filtering', visibility: 'fragment' }] : []);
    this.layout = engine.layouts.get(spec, `${label}/layout`);
    const texDecl = this.texNames.map((n, i) => `@group(1) @binding(${base + i}) var ${n}: texture_2d<f32>;`).join('\n') +
      (this.texNames.length ? `\n@group(1) @binding(${base + this.texNames.length}) var linear: sampler;\n@group(1) @binding(${base + 1 + this.texNames.length}) var nearest: sampler;` : '');
    const envSrc = env ? `\n${envWGSL({ image: !!envImg })}\n${LIT_ENV_WGSL}\n@group(1) @binding(2) var<uniform> ENV: EnvParams;` : '';
    this.src = `#include <math>\n#include <hash>\n#include <noise>\n#include <color>\n${MESH_VS}\n${LIT_WGSL}${envSrc}
@group(1) @binding(0) var<uniform> M: Material;
@group(1) @binding(1) var<uniform> L: Lights;
${texDecl}
${extra}
// the default: instance colour × albedo, two-sided (back faces flip the normal), PBR
fn lit(i: VOut, front: bool) -> vec3f {
  let n = safe_nrm(i.nrm) * select(-1.0, 1.0, front);
  let v = safe_nrm(F.camPos - i.world);
  var m = M; m.albedo = m.albedo * i.color.rgb;
  return ${env ? 'shade_pbr_env' : 'shade_pbr'}(n, v, i.world, m, L);
}
${vs ?? '@vertex fn vs(v: VIn) -> VOut { return mesh_vertex(v); }'}
${fs ?? `@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let c = lit(i, front);
  let bad = c != c; if (bad.x || bad.y || bad.z) { discard; }   // a NaN must never reach a feedback buffer
  return vec4f(c, i.color.a);
}`}`;
    this.module = null; this.pipes = new Map(); this._bg = null; this._bgGen = -1; this.identity = null;
    engine.onRestore?.(() => { this.module = null; this.pipes.clear(); this._bg = null; });
  }

  set({ material, lights: list, ambient, sky, ground, env } = {}) {
    if (env) {
      if (!this.env) throw new Error(`${this.label}: env was off when the pipeline was made; create it with env: { … }`);
      this.env = { ...this.env, ...env }; this.envValues = envParams(this.env);
    }
    if (material) this.material = materialParams({ ...this.material, ...material });
    if (list) this.lightList = list;
    if (ambient !== undefined) this.lightExtra.ambient = ambient; if (sky !== undefined) this.lightExtra.sky = sky; if (ground !== undefined) this.lightExtra.ground = ground;
    this.lightValues = lightsParams(this.lightList, this.lightExtra);
    return this;
  }

  pipeline(topology = 'triangle-list') {
    const e = this.engine;
    const key = `${topology}|${JSON.stringify(this.targets)}`;
    let p = this.pipes.get(key);
    if (p) return p;
    this.module ??= e.shaders.module(this.src, this.label);
    p = e.shaders.renderPipeline({ label: this.label, layouts: [e.frameLayout, this.layout],
      vertex: { module: this.module, entry: 'vs', buffers: [VertexLayouts.mesh, VertexLayouts.instance] },
      fragment: { module: this.module, entry: 'fs', targets: this.targets.map((t) => (typeof t === 'string' ? { format: t, blend: Blend[this.blend] } : t)) },
      depthStencil: this.depthState, primitive: { topology, cullMode: this.cull } });
    this.pipes.set(key, p);
    return p;
  }

  bindGroup() {
    const e = this.engine;
    const perFrame = this.textures.some((t) => t?.graph || t?.handle);   // frame-graph handles point at a different texture every frame
    if (this._bg && this._bgGen === e.uniforms.generation && !perFrame) return this._bg;
    const res = [{ buffer: e.uniforms.buf, offset: 0, size: MATERIAL_PACK.size }, { buffer: e.uniforms.buf, offset: 0, size: LIGHTS_PACK.size },
      ...(this.env ? [{ buffer: e.uniforms.buf, offset: 0, size: ENV_PACK.size }] : []), ...this.textures];
    if (this.textures.length) res.push(e.samplers.linear, e.samplers.nearest);
    this._bg = makeBindGroup(e, this.layout, res, `${this.label}/bg`); this._bgGen = e.uniforms.generation;
    return this._bg;
  }

  // inside a pass callback. instances: 1 (identity), or an InstanceBuffer (one matrix + colour each)
  draw(pass, mesh, instances = 1, over = {}) {
    const e = this.engine;
    const mat = over.material ? materialParams({ ...this.material, ...over.material }) : this.material;
    const lv = (over.lights || over.ambient || over.sky || over.ground)
      ? lightsParams(over.lights ?? this.lightList, { ambient: over.ambient ?? this.lightExtra.ambient, sky: over.sky ?? this.lightExtra.sky, ground: over.ground ?? this.lightExtra.ground })
      : this.lightValues;
    // draw() runs while the frame is being recorded, after the ring's one flush for this frame, so these
    // two slices go to the GPU directly. Growing the ring mid-frame would destroy a buffer the frame
    // already references, so refuse instead (8k draws per frame means instancing was the answer).
    const need = alignTo(MATERIAL_PACK.size, 256) + alignTo(LIGHTS_PACK.size, 256) + (this.env ? alignTo(ENV_PACK.size, 256) : 0);
    if (e.uniforms.head + need > e.uniforms.size) throw new Error(`${this.label}: uniform ring full for this frame; draw fewer meshes (use instancing)`);
    const um = e.uniform(MATERIAL_PACK.size); MATERIAL_PACK.write(um.f32, mat, um.u32);
    const ul = e.uniform(LIGHTS_PACK.size); LIGHTS_PACK.write(ul.f32, lv, ul.u32);
    e.device.queue.writeBuffer(e.uniforms.gpu, um.offset, e.uniforms.cpu, um.offset, um.size);
    e.device.queue.writeBuffer(e.uniforms.gpu, ul.offset, e.uniforms.cpu, ul.offset, ul.size);
    const offsets = [um.offset, ul.offset];
    if (this.env) {
      const ue = e.uniform(ENV_PACK.size); ENV_PACK.write(ue.f32, over.env ? envParams({ ...this.env, ...over.env }) : this.envValues, ue.u32);
      e.device.queue.writeBuffer(e.uniforms.gpu, ue.offset, e.uniforms.cpu, ue.offset, ue.size);
      offsets.push(ue.offset);
    }
    let inst = instances;
    if (typeof instances === 'number') {
      if (instances !== 1) throw new Error(`${this.label}: ${instances} instances need an InstanceBuffer (ctx.instances(n))`);
      if (!this.identity) { this.identity = new InstanceBuffer(e, 1, `${this.label}/identity`); this.identity.set(0, mat4.create(), [1, 1, 1, 1]); this.identity.upload(); }
      inst = this.identity;
    }
    pass.setPipeline(this.pipeline(mesh.topology));
    pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]);
    pass.setBindGroup(1, this.bindGroup(), offsets);
    mesh.draw(pass, inst);
  }
}
