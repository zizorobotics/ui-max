// Instances: many lit meshes placed by a pattern and turned by a flow, as data. The op & warp / fourth-wall workhorse:
// a lattice of capsules combed into whorls, banded tubes, scatters of glossy beads, chains along streamlines.
//
//   const field = instances(engine, {
//     mesh: 'capsule',                                              // sphere | icosphere | box | cylinder | cone | torus | { capsule: { segments, rings } }
//     at: { lattice: [20, 20, 20], box: [-1, 1] },                  // | { scatter: 5000, box | sphere | shell } | { points: [[x, y, z], …] } | { image: '@layer', count, size }
//     orient: { flow: 'curl', scale: 0.55, drift: 0.35, planar: 0.35 },   // the mesh's Y axis follows the flow (curl | noise | vortex | radial | [x, y, z])
//     streamline: { steps: 2, length: 0.3, overlap: 1 },           // optional: each point a short chain along the flow
//     radius: 0.035, length: 0.16,                                  // a capsule's radius and tip-to-tip length (world units)
//     material: { albedo: '#f2f0ec', roughness: 0.18 }, lights: 'studio', env: { preset: 'studio', intensity: 0.5 },
//     color: '#ffffff', occlusion: { depth: 0.15, strength: 0.85 },
//   });
//   field.render(graph, { target: hdr, depth: { handle: graph.depthTexture('z'), load: 'clear', clear: 0 } });
//   field.set({ orient: { drift: 0.5 } })     // numbers every frame: placement re-runs on the GPU, nothing is rebuilt
//
// A compute pass places every instance (one invocation per point, the streamline integrated by midpoint steps)
// straight into the vertex buffer the lit pipeline draws from, so a drifting flow costs no CPU. Capsules are drawn by
// a vertex shader that stretches the cylinder and keeps the hemispherical caps round: short fat capsules at any length.
// Lighting is litPipeline's (GGX, up to four lights, environment reflections). `occlusion` darkens points by their
// depth inside the placement volume, a stand-in for the contact shadows a screen-space AO pass gives.

import { Buffer, BufferUsage as B, Texture, TextureUsage as T, makeBindGroup } from './resources.js';
import { Mesh, primitives } from './mesh.js';
import { litPipeline, lights as LIGHTS } from './shading.js';
import { MATERIAL_PRESETS } from './textsdf.js';
import { packParams } from './params.js';
import { GUARD } from './shapes.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const vec3 = (v, where, dflt) => {
  if (v == null && dflt) return dflt;
  if (isNum(v)) return [v, v, v];
  if (Array.isArray(v) && v.length === 3 && v.every(isNum)) return v.slice();
  throw new Error(`${where} must be [x, y, z] (numbers), got ${JSON.stringify(v)}`);
};
const num = (v, where, { min = -Infinity, dflt } = {}) => {
  if (v == null && dflt !== undefined) return dflt;
  if (!isNum(v) || v < min) throw new Error(`${where} must be a number${min > -Infinity ? ` ≥ ${min}` : ''}, got ${JSON.stringify(v)}`);
  return v;
};

