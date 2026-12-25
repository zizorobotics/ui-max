// Where the Y sits on screen over the loop: the skin's rest vertices through the pose and the camera (the hard shape;
// the soft tubes are a little wider), clipped to the frame. Prints, per time, the visible bounding box in NDC and its
// centre, and how far the Y runs past each edge.
//   node projects/yas-y-background/measure/framing.mjs [t1,t2,...] [--zoom 1.09]
// --zoom: the site's own scale of the background (the hero's camera for TheYas Law is scale 1.09), to see what a
// visitor's screen crops.
import { SHAPE, buildSkin } from '../geometry.js';
import { stateAt } from '../timeline.js';
import { poseMatrix, project } from '../pose.js';

const times = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '0,1.5,3,5,7.5,10,12.5,15,17,18,19.5').split(',').map(Number);
const zi = process.argv.indexOf('--zoom'), zoom = zi > 0 ? +process.argv[zi + 1] : 1;
const skin = buildSkin(SHAPE), P = skin.positions, aspect = 16 / 9;
for (const t of times) {
  const s = stateAt(t), M = poseMatrix(s.turn, s.shift);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, vx0 = Infinity, vx1 = -Infinity, vy0 = Infinity, vy1 = -Infinity;
  for (let i = 0; i < skin.count; i += 3) {
    const q = project([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], M, s, aspect);
    if (!q) continue;
    const x = q[0] * zoom, y = q[1] * zoom;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (Math.abs(x) <= 1 && Math.abs(y) <= 1) { vx0 = Math.min(vx0, x); vx1 = Math.max(vx1, x); vy0 = Math.min(vy0, y); vy1 = Math.max(vy1, y); }
  }
  const f = (v) => (v >= 0 ? '+' : '') + v.toFixed(3);
  console.log(`${t.toFixed(1).padStart(5)} s  whole x ${f(x0)} … ${f(x1)}  y ${f(y0)} … ${f(y1)}  | visible x ${f(vx0)} … ${f(vx1)} (centre ${f((vx0 + vx1) / 2)})  y ${f(vy0)} … ${f(vy1)}  | past left ${Math.max(0, -1 - x0).toFixed(2)} right ${Math.max(0, x1 - 1).toFixed(2)} top ${Math.max(0, y1 - 1).toFixed(2)}`);
}
