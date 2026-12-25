// The barber pole as a thing with parts, for the path tracer: a drum in enamel carrying the helix, held between two
// turned metal caps. Real geometry, so the light does the work: the caps mirror the drum and the room, their beads and
// grooves each catch a lamp, the collars throw a shadow line on the drum, and the pole throws its shadow on the wall.
//
//   the drum   a cylinder whose mesh FOLLOWS the helix: its rows are lines of constant band coordinate
//              s = starts · a / 2π + y / period, so every band edge is a mesh edge (exact, no texture) and every
//              triangle belongs to one enamel (its material: the gloss layer's body). Its ends run under the collars.
//   the caps   a solid of revolution from one turned profile (in drum radii, from the top of the axis down): a
//              button, a dome, a flange with a rounded edge, a cove, and a collar with three beads that sleeves the
//              drum's end. Every arc carries its true normal; a crease is a doubled point with two normals.
// Pole space: y up the axis, the pole centred on the origin; a is the angle round the axis from +z towards +x.
//
//   buildPole(P) → { positions, normals, indices, mats (per triangle), count, height, radius }
//   capOutline() → the cap's profile in drum radii (the page cuts its matte to it)
//   bandAt(a, y, P) → the material of the drum at angle a and height y (what the mesh must agree with)

import { lathe } from '../yas-market-background/phone.js';

const DEG = Math.PI / 180;
export const MAT = { metal: 1, black: 2, gold: 3, ivory: 4 };   // tracer ids: 1 the metal, 2 + k the gloss layer's body k

export const POLE = {
  R: 0.18,                  // the drum's radius (scene units: the frame is about 2.33 tall)
  L: 1.4,                   // the drum's length between its ends
  // one period of the helix: gold from 0 to w1, ivory from off2 to off2 + w2, black between; `starts` helices at `lead`°
  bands: { w1: 0.27, w2: 0.035, off2: 0.335, starts: 2, lead: 38 },
  // The pinstripe is STITCHED: the ivory line is a row of short dashes, `turn` of them to one turn of the drum, each
  // `fill` of its pitch long, cut square across the line. They are there for the eye. An unbroken helix on a smooth
  // cylinder makes the very same picture turning as it would sliding along the axis (the barber-pole illusion: the
  // user, 2026-12-20, "it's almost like just going up"), and no lamp can change that. A dash has ends; an end can only
  // go the way the surface goes: sideways, slowing towards the edge, round the back. Fifty of them in view, beside
  // every ribbon, and the turning is seen for what it is. (A gold seam straight down the drum was tried first: it
  // read as one more highlight line, and crossed the ribbon like a fault.)
  stitch: { turn: 32, fill: 0.625 },
  around: 256,              // facets round the drum (a whole number of them to a stitch)
  capSegs: 192,             // and round the caps
};

export const periodOf = (P = POLE) => 2 * Math.PI * P.R * Math.tan(P.bands.lead * DEG) / P.bands.starts;
// the stitches, in facets: the pitch, the dash, and how far round the drum the line's upper edge is set from its
// lower one so that a dash's ends are square to the line (radians)
export const stitchOf = (P = POLE) => {
  const B = P.bands, th = B.lead * DEG, pitch = P.around / P.stitch.turn;
  return { pitch, on: Math.round(P.stitch.fill * pitch), lean: B.w2 * periodOf(P) * Math.sin(th) * Math.cos(th) / P.R };
};
const dashFacet = (j, S) => (((j % S.pitch) + S.pitch) % S.pitch) < S.on;
export function bandAt(a, y, P = POLE) {
  const B = P.bands, s = B.starts * a / (2 * Math.PI) + y / periodOf(P), f = s - Math.floor(s);
  if (f < B.w1) return MAT.gold;
  if (f < B.off2 || f >= B.off2 + B.w2) return MAT.black;
  const S = stitchOf(P), across = (f - B.off2) / B.w2;               // 0 at the line's lower edge, 1 at its upper
  return dashFacet(Math.floor((a - across * S.lean) * P.around / (2 * Math.PI)), S) ? MAT.ivory : MAT.black;
}

