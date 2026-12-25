// The Y skin: the Y's outline as a hollow frame of one square bar, built the way the reference star is built.
//
//   yOutline(shape)          → the bar's centre line: a closed polygon (9 corners), the outline of a thinner Y
//   yLayers(shape)           → the frame cut into two open paths at the joints, each with its end planes (mitres)
//   sweep(path, profile, o)  → one closed skin: rings of the profile swept along the path between mitre planes,
//                              capped at both ends with a rounded edge; a grid (rings × points) plus two pole vertices
//   buildSkin(shape)         → every layer's skin in one vertex list, with the grid description the simulation and the
//                              normal pass need (ring counts, offsets, rest edge lengths come from the positions)
//
// Units: the Y stands about 3.2 tall, centred near the origin, in the xy plane, its depth along z (+z faces the camera).
// Every function is pure: the same shape gives the same mesh, so frame 0 and every later frame start from one skin.

const DEG = Math.PI / 180;

export const SHAPE = {
  // sized to fill the reference camera's frame the way the star does (the star: tips about 1 across, 1.5 up and down)
  half: 0.56,          // half the Y's stroke width (outer outline)
  bar: 0.3,            // the frame bar: width in the plane and depth along z (a square section; chunky, like the star in frame)
  bevel: 0.06,         // the rounded edge along the bar: the star's is big and soft, about 18–20 % of the bar (zoomed off its frame)
  capBevel: 0.06,      // the rounded edge round each cut end, the same
  angle: 34,           // each arm's lean from vertical, degrees
  bottom: -1.55,       // the stem's foot (outer outline)
  top: 1.4,            // the arms' tops (outer outline): cut level, the classic Y, which reads at once
  armLength: null,     // set it to end each arm square to itself instead (tried 2026-12-13: reads as a fork)
  notch: 0.24,         // the V between the arms opens into a flat this wide on the centre line (no spike); it must exceed
                       // half the bar × (tan of each corner's half turn, twice), about 0.16 here, or its inner side folds
  joint: [0, -0.05],   // where the arms' centre lines meet the stem's
  ds: 0.009,           // ring spacing along the bar
  perSide: 10,         // profile points on each flat side
  perArc: 16,          // profile points on each rounded corner (fine: a mirror highlight on a coarse bevel beads per quad)
  capRings: 5,         // flat rings on each cut face, from the bevel to the middle
  capArc: 5,           // rings round each cut end's rounded edge
  layerShift: [[0, 0, 0], [0.035, -0.03, 0.05]],   // offset of the upper and the lower layer (the star's step at its cuts)
};

// the reference star rebuilt with the same bar, to calibrate the pose, camera and studio against the reference frame
// itself; the Y then takes the calibrated pose and light
export const STAR = {
  ...SHAPE,
  kind: 'star',
  // fitted to the reference frame (measure/fitbends.mjs, fov 48: the four bends' corners, 10 px rms); the ends and the
  // lower half's step read off the frame by eye
  star: { R: 1.06, Rv: 1.5, r: 0.432, fL: 0.6, fR: 1.0 },   // the top and bottom points run longer (off the frame)
  bar: 0.174,
  bevel: 0.028,
  capBevel: 0.028,
  ds: 0.008,
  layerShift: [[0, 0, 0], [0.02, -0.03, 0.02]],
};

