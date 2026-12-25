// Frame the bar: find the camera (aim and roll, at a given distance, looking along −z like Hero 1's) that lays the
// bar's centre line through two chosen screen points, with the middle of the Y's own arm span at the middle of the
// screen's width. Prints the camera and checks it: the bar's angle on screen, its thickness there, both ends off the
// frame, nothing behind the camera.
//   node projects/yas-cuts-background/measure/frame.mjs [--layout C|B] [--dist 2.6] [--mid 0.5] [--w 0.3]
// Layouts (pixels on 1920 × 1080, y down):
//   C  the top-left corner → the right edge 65 % down (the user's pick, 2026-12-14: "I think C would look cooler")
//   B  the top edge 54 % across → the right edge 30 % down
import { poseMatrix } from '../../yas-y-background/pose.js';
import { START } from '../../yas-y-background/timeline.js';
import { barLine, BAR } from '../bar.js';
import { project, toWorld } from '../camera.js';

export const LAYOUTS = {
  C: [[0, 0], [1920, 0.65 * 1080]],
  B: [[0.54 * 1920, 0], [1920, 0.30 * 1080]],
};

const W = 1920, H = 1080, aspect = W / H;
const px = (q) => [(q[0] * 0.5 + 0.5) * W, (0.5 - q[1] * 0.5) * H];

// the bar's centre line in the world (Hero 1's pose), t from 0 (the far end past the arm's top) to 1
export function barWorld(turn = START.turn, shift = START.shift) {
  const M = poseMatrix(turn, shift), L = barLine();
  const at = (t) => toWorld(M, [L.a[0] + (L.b[0] - L.a[0]) * t, L.a[1] + (L.b[1] - L.a[1]) * t, 0]);
  const t0 = BAR.extend[0] / L.length, t1 = 1 - BAR.extend[1] / L.length;              // the arm's own span
  // the in-plane normal of the bar in the world (for its thickness on screen)
  const n = toWorld(M, [-L.d[1], L.d[0], 0]).map((x, i) => x - M[12 + i]);
  return { at, arm: [t0, t1], n, M };
}

// minimise f over x (Nelder–Mead, small and deterministic)
function nelder(f, x0, step, iters = 4000) {
  const n = x0.length;
  let S = [x0, ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? step[j] : 0)))].map((x) => [x, f(x)]);
  for (let it = 0; it < iters; it++) {
    S.sort((a, b) => a[1] - b[1]);
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][0][j] / n;
    const w = S[n], pt = (k) => c.map((v, j) => v + k * (w[0][j] - v));
    const r = pt(-1), fr = f(r);
    if (fr < S[0][1]) { const e = pt(-2), fe = f(e); S[n] = fe < fr ? [e, fe] : [r, fr]; }
    else if (fr < S[n - 1][1]) S[n] = [r, fr];
    else { const k = pt(0.5), fk = f(k); if (fk < w[1]) S[n] = [k, fk]; else S = S.map((s, i) => (i === 0 ? s : [s[0].map((v, j) => S[0][0][j] + 0.5 * (v - S[0][0][j])), f(s[0].map((v, j) => S[0][0][j] + 0.5 * (v - S[0][0][j])))])); }
    if (Math.abs(S[n][1] - S[0][1]) < 1e-12) break;
  }
  S.sort((a, b) => a[1] - b[1]);
  return S[0][0];
}

// the view direction from yaw (+ to the right) and pitch (+ up), degrees; (0, 0) looks along −z
export const viewDir = (yaw, pitch) => {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
};

