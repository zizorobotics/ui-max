// The SDF kit: a raymarched scene as one frame-graph pass, and baked distance textures.
//
//   sdfPass(graph, { out, depth?, scene, material?, lights, params, ... })  → { color, depth }
//   await bakeSDF(engine, { positions, indices, resolution, bounds })      → { texture, bounds, resolution, read(), destroy() }
//
// The pass marches a ray per pixel from the frame camera (F at group 0), shades hits in linear light into
// the HDR target (no tone mapping here: the finishing kit does that) and writes reversed-Z depth, so meshes
// and particles drawn afterwards composite with the ordinary depth test. A miss is discarded: the target
// keeps its clear colour (`background`) or, when the pass loads, whatever was drawn before.
//
// WGSL the piece writes (all of <math>, <hash>, <noise>, <color>, F, U and the SDF library are in scope):
//   fn map(p: vec3f) -> vec2f                              // required: vec2f(distance, material id)
//   fn material(id: f32, p: vec3f, n: vec3f) -> Material   // optional: Material { albedo, emissive, roughness, metallic }
// Use textureSampleLevel (not textureSample) for any texture reads inside map/material: they run in loops.

import { Buffer, Texture, BufferUsage as B, TextureUsage as T } from './resources.js';
import { Blend, ReversedZ } from './shader.js';
import { packParams } from './params.js';
import { alignTo } from './math.js';
import { SDF_WGSL, SDF_MARCH_WGSL } from './wgsl/sdf.js';
import { envParams, envWGSL, envImageOf, ENV_PACK } from './shading.js';

export { SDF_WGSL, SDF_MARCH_WGSL };

// ---------------------------------------------------------------------------------------------
// the pass

const SDF_PARAMS_BYTES = 192;
const SDF_PARAMS_WGSL = /* wgsl */ `
struct SdfLight { pos: vec3f, intensity: f32, color: vec3f, radius: f32 };
struct SdfParams { lights: array<SdfLight, 4>, ambient: vec3f, nLights: f32, bg: vec3f, debug: f32,
  maxDist: f32, eps: f32, steps: f32, ao: f32, shadow: f32, aoDist: f32, shadowBias: f32, stepScale: f32 };
`;
const MATERIAL_WGSL = /* wgsl */ `struct Material { albedo: vec3f, emissive: vec3f, roughness: f32, metallic: f32 };`;
// a muted hue per material id, so an unshaded scene still tells its parts apart
const DEFAULT_MATERIAL = /* wgsl */ `fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.albedo = hsv2rgb(vec3f(fract(id * 0.618034), 0.3, 0.75)); m.emissive = vec3f(0.0); m.roughness = 0.5; m.metallic = 0.0; return m; }`;
const DEBUG = { none: 0, t: 1, normal: 2, ao: 3 };
const SHADOW = { none: 0, soft: 1, hard: 2 };