// ---- the flow, on the CPU (the twin of the WGSL below: tests, and strokes that follow the same field) -------------
// simplex noise 3D as <noise>'s snoise3 (Ashima / Gustavson). The lattice hash runs in f32 like the GPU (a product
// that lands on a whole number, such as 7 × (1/7), floors differently in doubles); the falloff stays in doubles.
const f32 = Math.fround, INV289 = f32(1 / 289), NSZ = f32(0.142857142857), THIRD = f32(1 / 3);
const mod289 = (x) => x - Math.floor(f32(x * INV289)) * 289;
const perm = (x) => mod289(f32(f32(f32(x * 34) + 10) * x));
export function snoise3(x, y, z) {
  x = f32(x); y = f32(y); z = f32(z);
  const s = f32(f32(f32(x * THIRD) + f32(y * THIRD)) + f32(z * THIRD));
  let i = [Math.floor(f32(x + s)), Math.floor(f32(y + s)), Math.floor(f32(z + s))];
  const t = (i[0] + i[1] + i[2]) / 6;
  const x0 = [x - i[0] + t, y - i[1] + t, z - i[2] + t];
  const g = [x0[0] >= x0[1] ? 1 : 0, x0[1] >= x0[2] ? 1 : 0, x0[2] >= x0[0] ? 1 : 0], l = g.map((v) => 1 - v);
  const i1 = [Math.min(g[0], l[2]), Math.min(g[1], l[0]), Math.min(g[2], l[1])], i2 = [Math.max(g[0], l[2]), Math.max(g[1], l[0]), Math.max(g[2], l[1])];
  const x1 = x0.map((v, k) => v - i1[k] + 1 / 6), x2 = x0.map((v, k) => v - i2[k] + 1 / 3), x3 = x0.map((v) => v - 0.5);
  i = i.map(mod289);
  const p = [0, 1, 2, 3].map((k) => {
    const oz = [0, i1[2], i2[2], 1][k], oy = [0, i1[1], i2[1], 1][k], ox = [0, i1[0], i2[0], 1][k];
    return perm(perm(perm(i[2] + oz) + i[1] + oy) + i[0] + ox);
  });
  const ns = [f32(NSZ * 2), f32(f32(NSZ * 0.5) - 1), NSZ];
  const j = p.map((v) => v - 49 * Math.floor(f32(f32(v * NSZ) * NSZ)));
  const xx = j.map((v) => Math.floor(f32(v * NSZ))), yy = j.map((v, k) => Math.floor(v - 7 * xx[k]));
  const X = xx.map((v) => v * ns[0] + ns[1]), Y = yy.map((v) => v * ns[0] + ns[1]);
  const h = X.map((v, k) => 1 - Math.abs(v) - Math.abs(Y[k]));
  const b0 = [X[0], X[1], Y[0], Y[1]], b1 = [X[2], X[3], Y[2], Y[3]];
  const s0 = b0.map((v) => Math.floor(v) * 2 + 1), s1 = b1.map((v) => Math.floor(v) * 2 + 1);
  const sh = h.map((v) => (v <= 0 ? -1 : 0));
  const a0 = [b0[0] + s0[0] * sh[0], b0[2] + s0[2] * sh[0], b0[1] + s0[1] * sh[1], b0[3] + s0[3] * sh[1]];
  const a1 = [b1[0] + s1[0] * sh[2], b1[2] + s1[2] * sh[2], b1[1] + s1[1] * sh[3], b1[3] + s1[3] * sh[3]];
  const G = [[a0[0], a0[1], h[0]], [a0[2], a0[3], h[1]], [a1[0], a1[1], h[2]], [a1[2], a1[3], h[3]]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const xs = [x0, x1, x2, x3];
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const norm = 1.79284291400159 - 0.85373472095314 * dot(G[k], G[k]);
    let m = Math.max(0.5 - dot(xs[k], xs[k]), 0); m *= m;
    sum += m * m * dot(G[k].map((v) => v * norm), xs[k]);
  }
  return 105 * sum;
}
// curl3 as in <noise>: the curl of three offset noise fields, central differences of size eps
export function curl3(p, eps = 0.01) {
  const n = (dx, dy, dz, o) => snoise3(p[0] + dx + o[0], p[1] + dy + o[1], p[2] + dz + o[2]);
  const o0 = [0, 0, 0], o1 = [31.7, 0, 0], o2 = [0, 57.3, 0], e = eps;
  const dfz_dy = n(0, e, 0, o2) - n(0, -e, 0, o2), dfy_dz = n(0, 0, e, o1) - n(0, 0, -e, o1);
  const dfx_dz = n(0, 0, e, o0) - n(0, 0, -e, o0), dfz_dx = n(e, 0, 0, o2) - n(-e, 0, 0, o2);
  const dfy_dx = n(e, 0, 0, o1) - n(-e, 0, 0, o1), dfx_dy = n(0, e, 0, o0) - n(0, -e, 0, o0);
  return [(dfz_dy - dfy_dz) / (2 * e), (dfx_dz - dfz_dx) / (2 * e), (dfy_dx - dfx_dy) / (2 * e)];
}
export const FLOWS = { constant: 0, curl: 1, noise: 2, vortex: 3, radial: 4 };
const DRIFT = [1, -0.6, 0.35];   // the direction a drifting flow moves through its noise
// the orient spec → numbers (shared by the CPU twin and the uniforms)
export function flowParams(orient = {}, where = 'orient') {
  const o = Array.isArray(orient) ? { flow: orient } : typeof orient === 'string' ? { flow: orient } : orient ?? {};
  const f = o.flow ?? 'constant';
  const kind = Array.isArray(f) ? FLOWS.constant : FLOWS[f];
  if (kind === undefined) throw new Error(`${where}.flow must be curl, noise, vortex, radial or a direction [x, y, z], got ${JSON.stringify(f)}`);
  const dir = Array.isArray(f) ? vec3(f, `${where}.flow`) : vec3(o.axis ?? [0, 1, 0], `${where}.axis`);
  if (Math.hypot(...dir) < 1e-12) throw new Error(`${where}: the direction / axis must not be zero`);
  return {
    kind, dir, scale: num(o.scale ?? 1, `${where}.scale`), drift: num(o.drift ?? 0, `${where}.drift`), planar: num(o.planar ?? 1, `${where}.planar`, { min: 0 }),
    center: vec3(o.center ?? o.at ?? [0, 0, 0], `${where}.center`), pull: num(o.pull ?? 0, `${where}.pull`), lift: num(o.lift ?? 0, `${where}.lift`),
    offset: vec3(o.offset ?? [0, 0, 0], `${where}.offset`),
  };
}
// the unit flow direction at p (the instance's axis), phase 0..1 through the loop
export function flowAt(p, orient, phase = 0) {
  const f = orient.kind != null ? orient : flowParams(orient);
  let v;
  if (f.kind === FLOWS.curl || f.kind === FLOWS.noise) {
    const w = f.drift * phase, q = [p[0] * f.scale + DRIFT[0] * w + f.offset[0], p[1] * f.scale + DRIFT[1] * w + f.offset[1], p[2] * f.scale + DRIFT[2] * w + f.offset[2]];
    v = f.kind === FLOWS.curl ? curl3(q, 0.01) : [snoise3(q[0], q[1], q[2]), snoise3(q[0] + 31.4, q[1], q[2]), snoise3(q[0], q[1] + 47.2, q[2])];
  } else if (f.kind === FLOWS.vortex) {
    const r = [p[0] - f.center[0], p[1] - f.center[1], p[2] - f.center[2]], l = Math.hypot(...f.dir), a = f.dir.map((x) => x / l);
    v = [a[1] * r[2] - a[2] * r[1], a[2] * r[0] - a[0] * r[2], a[0] * r[1] - a[1] * r[0]];   // round the axis
    for (let k = 0; k < 3; k++) v[k] += -f.pull * r[k] + f.lift * a[k];
  } else if (f.kind === FLOWS.radial) v = [p[0] - f.center[0], p[1] - f.center[1], p[2] - f.center[2]];
  else v = f.dir.slice();
  v[2] *= f.planar;
  const l = Math.hypot(...v);
  return l > 1e-12 ? v.map((x) => x / l) : [0, 1, 0];
}

