// Checks of the BVH on the CPU: every triangle in exactly one leaf, boxes contain their children and triangles, and a
// ray cast through the BVH finds the same nearest hit as brute force.
//   node projects/yas-y-background/test-bvh.mjs
import { SHAPE, buildSkin } from './geometry.js';
import { buildBVH } from './bvh.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) failed++; };
const skin = buildSkin(SHAPE);
const t0 = Date.now();
const bvh = buildBVH(skin.positions, skin.indices);
console.log(`     ${bvh.count} nodes, depth ${bvh.depth}, built in ${Date.now() - t0} ms`);
const N = bvh.nodes, U = new Uint32Array(N.buffer), P = skin.positions;
const seen = new Uint8Array(skin.indices.length / 3);
let bad = 0;
for (let i = 0; i < bvh.count; i++) {
  const cnt = U[i * 8 + 7];
  const lo = [N[i * 8], N[i * 8 + 1], N[i * 8 + 2]], hi = [N[i * 8 + 4], N[i * 8 + 5], N[i * 8 + 6]];
  const inside = (p) => p.every((v, k) => v >= lo[k] - 1e-6 && v <= hi[k] + 1e-6);
  if (cnt > 0) {
    const first = U[i * 8 + 3];
    for (let k = 0; k < cnt; k++) { const tr = bvh.tris.subarray((first + k) * 4, (first + k) * 4 + 4); seen[tr[3]]++; for (let c = 0; c < 3; c++) if (!inside([P[tr[c] * 3], P[tr[c] * 3 + 1], P[tr[c] * 3 + 2]])) bad++; }
  } else {
    for (const ch of [i + 1, U[i * 8 + 3]]) { const clo = [N[ch * 8], N[ch * 8 + 1], N[ch * 8 + 2]], chi = [N[ch * 8 + 4], N[ch * 8 + 5], N[ch * 8 + 6]]; if (!inside(clo) || !inside(chi)) bad++; }
  }
}
ok(seen.every((v) => v === 1), 'every triangle in exactly one leaf');
ok(bad === 0, `boxes contain their children and triangles (${bad} outside)`);

// rays: BVH traversal (the same flat loop as the GPU) against brute force
const tri = (t, o, d) => {
  const a = t[0] * 3, b = t[1] * 3, c = t[2] * 3;
  const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-12) return Infinity;
  const inv = 1 / det, s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv; if (u < 0 || u > 1) return Infinity;
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * inv; if (v < 0 || u + v > 1) return Infinity;
  const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv; return tt > 1e-6 ? tt : Infinity;
};
const slab = (i, o, inv, tmax) => {
  let t0 = 0, t1 = tmax;
  for (let k = 0; k < 3; k++) { let a = (N[i * 8 + k] - o[k]) * inv[k], b = (N[i * 8 + 4 + k] - o[k]) * inv[k]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
  return t0 <= t1;
};
let mism = 0, hits = 0;
for (let r = 0; r < 300; r++) {
  const o = [Math.sin(r) * 3, Math.cos(r * 1.3) * 3, 2.5], target = [Math.sin(r * 0.7) * 0.8, Math.cos(r * 0.9) * 1.2, 0];
  const d0 = [target[0] - o[0], target[1] - o[1], target[2] - o[2]], l = Math.hypot(...d0), d = d0.map((x) => x / l), inv = d.map((x) => 1 / x);
  let brute = Infinity; for (let t = 0; t < skin.indices.length / 3; t++) brute = Math.min(brute, tri(skin.indices.subarray(t * 3, t * 3 + 3), o, d));
  let best = Infinity; const st = [0];
  while (st.length) {
    const i = st.pop(); if (!slab(i, o, inv, best)) continue;
    const cnt = U[i * 8 + 7];
    if (cnt > 0) { const first = U[i * 8 + 3]; for (let k = 0; k < cnt; k++) best = Math.min(best, tri(bvh.tris.subarray((first + k) * 4, (first + k) * 4 + 3), o, d)); }
    else { st.push(U[i * 8 + 3]); st.push(i + 1); }
  }
  if (brute < Infinity) hits++;
  if (!(brute === best || Math.abs(brute - best) < 1e-6)) mism++;
}
ok(mism === 0, `BVH and brute force agree on 300 rays (${hits} hit the Y)`);
process.exit(failed ? 1 : 0);
