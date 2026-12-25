// The skin simulation: the Y's skin as a thin sheet, simulated on the GPU with extended position-based dynamics (XPBD,
// Macklin et al. 2016, with the "small steps" scheme of Macklin et al. 2019: many substeps, one solver pass each), the
// method film and game cloth use (Houdini Vellum is XPBD). Nothing is painted on: the wrinkles are buckling, the soft
// tubes are pressure, the return to the hard shape is the core taking the skin back.
//
// The physics, per substep (dt = 1 / (fps · substeps)):
//   predict   x* = x + dt · v + dt² · a, where a = the pressure (p · the vertex's area normal / its mass) and a weak
//             skeleton spring that holds each ring's centre where the hard shape had it (the outline stays put)
//   solve     Gauss–Seidel over constraint colours (no two constraints of one colour share a vertex: every pass is
//             race-free and the result does not depend on thread order, so a frame is the same every time):
//               stretch  the grid's edges round the bar and along it keep their rest length; the rest length grows
//                        by the slack (extra skin) when the core lets go, and the extra length has nowhere to go but
//                        out of the surface, so it buckles into wrinkles
//               shear    both diagonals of each quad, softer
//               bending  zero rest curvature with a little memory of the hard shape (weighted second differences
//                        along both grid lines, a quadratic bending energy, Bergou et al. 2006): together with the
//                        core's foundation stiffness it sets the wrinkle spacing, λ = 2π (B / K)^¼, the law of
//                        wrinkling skins on a soft foundation
//               poles    the cut ends' centre points, one thread per pole walking its ring
//               core     the hard shape as a foundation: a spring from every vertex to its rest place, stiff (a
//                        projection) while the core holds, released as a front across the Y, and taken back at the end,
//                        so the last frames are the rest shape exactly and the loop has no seam
//   velocity  v = (x − x_prev) / dt, damped
// The topology is the skin's grid (rings × points, two poles per layer): every constraint is found from a vertex's
// ring and point index, and every rest length and bending weight is read from the rest positions, so there are no
// constraint lists to build or upload.

import { Buffer, BufferUsage as B, makeBindGroup } from '../../lib/engine/resources.js';

const GUARD = 256;
const SLOT = 256;               // dynamic uniform offsets are 256-byte aligned

// the constraint passes of one substep, in order: [kind, colour]
//   0 stretch round the bar (j parity)   1 stretch along (r parity)   2 shear (diagonal family × r parity)
//   3 bending round (j mod 4)            4 bending along (r mod 3)
export const PASSES = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [2, 2], [2, 3], [3, 0], [3, 1], [3, 2], [3, 3], [4, 0], [4, 1], [4, 2]];

