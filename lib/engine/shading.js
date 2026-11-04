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

import { packParams } from './params.js';
import { MESH_VS, InstanceBuffer } from './mesh.js';
import { VertexLayouts, ReversedZ, ReversedZReadOnly, Blend } from './shader.js';
import { makeBindGroup } from './resources.js';
import { mat4 } from './math.js';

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

// --- the pipeline ---------------------------------------------------------------------------------
// litPipeline(engine, { label, material, lights, ambient, sky, ground, targets, blend, depth, cull,
//   textures: { name: Texture | handle }, extra: more WGSL, vs: custom vertex, fs: custom fragment })
//   .draw(pass, mesh, instances = 1 | InstanceBuffer, { material, lights, ambient, sky, ground })
//   .set({ material, lights })      change the defaults between frames
// Custom fs sees: VOut (clip, world, nrm, uv, color, local), F, M (Material), L (Lights), lit(i, front)
// = the default shading, shade_pbr / shade_lambert / fresnel_rim, <math> <hash> <noise> <color>, any
// `textures` by name with samplers `linear` and `nearest`. Instance colour multiplies the albedo; its
// alpha is the output alpha. Depth is reversed-Z (pass `depth: { handle: graph.depthTexture('z') }`).
export function litPipeline(engine, opts = {}) { return new LitPipeline(engine, opts); }

export class LitPipeline {
  constructor(engine, { label = 'lit', material = {}, lights: lightList = null, ambient = null, sky = null, ground = null, targets = ['rgba16float'], blend = 'opaque', depth = true, cull = 'back', textures = {}, extra = '', vs = null, fs = null } = {}) {
    this.engine = engine; this.label = label; this.blend = blend; this.cull = cull; this.targets = targets;
    this.depthState = depth === true ? ReversedZ : depth === 'readonly' ? ReversedZReadOnly : depth ? depth : undefined;
    this.material = materialParams(material);
    this.lightList = lightList ?? lights.studio(); this.lightExtra = { ambient, sky, ground };
    this.lightValues = lightsParams(this.lightList, this.lightExtra);
    this.texNames = Object.keys(textures); this.textures = Object.values(textures);
    const spec = [{ buffer: 'uniform', dynamic: true, minSize: MATERIAL_PACK.size }, { buffer: 'uniform', dynamic: true, minSize: LIGHTS_PACK.size }]
      .concat(this.texNames.map(() => ({ texture: 'float', visibility: 'fragment' })))
      .concat(this.texNames.length ? [{ sampler: 'filtering', visibility: 'fragment' }, { sampler: 'non-filtering', visibility: 'fragment' }] : []);
    this.layout = engine.layouts.get(spec, `${label}/layout`);
    const texDecl = this.texNames.map((n, i) => `@group(1) @binding(${2 + i}) var ${n}: texture_2d<f32>;`).join('\n') +
      (this.texNames.length ? `\n@group(1) @binding(${2 + this.texNames.length}) var linear: sampler;\n@group(1) @binding(${3 + this.texNames.length}) var nearest: sampler;` : '');
    this.src = `#include <math>\n#include <hash>\n#include <noise>\n#include <color>\n${MESH_VS}\n${LIT_WGSL}
@group(1) @binding(0) var<uniform> M: Material;
@group(1) @binding(1) var<uniform> L: Lights;
${texDecl}
${extra}
// the default: instance colour × albedo, two-sided (back faces flip the normal), PBR
fn lit(i: VOut, front: bool) -> vec3f {
  let n = safe_nrm(i.nrm) * select(-1.0, 1.0, front);
  let v = safe_nrm(F.camPos - i.world);
  var m = M; m.albedo = m.albedo * i.color.rgb;
  return shade_pbr(n, v, i.world, m, L);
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

  set({ material, lights: list, ambient, sky, ground } = {}) {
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
    const res = [{ buffer: e.uniforms.buf, offset: 0, size: MATERIAL_PACK.size }, { buffer: e.uniforms.buf, offset: 0, size: LIGHTS_PACK.size }, ...this.textures];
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
    if (e.uniforms.head + 512 > e.uniforms.size) throw new Error(`${this.label}: uniform ring full for this frame; draw fewer meshes (use instancing)`);
    const um = e.uniform(MATERIAL_PACK.size); MATERIAL_PACK.write(um.f32, mat, um.u32);
    const ul = e.uniform(LIGHTS_PACK.size); LIGHTS_PACK.write(ul.f32, lv, ul.u32);
    e.device.queue.writeBuffer(e.uniforms.gpu, um.offset, e.uniforms.cpu, um.offset, um.size);
    e.device.queue.writeBuffer(e.uniforms.gpu, ul.offset, e.uniforms.cpu, ul.offset, ul.size);
    let inst = instances;
    if (typeof instances === 'number') {
      if (instances !== 1) throw new Error(`${this.label}: ${instances} instances need an InstanceBuffer (ctx.instances(n))`);
      if (!this.identity) { this.identity = new InstanceBuffer(e, 1, `${this.label}/identity`); this.identity.set(0, mat4.create(), [1, 1, 1, 1]); this.identity.upload(); }
      inst = this.identity;
    }
    pass.setPipeline(this.pipeline(mesh.topology));
    pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]);
    pass.setBindGroup(1, this.bindGroup(), [um.offset, ul.offset]);
    mesh.draw(pass, inst);
  }
}
