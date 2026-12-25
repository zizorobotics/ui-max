// Checks of the Y skin, on the CPU: sizes, closed grid, outward normals, triangle winding, no folded rings.
//   node projects/yas-y-background/test-geometry.mjs
import { SHAPE, yOutline, yLayers, buildSkin, gridNormals } from './geometry.js';

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failed++; };

const loop = yOutline(SHAPE);
ok(loop.length === (SHAPE.notch ? 10 : 9), `centre line has ${loop.length} corners`);
let area = 0; for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length]; area += a[0] * b[1] - b[0] * a[1]; }
ok(area > 0, `centre line runs counter-clockwise (signed area ${(area / 2).toFixed(3)})`);
const layers = yLayers(SHAPE);
ok(layers.length === 2 && layers[0].points.length === loop.length - 2 && layers[1].points.length === 4, `two layers: upper ${layers[0].points.length} corners, lower 4`);

const skin = buildSkin(SHAPE);
console.log(`     skin: ${skin.count} vertices, ${skin.indices.length / 3} triangles, ${skin.M} points per ring, rings ${skin.layers.map((l) => l.rings).join(' + ')}`);
ok(skin.indices.every((i) => i < skin.count), 'indices in range');
const P = skin.positions;
ok(P.every(Number.isFinite), 'positions finite');

// normals: outward = pointing away from the bar's centre line in the plane, or away from z = 0 on the faces
const N = gridNormals(skin, P, 1);
ok(N.every(Number.isFinite), 'normals finite');
// sample: for each vertex, compare the normal with (p - nearest point on the centre line at z = 0)
const segs = [];
for (const l of layers) for (let i = 0; i + 1 < l.points.length; i++) segs.push([l.points[i], l.points[i + 1]]);
const nearest = (x, y) => {
  let best = null, bd = Infinity;
  for (const [a, b] of segs) {
    const dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    const px = a[0] + t * dx, py = a[1] + t * dy, d = Math.hypot(x - px, y - py);
    if (d < bd) { bd = d; best = [px, py]; }
  }
  return best;
};
let out = 0, inn = 0;
for (let i = 0; i < skin.count; i += 7) {
  const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
  const c = nearest(x, y); const dir = [x - c[0], y - c[1], z];
  const dot = dir[0] * N[i * 3] + dir[1] * N[i * 3 + 1] + dir[2] * N[i * 3 + 2];
  if (dot > 0) out++; else inn++;
}
ok(out > inn * 20, `grid normals point outward (${out} out, ${inn} in)`);
// winding: the triangle's geometric normal should agree with the vertex normals (counter-clockwise = front)
let agree = 0, disagree = 0;
for (let t = 0; t < skin.indices.length; t += 3 * 11) {
  const [a, b, c] = [skin.indices[t], skin.indices[t + 1], skin.indices[t + 2]];
  const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], pc = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]];
  const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
  const g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const n = [N[a * 3] + N[b * 3] + N[c * 3], N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]];
  if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] > 0) agree++; else disagree++;
}
console.log(`     winding: ${agree} triangles agree with the normals, ${disagree} disagree (counter-clockwise front wants agree)`);
// folds: a folded ring flips its triangles against the normals (sharp corners turn more than 90° and are fine)
ok(disagree === 0, `no folded triangles (${disagree})`);
let minEdge = Infinity, maxEdge = 0;
for (let t = 0; t < skin.indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
  const i = skin.indices[t + a], j = skin.indices[t + b];
  const l = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
  minEdge = Math.min(minEdge, l); maxEdge = Math.max(maxEdge, l);
}
console.log(`     edge lengths ${minEdge.toFixed(5)} … ${maxEdge.toFixed(5)}`);
ok(minEdge > 1e-5, 'no zero-length edges');
process.exit(failed ? 1 : 0);