export const SIM_WGSL = /* wgsl */ `
struct Sim {
  topo: vec4u,            // points per ring M, layers, vertices, rings (all layers)
  l0: vec4u, l1: vec4u,   // per layer: first vertex, rings, pole A, pole B
  a: vec4f,               // time (s), dt, pressure (acceleration per unit area normal), skeleton stiffness
  b: vec4f,               // slack along, slack round, core stiffness when released, shape memory
  c: vec4f,               // firm (0 → 1 takes the skin back), velocity kept per substep, core shrink, release rise (s)
  d: vec4f,               // stretch compliance, shear compliance, bending compliance along, imperfection
  e: vec4f,               // bending compliance round, shape memory along (b.w is round), imperfection frequency, core contact margin
  f: vec4f,               // the core's own firm (its stiffness returns on a later curve than the slack and the pressure), cap rings, -, -
};
struct Pass { kc: vec4u };   // kind, colour
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<uniform> P: Pass;
@group(0) @binding(2) var<storage, read> REST: array<vec4f>;     // rest position, release time (s)
@group(0) @binding(3) var<storage, read> RESTN: array<vec4f>;    // rest normal, inverse mass
@group(0) @binding(4) var<storage, read_write> POS: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> PREV: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> VEL: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> RING: array<vec4f>;   // [0, rings): centres now; [rings, 2 rings): at rest
@group(0) @binding(8) var<storage, read_write> V: array<f32>;        // the skin's vertex buffer (stride 8)

struct Cell { L: vec4u, layer: u32, r: u32, j: u32, grid: bool };
fn cell(i: u32) -> Cell {
  var c: Cell; c.L = S.l0; c.layer = 0u;
  if (S.topo.y > 1u && i >= S.l1.x) { c.L = S.l1; c.layer = 1u; }
  let k = i - c.L.x;
  c.grid = k < c.L.y * S.topo.x;
  c.r = k / S.topo.x; c.j = k % S.topo.x;
  return c;
}
fn at(L: vec4u, r: u32, j: i32) -> u32 { let m = i32(S.topo.x); return L.x + r * S.topo.x + u32(((j % m) + m) % m); }
fn ring_id(layer: u32, r: u32) -> u32 { return select(r, S.l0.y + r, layer == 1u); }
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
// the material is never perfect, and buckling needs a seed: a smooth irregularity in the skin's rest length, like a
// sheet whose thickness varies gently (value noise over the rest shape, at S.e.z per unit length), in [-1, 1]. White
// noise per edge seeded grid-scale crinkles; a real sheet varies over distances, not per atom.
fn lattice(c: vec3f) -> f32 { let q = vec3u(vec3i(c) + vec3i(4096)); return f32(pcg((q.x * 73856093u) ^ pcg((q.y * 19349663u) ^ pcg(q.z * 83492791u)))) / 2147483648.0 - 1.0; }
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let x00 = mix(lattice(i), lattice(i + vec3f(1.0, 0.0, 0.0)), u.x);
  let x10 = mix(lattice(i + vec3f(0.0, 1.0, 0.0)), lattice(i + vec3f(1.0, 1.0, 0.0)), u.x);
  let x01 = mix(lattice(i + vec3f(0.0, 0.0, 1.0)), lattice(i + vec3f(1.0, 0.0, 1.0)), u.x);
  let x11 = mix(lattice(i + vec3f(0.0, 1.0, 1.0)), lattice(i + vec3f(1.0, 1.0, 1.0)), u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}
fn flaw(a: u32, b: u32) -> f32 { return vnoise((REST[a].xyz + REST[b].xyz) * (0.5 * S.e.z)); }
// how far this vertex's core has let go: 0 hard, 1 released; the front passes at the vertex's release time
fn released(i: u32) -> f32 { let t0 = REST[i].w; return smoothstep(t0, t0 + S.c.w, S.a.x); }
fn soft(i: u32) -> f32 { return released(i) * (1.0 - S.c.x); }

fn dist(a: u32, b: u32, slack: f32, alpha: f32) {
  let xa = POS[a].xyz; let xb = POS[b].xyz;
  let wa = RESTN[a].w; let wb = RESTN[b].w;
  let dv = xa - xb; let l = length(dv);
  if (l < 1e-9) { return; }
  let rest = length(REST[a].xyz - REST[b].xyz) * (1.0 + slack);
  let C = l - rest;
  let dl = -C / (wa + wb + alpha / (S.a.y * S.a.y));
  let n = dv / l;
  POS[a] = vec4f(xa + n * (wa * dl), 0.0);
  POS[b] = vec4f(xb - n * (wb * dl), 0.0);
}
// bending: the weighted second difference across b (a, b, c consecutive on a grid line), against mu × its rest value
fn bend(a: u32, b: u32, c: u32, mu: f32, alpha: f32) {
  let Xa = REST[a].xyz; let Xb = REST[b].xyz; let Xc = REST[c].xyz;
  let ga = 1.0 / max(length(Xa - Xb), 1e-6); let gc = 1.0 / max(length(Xc - Xb), 1e-6); let gb = -(ga + gc);
  let xa = POS[a].xyz; let xb = POS[b].xyz; let xc = POS[c].xyz;
  let C = ga * xa + gb * xb + gc * xc - mu * (ga * Xa + gb * Xb + gc * Xc);
  let wa = RESTN[a].w; let wb = RESTN[b].w; let wc = RESTN[c].w;
  let W = ga * ga * wa + gb * gb * wb + gc * gc * wc;
  let dl = -C / (W + alpha / (S.a.y * S.a.y));
  POS[a] = vec4f(xa + dl * (ga * wa), 0.0);
  POS[b] = vec4f(xb + dl * (gb * wb), 0.0);
  POS[c] = vec4f(xc + dl * (gc * wc), 0.0);
}

// ring centres of the current state (PREV holds it between substeps): one thread per ring
@compute @workgroup_size(64) fn rings(@builtin(global_invocation_id) g: vec3u) {
  let q = g.x;
  if (q >= S.topo.w) { return; }
  var L = S.l0; var r = q;
  if (q >= S.l0.y) { L = S.l1; r = q - S.l0.y; }
  var acc = vec3f(0.0);
  for (var j = 0u; j < S.topo.x; j++) { acc += PREV[L.x + r * S.topo.x + j].xyz; }
  RING[q] = vec4f(acc / f32(S.topo.x), 0.0);
}

// predict: pressure along the area normal (from the current state's neighbours) and the skeleton spring
@compute @workgroup_size(64) fn predict(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= S.topo.z) { return; }
  let c = cell(i); let L = c.L;
  let x = PREV[i].xyz;
  var an = vec3f(0.0);       // the area vector of this vertex's share of the surface
  var rid = 0u;
  if (c.grid) {
    let r = c.r; let j = i32(c.j);
    let pv = select(at(L, r - 1u, j), L.z, r == 0u);
    let nx = select(at(L, r + 1u, j), L.w, r == L.y - 1u);
    an = cross(PREV[at(L, r, j + 1)].xyz - PREV[at(L, r, j - 1)].xyz, PREV[nx].xyz - PREV[pv].xyz) * 0.25;
    rid = ring_id(c.layer, r);
  } else {
    let r = select(L.y - 1u, 0u, i == L.z);
    var acc = vec3f(0.0);
    for (var j = 0; j < i32(S.topo.x); j++) { acc += cross(PREV[at(L, r, j)].xyz - x, PREV[at(L, r, j + 1)].xyz - x); }
    an = select(-acc, acc, i == L.z) / 6.0;
    rid = ring_id(c.layer, r);
  }
  let w = RESTN[i].w;
  let acc = S.a.z * an * w + S.a.w * (RING[S.topo.w + rid].xyz - RING[rid].xyz);
  let v = VEL[i].xyz + acc * S.a.y;
  POS[i] = vec4f(x + v * S.a.y, 0.0);
}

// one colour of one constraint kind: a thread per grid vertex, the ones that anchor a constraint of this colour act
@compute @workgroup_size(64) fn solve(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= S.topo.z) { return; }
  let c = cell(i);
  if (!c.grid) { return; }
  let L = c.L; let r = c.r; let j = i32(c.j);
  let kind = P.kc.x; let col = P.kc.y;
  let si = soft(i);
  // the slack is extra skin on the bar; the cut faces (their flat rings, the rounded edge, the pole) stay taut: extra
  // radial length on a flat end face only puckers its dense centre into a knot
  let cap = u32(S.f.y);
  let bar0 = r >= cap && r + cap < L.y;                 // this ring is on the bar
  let bar1 = r + 1u >= cap && r + 1u + cap < L.y;       // and the next one
  if (kind == 0u) {                                     // stretch round the bar
    if ((c.j & 1u) != col) { return; }
    let b = at(L, r, j + 1); let s = 0.5 * (si + soft(b)) * select(0.0, 1.0, bar0);
    dist(i, b, (S.b.y + S.d.w * flaw(i, b)) * s, S.d.x);
  } else if (kind == 1u) {                              // stretch along the bar
    if (r + 1u >= L.y || (r & 1u) != col) { return; }
    let b = at(L, r + 1u, j); let s = 0.5 * (si + soft(b)) * select(0.0, 1.0, bar0 && bar1);
    dist(i, b, (S.b.x + S.d.w * flaw(i, b)) * s, S.d.x);
  } else if (kind == 2u) {                              // shear: the two diagonals of each quad
    if (r + 1u >= L.y || (r & 1u) != (col & 1u)) { return; }
    let b = at(L, r + 1u, select(j - 1, j + 1, col < 2u)); let s = 0.5 * (si + soft(b)) * select(0.0, 1.0, bar0 && bar1);
    dist(i, b, 0.5 * (S.b.x + S.b.y) * s, S.d.y);
  } else if (kind == 3u) {                              // bending round the bar
    if ((c.j & 3u) != col) { return; }
    // the cut faces keep the curvature they were built with (an end panel: less memory would ask its tiny inner rings
    // to flatten, which only stretching can give)
    let a = at(L, r, j - 1); let b = at(L, r, j + 1);
    bend(a, i, b, select(1.0, mix(1.0, S.b.w, si), bar0), S.e.x);
  } else {                                              // bending along the bar
    if (r == 0u || r + 1u >= L.y || (r % 3u) != col) { return; }
    let a = at(L, r - 1u, j); let b = at(L, r + 1u, j);
    bend(a, i, b, select(1.0, mix(1.0, S.e.y, si), bar0), S.d.z);
  }
}

// the cut ends' centre points: each pole holds its ring, one thread per pole (every edge touches the pole)
@compute @workgroup_size(4) fn poles(@builtin(global_invocation_id) g: vec3u) {
  let q = g.x;
  if (q >= S.topo.y * 2u) { return; }
  let L = select(S.l0, S.l1, q >= 2u);
  let isA = (q & 1u) == 0u;
  let p = select(L.w, L.z, isA);
  let r = select(L.y - 1u, 0u, isA);
  for (var j = 0u; j < S.topo.x; j++) {
    let b = L.x + r * S.topo.x + j;
    dist(p, b, 0.0, S.d.x);
  }
}

// the core: each vertex pulled to its rest place (shrunk a little along its normal while the skin is slack: the skin is
// vacuumed onto a core it no longer fits); stiffness by how far the core has let go, interpolated on a log scale, and
// a plain projection where it holds, so the hard shape is exact
@compute @workgroup_size(64) fn core(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= S.topo.z) { return; }
  let si = soft(i);
  let X = REST[i].xyz - RESTN[i].xyz * (S.c.z * si);
  if (si <= 0.0) { POS[i] = vec4f(X, 0.0); return; }
  let k = exp(mix(log(1e9), log(S.b.z), released(i) * (1.0 - S.f.x)));
  let kd = k * S.a.y * S.a.y;
  var y = mix(POS[i].xyz, X, kd / (1.0 + kd));
  // the core is solid: the skin cannot sink into it (a contact against the core's surface, taken locally as the plane
  // through the rest point; the margin S.e.w lets the soft skin settle a little inside the hard shape's corners), so
  // extra skin can only buckle outward, into round folds, the way a sleeve bunches on an arm
  let N = RESTN[i].xyz;
  let d = dot(y - REST[i].xyz, N);
  let lim = -S.e.w * si;
  if (d < lim) { y -= N * (d - lim); }
  POS[i] = vec4f(y, 0.0);
}

// the end of a substep: velocity from the move, damped; the state kept for the next substep
@compute @workgroup_size(64) fn finish(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= S.topo.z) { return; }
  let x = POS[i].xyz;
  let v = (x - PREV[i].xyz) / S.a.y * S.c.y;
  VEL[i] = vec4f(select(v, vec3f(0.0), soft(i) <= 0.0), 0.0);
  PREV[i] = vec4f(x, 0.0);
}

// the positions into the skin's vertex buffer (the normal pass, the BVH refit, the tracer and the raster read it there)
@compute @workgroup_size(64) fn publish(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= S.topo.z) { return; }
  let x = POS[i].xyz; let b = i * 8u;
  V[b] = x.x; V[b + 1u] = x.y; V[b + 2u] = x.z;
}
`;