// the outline of a Y with arm half-width hw, foot at yb, tops at yt (counter-clockwise, from the foot's left corner)
export function yPolygon({ hw, yb, yt, angle, joint = [0, 0], notch = 0 }) {
  const th = angle * DEG, s = Math.sin(th), c = Math.cos(th);
  const [jx, jy] = joint;
  // right arm: centre line from the joint along (s, c); outer edge offset by hw along (c, -s)
  const tOutJ = hw * (1 - c) / s;                         // outer edge meets the stem's right side
  const yj = jy - hw * s + tOutJ * c;
  const tOutT = (yt - jy + hw * s) / c;                   // outer edge meets the top
  const xro = jx + hw * c + tOutT * s;
  const tInT = (yt - jy - hw * s) / c;                    // inner edge meets the top
  const xri = jx - hw * c + tInT * s;
  const yn = jy + hw / s;                                 // the two inner edges meet on the centre line
  if (!(xri > jx) || !(yn < yt) || !(yj > yb)) throw new Error(`yPolygon: proportions fold over (xri ${xri.toFixed(3)}, notch ${yn.toFixed(3)}, joint ${yj.toFixed(3)})`);
  // the V between the arms opens into a flat `notch` wide (no spike), cut along the inner edges
  const back = (notch / 2) / s;
  const crotch = notch > 0 ? [[jx + notch / 2, yn + back * c], [jx - notch / 2, yn + back * c]] : [[jx, yn]];
  return [
    [jx - hw, yb], [jx + hw, yb], [jx + hw, yj],
    [xro, yt], [xri, yt], ...crotch, [2 * jx - xri, yt], [2 * jx - xro, yt],
    [jx - hw, yj],
  ];
}

// The designed Y (the star's rules: no spikes): the arms end square to their own direction, and the V where they meet
// opens into a short flat. Arm half-width hw, arm length L along each arm's centre line from the joint, the flat at
// the crotch `notch` wide; counter-clockwise from the foot's left corner.
export function yPolygonSquare({ hw, yb, L, angle, joint = [0, 0], notch = 0 }) {
  const th = angle * DEG, s = Math.sin(th), c = Math.cos(th);
  const [jx, jy] = joint;
  const d = [s, c], n = [c, -s];                          // the right arm's direction and its outer normal
  const tOutJ = hw * (1 - c) / s, yj = jy - hw * s + tOutJ * c;          // outer edge meets the stem's side
  const E = [jx + L * d[0], jy + L * d[1]];                              // the right arm's end, on its centre line
  const RO = [E[0] + hw * n[0], E[1] + hw * n[1]], RI = [E[0] - hw * n[0], E[1] - hw * n[1]];
  // the crotch: the inner edges meet at (jx, jy + hw / s); the flat cuts it `notch` wide
  const yn = jy + hw / s;
  const back = (notch / 2) / s;                           // along each inner edge from the meeting point
  const N1 = [jx + notch / 2, yn + back * c];             // on the right arm's inner edge
  const N2 = [jx - notch / 2, yn + back * c];             // on the left arm's inner edge
  if (!(yj > yb) || !(RI[1] > N1[1])) throw new Error(`yPolygonSquare: proportions fold over`);
  return [
    [jx - hw, yb], [jx + hw, yb], [jx + hw, yj],
    RO, RI, ...(notch > 0 ? [N1, N2] : [[jx, yn]]), [2 * jx - RI[0], RI[1]], [2 * jx - RO[0], RO[1]],
    [jx - hw, yj],
  ];
}

