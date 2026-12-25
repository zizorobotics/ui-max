// The phone of Hero 3 (YAS Marketplace): a modern iPhone Pro-style phone, modelled from its proportions (mm), screen off,
// no logo (Apple's mark is theirs). Two materials for the path tracer: 0 the black glass (Hero 1's lacquer: the back,
// the screen, the camera plateau, the lens glass), 1 the metal (the frame round the sides, the lens collars, the
// buttons). Everything is built with explicit normals, so curved edges shade smoothly at any tessellation.
//
//   rrectPath(w, h, r)          → a rounded rectangle's outline in the plan (x, y), with outward normals
//   slab(path, t, e, mats)      → that outline as a solid t thick, its edges rounded with radius e: flat faces (filled by
//                                 rings shrinking to the centre), the rounded edge band; per band a material
//   lathe(profile, segs)        → a solid of revolution round z from a profile (r, z, normal, material)
//   buildPhone()                → the whole phone in phone space (scene units): x right and y up seen from the back,
//                                 +z out of the back; { positions, normals, indices, mats (per triangle), size }
//
// Phone space is scaled MM scene units per millimetre, so the phone stands about 2.9 tall: the Y's own size, where
// Hero 1's lights are placed.

export const MM = 0.02;
const DEG = Math.PI / 180;

export const PHONE = {
  body: { w: 70.6, h: 146.6, r: 10.5, t: 8.25, e: 1.6 },
  // the camera plateau: a raised rounded square at the back's top-left (seen from the back), its offset from the left
  // and top edges
  plateau: { size: 37, r: 9, rise: 1.2, embed: 0.8, e: 0.6, inset: 6.4 },
  // a lens: domed glass in a metal collar that stands a little prouder than the glass
  lens: { glass: 5.0, collarIn: 5.35, collarOut: 7.0, glassUp: 1.15, dome: 0.3, lipUp: 1.6 },
  lenses: [[-9, 9], [-9, -9], [9.2, 0]],               // from the plateau's centre (mm)
  flash: { at: [9.4, 10.8], r: 2.1 }, lidar: { at: [9.4, -10.8], r: 2.6 },
  // side buttons: +1 the side that is on the right seen from the back (the volume side), −1 the other
  buttons: [{ side: 1, fromTop: 36, len: 6.4 }, { side: 1, fromTop: 51, len: 10.5 }, { side: 1, fromTop: 65, len: 10.5 }, { side: -1, fromTop: 57, len: 16.5 }],
  button: { out: 0.55, embed: 0.6, depth: 2.7 },
};

// --- shapes in the plan -------------------------------------------------------------------------------------------
export function rrectPath(w, h, r, { arc = 16, step = 4 } = {}) {
  const pts = [], nrm = [];
  const cx = w / 2 - r, cy = h / 2 - r;
  const corners = [[cx, cy, 0], [-cx, cy, 90], [-cx, -cy, 180], [cx, -cy, 270]];
  for (let k = 0; k < 4; k++) {
    const [x0, y0, a0] = corners[k];
    for (let j = 0; j < arc; j++) { const a = (a0 + 90 * j / arc) * DEG; pts.push([x0 + r * Math.cos(a), y0 + r * Math.sin(a)]); nrm.push([Math.cos(a), Math.sin(a)]); }
    const a1 = (a0 + 90) * DEG, [x1, y1] = corners[(k + 1) % 4];
    const p0 = [x0 + r * Math.cos(a1), y0 + r * Math.sin(a1)], p1 = [x1 + r * Math.cos(a1), y1 + r * Math.sin(a1)];
    const n = Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / step - 1e-9);
    for (let j = 0; j < n; j++) { const f = j / n; pts.push([p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f]); nrm.push([Math.cos(a1), Math.sin(a1)]); }
  }
  return { pts, nrm };
}

// --- a mesh as rows round an axis, closed by two poles -------------------------------------------------------------
// rows: arrays of { p, n } (the same count in each); poleA / poleB: { p, n } or null; tags: per row and per pole, the
// material of the band that ARRIVES at it (so the band between rows k and k + 1 takes the tag of row k + 1)
function gridMesh(rows, poleA, poleB, rowTags, tagA, tagB) {
  const N = rows[0].length, R = rows.length;
  const positions = [], normals = [], indices = [], mats = [];
  for (const row of rows) for (const v of row) { positions.push(...v.p); normals.push(...v.n); }
  const iA = R * N, iB = R * N + (poleA ? 1 : 0);
  if (poleA) { positions.push(...poleA.p); normals.push(...poleA.n); }
  if (poleB) { positions.push(...poleB.p); normals.push(...poleB.n); }
  const v = (r, j) => r * N + ((j % N) + N) % N;
  for (let r = 0; r + 1 < R; r++) for (let j = 0; j < N; j++) {
    indices.push(v(r, j), v(r + 1, j + 1), v(r + 1, j), v(r, j), v(r, j + 1), v(r + 1, j + 1)); mats.push(rowTags[r + 1], rowTags[r + 1]);
  }
  if (poleA) for (let j = 0; j < N; j++) { indices.push(iA, v(0, j + 1), v(0, j)); mats.push(rowTags[0]); }
  if (poleB) for (let j = 0; j < N; j++) { indices.push(iB, v(R - 1, j), v(R - 1, j + 1)); mats.push(tagB); }
  return { positions, normals, indices, mats };
}