// the BVH refit: every node's box from its triangles (leaves) or its children (inner nodes), one level per dispatch,
// deepest first; the topology never changes, only the boxes
export const REFIT_WGSL = /* wgsl */ `
struct RF { lv: vec4u };   // first, count
@group(0) @binding(0) var<uniform> R: RF;
@group(0) @binding(1) var<storage, read> V: array<f32>;
@group(0) @binding(2) var<storage, read> TRIS: array<vec4u>;
@group(0) @binding(3) var<storage, read> LEVEL: array<u32>;
@group(0) @binding(4) var<storage, read_write> NODES: array<vec4f>;
fn vp(i: u32) -> vec3f { let b = i * 8u; return vec3f(V[b], V[b + 1u], V[b + 2u]); }
@compute @workgroup_size(64) fn refit(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= R.lv.y) { return; }
  let ni = LEVEL[R.lv.x + g.x];
  let lo0 = NODES[ni * 2u]; let hi0 = NODES[ni * 2u + 1u];
  let a = bitcast<u32>(lo0.w); let cnt = bitcast<u32>(hi0.w);
  var lo = vec3f(1e30); var hi = vec3f(-1e30);
  if (cnt > 0u) {
    for (var k = 0u; k < cnt; k++) {
      let t = TRIS[a + k];
      let p0 = vp(t.x); let p1 = vp(t.y); let p2 = vp(t.z);
      lo = min(lo, min(p0, min(p1, p2))); hi = max(hi, max(p0, max(p1, p2)));
    }
  } else {
    lo = min(NODES[(ni + 1u) * 2u].xyz, NODES[a * 2u].xyz);
    hi = max(NODES[(ni + 1u) * 2u + 1u].xyz, NODES[a * 2u + 1u].xyz);
  }
  NODES[ni * 2u] = vec4f(lo, lo0.w); NODES[ni * 2u + 1u] = vec4f(hi, hi0.w);
}
`;