// the bar's centre line: the outline of the Y moved inward by half the bar on every edge
export function yOutline(shape = SHAPE) {
  const h = shape.bar / 2;
  if (shape.armLength) {
    // the square-ended Y: its outline, then moved inward by half the bar along every edge (the mitres keep edges parallel)
    return inset(yPolygonSquare({ hw: shape.half, yb: shape.bottom, L: shape.armLength, angle: shape.angle, joint: shape.joint, notch: shape.notch ?? 0 }), h);
  }
  return yPolygon({ hw: shape.half - h, yb: shape.bottom + h, yt: shape.top - h, angle: shape.angle, joint: shape.joint, notch: shape.notch ?? 0 });
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
// the left normal of a direction (for a counter-clockwise loop, left is inward)
const left = (d) => [-d[1], d[0]];
// the mitre vector at a corner between directions d0 (into it) and d1 (out of it): an offset u along the in-plane
// normal becomes u · m, so both bars' faces meet on the bisecting plane
function mitre(d0, d1) {
  const n0 = left(d0), n1 = left(d1);
  const k = 1 + n0[0] * n1[0] + n0[1] * n1[1];
  return [(n0[0] + n1[0]) / k, (n0[1] + n1[1]) / k];
}

// the reference itself, for calibration: a four-point star (tips at radius R on the axes, the concave corners at
// radius r on the diagonals), its outline as a counter-clockwise polygon from the right tip
export function starPolygon({ R, r }) {
  const pts = [];
  for (let k = 0; k < 8; k++) { const a = k * 45 * DEG, rad = k % 2 ? r : R; pts.push([rad * Math.cos(a), rad * Math.sin(a)]); }
  return pts;
}
// any counter-clockwise outline moved inward by d on every edge (the mitre at each corner keeps the edges parallel)
function inset(poly, d) {
  const n = poly.length;
  return poly.map((p, i) => { const m = mitre(norm(sub(p, poly[(i - 1 + n) % n])), norm(sub(poly[(i + 1) % n], p))); return [p[0] + d * m[0], p[1] + d * m[1]]; });
}
// the bar's centre line and the two corners where the frame is cut into layers (the Y)
export function outlineOf(shape = SHAPE) {
  const loop = yOutline(shape);
  return { loop, cuts: [2, loop.length - 1] };                                                             // where the arms meet the stem
}

// the reference star as it is built: two bent bars, not one loop. Each half runs from a square-cut end near one side
// point, through a concave bend, round the top (or bottom) point, through the other bend, to a square-cut end near the
// other side point. Centre-line numbers: tips at R on the axes, bends at r on the diagonals, the ends at fL, fR of the
// way from a bend to its side tip. End planes are square to the bar (the cut faces of the reference).
export function starLayers(shape) {
  const { R, r, fL, fR } = shape.star;
  const Rv = shape.star.Rv ?? R, rx = shape.star.rx ?? Math.SQRT1_2 * r, ry = shape.star.ry ?? Math.SQRT1_2 * r;
  const UR = [rx, ry], UL = [-rx, ry], LL = [-rx, -ry], LR = [rx, -ry], T = [0, Rv], B = [0, -Rv], TL = [-R, 0], TR = [R, 0];
  const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const paths = [
    [lerp(UR, TR, fR), UR, T, UL, lerp(UL, TL, fL)],     // upper half, counter-clockwise like the whole outline
    [lerp(LL, TL, fL), LL, B, LR, lerp(LR, TR, fR)],     // lower half
  ];
  return paths.map((P, k) => {
    const mitres = P.map((p, i) => {
      if (i === 0) return left(norm(sub(P[1], P[0])));
      if (i === P.length - 1) return left(norm(sub(P[i], P[i - 1])));
      return mitre(norm(sub(p, P[i - 1])), norm(sub(P[i + 1], p)));
    });
    return { name: k === 0 ? 'upper' : 'lower', points: P, mitres, shift: shape.layerShift[k] };
  });
}

// cut the loop at two corners into two open paths; each end keeps the loop's mitre there as its end plane
export function yLayers(shape = SHAPE) {
  if (shape.kind === 'star') return starLayers(shape);
  const { loop, cuts } = outlineOf(shape), n = loop.length;
  const mitres = loop.map((p, i) => mitre(norm(sub(p, loop[(i - 1 + n) % n])), norm(sub(loop[(i + 1) % n], p))));
  const take = (a, b) => { const idx = []; for (let i = a; ; i = (i + 1) % n) { idx.push(i); if (i === b) break; } return idx; };
  const upper = take(cuts[0], cuts[1]), lower = take(cuts[1], cuts[0]);
  return [upper, lower].map((idx, k) => ({ name: k === 0 ? 'upper' : 'lower', points: idx.map((i) => loop[i]), mitres: idx.map((i) => mitres[i]), shift: shape.layerShift[k] }));
}

// the rounded-square profile: points (u, v) round the section, u in the plane (along the mitre), v along z.
// inset > 0 shrinks it (the cut ends' rounded edge and flat face). Counter-clockwise seen from the path's start.
export function profile(shape = SHAPE, inset = 0) {
  const a = shape.bar / 2 - inset;
  // the corner radius shrinks with the inset but never past the ring's own half size (it would turn inside out)
  const r = Math.min(Math.max(shape.bevel - inset, shape.bevel * 0.3), a * 0.9);
  const pts = [];
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [sx, sy] = corners[k];
    const a0 = (k * 90) * DEG;               // the arc round corner k starts at angle k·90°
    const cx = sx * (a - r), cy = sy * (a - r);
    for (let j = 0; j < shape.perArc; j++) {
      const t = a0 + (j + 0.5) / shape.perArc * 90 * DEG;
      pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
    // the flat side from this corner to the next one
    const [nx, ny] = corners[(k + 1) % 4];
    const p0 = [sx * (a - r) + r * Math.cos(a0 + 90 * DEG), sy * (a - r) + r * Math.sin(a0 + 90 * DEG)];
    const p1 = [nx * (a - r) + r * Math.cos(a0 + 90 * DEG), ny * (a - r) + r * Math.sin(a0 + 90 * DEG)];
    for (let j = 0; j < shape.perSide; j++) {
      const f = (j + 0.5) / shape.perSide;
      pts.push([p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f]);
    }
  }
  return pts;
}

// one layer's skin. Rings run: start pole → start cap (flat, then the rounded edge) → the bar → end cap → end pole.
export function sweep(layer, shape = SHAPE) {
  const { points: P, mitres: Mt } = layer;
  const shift = layer.shift ?? [0, 0, 0];
  const M = 4 * (shape.perArc + shape.perSide);
  const base = profile(shape, 0);
  const rings = [];                  // each ring: M points [x, y, z]
  const at = (i, f, uv) => {         // profile point uv on the segment from corner i to i + 1 at fraction f
    const a = P[i], b = P[i + 1], ma = Mt[i], mb = Mt[i + 1];
    const xa = a[0] + uv[0] * ma[0], ya = a[1] + uv[0] * ma[1];
    const xb = b[0] + uv[0] * mb[0], yb = b[1] + uv[0] * mb[1];
    return [xa + (xb - xa) * f + shift[0], ya + (yb - ya) * f + shift[1], uv[1] + shift[2]];
  };
  // a ring on a cut face: the profile inset, pulled back along the bar by `back`
  const capRing = (end, inset, back) => {
    const i = end === 0 ? 0 : P.length - 1;
    const d = end === 0 ? norm(sub(P[1], P[0])) : norm(sub(P[P.length - 2], P[P.length - 1]));
    const m = Mt[i];
    return profile(shape, inset).map(([u, v]) => [P[i][0] + u * m[0] + d[0] * back + shift[0], P[i][1] + u * m[1] + d[1] * back + shift[1], v + shift[2]]);
  };
  const capRings = (end) => {
    const out = [];
    const rc = shape.capBevel, a = shape.bar / 2;
    // flat face, from near the middle out to the rounded edge
    for (let j = shape.capRings; j >= 1; j--) out.push(capRing(end, rc + (a - rc) * (j / (shape.capRings + 1)), 0));
    // the rounded edge: from the face (inset rc, on the plane) round to the side (inset 0, back rc)
    for (let j = 0; j < shape.capArc; j++) {
      const t = (j + 0.5) / shape.capArc * 90 * DEG;
      out.push(capRing(end, rc * (1 - Math.sin(t)), rc * (1 - Math.cos(t))));
    }
    return out;
  };
  const start = capRings(0);
  rings.push(...start);
  // the bar: from the start (pulled back by the cap's edge) to the end, sharing corner rings
  const segs = P.length - 1;
  for (let i = 0; i < segs; i++) {
    const L = len(sub(P[i + 1], P[i]));
    const K = Math.max(2, Math.ceil(L / shape.ds));
    const f0 = i === 0 ? shape.capBevel / L : 0;
    const f1 = i === segs - 1 ? 1 - shape.capBevel / L : 1;
    for (let k = 0; k <= K; k++) {
      if (k === 0 && i > 0) continue;               // the corner ring was the previous segment's last
      const f = f0 + (f1 - f0) * (k / K);
      rings.push(base.map((uv) => at(i, f, uv)));
    }
  }
  rings.push(...capRings(1).reverse());
  const pole = (end) => {
    const i = end === 0 ? 0 : P.length - 1;
    return [P[i][0] + shift[0], P[i][1] + shift[1], shift[2]];
  };
  return { rings, poles: [pole(0), pole(1)], M, capCount: start.length };
}

// all layers in one buffer: per layer a grid of R rings × M points, then its two poles
export function buildSkin(shape = SHAPE) {
  const layers = yLayers(shape).map((l) => sweep(l, shape));
  const M = layers[0].M;
  let count = 0;
  const desc = layers.map((s) => { const d = { offset: count, rings: s.rings.length, poleA: count + s.rings.length * M, poleB: count + s.rings.length * M + 1 }; count += s.rings.length * M + 2; return d; });
  const pos = new Float32Array(count * 3);
  const idx = [];
  layers.forEach((s, li) => {
    const d = desc[li];
    s.rings.forEach((ring, r) => ring.forEach((p, j) => pos.set(p, (d.offset + r * M + j) * 3)));
    pos.set(s.poles[0], d.poleA * 3); pos.set(s.poles[1], d.poleB * 3);
    const v = (r, j) => d.offset + r * M + ((j % M) + M) % M;
    for (let r = 0; r + 1 < d.rings; r++) for (let j = 0; j < M; j++) {
      idx.push(v(r, j), v(r + 1, j + 1), v(r + 1, j), v(r, j), v(r, j + 1), v(r + 1, j + 1));
    }
    for (let j = 0; j < M; j++) { idx.push(d.poleA, v(0, j + 1), v(0, j)); idx.push(d.poleB, v(d.rings - 1, j), v(d.rings - 1, j + 1)); }
  });
  // cap: rings at each end that belong to the cut face and its rounded edge (not the bar)
  return { positions: pos, indices: new Uint32Array(idx), count, M, layers: desc, cap: layers[0].capCount };
}

// CPU normals by the same rule the GPU pass uses (central differences on the grid; poles from their first ring)
export function gridNormals(skin, positions = skin.positions, sign = 1) {
  const { M, layers } = skin, P = positions, N = new Float32Array(P.length);
  const g = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const put = (i, n) => { const l = Math.hypot(...n) || 1; N.set([n[0] / l * sign, n[1] / l * sign, n[2] / l * sign], i * 3); };
  for (const d of layers) {
    const v = (r, j) => d.offset + r * M + ((j % M) + M) % M;
    for (let r = 0; r < d.rings; r++) for (let j = 0; j < M; j++) {
      const prev = r === 0 ? d.poleA : v(r - 1, j), next = r === d.rings - 1 ? d.poleB : v(r + 1, j);
      put(v(r, j), cross(sub3(g(v(r, j + 1)), g(v(r, j - 1))), sub3(g(next), g(prev))));   // around × along: outward
    }
    // poles: the average of the first ring's around-tangent crossings (the cut face's normal)
    for (const [pole, r, s] of [[d.poleA, 0, 1], [d.poleB, d.rings - 1, -1]]) {
      const c = g(pole); let acc = [0, 0, 0];
      for (let j = 0; j < M; j++) { const x = cross(sub3(g(v(r, j)), c), sub3(g(v(r, j + 1)), c)); acc = [acc[0] + x[0], acc[1] + x[1], acc[2] + x[2]]; }
      put(pole, [acc[0] * s, acc[1] * s, acc[2] * s]);
    }
  }
  return N;
}
