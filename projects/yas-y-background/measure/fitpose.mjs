// Fit the reference star's build, pose and camera to points read off its frame 0 (measure/ref-grid.png): the front
// face's inner and outer corners at the four concave bends and at the four square-cut ends. Nelder–Mead over
// R, r, fL, fR (the star, in centre-line units), bar, the lower half's offset, yaw, pitch, roll, shift x, y,
// camera distance and fov; the geometry is geometry.js starLayers itself and the projection is the engine's.
//   node projects/yas-y-background/measure/fitpose.mjs
import { STAR, starLayers } from '../geometry.js';

// [x, y] in the 1920 × 1080 reference frame; inner = the edge toward the hollow middle, outer = away from it
const OBS = {
  upper: [
    { at: 0, inner: [1725, 495], outer: [1690, 383] },   // right end
    { at: 1, inner: [1150, 410], outer: [1215, 350] },   // UR bend
    { at: 3, inner: [852, 333], outer: [712, 238] },     // UL bend
    { at: 4, inner: [330, 505], outer: [305, 357] },     // left end
  ],
  lower: [
    { at: 0, inner: [358, 540], outer: [392, 690] },     // left end
    { at: 1, inner: [958, 700], outer: [875, 830] },     // LL bend
    { at: 3, inner: [1330, 695], outer: [1465, 797] },   // LR bend
    { at: 4, inner: [1730, 535], outer: [1780, 650] },   // right end
  ],
};
const W = 1920, H = 1080, DEG = Math.PI / 180;
const NAMES = ['R', 'Rv', 'rx', 'ry', 'fL', 'fR', 'bar', 'depth', 'sx', 'sy', 'sz', 'yaw', 'pitch', 'roll', 'tx', 'ty', 'dist', 'fov'];

function project(p, P) {
  const cy = Math.cos(P.yaw * DEG), sy = Math.sin(P.yaw * DEG), cp = Math.cos(P.pitch * DEG), sp = Math.sin(P.pitch * DEG), cr = Math.cos(P.roll * DEG), sr = Math.sin(P.roll * DEG);
  const Ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy], Rx = [1, 0, 0, 0, cp, sp, 0, -sp, cp], Rz = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
  const mul = (a, b) => { const o = new Array(9).fill(0); for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) for (let k = 0; k < 3; k++) o[c * 3 + rr] += a[k * 3 + rr] * b[c * 3 + k]; return o; };
  const R = mul(Rz, mul(Rx, Ry));
  const x = R[0] * p[0] + R[3] * p[1] + R[6] * p[2] + P.tx, y = R[1] * p[0] + R[4] * p[1] + R[7] * p[2] + P.ty, z = R[2] * p[0] + R[5] * p[1] + R[8] * p[2];
  const t = Math.tan(P.fov * DEG / 2), d = P.dist - z;
  if (d < 0.05) return [1e5, 1e5];
  return [(0.5 + 0.5 * x / (d * t * W / H)) * W, (0.5 - 0.5 * y / (d * t)) * H];
}

function predict(v) {
  const P = Object.fromEntries(NAMES.map((n, i) => [n, v[i]]));
  const layers = starLayers({ ...STAR, star: { R: P.R, Rv: P.Rv, rx: P.rx, ry: P.ry, fL: P.fL, fR: P.fR }, bar: P.bar, layerShift: [[0, 0, 0], [P.sx, P.sy, P.sz]] });
  const h = P.bar / 2, out = [];
  layers.forEach((L) => {
    for (const o of OBS[L.name]) {
      const p = L.points[o.at], m = L.mitres[o.at], s = L.shift;
      for (const [side, key] of [[1, 'inner'], [-1, 'outer']]) out.push({ got: project([p[0] + side * h * m[0] + s[0], p[1] + side * h * m[1] + s[1], P.depth / 2 + s[2]], P), want: o[key], label: `${L.name} ${o.at} ${key}` });
    }
  });
  return out;
}
function cost(v) {
  const P = Object.fromEntries(NAMES.map((n, i) => [n, v[i]]));
  if (P.rx < 0.05 || P.ry < 0.05 || P.R < P.rx + 0.15 || P.Rv < P.ry + 0.15 || P.depth < 0.03 || P.depth > 0.6 || P.fL < 0.05 || P.fL > 1 || P.fR < 0.05 || P.fR > 1 || P.bar < 0.03 || P.bar > 0.5 || P.dist < 0.5 || P.fov < 6 || P.fov > 90) return 1e12;
  return predict(v).reduce((e, q) => e + (q.got[0] - q.want[0]) ** 2 + (q.got[1] - q.want[1]) ** 2, 0);
}

function nelderMead(f, x0, step, iters) {
  const n = x0.length;
  let S = [x0, ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? step[i] : 0)))].map((x) => ({ x, f: f(x) }));
  for (let it = 0; it < iters; it++) {
    S.sort((a, b) => a.f - b.f);
    const best = S[0], worst = S[n], second = S[n - 1];
    const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i].x[j] / n;
    const pt = (k) => c.map((v, j) => v + k * (worst.x[j] - v));
    const r = { x: pt(-1) }; r.f = f(r.x);
    if (r.f < best.f) { const e = { x: pt(-2) }; e.f = f(e.x); S[n] = e.f < r.f ? e : r; }
    else if (r.f < second.f) S[n] = r;
    else { const k = { x: pt(0.5) }; k.f = f(k.x); if (k.f < worst.f) S[n] = k; else S = S.map((s, i) => (i === 0 ? s : { x: s.x.map((v, j) => best.x[j] + 0.5 * (v - best.x[j])) })).map((s) => ({ x: s.x, f: f(s.x) })); }
  }
  S.sort((a, b) => a.f - b.f);
  return S[0];
}

const step = [0.1, 0.1, 0.05, 0.05, 0.1, 0.1, 0.03, 0.03, 0.02, 0.02, 0.02, 8, 8, 5, 0.1, 0.1, 0.3, 8];
let best = null;
for (const yaw of [0, 20, 40]) for (const pitch of [-35, -10, 15]) for (const fov of [20, 45]) for (const dist of [1.5, 4]) {
  const x0 = [1.0, 1.0, 0.25, 0.25, 0.6, 0.6, 0.12, 0.12, 0.02, -0.02, 0.01, yaw, pitch, 10, 0.05, 0, dist, fov];
  let r = nelderMead(cost, x0, step, 4000);
  for (let k = 0; k < 3; k++) r = nelderMead(cost, r.x, step.map((s) => s / (3 + k * 3)), 3000);
  if (!best || r.f < best.f) best = r;
}
const P = Object.fromEntries(NAMES.map((n, i) => [n, +best.x[i].toFixed(4)]));
console.log(`rms error ${Math.sqrt(best.f / 16).toFixed(1)} px`);
console.log(JSON.stringify(P));
for (const q of predict(best.x)) console.log(`  ${q.label.padEnd(16)} ${q.got.map(Math.round)} vs ${q.want}`);