// The camera for a layout. A reflection depends only on where the eye is, not on where the camera points, so the eye
// stays at Hero 1's (its frame 0: [−0.37, 0, 2.6]) and the camera only turns its head (yaw, pitch) and rolls: every
// face of the bar then shows exactly what that arm showed in Hero 1. (A first try moved the eye 0.7 sideways to aim
// at the bar: the bar went mostly black.) Unknowns: yaw, pitch, roll.
export function solve({ layout = 'C', eye = [-0.37, 0, 2.6], mid = 0.5, x: midX = 960, fov = START.fov } = {}) {
  const B = barWorld(), [S1, S2] = LAYOUTS[layout];
  const tm = B.arm[0] + (B.arm[1] - B.arm[0]) * mid;
  const camOf = (x) => { const d = viewDir(x[0], x[1]); return { eye, target: eye.map((v, i) => v + d[i]), roll: x[2], fov, yaw: x[0], pitch: x[1] }; };
  const lineDist = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); return ((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0]) / l; };
  const f = (x) => {
    const cam = camOf(x);
    const qa = project(B.at(tm - 0.08), cam, aspect), qb = project(B.at(tm + 0.08), cam, aspect), qm = project(B.at(tm), cam, aspect);
    if (!qa || !qb || !qm) return 1e12;
    const a = px(qa), b = px(qb), m = px(qm);
    return lineDist(S1, a, b) ** 2 + lineDist(S2, a, b) ** 2 + (m[0] - midX) ** 2;
  };
  const m0 = B.at(tm), d0 = m0.map((v, i) => v - eye[i]), l0 = Math.hypot(...d0);
  const yaw0 = Math.atan2(d0[0], -d0[2]) * 180 / Math.PI, pitch0 = Math.asin(d0[1] / l0) * 180 / Math.PI;
  const x = nelder(f, [yaw0, pitch0, 20], [5, 5, 10]);
  return { cam: camOf(x), B, tm, err: Math.sqrt(f(x) / 3) };
}

// what the camera sees of the bar: its angle, its thickness at the middle, where its ends land
export function report(cam, B, w = 0.3) {
  const pts = [];
  for (let t = 0; t <= 1.0001; t += 0.01) { const q = project(B.at(t), cam, aspect); pts.push([t, q && px(q), q ? null : 'behind']); }
  const vis = pts.filter(([, p]) => p && p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H);
  const first = vis[0], last = vis.at(-1);
  const ang = first && last ? Math.atan2(last[1][1] - first[1][1], last[1][0] - first[1][0]) * 180 / Math.PI : NaN;
  // thickness: the centre line ± w/2 along the bar's in-plane normal, at the screen's middle column
  const mid = vis.reduce((best, v) => (Math.abs(v[1][0] - W / 2) < Math.abs(best[1][0] - W / 2) ? v : best), vis[0]);
  const c = B.at(mid[0]), up = px(project(c.map((v, i) => v + B.n[i] * w / 2), cam, aspect)), dn = px(project(c.map((v, i) => v - B.n[i] * w / 2), cam, aspect));
  const thick = Math.hypot(up[0] - dn[0], up[1] - dn[1]);
  const depth = vis.map(([t]) => { const p = B.at(t); return Math.hypot(...p.map((v, i) => v - cam.eye[i])); });
  return {
    angle: +ang.toFixed(1),
    enters: first && first[1].map(Math.round), leaves: last && last[1].map(Math.round),
    visibleT: first && [first[0], last[0]].map((v) => +v.toFixed(2)),
    endsOff: !(pts[0][1] && pts[0][1][0] >= 0 && pts[0][1][0] <= W && pts[0][1][1] >= 0 && pts[0][1][1] <= H) && !(pts.at(-1)[1] && pts.at(-1)[1][0] >= 0 && pts.at(-1)[1][0] <= W && pts.at(-1)[1][1] >= 0 && pts.at(-1)[1][1] <= H),
    behind: pts.filter((p) => p[2]).length,
    thickPx: Math.round(thick),
    depth: [Math.min(...depth), Math.max(...depth)].map((v) => +v.toFixed(2)),
  };
}

if (process.argv[1] && process.argv[1].endsWith('frame.mjs')) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const layout = arg('layout', 'C'), mid = +arg('mid', 0.5), w = +arg('w', 0.3), x = +arg('x', 960);
  const eye = (arg('eye', '-0.37,0,2.6')).split(',').map(Number);
  const { cam, B, tm, err } = solve({ layout, eye, mid, x });
  const f3 = (a) => '[' + a.map((v) => v.toFixed(3)).join(', ') + ']';
  console.log(`layout ${layout}, eye ${f3(eye)}, arm middle at t ${tm.toFixed(3)}: yaw ${cam.yaw.toFixed(2)}° pitch ${cam.pitch.toFixed(2)}° roll ${cam.roll.toFixed(2)}° (fit ${err.toFixed(2)} px)`);
  console.log(JSON.stringify(report(cam, B, w)));
}