// per vertex: the area it carries (a third of each triangle it touches), for its mass
function vertexAreas(skin) {
  const P = skin.positions, I = skin.indices, A = new Float64Array(skin.count);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    A[I[t]] += area / 3; A[I[t + 1]] += area / 3; A[I[t + 2]] += area / 3;
  }
  return A;
}

// the simulation's GPU state and its passes.
//   createSim(e, skin, normals, verts, release) → sim with .reset(graph), .step(graph, frameStates), .frame
// release: { start, spread, rise, dir: [x, y], jitter } — the front along which the core lets go
export function createSim(e, skin, normals, verts, release, { substeps = 16, fps = 30 } = {}) {
  const n = skin.count, M = skin.M;
  const nRings = skin.layers.reduce((s, l) => s + l.rings, 0);
  // rest positions and the release time per vertex: a front sweeping across the Y along `dir` (from its far side),
  // with a little per-vertex scatter so it never reads as a straight line
  const rest = new Float32Array(n * 4), restN = new Float32Array(n * 4);
  const [dx, dy] = release.dir, dl = Math.hypot(dx, dy);
  let dmin = Infinity, dmax = -Infinity;
  for (let i = 0; i < n; i++) { const d = (skin.positions[i * 3] * dx + skin.positions[i * 3 + 1] * dy) / dl; if (d < dmin) dmin = d; if (d > dmax) dmax = d; }
  const hash = (i) => { let x = (i * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
  const areas = vertexAreas(skin);
  let meanA = 0; for (let i = 0; i < n; i++) meanA += areas[i]; meanA /= n;
  for (let i = 0; i < n; i++) {
    const x = skin.positions[i * 3], y = skin.positions[i * 3 + 1];
    const u = (dmax - (x * dx + y * dy) / dl) / (dmax - dmin);
    rest.set([x, y, skin.positions[i * 3 + 2], release.start + release.spread * u + release.jitter * (hash(i) - 0.5)], i * 4);
    // mass by area, with a floor of a quarter of the mean: the cut faces' innermost rings and poles carry almost no
    // area, and a near-massless pole tied to 104 of them only jumps between its constraints and never settles
    restN.set([normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2], meanA / Math.max(areas[i], meanA * 0.25)], i * 4);
  }
  // rest ring centres
  const ring = new Float32Array(nRings * 2 * 4);
  let q = 0;
  for (const L of skin.layers) for (let r = 0; r < L.rings; r++, q++) {
    let sx = 0, sy = 0, sz = 0;
    for (let j = 0; j < M; j++) { const v = (L.offset + r * M + j) * 3; sx += skin.positions[v]; sy += skin.positions[v + 1]; sz += skin.positions[v + 2]; }
    ring.set([sx / M, sy / M, sz / M, 0], (nRings + q) * 4);
  }
  const vb = (label, data, usage = B.STORAGE | B.COPY_DST | B.COPY_SRC) => {
    const buf = new Buffer(e, { label, size: GUARD + data.byteLength, usage });
    buf.write(data, GUARD);
    return buf;
  };
  const bytes = n * 16;
  const restBuf = vb('sim/rest', rest), restNBuf = vb('sim/rest-normal', restN);
  const pos = vb('sim/pos', rest), prev = vb('sim/prev', rest), vel = vb('sim/vel', new Float32Array(n * 4)), ringBuf = vb('sim/rings', ring);
  // the uniforms: a slot per substep (time moves) and a slot per constraint pass
  const simU = new Buffer(e, { label: 'sim/params', size: SLOT * substeps, usage: B.UNIFORM | B.COPY_DST });
  const passU = new Buffer(e, { label: 'sim/passes', size: SLOT * PASSES.length, usage: B.UNIFORM | B.COPY_DST });
  const passData = new Uint32Array(SLOT / 4 * PASSES.length);
  PASSES.forEach(([k, c], s) => passData.set([k, c, 0, 0], s * SLOT / 4));
  const S = { uniform: 'uniform', ro: 'read-only-storage', rw: 'storage' };
  const layout = e.layouts.get([
    { buffer: S.uniform, visibility: 'compute', dynamic: true }, { buffer: S.uniform, visibility: 'compute', dynamic: true },
    { buffer: S.ro, visibility: 'compute' }, { buffer: S.ro, visibility: 'compute' },
    { buffer: S.rw, visibility: 'compute' }, { buffer: S.rw, visibility: 'compute' }, { buffer: S.rw, visibility: 'compute' }, { buffer: S.rw, visibility: 'compute' },
    { buffer: S.rw, visibility: 'compute' }], 'sim');
  const pipe = (entry) => e.shaders.computePipeline({ label: `sim/${entry}`, src: SIM_WGSL, entry, layouts: [layout] });
  const P = { rings: pipe('rings'), predict: pipe('predict'), solve: pipe('solve'), poles: pipe('poles'), core: pipe('core'), finish: pipe('finish'), publish: pipe('publish') };
  const vertBytes = n * 32;
  const bg = makeBindGroup(e, layout, [{ buffer: simU, offset: 0, size: 144 }, { buffer: passU, offset: 0, size: 16 },
    { buffer: restBuf, offset: GUARD, size: bytes }, { buffer: restNBuf, offset: GUARD, size: bytes },
    { buffer: pos, offset: GUARD, size: bytes }, { buffer: prev, offset: GUARD, size: bytes }, { buffer: vel, offset: GUARD, size: bytes },
    { buffer: ringBuf, offset: GUARD, size: ring.byteLength }, { buffer: verts, offset: GUARD, size: vertBytes }], 'sim');

  const dt = 1 / fps / substeps;
  const wg = Math.ceil(n / 64), wgRings = Math.ceil(nRings / 64);
  const L0 = skin.layers[0], L1 = skin.layers[1] ?? skin.layers[0];
  const topo = new Uint32Array([M, skin.layers.length, n, nRings, L0.offset, L0.rings, L0.poleA, L0.poleB, L1.offset, L1.rings, L1.poleA, L1.poleB]);

  const sim = {
    frame: -1, n, nRings, substeps, dt, meanA, pos, prev, vel, rest: restBuf, restN: restNBuf, ring: ringBuf, bytes,
    // back to the hard shape at rest (frame 0)
    reset(graph) {
      graph.transfer('sim: reset', { sideEffects: true }, (enc) => {
        enc.copyBufferToBuffer(restBuf.gpu, GUARD, pos.gpu, GUARD, bytes);
        enc.copyBufferToBuffer(restBuf.gpu, GUARD, prev.gpu, GUARD, bytes);
        enc.clearBuffer(vel.gpu, GUARD, bytes);
      });
      sim.frame = 0;
      sim.publish(graph);
    },
    publish(graph) {
      passU.write(passData);
      graph.compute('sim: publish', { sideEffects: true }, (pass) => {
        pass.setPipeline(P.publish); pass.setBindGroup(0, bg, [0, 0]); pass.dispatchWorkgroups(wg);
      });
    },
    // one animation frame forward: `at(sec)` gives the skin's timeline numbers at any time
    step(graph, at) {
      const t0 = sim.frame / fps;
      const u = new Float32Array(SLOT / 4 * substeps), uu = new Uint32Array(u.buffer);
      for (let s = 0; s < substeps; s++) {
        const time = t0 + (s + 1) * dt, k = at(time), o = s * SLOT / 4;
        uu.set(topo, o);
        u.set([time, dt, k.pressure / meanA, k.kAnchor], o + 12);
        u.set([k.slackA, k.slackR, k.kSoft, k.memory], o + 16);
        u.set([k.firm, Math.exp(-k.damp * dt), k.shrink, release.rise], o + 20);
        u.set([k.stretchC, k.shearC, k.bendC, k.imperfect], o + 24);
        u.set([k.bendRoundC, k.memoryAlong, k.flawFreq, k.contact], o + 28);
        u.set([k.firmCore, skin.cap ?? 0, 0, 0], o + 32);
      }
      simU.write(u);
      passU.write(passData);
      graph.compute(`sim: frame ${sim.frame + 1}`, { sideEffects: true }, (pass) => {
        for (let s = 0; s < substeps; s++) {
          const so = s * SLOT;
          pass.setPipeline(P.rings); pass.setBindGroup(0, bg, [so, 0]); pass.dispatchWorkgroups(wgRings);
          pass.setPipeline(P.predict); pass.dispatchWorkgroups(wg);
          pass.setPipeline(P.solve);
          for (let c = 0; c < PASSES.length; c++) { pass.setBindGroup(0, bg, [so, c * SLOT]); pass.dispatchWorkgroups(wg); }
          pass.setBindGroup(0, bg, [so, 0]);
          pass.setPipeline(P.poles); pass.dispatchWorkgroups(1);
          pass.setPipeline(P.core); pass.dispatchWorkgroups(wg);
          pass.setPipeline(P.finish); pass.dispatchWorkgroups(wg);
        }
        pass.setPipeline(P.publish); pass.dispatchWorkgroups(wg);
      });
      sim.frame++;
    },
    // tests and tools: the state read back, with checks (no NaN, distance from rest, the worst edge strain, a hash)
    async check() {
      const [pb, rb] = await Promise.all([pos.read(GUARD, bytes), restBuf.read(GUARD, bytes)]);
      const p = new Float32Array(pb), x = new Float32Array(rb), bits = new Uint32Array(pb);
      let nan = 0, maxDev = 0, sumDev = 0, hashv = 2166136261;
      for (let i = 0; i < n; i++) {
        const dx0 = p[i * 4] - x[i * 4], dy0 = p[i * 4 + 1] - x[i * 4 + 1], dz0 = p[i * 4 + 2] - x[i * 4 + 2];
        if (!Number.isFinite(dx0 + dy0 + dz0)) nan++;
        const d = Math.hypot(dx0, dy0, dz0); sumDev += d; if (d > maxDev) maxDev = d;
        for (let k = 0; k < 3; k++) { hashv ^= bits[i * 4 + k]; hashv = Math.imul(hashv, 16777619) >>> 0; }
      }
      // edge strain round and along the grid (and to the poles), with where the worst one is. Relative strain only on
      // edges of real length (≥ 0.005: the cut faces' innermost rings have edges of 0.0003 and the inside of a sharp
      // mitre 0.003, where a strain of 1–3 is a millimetre, under a pixel); every edge's absolute error is maxAbs
      let maxStrain = 0, minStrain = 0, maxAbs = 0, where = null, devWhere = null;
      const edge = (a, b, tag) => {
        const l = Math.hypot(p[a * 4] - p[b * 4], p[a * 4 + 1] - p[b * 4 + 1], p[a * 4 + 2] - p[b * 4 + 2]);
        const l0 = Math.hypot(x[a * 4] - x[b * 4], x[a * 4 + 1] - x[b * 4 + 1], x[a * 4 + 2] - x[b * 4 + 2]);
        if (Math.abs(l - l0) > maxAbs) maxAbs = Math.abs(l - l0);
        if (l0 < 0.005) return;
        const s = l / l0 - 1; if (s > maxStrain) { maxStrain = s; where = { ...tag, l0 }; } if (s < minStrain) minStrain = s;
      };
      skin.layers.forEach((L, li) => {
        for (let r = 0; r < L.rings; r++) for (let j = 0; j < M; j++) {
          const a = L.offset + r * M + j;
          edge(a, L.offset + r * M + ((j + 1) % M), { layer: li, r, j, dir: 'round', of: L.rings });
          if (r + 1 < L.rings) edge(a, L.offset + (r + 1) * M + j, { layer: li, r, j, dir: 'along', of: L.rings });
        }
        for (let j = 0; j < M; j++) { edge(L.poleA, L.offset + j, { layer: li, r: -1, j, dir: 'pole A' }); edge(L.poleB, L.offset + (L.rings - 1) * M + j, { layer: li, r: L.rings, j, dir: 'pole B' }); }
      });
      let md = 0;
      skin.layers.forEach((L, li) => { for (let k = 0; k < L.rings * M + 2; k++) { const i = L.offset + k; const d = Math.hypot(p[i * 4] - x[i * 4], p[i * 4 + 1] - x[i * 4 + 1], p[i * 4 + 2] - x[i * 4 + 2]); if (d > md) { md = d; devWhere = { layer: li, r: Math.floor(k / M), j: k % M, of: L.rings }; } } });
      return { frame: sim.frame, nan, maxDev, meanDev: sumDev / n, maxStrain, minStrain, maxAbs, where, devWhere, hash: hashv.toString(16) };
    },
  };
  return sim;
}

// the BVH refit's GPU state: levels in a buffer, a uniform slot per level
export function createRefit(e, bvh, nodesBuf, trisBuf, verts, vertBytes) {
  const flat = [], slots = [];
  for (const lv of bvh.levels) { slots.push([flat.length, lv.length]); flat.push(...lv); }
  const levels = new Uint32Array(flat);
  const levelBuf = new Buffer(e, { label: 'pt/levels', size: GUARD + levels.byteLength, usage: B.STORAGE | B.COPY_DST });
  levelBuf.write(levels, GUARD);
  const ud = new Uint32Array(SLOT / 4 * slots.length);
  slots.forEach(([f, c], s) => ud.set([f, c, 0, 0], s * SLOT / 4));
  const uBuf = new Buffer(e, { label: 'pt/refit', size: ud.byteLength, usage: B.UNIFORM | B.COPY_DST });
  const layout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute', dynamic: true }, { buffer: 'read-only-storage', visibility: 'compute' },
    { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'storage', visibility: 'compute' }], 'pt/refit');
  const pipe = e.shaders.computePipeline({ label: 'pt/refit', src: REFIT_WGSL, entry: 'refit', layouts: [layout] });
  const bg = makeBindGroup(e, layout, [{ buffer: uBuf, offset: 0, size: 16 }, { buffer: verts, offset: GUARD, size: vertBytes },
    { buffer: trisBuf, offset: GUARD, size: bvh.tris.byteLength }, { buffer: levelBuf, offset: GUARD, size: levels.byteLength },
    { buffer: nodesBuf, offset: GUARD, size: bvh.nodes.byteLength }], 'pt/refit');
  return {
    run(graph) {
      uBuf.write(ud);
      graph.compute('pt: refit', { sideEffects: true }, (pass) => {
        pass.setPipeline(pipe);
        slots.forEach(([, c], s) => { pass.setBindGroup(0, bg, [s * SLOT]); pass.dispatchWorkgroups(Math.ceil(c / 64)); });
      });
    },
  };
}