// ---- placement and the GPU program ---------------------------------------------------------------------------------
export const MODES = { lattice: 0, box: 1, sphere: 2, shell: 3, points: 4, image: 5 };
const PLACE = packParams({
  u_mode: 0, u_points: 0, u_steps: 1, u_capsule: 0,
  n: [1, 1, 1], jitter: 0,
  lo: [-1, -1, -1], seed: 0,
  hi: [1, 1, 1], radius: 1,
  flow: [0, 1, 0, 1],          // kind, scale, drift offset (drift × phase), planar
  dir: [0, 1, 0, 0],           // direction / vortex axis, pull
  center: [0, 0, 0, 0],        // flow centre, lift
  offset: [0, 0, 0, 0],        // noise offset
  stream: [1, 0, 0.1, 0],      // steps, streamline length, element length, 0
  size: [0.05, 0.05, 0.05, 0], // capsule: radius, –, –; meshes: size x, (length along the flow), z
  color: [1, 1, 1, 1],
  shade: [0, 0, 0, 0],         // occlusion depth, strength, colour jitter, 0
  img: [2, 2, 0.5, 8],         // image size w, h, luma threshold, tries
  imgAt: [0, 0, 0, 0],         // image centre
});
export const INSTANCES_WGSL = /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
${PLACE.struct('Place')}
@group(0) @binding(0) var<uniform> U: Place;
struct Inst { m0: vec4f, m1: vec4f, m2: vec4f, m3: vec4f, col: vec4f };
@group(0) @binding(1) var<storage, read_write> OUT: array<Inst>;
@group(0) @binding(2) var<storage, read> PTS: array<vec4f>;
@group(0) @binding(3) var img: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;
const DRIFT = vec3f(1.0, -0.6, 0.35);

