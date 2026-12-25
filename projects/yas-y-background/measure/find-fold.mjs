// Where the skin's folded triangles are: ring and point index of each triangle whose winding disagrees with its normals.
import { SHAPE, buildSkin, gridNormals } from '../geometry.js';
const skin = buildSkin(SHAPE), P = skin.positions, N = gridNormals(skin);
const where = (i) => { for (const [k, d] of skin.layers.entries()) { if (i >= d.offset && i < d.offset + d.rings * skin.M) return `layer ${k} ring ${Math.floor((i - d.offset) / skin.M)}/${d.rings} point ${(i - d.offset) % skin.M}`; if (i === d.poleA || i === d.poleB) return `layer ${k} pole`; } return '?'; };
for (let t = 0; t < skin.indices.length; t += 3) {
  const [a, b, c] = [skin.indices[t], skin.indices[t + 1], skin.indices[t + 2]];
  const p = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const u = p(b).map((x, k) => x - p(a)[k]), v = p(c).map((x, k) => x - p(a)[k]);
  const g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const n = [0, 1, 2].map((k) => N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k]);
  if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] <= 0) console.log(`folded: ${where(a)} | area ${Math.hypot(...g).toExponential(2)}`);
}
