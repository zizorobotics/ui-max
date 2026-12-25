// Where each face of the shape looks in the studio: for every bar segment and each of its four faces, the mirror
// direction seen from the camera at a time (world space), if the face is visible, and where the segment's middle is
// on screen. Panels go where the faces that should light up look.
//   node projects/yas-y-background/measure/reflections.mjs [y|star] [seconds]
import { SHAPE, STAR, yLayers } from '../geometry.js';
import { stateAt } from '../timeline.js';

const shape = process.argv[2] === 'star' ? STAR : SHAPE;
const s = stateAt(+(process.argv[3] ?? 0));
const r = Math.PI / 180;
const [yaw, pitch, roll] = s.turn;
const cy = Math.cos(yaw * r), sy = Math.sin(yaw * r), cp = Math.cos(pitch * r), sp = Math.sin(pitch * r), cr = Math.cos(roll * r), sr = Math.sin(roll * r);
const Ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy], Rx = [1, 0, 0, 0, cp, sp, 0, -sp, cp], Rz = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
const mul = (a, b) => { const o = new Array(9).fill(0); for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) for (let k = 0; k < 3; k++) o[c * 3 + rr] += a[k * 3 + rr] * b[c * 3 + k]; return o; };
const R = mul(Rz, mul(Rx, Ry));
const app = (v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
const add = (a, b) => a.map((x, i) => x + b[i]), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const fmt = (a) => `[${a.map((x) => x.toFixed(2)).join(', ')}]`;
const t = Math.tan(s.fov * r / 2);
// the camera sits at s.eye looking at s.target (both on the z axis here)
const screen = (p) => { const d = s.eye[2] - p[2]; return [Math.round((0.5 + 0.5 * (p[0] - s.eye[0]) / (d * t * 16 / 9)) * 1920), Math.round((0.5 - 0.5 * (p[1] - s.eye[1]) / (d * t)) * 1080)]; };

for (const layer of yLayers(shape)) {
  const P = layer.points;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1];
    const d = nrm([b[0] - a[0], b[1] - a[1], 0]);
    const nIn = [-d[1], d[0], 0];
    const mid = add(app([(a[0] + b[0]) / 2 + layer.shift[0], (a[1] + b[1]) / 2 + layer.shift[1], layer.shift[2]]), s.shift);
    const faces = { front: [0, 0, 1], back: [0, 0, -1], inner: nIn, outer: nIn.map((x) => -x) };
    const out = [];
    for (const [name, n0] of Object.entries(faces)) {
      const n = app(n0), v = nrm(sub(s.eye, mid));
      if (dot(n, v) <= 0.02) continue;
      out.push(`${name} → ${fmt(nrm(sub(n.map((x) => x * 2 * dot(n, v)), v)))}`);
    }
    console.log(`${layer.name} ${i} at ${screen(mid)}: ${out.join(' | ')}`);
  }
  const ends = [[0, 1], [P.length - 1, P.length - 2]];
  for (const [i, j] of ends) {
    const d = nrm([P[i][0] - P[j][0], P[i][1] - P[j][1], 0]);
    const n = app(d), p = add(app([P[i][0] + layer.shift[0], P[i][1] + layer.shift[1], layer.shift[2]]), s.shift), v = nrm(sub(s.eye, p));
    if (dot(n, v) > 0.02) console.log(`${layer.name} end ${i} at ${screen(p)}: cap → ${fmt(nrm(sub(n.map((x) => x * 2 * dot(n, v)), v)))}`);
  }
}