// a solid t thick from a plan outline, edges rounded with radius e (e ≤ the outline's corner radius)
export function slab(path, t, e, { face = 0, edge = 1, faceRings = 8, arcRows = 10, sideRows = 3 } = {}) {
  const { pts, nrm } = path;
  const rows = [], tags = [];
  const ring = (f) => pts.map((o, i) => f(o, nrm[i]));
  // the back-side face (z = −t/2): rings from near the centre out to the edge band (its outline moved in by e)
  for (let j = 1; j <= faceRings; j++) {
    const k = j / faceRings;
    rows.push(ring((o, n) => ({ p: [(o[0] - n[0] * e) * k, (o[1] - n[1] * e) * k, -t / 2], n: [0, 0, -1] }))); tags.push(face);
  }
  const arcRow = (phi, zc) => ring((o, n) => {
    const q = -e + e * Math.cos(phi), c = Math.cos(phi), s = Math.sin(phi);
    return { p: [o[0] + n[0] * q, o[1] + n[1] * q, zc + e * s], n: [n[0] * c, n[1] * c, s] };
  });
  for (let j = 1; j <= arcRows; j++) { rows.push(arcRow((-90 + 90 * j / arcRows) * DEG, -t / 2 + e)); tags.push(edge); }
  for (let j = 1; j < sideRows; j++) {
    const z = -t / 2 + e + (t - 2 * e) * j / sideRows;
    rows.push(ring((o, n) => ({ p: [o[0], o[1], z], n: [n[0], n[1], 0] }))); tags.push(edge);
  }
  for (let j = 0; j <= arcRows; j++) { rows.push(arcRow((90 * j / arcRows) * DEG, t / 2 - e)); tags.push(edge); }
  for (let j = faceRings - 1; j >= 1; j--) {
    const k = j / faceRings;
    rows.push(ring((o, n) => ({ p: [(o[0] - n[0] * e) * k, (o[1] - n[1] * e) * k, t / 2], n: [0, 0, 1] }))); tags.push(face);
  }
  return gridMesh(rows, { p: [0, 0, -t / 2], n: [0, 0, -1] }, { p: [0, 0, t / 2], n: [0, 0, 1] }, tags, face, face);
}

// a solid of revolution: profile points { r, z, nr, nz, mat } from the top of the axis round to the bottom of it
// (the first and last at r = 0 become poles)
export function lathe(profile, segs = 96) {
  const inner = profile.filter((q) => q.r > 0);
  const rows = inner.map((q) => {
    const l = Math.hypot(q.nr, q.nz) || 1, nr = q.nr / l, nz = q.nz / l;
    return Array.from({ length: segs }, (_, j) => { const a = 2 * Math.PI * j / segs, c = Math.cos(a), s = Math.sin(a); return { p: [q.r * c, q.r * s, q.z], n: [nr * c, nr * s, nz] }; });
  });
  const first = profile[0], last = profile[profile.length - 1];
  const poleA = first.r === 0 ? { p: [0, 0, first.z], n: [0, 0, Math.sign(first.nz) || 1] } : null;
  const poleB = last.r === 0 ? { p: [0, 0, last.z], n: [0, 0, Math.sign(last.nz) || -1] } : null;
  return gridMesh(rows, poleA, poleB, inner.map((q) => q.mat), first.mat, last.mat);
}

// --- placing parts ----------------------------------------------------------------------------------------------
// R: 3 × 3 rotation as columns [X, Y, Z] (where each local axis goes), then a translation; all in mm, scaled at the end
function place(mesh, R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at = [0, 0, 0]) {
  const P = mesh.positions, N = mesh.normals;
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = [P[i], P[i + 1], P[i + 2]], [a, b, c] = [N[i], N[i + 1], N[i + 2]];
    for (let k = 0; k < 3; k++) {
      P[i + k] = R[0][k] * x + R[1][k] * y + R[2][k] * z + at[k];
      N[i + k] = R[0][k] * a + R[1][k] * b + R[2][k] * c;
    }
  }
  return mesh;
}
function merge(parts) {
  const positions = [], normals = [], indices = [], mats = [];
  for (const m of parts) {
    const base = positions.length / 3;
    positions.push(...m.positions); normals.push(...m.normals);
    for (const i of m.indices) indices.push(i + base);
    mats.push(...m.mats);
  }
  return { positions, normals, indices, mats };
}