// camera ray and shading, shared by the plain and the environment fragment entries
const PASS_COMMON = /* wgsl */ `
struct SdfRay { ro: vec3f, rd: vec3f };
// the ray through a pixel (uv 0..1, top-left) from the frame camera. Perspective: from the eye through the
// unprojected near-plane point (reversed-Z: NDC z = 1 is near). Orthographic: parallel rays from the near plane.
fn sdf_ray(uv: vec2f) -> SdfRay {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let fwd = -vec3f(F.view[0][2], F.view[1][2], F.view[2][2]);
  var r: SdfRay;
  if (F.proj[2][3] != 0.0) {
    let a = F.invViewProj * vec4f(ndc, 1.0, 1.0);
    let d = a.xyz / a.w - F.camPos; let l = length(d);
    r.ro = F.camPos; r.rd = select(fwd, d / l, l > 1e-9);
  } else {
    let p0 = F.invViewProj * vec4f(ndc, 0.0, 1.0); let p1 = F.invViewProj * vec4f(ndc, 1.0, 1.0);
    let a = p0.xyz / p0.w; let b = p1.xyz / p1.w;
    r.ro = select(a, b, dot(b - a, fwd) < 0.0); r.rd = fwd;
  }
  return r;
}
// reversed-Z depth of a world point: clip.z / clip.w (near = 1, infinity = 0)
fn sdf_depth(p: vec3f) -> f32 { let c = F.viewProj * vec4f(p, 1.0); return clamp(c.z / max(c.w, 1e-6), 0.0, 1.0); }
// Lambert + GGX per light with inverse-square falloff, soft shadows, ambient scaled by AO, emissive
fn sdf_shade(p: vec3f, n: vec3f, v: vec3f, m: Material, ao: f32) -> vec3f {
  let rough = clamp(m.roughness, 0.03, 1.0);
  let a2 = rough * rough * rough * rough;
  let f0 = mix(vec3f(0.04), m.albedo, m.metallic);
  let diff = m.albedo * (1.0 - m.metallic) * INV_PI;
  let ndv = max(dot(n, v), 1e-4);
  var col = m.emissive + m.albedo * S.ambient * ao;
  for (var i = 0; i < 4; i++) {
    if (f32(i) >= S.nLights) { break; }
    let L = S.lights[i];
    let toL = L.pos - p; let dist = max(length(toL), 1e-4); let l = toL / dist;
    let ndl = dot(n, l);
    if (ndl <= 0.0) { continue; }
    var sh = 1.0;
    if (S.shadow > 0.5) {
      let k = select(clamp(dist / max(L.radius, 1e-3), 2.0, 128.0), 128.0, S.shadow > 1.5);
      // start the shadow ray a bias above the surface: displaced or smooth-blended fields are not exact distances
      sh = sdf_soft_shadow(p + n * S.shadowBias, l, S.shadowBias * 0.5, dist, k);
    }
    let radiance = L.color * (L.intensity / (dist * dist)) * ndl * sh;
    let hv = l + v; let hl = length(hv); let h = select(n, hv / hl, hl > 1e-6);
    let ndh = max(dot(n, h), 0.0); let vdh = max(dot(v, h), 0.0);
    let dd = ndh * ndh * (a2 - 1.0) + 1.0;
    let D = a2 / (PI * dd * dd);
    let kk = (rough + 1.0) * (rough + 1.0) / 8.0;
    let G = (ndl / (ndl * (1.0 - kk) + kk)) * (ndv / (ndv * (1.0 - kk) + kk));
    let fres = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
    let spec = D * G * fres / (4.0 * ndl * ndv + 1e-4);
    col += (diff + spec) * radiance;
  }
  return col;
}
`;
// the fragment entry; `withDepth` adds the frag_depth output
const passWGSL = (withDepth) => /* wgsl */ `${PASS_COMMON}struct FSOut { @location(0) color: vec4f${withDepth ? ', @builtin(frag_depth) depth: f32' : ''} };
@fragment fn fs(i: VSOut) -> FSOut {
  var o: FSOut;
  let ray = sdf_ray(i.uv);
  let r = sdf_march_ex(ray.ro, ray.rd, S.maxDist, i32(S.steps), S.eps, S.stepScale);
  if (r.x < 0.0) { discard; return o; }
  let t = clamp(r.x, 0.0, S.maxDist);
  let p = ray.ro + ray.rd * t;
  let n = sdf_normal_h(p, max(2.0 * S.eps, 1e-4));
  ${withDepth ? 'o.depth = sdf_depth(p);' : ''}
  var c: vec3f;
  if (S.debug > 0.5) {
    if (S.debug < 1.5) { c = vec3f(t, r.y, r.z); }
    else if (S.debug < 2.5) { c = n * 0.5 + 0.5; }
    else { c = vec3f(sdf_ao(p, n, 5, S.aoDist)); }
  } else {
    let ao = select(1.0, sdf_ao(p, n, 5, S.aoDist), S.ao > 0.5);
    let m = material(r.y, p, n);
    c = sdf_shade(p, n, -ray.rd, m, ao);
  }
  // never a NaN or an infinity into the HDR chain
  c = select(c, vec3f(0.0), c != c);
  c = clamp(c, vec3f(-6.0e4), vec3f(6.0e4));
  o.color = vec4f(c, 1.0);
  return o;
}
`;

