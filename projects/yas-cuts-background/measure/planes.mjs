// Which lights' planes cut the bar: a studio light is a one-sided panel, so the part of the bar behind a light's
// plane never sees that light, and where the visible bar crosses the plane its lit face stops in a hard edge the shape
// of the bar's section (a false end). Prints, per time and light, where along the bar (t) and where on screen the
// crossing is, and whether that is inside the frame.
//   node projects/yas-cuts-background/measure/planes.mjs [--times 0,4.6,10] [--scale k]
// --scale k: every light pushed out k × (default: the piece's own PUSH_OUT from look.js)
import { LIGHTS } from '../../yas-y-background/lights.js';
import { stateAt } from '../timeline.js';
import { barWorld } from './frame.mjs';
import { project } from '../camera.js';
import { pushOut, PUSH_OUT } from '../look.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const times = arg('times', '0,2,3,4.6,6,8,10,13,15.8,17,18,19.4').split(',').map(Number);
const lights = pushOut(LIGHTS, process.argv.includes('--scale') ? +arg('scale', 1) : PUSH_OUT);
let inFrame = 0;
for (const time of times) {
  const s = stateAt(time), B = barWorld(s.turn, s.shift), cam = { eye: s.eye, target: s.target, roll: s.roll, fov: s.fov };
  const out = [];
  for (const L of lights) {
    const n0 = L.aim.map((v, i) => v - L.centre[i]), l = Math.hypot(...n0), n = n0.map((v) => v / l);
    const side = (t) => { const p = B.at(t); return (p[0] - L.centre[0]) * n[0] + (p[1] - L.centre[1]) * n[1] + (p[2] - L.centre[2]) * n[2]; };
    for (let t = 0; t < 1; t += 0.002) {
      if (Math.sign(side(t)) === Math.sign(side(t + 0.002))) continue;
      const q = project(B.at(t), cam, 16 / 9);
      const x = q && Math.round((q[0] * 0.5 + 0.5) * 1920), y = q && Math.round((0.5 - q[1] * 0.5) * 1080);
      const inside = q && x >= -40 && x <= 1960 && y >= -40 && y <= 1120;   // a margin: the bar is thick
      if (inside) inFrame++;
      out.push(`${L.name} t ${t.toFixed(3)} ${q ? `(${x}, ${y})` : 'behind'}${inside ? ' IN FRAME' : ''}`);
    }
  }
  console.log(`${time.toFixed(1).padStart(5)} s  ${out.length ? out.join('; ') : 'no crossings'}`);
}
console.log(inFrame ? `${inFrame} crossings in frame` : 'no crossing in frame');