// the top cap's profile, in drum radii, y measured up from the drum's end, from the top of the axis down to its open
// end inside the collar: { r, y, nr, ny }
export function capOutline() {
  const P = [];
  const pt = (r, y, nr, ny) => P.push({ r, y, nr, ny });
  // an arc of a circle, angles in degrees (0 outwards, 90 up); sign −1: a cove (the solid is outside the circle)
  const arc = (cr, cy, rad, a0, a1, n, sign = 1) => { for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * DEG; pt(cr + rad * Math.cos(a), cy + rad * Math.sin(a), sign * Math.cos(a), sign * Math.sin(a)); } };
  // The dome is a full half sphere (radius 0.82, standing on the flange). A shallower cap was tried first and stayed
  // dark: seen from the side a polished dome shows only what its normals can mirror, and a low cap has no normal
  // below 37°, so it mirrored the ceiling alone. A half sphere's wall starts upright and catches every lamp.
  const DR = 0.82, D0 = 0.5, a0 = Math.asin(0.2 / DR), top = D0 + DR * Math.cos(a0);   // the button stands on it at r = 0.2
  // the button
  pt(0, top + 0.134, 0, 1); pt(0.06, top + 0.132, 0.04, 1); pt(0.12, top + 0.124, 0.1, 1);
  arc(0.12, top + 0.084, 0.04, 90, 0, 6);
  pt(0.16, top + 0.04, 1, 0);
  arc(0.2, top + 0.04, 0.04, 180, 270, 6, -1);
  for (let i = 0; i <= 28; i++) { const al = a0 + (Math.PI / 2 - a0) * i / 28; pt(DR * Math.sin(al), D0 + DR * Math.cos(al), Math.sin(al), Math.cos(al)); }
  // the flange: a thin plate with a rounded edge
  pt(DR, D0, 0, 1); pt(0.95, 0.5, 0, 1);
  arc(0.95, 0.47, 0.03, 90, -90, 8);
  pt(0.95, 0.44, 0, -1); pt(0.74, 0.44, 0, -1);
  // the neck and its cove
  pt(0.74, 0.44, 1, 0); pt(0.74, 0.38, 1, 0);
  arc(0.9, 0.38, 0.16, 180, 270, 10, -1);
  // the collar: its top, its rounded shoulder, three beads, its rounded foot, and the underside that meets the drum
  pt(0.9, 0.22, 0, 1); pt(1.08, 0.22, 0, 1);
  arc(1.08, 0.18, 0.04, 90, 0, 6);
  pt(1.12, 0.18, 1, 0); pt(1.12, 0.045, 1, 0);
  for (const yc of [0.01, -0.06, -0.13]) arc(1.12, yc, 0.035, 90, -90, 8);
  pt(1.12, -0.165, 1, 0); pt(1.12, -0.3, 1, 0);
  arc(1.08, -0.3, 0.04, 0, -90, 6);
  pt(1.08, -0.34, 0, -1); pt(0.985, -0.34, 0, -1);
  return P;
}
// in drum radii: its height over the drum's end, its overlap of the drum, its widest (read off the profile itself)
export const CAP = (() => { const c = capOutline(); return { above: Math.max(...c.map((q) => q.y)), below: -Math.min(...c.map((q) => q.y)), reach: Math.max(...c.map((q) => q.r)) }; })();

// the drum: rows along the helix, columns round the axis; heights are held to the drum's ends (the part of a row past
// an end collapses onto the end circle, under the collar)
function drum(P) {
  const B = P.bands, per = periodOf(P), na = P.around, half = P.L / 2;
  const cuts = [0, B.w1, B.off2, B.off2 + B.w2], tags = [MAT.gold, MAT.black, MAT.ivory, MAT.black];
  const m0 = Math.floor(-half / per) - 1, m1 = Math.ceil(half / per + B.starts) + 1;
  // each row may be set a little round the drum (`lean`): the pinstripe's upper edge is, so that the cuts between its
  // dashes (the mesh's columns) cross the line square
  const S = stitchOf(P), levels = [], bandMat = [], lean = [];
  for (let m = m0; m <= m1; m++) for (let k = 0; k < 4; k++) { levels.push(m + cuts[k]); bandMat.push(tags[k]); lean.push(k === 3 ? S.lean : 0); }
  levels.push(m1 + 1); lean.push(0);
  const positions = [], normals = [], indices = [], mats = [];
  const NL = levels.length;
  for (let j = 0; j <= na; j++) {
    for (let i = 0; i < NL; i++) {
      const a = 2 * Math.PI * j / na + lean[i], sx = Math.sin(a), cz = Math.cos(a);
      const y = Math.min(half, Math.max(-half, (levels[i] - B.starts * a / (2 * Math.PI)) * per));
      positions.push(P.R * sx, y, P.R * cz); normals.push(sx, 0, cz);
    }
  }
  const y = (j, i) => positions[(j * NL + i) * 3 + 1];
  for (let j = 0; j < na; j++) for (let i = 0; i + 1 < NL; i++) {
    if (y(j, i) === y(j, i + 1) && y(j + 1, i) === y(j + 1, i + 1)) continue;        // wholly past an end
    const v00 = j * NL + i, v01 = v00 + 1, v10 = (j + 1) * NL + i, v11 = v10 + 1;
    const mat = bandMat[i] === MAT.ivory && !dashFacet(j, S) ? MAT.black : bandMat[i];   // between two stitches: black
    indices.push(v00, v10, v11, v00, v11, v01); mats.push(mat, mat);
  }
  return { positions, normals, indices, mats };
}

