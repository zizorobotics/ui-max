// Where the phone sits on screen over the loop: its projected bounding box (pixels on 1920 × 1080), how far it runs
// past each edge, where its camera plateau is, and which way its back faces.
//   node projects/yas-market-background/measure/frame.mjs [t1,t2,...]
import { buildPhone, PHONE, MM } from '../phone.js';
import { stateAt } from '../timeline.js';
import { poseMatrix } from '../../yas-y-background/pose.js';
import { project, toWorld, cameraBasis } from '../../yas-cuts-background/camera.js';

const W = 1920, H = 1080;
export function frameAt(t, over = {}) {
  const ph = frameAt.phone ??= buildPhone();
  const s = stateAt(t, over), M = poseMatrix(s.turn, s.shift), cam = { eye: s.eye, target: s.target, roll: s.roll, fov: s.fov };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < ph.count; i += 7) {
    const q = project(toWorld(M, [ph.positions[i * 3], ph.positions[i * 3 + 1], ph.positions[i * 3 + 2]]), cam, W / H);
    if (!q) continue;
    const x = (q[0] * 0.5 + 0.5) * W, y = (0.5 - q[1] * 0.5) * H;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const B = PHONE.body, Q = PHONE.plateau;
  const pc = [(-B.w / 2 + Q.inset + Q.size / 2) * MM, (B.h / 2 - Q.inset - Q.size / 2) * MM, B.t / 2 * MM];
  const qp = project(toWorld(M, pc), cam, W / H);
  // the back's normal in camera terms: how squarely the back faces the camera (1 = straight on)
  const nW = toWorld(M, [0, 0, 1]).map((v, i) => v - M[12 + i]), f = cameraBasis(cam).forward;
  const facing = -(nW[0] * f[0] + nW[1] * f[1] + nW[2] * f[2]);
  return { s, box: [x0, y0, x1, y1].map(Math.round), plateau: qp && [Math.round((qp[0] * 0.5 + 0.5) * W), Math.round((0.5 - qp[1] * 0.5) * H)], facing: +facing.toFixed(2) };
}

if (process.argv[1] && process.argv[1].endsWith('frame.mjs')) {
  const times = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '0,2.5,5,7.5,10,12.5,15,17.5').split(',').map(Number);
  for (const t of times) {
    const r = frameAt(t), [x0, y0, x1, y1] = r.box;
    console.log(`${t.toFixed(1).padStart(5)} s  box x ${x0}…${x1} y ${y0}…${y1}  past: left ${Math.max(0, -x0)} right ${Math.max(0, x1 - W)} top ${Math.max(0, -y0)} bottom ${Math.max(0, y1 - H)}  camera block at ${JSON.stringify(r.plateau)}  back faces the camera ${r.facing}  yaw ${r.s.turn[0].toFixed(1)}`);
  }
}