// one lens: domed glass, a groove, the metal collar's inner wall, its rounded lip, its outer wall down into the plateau
function lensProfile(L) {
  const g = L.glass, up = L.glassUp, dome = L.dome;
  const domeAt = (r) => up + dome * (1 - (r / g) ** 2);
  const domeN = (r) => [2 * dome * r / (g * g), 1];                     // the dome's normal (radial, up), unnormalised
  const pts = [];
  for (const f of [0, 0.3, 0.55, 0.75, 0.9]) { const r = f * g, [nr, nz] = domeN(r); pts.push({ r, z: domeAt(r), nr, nz, mat: 0 }); }
  pts.push({ r: g, z: up - 0.15, nr: 1, nz: 1, mat: 0 });             // the glass's rounded rim
  pts.push({ r: g + 0.15, z: up - 0.5, nr: 0, nz: 1, mat: 0 });        // the groove's floor
  pts.push({ r: L.collarIn, z: up - 0.4, nr: -1, nz: 0.3, mat: 1 });   // the collar's inner wall
  pts.push({ r: L.collarIn, z: L.lipUp - 0.3, nr: -1, nz: 0, mat: 1 });
  pts.push({ r: L.collarIn + 0.09, z: L.lipUp - 0.09, nr: -1, nz: 1, mat: 1 });
  pts.push({ r: L.collarIn + 0.3, z: L.lipUp, nr: 0, nz: 1, mat: 1 });
  pts.push({ r: L.collarOut - 0.3, z: L.lipUp, nr: 0, nz: 1, mat: 1 });
  pts.push({ r: L.collarOut - 0.09, z: L.lipUp - 0.09, nr: 1, nz: 1, mat: 1 });
  pts.push({ r: L.collarOut, z: L.lipUp - 0.3, nr: 1, nz: 0, mat: 1 });
  pts.push({ r: L.collarOut, z: -0.4, nr: 1, nz: 0, mat: 1 });
  pts.push({ r: L.collarOut, z: -0.4, nr: 0, nz: -1, mat: 1 });       // the crease into the (hidden) bottom
  pts.push({ r: 0, z: -0.4, nr: 0, nz: -1, mat: 1 });
  return pts;
}
// a small round window (flash, sensor): flat glass, a thin metal rim
function dotProfile(r, rim) {
  return [
    { r: 0, z: 0.3, nr: 0, nz: 1, mat: 0 }, { r: r - rim, z: 0.3, nr: 0, nz: 1, mat: 0 },
    { r: r - rim * 0.4, z: 0.35, nr: 0, nz: 1, mat: 1 }, { r, z: 0.2, nr: 1, nz: 1, mat: 1 }, { r, z: -0.4, nr: 1, nz: 0, mat: 1 },
    { r, z: -0.4, nr: 0, nz: -1, mat: 1 }, { r: 0, z: -0.4, nr: 0, nz: -1, mat: 1 },
  ];
}

export function buildPhone(P = PHONE) {
  const B = P.body, zBack = B.t / 2;
  const parts = [slab(rrectPath(B.w, B.h, B.r), B.t, B.e, { face: 0, edge: 1, faceRings: 10, arcRows: 12, sideRows: 4 })];
  // the plateau
  const Q = P.plateau, qt = Q.rise + Q.embed;
  const qc = [-B.w / 2 + Q.inset + Q.size / 2, B.h / 2 - Q.inset - Q.size / 2, zBack + (Q.rise - Q.embed) / 2];
  parts.push(place(slab(rrectPath(Q.size, Q.size, Q.r, { arc: 14, step: 3 }), qt, Q.e, { face: 0, edge: 0, faceRings: 6, arcRows: 8, sideRows: 2 }), undefined, qc));
  const zTop = zBack + Q.rise;
  for (const [lx, ly] of P.lenses) parts.push(place(lathe(lensProfile(P.lens), 96), undefined, [qc[0] + lx, qc[1] + ly, zTop]));
  parts.push(place(lathe(dotProfile(P.flash.r, 0.35), 48), undefined, [qc[0] + P.flash.at[0], qc[1] + P.flash.at[1], zTop]));
  parts.push(place(lathe(dotProfile(P.lidar.r, 0.3), 48), undefined, [qc[0] + P.lidar.at[0], qc[1] + P.lidar.at[1], zTop]));
  // the buttons: a pill-ended slab whose thickness stands out of the side
  const Bt = P.button, bt = Bt.out + Bt.embed;
  for (const b of P.buttons) {
    const R = b.side > 0 ? [[0, 1, 0], [0, 0, 1], [1, 0, 0]] : [[0, -1, 0], [0, 0, 1], [-1, 0, 0]];
    const at = [b.side * (B.w / 2 - Bt.embed + bt / 2), B.h / 2 - b.fromTop, 0];
    parts.push(place(slab(rrectPath(b.len, Bt.depth, Bt.depth / 2 - 0.01, { arc: 10, step: 2 }), bt, 0.4, { face: 1, edge: 1, faceRings: 3, arcRows: 5, sideRows: 2 }), R, at));
  }
  const m = merge(parts);
  const positions = new Float32Array(m.positions.map((v) => v * MM));
  const normals = new Float32Array(m.normals);
  for (let i = 0; i < normals.length; i += 3) { const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1; normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l; }
  return { positions, normals, indices: new Uint32Array(m.indices), mats: new Uint32Array(m.mats), count: positions.length / 3, size: [B.w * MM, B.h * MM, B.t * MM] };
}