// a cap: the profile turned round the axis; top: +1 the top cap, −1 its mirror at the bottom
function cap(P, top) {
  const ye = P.L / 2, prof = capOutline().map((q) => ({ r: q.r * P.R, z: top * (ye + q.y * P.R), nr: q.nr, nz: top * q.ny, mat: MAT.metal }));
  if (top < 0) prof.reverse();                                    // lathe() reads a profile from the top of the axis down
  const m = lathe(prof, P.capSegs);
  // lathe() turns round z: bring its axis to y (x, y, z) → (x, z, −y)
  for (const arr of [m.positions, m.normals]) for (let i = 0; i < arr.length; i += 3) { const yy = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = -yy; }
  return m;
}

// The rivets: six small domed studs round the foot of each collar. A cap is a solid of revolution, so its turning
// cannot be seen; the rivets are what shows that the whole pole turns, caps and all. Each crosses the collar's front,
// catches the key as it passes its picture, and goes round the back.
export const RIVETS = { count: 6, r: 0.052, rise: 0.026, at: -0.2325, skirt: 0.012 };   // in drum radii; `at`: height from the drum's end
function rivets(P, top) {
  const V = RIVETS, R = P.R, rho = (V.r * V.r + V.rise * V.rise) / (2 * V.rise), aMax = Math.asin(V.r / rho);
  const prof = [];
  for (let i = 0; i <= 8; i++) { const al = aMax * i / 8; prof.push({ r: rho * Math.sin(al) * R, z: (V.rise - rho * (1 - Math.cos(al))) * R, nr: Math.sin(al), nz: Math.cos(al), mat: MAT.metal }); }
  prof.push({ r: V.r * R, z: 0, nr: 1, nz: 0, mat: MAT.metal }, { r: V.r * R, z: -V.skirt * R, nr: 1, nz: 0, mat: MAT.metal });   // a skirt into the collar
  const out = { positions: [], normals: [], indices: [], mats: [] };
  const yc = top * (P.L / 2 + V.at * R), wall = 1.12 * R;
  for (let k = 0; k < V.count; k++) {
    const a = 2 * Math.PI * (k + (top > 0 ? 0 : 0.5)) / V.count, rad = [Math.sin(a), 0, Math.cos(a)], tan = [Math.cos(a), 0, -Math.sin(a)];
    const m = lathe(prof, 20), base = out.positions.length / 3;
    // the stud's own axis (lathe's z) points out of the collar; its x runs round the collar, its y up the pole
    const put = (x, y, z, o) => [tan[0] * x + rad[0] * z + o[0], y + o[1], tan[2] * x + rad[2] * z + o[2]];
    for (let i = 0; i < m.positions.length; i += 3) {
      out.positions.push(...put(m.positions[i], m.positions[i + 1], m.positions[i + 2], [rad[0] * wall, yc, rad[2] * wall]));
      out.normals.push(...put(m.normals[i], m.normals[i + 1], m.normals[i + 2], [0, 0, 0]));
    }
    for (const i of m.indices) out.indices.push(i + base);
    out.mats.push(...m.mats);
  }
  return out;
}

export function buildPole(P = POLE) {
  const parts = [drum(P), cap(P, 1), cap(P, -1), rivets(P, 1), rivets(P, -1)];
  const positions = [], normals = [], indices = [], mats = [];
  for (const m of parts) {
    const base = positions.length / 3, p = m.positions;
    for (const v of p) positions.push(v);
    for (const v of m.normals) normals.push(v);
    // a crease in a profile is a doubled row, and the band between the two is flat: those triangles are left out
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3];
      const e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const area = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
      if (area < 1e-12) continue;
      indices.push(m.indices[t] + base, m.indices[t + 1] + base, m.indices[t + 2] + base); mats.push(m.mats[t / 3]);
    }
  }
  const nrm = new Float32Array(normals);
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }
  return { positions: new Float32Array(positions), normals: nrm, indices: new Uint32Array(indices), mats: new Uint32Array(mats),
    count: positions.length / 3, height: P.L + 2 * CAP.above * P.R, radius: CAP.reach * P.R };
}