// --- environment and mirror bounces (env / reflections / normalStep): a separate fragment entry -----------------
const SDF_PARAMS_EXT_BYTES = 208;
const SDF_PARAMS_EXT_WGSL = /* wgsl */ `
struct SdfLight { pos: vec3f, intensity: f32, color: vec3f, radius: f32 };
struct SdfParams { lights: array<SdfLight, 4>, ambient: vec3f, nLights: f32, bg: vec3f, debug: f32,
  maxDist: f32, eps: f32, steps: f32, ao: f32, shadow: f32, aoDist: f32, shadowBias: f32, stepScale: f32,
  nstep: f32, _x0: f32, _x1: f32, _x2: f32 };
`;
const SHADE_ENV_WGSL = /* wgsl */ `
fn sdf_nstep() -> f32 { return select(max(2.0 * S.eps, 1e-4), S.nstep, S.nstep > 0.0); }
// the lights without shadow rays: how a point seen in a reflection is lit
fn sdf_shade_ns(p: vec3f, n: vec3f, v: vec3f, m: Material) -> vec3f {
  let rough = clamp(m.roughness, 0.03, 1.0);
  let a2 = rough * rough * rough * rough;
  let f0 = mix(vec3f(0.04), m.albedo, m.metallic);
  let diff = m.albedo * (1.0 - m.metallic) * INV_PI;
  let ndv = max(dot(n, v), 1e-4);
  var col = m.emissive + m.albedo * S.ambient;
  for (var i = 0; i < 4; i++) {
    if (f32(i) >= S.nLights) { break; }
    let L = S.lights[i];
    let toL = L.pos - p; let dist = max(length(toL), 1e-4); let l = toL / dist;
    let ndl = dot(n, l);
    if (ndl <= 0.0) { continue; }
    let hv = l + v; let hl = length(hv); let h = select(n, hv / hl, hl > 1e-6);
    let ndh = max(dot(n, h), 0.0); let vdh = max(dot(v, h), 0.0);
    let dd = ndh * ndh * (a2 - 1.0) + 1.0;
    let D = a2 / (PI * dd * dd);
    let kk = (rough + 1.0) * (rough + 1.0) / 8.0;
    let G = (ndl / (ndl * (1.0 - kk) + kk)) * (ndv / (ndv * (1.0 - kk) + kk));
    let fres = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
    col += (diff + D * G * fres / (4.0 * ndl * ndv + 1e-4)) * L.color * (L.intensity / (dist * dist)) * ndl;
  }
  return col;
}
// the environment's diffuse light on a surface, the split-sum weight of its reflection, and how much of that
// reflection is traced (a mirror) rather than read from the blurred environment
fn sdf_env_diffuse(n: vec3f, m: Material, occ: f32) -> vec3f { return env_sample(n, 1.0) * m.albedo * (1.0 - saturate(m.metallic)) * occ; }
fn sdf_env_spec_w(n: vec3f, v: vec3f, m: Material) -> vec3f { return env_brdf_approx(mix(vec3f(0.04), m.albedo, saturate(m.metallic)), clamp(m.roughness, 0.03, 1.0), max(dot(n, v), 1e-4)); }
fn sdf_trace_w(m: Material) -> f32 { return 1.0 - smoothstep(0.2, 0.5, m.roughness); }
`;
// the light leaving hit k (p{k}, n{k}, v{k}, m{k}), tracing its reflection while k < bounces: unrolled, so no loop
// ever wraps the march (this machine's pipeline compiler and nested loops)
function bounceWGSL(k, bounces) {
  const P = `p${k}`, N = `n${k}`, V = `v${k}`, M = `m${k}`, q = k + 1;
  const direct = k === 0 ? `sdf_shade(${P}, ${N}, ${V}, ${M}, ao0)` : `sdf_shade_ns(${P}, ${N}, ${V}, ${M})`;
  let s = `var c${k} = ${direct} + sdf_env_diffuse(${N}, ${M}, ${k === 0 ? 'ao0' : '1.0'});
let r${k} = reflect(-${V}, ${N});
var refl${k} = env_sample(r${k}, clamp(${M}.roughness, 0.03, 1.0));
`;
  if (k < bounces) s += `let tw${k} = sdf_trace_w(${M});
if (tw${k} > 0.0) {
  let ro${k} = ${P} + ${N} * (2.0 * S.shadowBias + 4.0 * S.eps);
  let h${k} = sdf_march_ex(ro${k}, r${k}, S.maxDist, i32(S.steps * 0.75), S.eps, S.stepScale);
  if (h${k}.x >= 0.0) {
    let p${q} = ro${k} + r${k} * h${k}.x;
    let n${q} = sdf_normal_h(p${q}, sdf_nstep());
    let v${q} = -r${k};
    let m${q} = material(h${k}.y, p${q}, n${q});
${bounceWGSL(q, bounces).split('\n').map((l) => (l ? `    ${l}` : l)).join('\n')}
    refl${k} = mix(refl${k}, c${q}, tw${k});
  }
}
`;
  s += `c${k} += refl${k} * sdf_env_spec_w(${N}, ${V}, ${M})${k === 0 ? ' * mix(1.0, ao0, 0.5)' : ''};
`;
  return s;
}
const passEnvWGSL = (withDepth, { bounces = 0, envBackground = false } = {}) => /* wgsl */ `${PASS_COMMON}${SHADE_ENV_WGSL}
struct FSOut { @location(0) color: vec4f${withDepth ? ', @builtin(frag_depth) depth: f32' : ''} };
@fragment fn fs(i: VSOut) -> FSOut {
  var o: FSOut;
  let ray = sdf_ray(i.uv);
  let r = sdf_march_ex(ray.ro, ray.rd, S.maxDist, i32(S.steps), S.eps, S.stepScale);
  if (r.x < 0.0) { ${envBackground ? `o.color = vec4f(env_sample(ray.rd, 0.0), 1.0);${withDepth ? ' o.depth = 1e-20;' : ''} return o;` : 'discard; return o;'} }
  let t = clamp(r.x, 0.0, S.maxDist);
  let p0 = ray.ro + ray.rd * t;
  let n0 = sdf_normal_h(p0, sdf_nstep());
  ${withDepth ? 'o.depth = sdf_depth(p0);' : ''}
  var c: vec3f;
  if (S.debug > 0.5) {
    if (S.debug < 1.5) { c = vec3f(t, r.y, r.z); }
    else if (S.debug < 2.5) { c = n0 * 0.5 + 0.5; }
    else { c = vec3f(sdf_ao(p0, n0, 5, S.aoDist)); }
  } else {
    let ao0 = select(1.0, sdf_ao(p0, n0, 5, S.aoDist), S.ao > 0.5);
    let v0 = -ray.rd;
    let m0 = material(r.y, p0, n0);
${bounceWGSL(0, bounces).split('\n').map((l) => (l ? `    ${l}` : l)).join('\n')}
    c = c0;
  }
  c = select(c, vec3f(0.0), c != c);
  c = clamp(c, vec3f(-6.0e4), vec3f(6.0e4));
  o.color = vec4f(c, 1.0);
  return o;
}
`;

