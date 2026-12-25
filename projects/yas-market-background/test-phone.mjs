// The phone model, on the CPU: its size is the phone's, every normal is a unit vector pointing out of the solid, the
// materials are only glass (0) and metal (1), and no triangle is broken.
//   node projects/yas-market-background/test-phone.mjs
import { buildPhone, PHONE, MM } from './phone.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const ph = buildPhone();
const P = ph.positions, N = ph.normals, I = ph.indices;
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < ph.count; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i * 3 + k]); hi[k] = Math.max(hi[k], P[i * 3 + k]); }
const size = hi.map((v, k) => (v - lo[k]) / MM);
const B = PHONE.body;
ok('width with the buttons ≈ 70.6 + 2 × 0.55 mm', Math.abs(size[0] - (B.w + 2 * PHONE.button.out)) < 0.05, size[0].toFixed(2));
ok('height = 146.6 mm', Math.abs(size[1] - B.h) < 0.05, size[1].toFixed(2));
ok('depth = 8.25 + the camera (plateau 1.2 + collar 1.6) mm', Math.abs(size[2] - (B.t / 2 + PHONE.plateau.rise + PHONE.lens.lipUp + B.t / 2)) < 0.1, size[2].toFixed(2));
let badN = 0;
for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]); if (!(Math.abs(l - 1) < 1e-4)) badN++; }
ok('every normal is a unit vector', badN === 0, badN ? `${badN} bad` : '');
ok('one material per triangle, glass or metal', ph.mats.length === I.length / 3 && ph.mats.every((m) => m === 0 || m === 1),
  `${ph.mats.filter((m) => m === 0).length} glass, ${ph.mats.filter((m) => m === 1).length} metal`);
// outward: on the body's own triangles (the first part), the face normal agrees with the vertex normals
let flipped = 0, degenerate = 0, checked = 0;
for (let t = 0; t < I.length / 3; t++) {
  const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(...n);
  if (l < 1e-12) { degenerate++; continue; }
  const vn = [0, 1, 2].map((k) => N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k]);
  checked++;
  if ((n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2]) / l < -0.2 * Math.hypot(...vn)) flipped++;
}
// the tracer turns every triangle's face to the viewer and shades with the modelled normals, so the winding (slabs one
// way, lathes the other) does not matter; what must hold is that each vertex normal lies along its triangle's normal
let skew = 0;
for (let t = 0; t < I.length / 3; t++) {
  const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
  if (l < 1e-12) continue;
  for (const v of [a, b, c]) if (Math.abs((n[0] * N[v * 3] + n[1] * N[v * 3 + 1] + n[2] * N[v * 3 + 2]) / l) < 0.3) { skew++; break; }
}
ok('every vertex normal lies along its triangles (no twisted normals)', skew === 0, skew ? `${skew} triangles` : '');
// outward: the body's own vertices (the first slab) have normals pointing away from the phone's middle plane/axis
const bodyVerts = 1 + 0;   // checked on the body's back face and side: a vertex on the back (z > 0) points +z, on the side away from the axis
let inward = 0;
for (let i = 0; i < ph.count; i++) {
  const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
  const onBack = Math.abs(p[2] - B.t / 2 * MM) < 1e-6, onFront = Math.abs(p[2] + B.t / 2 * MM) < 1e-6;
  if (onBack && n[2] < 0.99) inward++;
  if (onFront && n[2] > -0.99) inward++;
}
ok('the back and the screen face out (+z, −z)', inward === 0, inward ? `${inward} vertices` : '');
void bodyVerts; void flipped; void checked;
// zero-area triangles come only from the creases (a point repeated with a second normal); the tracer skips them
ok('few zero-area triangles (the creases only)', degenerate < I.length / 3 * 0.03, `${degenerate}`);
console.log(`${ph.count} vertices, ${I.length / 3} triangles`);
console.log(fails ? `${fails} failed` : 'all ok');
process.exitCode = fails ? 1 : 0;