// the unit flow direction at p (instances.js flowAt is its twin)
fn flow_dir(p: vec3f) -> vec3f {
  let kind = u32(U.flow.x + 0.5);
  var v = U.dir.xyz;
  if (kind == 1u || kind == 2u) {
    let q = p * U.flow.y + DRIFT * U.flow.z + U.offset.xyz;
    if (kind == 1u) { v = curl3(q, 0.01); }
    else { v = vec3f(snoise3(q), snoise3(q + vec3f(31.4, 0.0, 0.0)), snoise3(q + vec3f(0.0, 47.2, 0.0))); }
  } else if (kind == 3u) {
    let r = p - U.center.xyz;
    let a = normalize(U.dir.xyz);
    v = cross(a, r) - U.dir.w * r + U.center.w * a;
  } else if (kind == 4u) {
    v = p - U.center.xyz;
  }
  v.z = v.z * U.flow.w;
  let l = length(v);
  return select(vec3f(0.0, 1.0, 0.0), v / l, l > 1e-12);
}
// the i-th point (w = 1 when it exists)
fn base_point(i: u32) -> vec4f {
  let mode = U.u_mode;
  let span = U.hi - U.lo;
  if (mode == 0u) {
    let n = vec3u(U.n + 0.5);
    let ijk = vec3u(i % n.x, (i / n.x) % n.y, i / (n.x * n.y));
    let t = select(vec3f(0.5), vec3f(ijk) / max(vec3f(n) - 1.0, vec3f(1.0)), n > vec3u(1u));
    let cell = span / max(vec3f(n) - 1.0, vec3f(1.0));
    let j = (rand3(vec3u(i, u32(U.seed), 17u)) - 0.5) * U.jitter * cell;
    return vec4f(U.lo + span * t + j, 1.0);
  }
  if (mode == 1u) { return vec4f(U.lo + span * rand3(vec3u(i, u32(U.seed), 3u)), 1.0); }
  if (mode == 2u || mode == 3u) {
    let r = rand3(vec3u(i, u32(U.seed), 5u));
    let d = sphere_dir(r.xy);
    let rad = select(U.radius * pow(r.z, 1.0 / 3.0), U.radius, mode == 3u);
    return vec4f((U.lo + U.hi) * 0.5 + d * rad, 1.0);
  }
  if (mode == 4u) { return vec4f(PTS[i].xyz, 1.0); }
  // an image: the first of a few seeded tries that lands on a bright pixel
  let tries = u32(U.img.w);
  for (var k = 0u; k < tries; k++) {
    let uv = rand2(vec2u(i * 64u + k, u32(U.seed) + 911u));
    let c = textureSampleLevel(img, smp, uv, 0.0);
    if (dot(c.rgb, vec3f(0.2126, 0.7152, 0.0722)) * c.a > U.img.z) {
      return vec4f(U.imgAt.xyz + vec3f((uv.x - 0.5) * U.img.x, (0.5 - uv.y) * U.img.y, 0.0), 1.0);
    }
  }
  return vec4f(U.imgAt.xyz, 0.0);
}
// how deep a point sits inside the placement volume (for the occlusion stand-in)
fn depth_inside(p: vec3f) -> f32 {
  let mode = U.u_mode;
  if (mode <= 1u) { let a = min(p - U.lo, U.hi - p); return min(a.x, min(a.y, a.z)); }
  if (mode == 2u || mode == 3u) { return U.radius - length(p - (U.lo + U.hi) * 0.5); }
  return 0.0;
}
// one instance: centre c, unit axis a (the mesh's +Y), half-length along it hl; X and Z from a basis round the axis
fn write_inst(k: u32, c: vec3f, a: vec3f, hl: f32, col: vec4f, live: bool) {
  let B = basis(a);
  var o: Inst;
  let on = select(0.0, 1.0, live);
  if (U.u_capsule == 1u) {
    o.m0 = vec4f(B[1] * U.size.x * on, 0.0); o.m1 = vec4f(a * hl * on, 0.0); o.m2 = vec4f(B[0] * U.size.x * on, 0.0);
  } else {
    o.m0 = vec4f(B[1] * U.size.x * on, 0.0); o.m1 = vec4f(a * 2.0 * hl * on, 0.0); o.m2 = vec4f(B[0] * U.size.z * on, 0.0);
  }
  o.m3 = vec4f(c, 1.0);
  o.col = col;
  OUT[k] = o;
}
@compute @workgroup_size(64) fn place(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= U.u_points) { return; }
  let bp = base_point(i);
  let p0 = bp.xyz;
  let live = bp.w > 0.5;
  // the colour: the base, darkened by depth inside the volume, with a little seeded variation
  let occ = 1.0 - U.shade.y * smoothstep(0.0, max(U.shade.x, 1e-6), depth_inside(p0));
  let jit = 1.0 - U.shade.z * rand1(i * 2654435761u + u32(U.seed));
  let col = vec4f(U.color.rgb * occ * jit, U.color.a);
  // a short streamline through the point: half its length back, then midpoint steps forward
  let steps = max(U.u_steps, 1u);
  let h = U.stream.y / f32(steps);
  var v = flow_dir(p0);
  var p = p0 - v * (0.5 * U.stream.y);
  for (var k = 0u; k < steps; k++) {
    let u = flow_dir(p + v * (0.5 * h));
    let q = p + u * h;
    write_inst(i * steps + k, (p + q) * 0.5, u, 0.5 * U.stream.z, col, live);
    p = q;
    v = u;
  }
}
`;

// the capsule's vertex shader: a unit capsule (radius 1, cylinder y in [-1, 1]) placed by the instance's columns
// (side × R, axis × H, side × R, centre): the cylinder stretches to 2H, the caps stay hemispheres of radius R
const CAPSULE_VS = /* wgsl */ `
@vertex fn vs(v: VIn) -> VOut {
  let R = length(v.m0.xyz);
  let H = length(v.m1.xyz);
  let ax = v.m1.xyz / max(H, 1e-12);
  let sx = v.m0.xyz / max(R, 1e-12);
  let sz = v.m2.xyz / max(length(v.m2.xyz), 1e-12);
  let ay = abs(v.pos.y);
  let yy = select(v.pos.y * H, sign(v.pos.y) * (H + (ay - 1.0) * R), ay > 1.0);
  let w = v.m3.xyz + sx * (v.pos.x * R) + sz * (v.pos.z * R) + ax * yy;
  var o: VOut;
  o.clip = F.viewProj * vec4f(w, 1.0);
  o.world = w;
  let n = sx * v.nrm.x + ax * v.nrm.y + sz * v.nrm.z;
  let l2 = dot(n, n);
  o.nrm = select(vec3f(0.0, 1.0, 0.0), n * inverseSqrt(l2), l2 > 1e-24);
  o.uv = v.uv; o.color = v.color; o.local = v.pos;
  return o;
}`;

// ---- the spec ------------------------------------------------------------------------------------------------------
const MESHES = {
  capsule: (o) => primitives.capsule(1, 2, o.segments ?? 20, o.rings ?? 6),
  sphere: (o) => primitives.sphere(0.5, o.segments ?? 24, o.rings ?? 16),
  icosphere: (o) => primitives.icosphere(0.5, o.subdivisions ?? 2),
  box: () => primitives.box(1, 1, 1),
  cylinder: (o) => primitives.cylinder(0.5, 1, o.segments ?? 20),
  cone: (o) => primitives.cone(0.5, 1, o.segments ?? 20),
  torus: (o) => primitives.torus(0.35, 0.15, o.segments ?? 48, o.rings ?? 16),
};
export const INSTANCES_DEFAULTS = {
  mesh: 'capsule', at: { lattice: [8, 8, 8], box: [-1, 1] }, orient: null, streamline: null, radius: 0.05, length: null, size: null,
  material: { albedo: [0.9, 0.9, 0.9], roughness: 0.3 }, lights: 'studio', env: null, color: [1, 1, 1, 1], colorJitter: 0, occlusion: null,
  cull: 'back', seed: 1, format: 'rgba16float', max: 4e6,
};
const meshOf = (m, where) => {
  const name = typeof m === 'string' ? m : m && typeof m === 'object' ? Object.keys(m).find((k) => k in MESHES) : null;
  if (!name) throw new Error(`${where}: mesh must be ${Object.keys(MESHES).join(', ')} (or { capsule: { segments, rings } }), got ${JSON.stringify(m)}`);
  return { name, opts: typeof m === 'object' ? m[name] ?? {} : {} };
};
const colorOf = (c) => { if (typeof c === 'string') { const h = c.replace('#', ''); const n = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)]; return n.map((x) => { const s = parseInt(x, 16) / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }); } return c; };

// placement → { mode, count, uniform values }
export function placementOf(at, where = 'at') {
  const a = typeof at === 'string' ? { image: at } : at ?? {};
  const box = (b) => {
    if (b == null) return [[-1, -1, -1], [1, 1, 1]];
    if (Array.isArray(b) && b.length === 2 && b.every(isNum)) return [[b[0], b[0], b[0]], [b[1], b[1], b[1]]];
    if (Array.isArray(b) && b.length === 2) return [vec3(b[0], `${where}.box[0]`), vec3(b[1], `${where}.box[1]`)];
    throw new Error(`${where}.box must be [min, max] or [[x0, y0, z0], [x1, y1, z1]], got ${JSON.stringify(b)}`);
  };
  if (a.lattice != null) {
    const n = Array.isArray(a.lattice) ? a.lattice : [a.lattice, a.lattice, a.lattice];
    if (n.length !== 3 || !n.every((v) => Number.isInteger(v) && v >= 1)) throw new Error(`${where}.lattice must be [nx, ny, nz] whole counts ≥ 1, got ${JSON.stringify(a.lattice)}`);
    const [lo, hi] = box(a.box);
    return { mode: MODES.lattice, count: n[0] * n[1] * n[2], n, lo, hi, jitter: num(a.jitter ?? 0, `${where}.jitter`, { min: 0 }) };
  }
  if (a.scatter != null) {
    const count = Math.round(num(a.scatter, `${where}.scatter`, { min: 0 }));
    if (a.sphere != null || a.shell != null) { const r = num(a.sphere ?? a.shell, `${where}.${a.sphere != null ? 'sphere' : 'shell'}`, { min: 0 }), c = vec3(a.center ?? [0, 0, 0], `${where}.center`); return { mode: a.shell != null ? MODES.shell : MODES.sphere, count, lo: c, hi: c, radius: r }; }
    const [lo, hi] = box(a.box);
    return { mode: MODES.box, count, lo, hi };
  }
  if (a.points != null) {
    const pts = list(a.points).map((p, i) => vec3(p, `${where}.points[${i}]`));
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    if (!pts.length) { lo = [0, 0, 0]; hi = [0, 0, 0]; }
    return { mode: MODES.points, count: pts.length, points: pts, lo, hi };
  }
  if (a.image != null) {
    const size = a.size ?? [2, 2];
    if (!Array.isArray(size) || size.length !== 2 || !size.every(isNum)) throw new Error(`${where}.size must be [w, h] world units, got ${JSON.stringify(size)}`);
    return { mode: MODES.image, count: Math.round(num(a.count ?? 2000, `${where}.count`, { min: 0 })), image: a.image, size, center: vec3(a.center ?? [0, 0, 0], `${where}.center`),
      threshold: num(a.threshold ?? 0.5, `${where}.threshold`), tries: Math.round(num(a.tries ?? 8, `${where}.tries`, { min: 1 })), lo: [0, 0, 0], hi: [0, 0, 0] };
  }
  throw new Error(`${where} needs lattice, scatter, points or image (e.g. { "lattice": [20, 20, 20], "box": [-1, 1] }), got ${JSON.stringify(at)}`);
}
// lights as data: "studio" | { studio: { distance, intensity } } | [{ key | fill | rim | point: [x, y, z], color, intensity },
//   { sun: [x, y, z] }, { spot: [x, y, z], target, cone }, { hemi: [sky, ground] }, { ambient: colour }]
export function lightsOf(spec, where = 'lights') {
  if (spec == null || spec === 'studio') return LIGHTS.studio();
  if (spec && typeof spec === 'object' && !Array.isArray(spec) && spec.studio) return LIGHTS.studio(spec.studio === true ? {} : spec.studio);
  return list(spec).map((l, i) => {
    const w = `${where}[${i}]`;
    for (const k of ['key', 'fill', 'rim', 'point']) if (l[k]) return LIGHTS[k](vec3(l[k], `${w}.${k}`), l.color ?? '#ffffff', num(l.intensity ?? (k === 'fill' ? 3 : 30), `${w}.intensity`, { min: 0 }));
    if (l.sun) return LIGHTS.sun(vec3(l.sun, `${w}.sun`), l.color ?? '#ffffff', num(l.intensity ?? 1, `${w}.intensity`, { min: 0 }));
    if (l.spot) return LIGHTS.spot(vec3(l.spot, `${w}.spot`), vec3(l.target ?? [0, 0, 0], `${w}.target`), l.color ?? '#ffffff', num(l.intensity ?? 20, `${w}.intensity`, { min: 0 }), num(l.cone ?? 30, `${w}.cone`, { min: 0 }));
    if (l.hemi) return LIGHTS.hemi(l.hemi[0], l.hemi[1]);
    if (l.ambient) return LIGHTS.ambient(l.ambient);
    throw new Error(`${w}: a light is { key | fill | rim | point | sun | spot: [x, y, z] } or { hemi: [sky, ground] } or { ambient: colour }, got ${JSON.stringify(l)}`);
  });
}
const materialOf = (m = {}) => ({ ...(m.preset ? MATERIAL_PRESETS[m.preset] ?? (() => { throw new Error(`material.preset must be one of ${Object.keys(MATERIAL_PRESETS).join(', ')}, got "${m.preset}"`); })() : {}), ...Object.fromEntries(Object.entries(m).filter(([k]) => k !== 'preset')) });

// all the numbers of a spec for the placement program
export function placeValues(o, place, phase = 0) {
  const f = flowParams(o.orient ?? 'constant');
  const cap = meshOf(o.mesh, 'mesh').name === 'capsule';
  const R = num(o.radius ?? 0.05, 'radius', { min: 0 });
  const st = o.streamline;
  const steps = st ? Math.max(1, Math.round(num(st.steps ?? 1, 'streamline.steps', { min: 1 }))) : 1;
  const L = st ? num(st.length ?? 0.2, 'streamline.length', { min: 0 }) : 0;
  const overlap = st ? num(st.overlap ?? 1, 'streamline.overlap', { min: 0 }) : 1;
  const size = o.size != null ? vec3(o.size, 'size') : [2 * R, num(o.length ?? 4 * R, 'length', { min: 0 }), 2 * R];
  // an element's length along the flow: a capsule's cylinder (tips minus the caps), another mesh's full size
  const elem = st ? (L / steps) * overlap : cap ? Math.max(0, num(o.length ?? 4 * R, 'length', { min: 0 }) - 2 * R) : size[1];
  const occ = o.occlusion ?? null;
  const col = colorOf(o.color ?? [1, 1, 1, 1]);
  return {
    u_mode: place.mode, u_points: place.count, u_steps: steps, u_capsule: cap ? 1 : 0,
    n: place.n ?? [1, 1, 1], jitter: place.jitter ?? 0, lo: place.lo, seed: (o.seed ?? 1) >>> 0, hi: place.hi, radius: place.radius ?? 1,
    flow: [f.kind, f.scale, f.drift * phase, f.planar], dir: [...f.dir, f.pull], center: [...f.center, f.lift], offset: [...f.offset, 0],
    stream: [steps, L, elem, 0], size: cap ? [R, R, R, 0] : [size[0], size[1], size[2], 0],
    color: [col[0], col[1], col[2], col[3] ?? 1], shade: [occ ? num(occ.depth ?? 0.1, 'occlusion.depth', { min: 0 }) : 0, occ ? num(occ.strength ?? 0.8, 'occlusion.strength', { min: 0 }) : 0, num(o.colorJitter ?? 0, 'colorJitter', { min: 0 }), 0],
    img: [place.size?.[0] ?? 2, place.size?.[1] ?? 2, place.threshold ?? 0.5, place.tries ?? 8], imgAt: [...(place.center ?? [0, 0, 0]), 0],
  };
}

export function instances(engine, opts = {}) { return new Instances(engine, opts); }

const KNOWN_KEYS = [...Object.keys(INSTANCES_DEFAULTS), 'label', 'note', 'id'];
function checkKeys(o, label) {
  for (const k of Object.keys(o)) if (!KNOWN_KEYS.includes(k)) throw new Error(`${label}: unknown key "${k}" (instances take ${KNOWN_KEYS.filter((x) => x !== 'format' && x !== 'label').join(', ')})`);
}

export class Instances {
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.label = opts.label ?? 'instances';
    checkKeys(opts, this.label);
    this.opts = { ...INSTANCES_DEFAULTS, ...opts };
    this.placeLayout = engine.layouts.get([{ buffer: 'uniform', dynamic: true, minSize: PLACE.size, visibility: 'compute' }, { buffer: 'storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { texture: 'float', visibility: 'compute' }, { sampler: 'filtering', visibility: 'compute' }], 'instances/place');
    this.dummy = new Texture(engine, { label: `${this.label}/no image`, width: 1, height: 1, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST });
    this.pointsBuf = null; this.instBuf = null; this.mesh = null; this.lit = null; this.dirty = true; this.placedPhase = null;
    this.build();
    // after a device loss the buffers come back empty: the points are written again and the placement re-runs
    engine.onRestore?.(() => { this.dirty = true; this.pipe = null; if (this.pts) engine.device.queue.writeBuffer(this.pointsBuf.gpu, GUARD, this.pts); });
  }
  // geometry: the mesh, the instance buffer, the points, the lit pipeline (only when those change)
  build() {
    const o = this.opts, e = this.engine;
    this.place = placementOf(o.at);
    const steps = o.streamline ? Math.max(1, Math.round(o.streamline.steps ?? 1)) : 1;
    this.count = this.place.count * steps;
    if (this.count > o.max) throw new Error(`${this.label}: ${this.count} instances is more than max (${o.max}); fewer points or steps, or raise max`);
    const mesh = meshOf(o.mesh, `${this.label}.mesh`);
    const meshKey = JSON.stringify(mesh);
    if (this.meshKey !== meshKey) { this.mesh?.destroy(); this.mesh = new Mesh(e, { label: `${this.label}/${mesh.name}`, ...MESHES[mesh.name](mesh.opts) }); this.meshKey = meshKey; this.capsule = mesh.name === 'capsule'; this.lit = null; }
    const bytes = GUARD + Math.max(1, this.count) * 80;
    if (!this.instBuf || this.instBuf.size < bytes) { this.instBuf?.destroy(); this.instBuf = new Buffer(e, { label: `${this.label}/instances`, size: bytes, usage: B.STORAGE | B.VERTEX | B.COPY_DST | B.COPY_SRC }); }
    const pts = new Float32Array(Math.max(1, this.place.points?.length ?? 1) * 4);
    (this.place.points ?? []).forEach((p, i) => pts.set([p[0], p[1], p[2], 1], i * 4));
    if (!this.pointsBuf || this.pointsBuf.size < GUARD + pts.byteLength) { this.pointsBuf?.destroy(); this.pointsBuf = new Buffer(e, { label: `${this.label}/points`, size: GUARD + pts.byteLength, usage: B.STORAGE | B.COPY_DST }); }
    this.pts = pts;
    e.device.queue.writeBuffer(this.pointsBuf.gpu, GUARD, pts);
    const look = JSON.stringify([o.env != null, o.cull, o.format, this.capsule]);
    if (!this.lit || this.litKey !== look) {
      this.lit = litPipeline(e, { label: `${this.label}/lit`, material: materialOf(o.material), lights: lightsOf(o.lights), env: o.env ?? null, cull: o.cull, targets: [o.format],
        vs: this.capsule ? CAPSULE_VS : null });
      this.litKey = look;
    } else this.lit.set({ material: materialOf(o.material), lights: lightsOf(o.lights), ...(o.env ? { env: o.env } : {}) });
    this._bg = null; this.dirty = true;
    this.stats = { points: this.place.count, instances: this.count, mesh: mesh.name, triangles: this.count * (this.mesh.indexCount / 3) };
  }
  // numbers move every frame (the placement re-runs on the GPU); counts, the mesh and the look's switches rebuild
  set(partial = {}) {
    if (!partial) return this;
    checkKeys(partial, this.label);
    const before = this.opts;
    this.opts = { ...this.opts, ...partial };
    if (partial.orient && before.orient && typeof partial.orient === 'object' && !Array.isArray(partial.orient) && typeof before.orient === 'object' && !Array.isArray(before.orient)) this.opts.orient = { ...before.orient, ...partial.orient };
    const counts = (o) => JSON.stringify([placementOf(o.at).count, o.streamline?.steps ?? 1, o.mesh, o.env != null, o.cull, o.at?.points?.length]);
    if (counts(before) !== counts(this.opts) || 'at' in partial) this.build();
    else {
      if ('material' in partial || 'lights' in partial || 'env' in partial) this.lit.set({ material: materialOf(this.opts.material), lights: lightsOf(this.opts.lights), ...(this.opts.env ? { env: this.opts.env } : {}) });
      this.dirty = true;
    }
    return this;
  }
  get timeDependent() { const f = flowParams(this.opts.orient ?? 'constant'); return f.drift !== 0 && (f.kind === FLOWS.curl || f.kind === FLOWS.noise); }

  // queue the placement (a compute pass) when anything moved
  placeOnGraph(graph, { phase = 0, ref = null } = {}) {
    const e = this.engine;
    const image = this.place.mode === MODES.image ? this.imageOf(ref) : null;
    if (!this.dirty && !image?.graph && !(this.timeDependent && phase !== this.placedPhase)) return;
    const values = placeValues(this.opts, this.place, phase);
    const u = e.uniform(PLACE.size); PLACE.write(u.f32, values, u.u32);
    this.pipe ??= e.shaders.computePipeline({ label: `${this.label}/place`, src: INSTANCES_WGSL, entry: 'place', layouts: [this.placeLayout] });
    const n = this.place.count;
    graph.compute(`instances: ${this.label}: place`, { sideEffects: true, reads: image?.graph ? [image] : [] }, (pass) => {
      const bg = makeBindGroup(e, this.placeLayout, [{ buffer: e.uniforms.buf, offset: 0, size: PLACE.size }, { buffer: this.instBuf, offset: GUARD, size: Math.max(1, this.count) * 80 },
        { buffer: this.pointsBuf, offset: GUARD, size: this.pointsBuf.size - GUARD }, image ?? this.dummy, e.samplers.linear], `${this.label}/place`);
      pass.setPipeline(this.pipe); pass.setBindGroup(0, bg, [u.offset]);
      if (n > 0) pass.dispatchWorkgroups(Math.ceil(n / 64));
    });
    this.dirty = false; this.placedPhase = phase;
  }
  imageOf(ref) {
    const src = this.place.image;
    if (typeof src !== 'string') return src?.texture ?? src;
    if (src[0] !== '@' || !ref) throw new Error(`${this.label}: at.image "${src}" must be "@name" of a layer or an image (in a document), or a texture`);
    return ref(src.slice(1));
  }
  // the instances drawn inside a pass with a depth attachment
  draw(pass) {
    if (!this.count) return;
    const m = this.mesh, buf = this.instBuf, count = this.count, e = this.engine;
    this.lit.draw(pass, { topology: m.topology, draw: (p) => {
      p.setVertexBuffer(0, m.vbo.gpu); p.setVertexBuffer(1, buf.gpu, GUARD);
      p.setIndexBuffer(m.ibo.gpu, 'uint32'); p.drawIndexed(m.indexCount, count);
      e.stats.draws++;
    } }, { gpu: buf.gpu, count });
  }
  // place (when needed) and draw into target over what is there; depth: a depth attachment { handle, load, clear } or a
  // depth handle (default: a fresh one)
  render(graph, { target, depth = null, load = 'load', clear = [0, 0, 0, 0], t = null, ref = null, name = null } = {}) {
    if (!target) throw new Error(`${this.label}.render: needs { target } (a graph texture handle)`);
    const phase = t?.phase ?? this.engine.clock?.phase ?? 0;
    this.placeOnGraph(graph, { phase, ref });
    const c = Array.isArray(clear) ? { r: clear[0] ?? 0, g: clear[1] ?? 0, b: clear[2] ?? 0, a: clear[3] ?? 1 } : clear;
    const d = depth?.handle ? { load: 'load', ...depth } : { handle: depth ?? graph.depthTexture(`${this.label}: z`), load: depth ? 'load' : 'clear', clear: 0 };
    graph.pass(name ?? `instances: ${this.label}`, { color: [{ handle: target, load, clear: c }], depth: d }, (pass) => this.draw(pass));
    return target;
  }
  // the instance records back from the GPU (tests, tools): Float32Array of count × 20 (matrix columns, colour)
  async readInstances() { return new Float32Array(await this.instBuf.read(GUARD, this.count * 80)); }
  describe() { return { type: 'instances', stats: this.stats, at: this.opts.at, orient: this.opts.orient, streamline: this.opts.streamline, mesh: this.opts.mesh }; }
  destroy() { this.instBuf?.destroy(); this.pointsBuf?.destroy(); this.mesh?.destroy(); this.dummy?.destroy(); }
}

// The document system: registerSystemType('instances', instancesSystem); depth: true (the document's shared depth).
// The camera is the document's; "@name" in at.image reads a layer or an image.
export function instancesSystem(ctx, spec, { name = 'instances' } = {}) {
  const { into, type, ...opts } = spec;
  const s = instances(ctx.engine, { label: name, ...opts });
  return {
    instances: s,
    depth: true,
    set(live) { if (live) { const { into: _i, type: _t, ...rest } = live; s.set(rest); } },
    render(graph, { target, depth = null, load = 'load', clear, t, ref }) { s.render(graph, { target, depth, load, clear, t, ref, name: `instances: ${name}` }); },
    describe: () => s.describe(),
    destroy: () => s.destroy(),
  };
}