// opts:
//   out        colour handle (rgba16float), required          depth      depth handle (depth32float), optional
//   scene      WGSL with fn map(p: vec3f) -> vec2f, required  material   WGSL fn material(id, p, n) -> Material
//   extra      WGSL helpers shared by map and material         params     { name: number | [..] } → U.name
//   lights     [{ pos, color, intensity, radius }] (≤ 4): radiance = color * intensity / dist², radius sets the penumbra
//   ambient    [r, g, b] (scaled by AO)                        background 'transparent' | [r, g, b] (the clear colour)
//   steps 128, maxDist 50, epsilon 5e-4, ao true, aoDistance 0.3, shadows 'soft' | 'hard' | 'none'
//   shadowBias 0.02  how far above the surface shadow rays start
//   stepScale 1      march step factor: 1 for exact fields; 0.5..0.9 when map() uses op_displace or other
//                    over-estimating bounds (the symptom: hard dark blotches where the light is strongest)
//   resources  { name: Texture | Handle } → texture_3d<f32> / texture_2d<f32> bindings (samplers: linear, nearest)
//   debug      'none' | 't' (colour = t, id, steps) | 'normal' | 'ao'
//   load / depthLoad  'clear' | 'load'. Default: 'load' when an earlier pass of this graph wrote the handle,
//              else 'clear'. A handle written in a previous frame (an imported texture) needs an explicit 'load'.
//   env        { preset: 'studio' | 'sunset' | 'chrome90s' | 'night' | 'white' | 'black', intensity, rotate (deg),
//              any ENV_DEFAULTS colour or number, image } — image-based light: every surface gets the environment's
//              diffuse and its roughness-blurred reflection (Fresnel by the split sum; metals tinted by albedo)
//   reflections 0 | 1 | 2  mirror bounces traced through map() (smooth surfaces; rough ones read the blurred env);
//              a reflected ray that leaves the scene sees the env (black without one)
//   normalStep world units of the normal's finite difference (texture-sampled fields want ~1 texel)
//   background 'env': misses show the environment instead of the clear colour
// With none of env / reflections / normalStep the shader is exactly the plain one (tests/unit/type.test.mjs).
export function sdfPass(graph, {
  name = 'sdf', out, depth = null, scene, material = null, extra = '',
  lights = [], ambient = [0.03, 0.03, 0.035], params = {},
  steps = 128, maxDist = 50, epsilon = 5e-4, ao = true, aoDistance = 0.3, shadows = 'soft', shadowBias = 0.02, stepScale = 1,
  background = 'transparent', resources = {}, debug = 'none', load, depthLoad, blend = 'opaque', reads = [],
  env = null, reflections = 0, normalStep = null,
} = {}) {
  if (!out) throw new Error('sdfPass: `out` (a colour handle) is required');
  if (!scene) throw new Error('sdfPass: `scene` (WGSL with fn map(p: vec3f) -> vec2f) is required');
  if (lights.length > 4) throw new Error('sdfPass: at most 4 lights');
  if (background === 'env' && !env) throw new Error("sdfPass: background 'env' needs an env");
  const e = graph.engine;
  const P = packParams(params);
  // env / reflections / normalStep switch to the environment entry; without them the shader is the plain one, unchanged
  const ext = !!env || reflections > 0 || normalStep != null;
  const bounces = Math.max(0, Math.min(2, Math.round(reflections || 0)));
  const envImg = env ? envImageOf(env) : null;
  const resList = Object.entries(resources).map(([n, r]) => ({ name: n, res: r, dim: r?.desc?.dimension ?? '2d' })).concat(envImg ? [{ name: 'env_img', res: envImg, dim: '2d' }] : []);
  const nb = resList.length;
  const spec = resList.map((r) => ({ texture: 'float', dim: r.dim, visibility: 'fragment' })).concat([
    { sampler: 'filtering', visibility: 'fragment' }, { sampler: 'non-filtering', visibility: 'fragment' },
    { buffer: 'uniform', dynamic: true, visibility: 'fragment', minSize: ext ? SDF_PARAMS_EXT_BYTES : SDF_PARAMS_BYTES },
    { buffer: 'uniform', dynamic: true, visibility: 'fragment', minSize: P.size }]).concat(ext ? [{ buffer: 'uniform', dynamic: true, visibility: 'fragment', minSize: ENV_PACK.size }] : []);
  const layout = e.layouts.get(spec, `${name}/layout`);
  const decl = resList.map((r, i) => `@group(1) @binding(${i}) var ${r.name}: texture_${r.dim}<f32>;`).join('\n') +
    `\n@group(1) @binding(${nb}) var linear: sampler;\n@group(1) @binding(${nb + 1}) var nearest: sampler;\n` +
    `${ext ? SDF_PARAMS_EXT_WGSL : SDF_PARAMS_WGSL}\n@group(1) @binding(${nb + 2}) var<uniform> S: SdfParams;\n${P.struct('Params')}\n@group(1) @binding(${nb + 3}) var<uniform> U: Params;\n` +
    (ext ? `@group(1) @binding(${nb + 4}) var<uniform> ENV: EnvParams;\n` : '');
  const src = `#include <fullscreen>\n#include <math>\n#include <hash>\n#include <noise>\n#include <color>\n#include <frame>\n@group(0) @binding(0) var<uniform> F: Frame;\n` +
    `${decl}${SDF_WGSL}\n${MATERIAL_WGSL}\n${extra}\n${scene}\n${SDF_MARCH_WGSL}\n${material ?? DEFAULT_MATERIAL}\n` +
    (ext ? `${envWGSL({ image: !!envImg })}\n${passEnvWGSL(!!depth, { bounces, envBackground: background === 'env' })}` : passWGSL(!!depth));

  // per-pass uniforms: the engine block S and the user block U, both slices of the ring (and ENV with an environment)
  const s = e.uniform(ext ? 256 : SDF_PARAMS_BYTES), f = s.f32;
  if (ext) f[48] = normalStep ?? 0;
  const ue = ext ? e.uniform(ENV_PACK.size) : null;
  if (ue) ENV_PACK.write(ue.f32, envParams(env ?? { preset: 'black' }), ue.u32);
  lights.forEach((l, i) => {
    const o = i * 8, c = l.color ?? [1, 1, 1];
    f[o] = l.pos[0]; f[o + 1] = l.pos[1]; f[o + 2] = l.pos[2]; f[o + 3] = l.intensity ?? 1;
    f[o + 4] = c[0]; f[o + 5] = c[1]; f[o + 6] = c[2]; f[o + 7] = l.radius ?? 0.1;
  });
  const amb = typeof ambient === 'number' ? [ambient, ambient, ambient] : ambient;
  const bg = background === 'transparent' || background === 'env' ? [0, 0, 0] : background;
  f[32] = amb[0]; f[33] = amb[1]; f[34] = amb[2]; f[35] = lights.length;
  f[36] = bg[0]; f[37] = bg[1]; f[38] = bg[2]; f[39] = DEBUG[debug] ?? 0;
  f[40] = maxDist; f[41] = epsilon; f[42] = steps; f[43] = ao ? 1 : 0; f[44] = SHADOW[shadows] ?? 1; f[45] = aoDistance; f[46] = shadowBias; f[47] = stepScale;
  const u = e.uniform(P.size); P.write(u.f32, params, u.u32);

  const writtenBefore = (h) => graph.passes.some((p) => p.allWrites.includes(h));
  const colorLoad = load ?? (writtenBefore(out) ? 'load' : 'clear');
  const zLoad = depthLoad ?? (depth && writtenBefore(depth) ? 'load' : 'clear');
  const clear = background === 'transparent' || background === 'env' ? { r: 0, g: 0, b: 0, a: 0 } : { r: bg[0], g: bg[1], b: bg[2], a: 1 };
  const target = out.format ?? out.desc?.format;
  const handles = resList.map((r) => r.res).filter((r) => r?.graph);
  graph.pass(name, { color: [{ handle: out, load: colorLoad, clear }], depth: depth ? { handle: depth, load: zLoad, clear: 0 } : undefined, reads: [...handles, ...reads] }, (pass, ctx) => {
    const pipe = e.shaders.renderPipeline({
      label: name, layouts: [e.frameLayout, layout],
      vertex: { src, entry: 'vs_fullscreen' },
      fragment: { entry: 'fs', targets: [{ format: target, blend: Blend[blend] }] },
      depthStencil: depth ? ReversedZ : undefined,
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, ctx.frameBindGroup, [ctx.frameOffset]);
    pass.setBindGroup(1, graph.bindGroup(layout, [...resList.map((r) => r.res), e.samplers.linear, e.samplers.nearest,
      { buffer: e.uniforms.buf, offset: 0, size: ext ? SDF_PARAMS_EXT_BYTES : SDF_PARAMS_BYTES }, { buffer: e.uniforms.buf, offset: 0, size: P.size },
      ...(ue ? [{ buffer: e.uniforms.buf, offset: 0, size: ENV_PACK.size }] : [])], name), ue ? [s.offset, u.offset, ue.offset] : [s.offset, u.offset]);
    pass.draw(3);
    e.stats.draws++;
  });
  return { color: out, depth };
}

// ---------------------------------------------------------------------------------------------
// baking: a triangle mesh → 3D r16float distance texture

const BAKE_WG = 64;
const BAKE_WGSL = /* wgsl */ `
struct BakeParams { bmin: vec3f, nTris: u32, bmax: vec3f, z0: u32, res: vec3u, rowWords: u32 };
@group(0) @binding(0) var<storage, read> pos: array<f32>;
@group(0) @binding(1) var<storage, read> idx: array<u32>;
@group(0) @binding(2) var<storage, read_write> packed: array<atomic<u32>>;
@group(0) @binding(3) var<uniform> B: BakeParams;
fn vert(i: u32) -> vec3f { let k = idx[i] * 3u; return vec3f(pos[k], pos[k + 1u], pos[k + 2u]); }
fn dot2(v: vec3f) -> f32 { return dot(v, v); }
// squared unsigned distance from p to the triangle abc (Inigo Quilez)
fn ud_tri2(p: vec3f, a: vec3f, b: vec3f, c: vec3f) -> f32 {
  let ba = b - a; let pa = p - a; let cb = c - b; let pb = p - b; let ac = a - c; let pc = p - c;
  let nor = cross(ba, ac);
  let edge = sign(dot(cross(ba, nor), pa)) + sign(dot(cross(cb, nor), pb)) + sign(dot(cross(ac, nor), pc)) < 2.0;
  if (edge) {
    return min(min(dot2(ba * clamp(dot(ba, pa) / max(dot2(ba), 1e-20), 0.0, 1.0) - pa),
                   dot2(cb * clamp(dot(cb, pb) / max(dot2(cb), 1e-20), 0.0, 1.0) - pb)),
                   dot2(ac * clamp(dot(ac, pc) / max(dot2(ac), 1e-20), 0.0, 1.0) - pc));
  }
  return dot(nor, pa) * dot(nor, pa) / max(dot2(nor), 1e-20);
}
// 1 when the ray from ro along rd crosses the triangle abc (Moller-Trumbore)
fn ray_tri(ro: vec3f, rd: vec3f, a: vec3f, b: vec3f, c: vec3f) -> u32 {
  let e1 = b - a; let e2 = c - a; let h = cross(rd, e2); let det = dot(e1, h);
  if (abs(det) < 1e-12) { return 0u; }
  let inv = 1.0 / det; let s = ro - a; let u = inv * dot(s, h);
  if (u < 0.0 || u > 1.0) { return 0u; }
  let q = cross(s, e1); let v = inv * dot(rd, q);
  if (v < 0.0 || u + v > 1.0) { return 0u; }
  return select(0u, 1u, inv * dot(e2, q) > 0.0);
}
@compute @workgroup_size(${BAKE_WG}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let nxy = B.res.x * B.res.y;
  let z = B.z0 + id.x / nxy; let rem = id.x % nxy; let y = rem / B.res.x; let x = rem % B.res.x;
  if (z >= B.res.z) { return; }
  let p = B.bmin + (vec3f(f32(x), f32(y), f32(z)) + 0.5) * (B.bmax - B.bmin) / vec3f(B.res);
  // sign: parity of crossings along three slightly tilted axis rays, majority vote (tilt avoids edges and vertices)
  let r0 = normalize(vec3f(1.0, 0.0137, 0.0071)); let r1 = normalize(vec3f(0.0091, 1.0, 0.0123)); let r2 = normalize(vec3f(0.0113, 0.0077, 1.0));
  var best = 1e30; var crossings = vec3u(0u);
  // brute force: every triangle, straight from the storage buffer (the caches make this cheap at this scale)
  for (var t = 0u; t < B.nTris; t++) {
    let a = vert(t * 3u); let b = vert(t * 3u + 1u); let c = vert(t * 3u + 2u);
    best = min(best, ud_tri2(p, a, b, c));
    crossings += vec3u(ray_tri(p, r0, a, b, c), ray_tri(p, r1, a, b, c), ray_tri(p, r2, a, b, c));
  }
  let odd = crossings & vec3u(1u);
  let inside = odd.x + odd.y + odd.z >= 2u;
  let d = sqrt(best) * select(1.0, -1.0, inside);
  // two f16 voxels share a word: OR this one into its half (the buffer starts zeroed)
  let word = (z * B.res.y + y) * B.rowWords + x / 2u;
  atomicOr(&packed[word], pack2x16float(vec2f(d, 0.0)) << ((x & 1u) * 16u));
}
`;

// positions: xyz triples; indices: triangle list (absent → a soup of consecutive triples)
// resolution: n or [nx, ny, nz] (≤ 512); bounds: { min, max } or auto = the mesh box padded by `padding` × its largest extent
// Brute force: every voxel against every triangle (fine to ~20k triangles at 64³ on a big GPU), dispatched in
// z-slabs so no single dispatch runs long. Sign: parity of ray crossings along three tilted axes, majority vote
// (robust for closed meshes; an open mesh gets an unsigned-ish field with arbitrary sign flips).
export async function bakeSDF(engine, { positions, indices = null, resolution = 64, bounds = null, padding = 0.1, label = 'sdf' }) {
  const e = engine, dev = e.device;
  const pos = positions instanceof Float32Array ? positions : new Float32Array(positions);
  const nVerts = pos.length / 3;
  const idx = indices ? (indices instanceof Uint32Array ? indices : new Uint32Array(indices)) : Uint32Array.from({ length: nVerts }, (_, i) => i);
  const nTris = Math.floor(idx.length / 3);
  if (!nTris) throw new Error('bakeSDF: no triangles');
  const res = (Array.isArray(resolution) ? resolution : [resolution, resolution, resolution]).map((r) => Math.max(2, Math.min(512, Math.round(r))));
  let bmin, bmax;
  if (bounds) { bmin = [...bounds.min]; bmax = [...bounds.max]; }
  else {
    bmin = [Infinity, Infinity, Infinity]; bmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nVerts; i++) for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < bmin[k]) bmin[k] = v; if (v > bmax[k]) bmax[k] = v; }
    const pad = padding * Math.max(bmax[0] - bmin[0], bmax[1] - bmin[1], bmax[2] - bmin[2], 1e-6);
    bmin = bmin.map((v) => v - pad); bmax = bmax.map((v) => v + pad);
  }
  const [nx, ny, nz] = res;
  const rowBytes = alignTo(nx * 2, 256), rowWords = rowBytes / 4, packedBytes = rowBytes * ny * nz;
  const posBuf = new Buffer(e, { label: `${label}/positions`, data: pos, usage: B.STORAGE | B.COPY_DST });
  const idxBuf = new Buffer(e, { label: `${label}/indices`, data: idx, usage: B.STORAGE | B.COPY_DST });
  const packed = new Buffer(e, { label: `${label}/packed`, size: packedBytes, usage: B.STORAGE | B.COPY_SRC });   // zero-initialised: atomicOr fills it
  // z-slabs per dispatch: ≤ ~2.5e8 voxel-triangle tests (tens of ms) and within the workgroup-count limit
  const slabVoxels = nx * ny;
  const slabsPerChunk = Math.max(1, Math.min(nz, Math.floor(2.5e8 / (slabVoxels * nTris)), Math.floor((65535 * BAKE_WG) / slabVoxels)));
  const nChunks = Math.ceil(nz / slabsPerChunk);
  const paramsBuf = new Buffer(e, { label: `${label}/params`, size: nChunks * 256, usage: B.UNIFORM | B.COPY_DST });
  const pf = new Float32Array(nChunks * 64), pu = new Uint32Array(pf.buffer);
  for (let c = 0; c < nChunks; c++) {
    const o = c * 64;
    pf[o] = bmin[0]; pf[o + 1] = bmin[1]; pf[o + 2] = bmin[2]; pu[o + 3] = nTris;
    pf[o + 4] = bmax[0]; pf[o + 5] = bmax[1]; pf[o + 6] = bmax[2]; pu[o + 7] = c * slabsPerChunk;
    pu[o + 8] = nx; pu[o + 9] = ny; pu[o + 10] = nz; pu[o + 11] = rowWords;
  }
  paramsBuf.write(pf);
  const layout = e.layouts.get([{ buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
    { buffer: 'storage', visibility: 'compute' }, { buffer: 'uniform', dynamic: true, minSize: 48, visibility: 'compute' }], 'sdf-bake/layout');
  const pipe = e.shaders.computePipeline({ label: 'sdf-bake', src: BAKE_WGSL, layouts: [layout] });
  const bg = dev.createBindGroup({ label: `${label}/bake`, layout, entries: [
    { binding: 0, resource: { buffer: posBuf.gpu } }, { binding: 1, resource: { buffer: idxBuf.gpu } },
    { binding: 2, resource: { buffer: packed.gpu } }, { binding: 3, resource: { buffer: paramsBuf.gpu, offset: 0, size: 48 } }] });
  for (let c = 0; c < nChunks; c++) {
    const enc = dev.createCommandEncoder({ label: `${label}/bake ${c}` });
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe); pass.setBindGroup(0, bg, [c * 256]);
    pass.dispatchWorkgroups(Math.ceil(Math.min(slabsPerChunk, nz - c * slabsPerChunk) * slabVoxels / BAKE_WG));
    pass.end();
    dev.queue.submit([enc.finish()]);
    if (c % 8 === 7) await dev.queue.onSubmittedWorkDone();
  }
  const texture = new Texture(e, { label: `${label}/volume`, width: nx, height: ny, depthOrArrayLayers: nz, dimension: '3d', format: 'r16float',
    usage: T.TEXTURE_BINDING | T.COPY_DST | T.COPY_SRC });
  const enc = dev.createCommandEncoder({ label: `${label}/upload` });
  enc.copyBufferToTexture({ buffer: packed.gpu, bytesPerRow: rowBytes, rowsPerImage: ny }, { texture: texture.gpu }, [nx, ny, nz]);
  dev.queue.submit([enc.finish()]);
  await dev.queue.onSubmittedWorkDone();
  posBuf.destroy(); idxBuf.destroy(); packed.destroy(); paramsBuf.destroy();
  return {
    texture, bounds: { min: bmin, max: bmax }, resolution: res, triangles: nTris,
    voxel: [(bmax[0] - bmin[0]) / nx, (bmax[1] - bmin[1]) / ny, (bmax[2] - bmin[2]) / nz],
    // the whole volume as floats, x fastest then y then z (tests and tools; slow path)
    async read() {
      const buf = dev.createBuffer({ size: packedBytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc2 = dev.createCommandEncoder();
      enc2.copyTextureToBuffer({ texture: texture.gpu }, { buffer: buf, bytesPerRow: rowBytes, rowsPerImage: ny }, [nx, ny, nz]);
      dev.queue.submit([enc2.finish()]);
      await buf.mapAsync(GPUMapMode.READ);
      const u16 = new Uint16Array(buf.getMappedRange()), out = new Float32Array(nx * ny * nz);
      for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
        const row = (z * ny + y) * (rowBytes / 2), o = (z * ny + y) * nx;
        for (let x = 0; x < nx; x++) out[o + x] = halfToFloat(u16[row + x]);
      }
      buf.unmap(); buf.destroy();
      return out;
    },
    destroy() { texture.destroy(); },
  };
}

function halfToFloat(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}
