// Hero 2's timeline, on the CPU: the loop closes, the bar pushes out and back along one path, the camera moves
// smoothly, the slot never shows, and while the bar rests the frame holds only the full bar.
//   node projects/yas-cuts-background/test-timeline.mjs
import { stateAt, tipAt, TIP, LOOP } from './timeline.js';
import { SPIKE, buildSpike } from './bar.js';
import { barWorld, report } from './measure/frame.mjs';
import { spikeOnScreen } from './measure/track.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const flat = (s) => [...s.eye, ...s.target, s.roll, ...s.turn, s.tip];

const a = flat(stateAt(0)), b = flat(stateAt(LOOP));
ok('the loop closes (state at 20 s = state at 0 s)', a.every((v, i) => Math.abs(v - b[i]) < 1e-9));
ok('nothing out at 0 s and at 19.5 s', tipAt(0) === TIP.from && tipAt(19.5) === TIP.from);
ok('at rest from 4.8 s to 15.4 s', [4.8, 8, 12, 15.4].every((t) => Math.abs(tipAt(t) - TIP.rest) < 1e-9));
let out = true, back = true;
for (let t = TIP.in[0]; t < TIP.in[1]; t += 0.01) if (tipAt(t + 0.01) < tipAt(t) - 1e-12) out = false;
for (let t = TIP.out[0]; t < TIP.out[1]; t += 0.01) if (tipAt(t + 0.01) > tipAt(t) + 1e-12) back = false;
ok('it only pushes out going in, only slides back going out', out && back);
// rigid: the shape behind the tip is the same at every tip (the ring at a fixed distance behind it does not change)
const s1 = buildSpike(2), s2 = buildSpike(6);
ok('one topology at every tip (one BVH serves the loop)', s1.count === s2.count && s1.indices.length === s2.indices.length);
let worst = 0;
for (let f = 0; f < LOOP * 30; f++) {
  const p = flat(stateAt((f - 1) / 30)), c = flat(stateAt(f / 30)), n = flat(stateAt((f + 1) / 30));
  for (let i = 0; i < 10; i++) worst = Math.max(worst, Math.abs(n[i] - 2 * c[i] + p[i]));
}
ok('the camera moves smoothly (second difference per frame)', worst < 0.01, `max ${worst.toExponential(2)}`);
let baseSeen = false, restThin = 0, angles = [];
for (let t = 0; t <= LOOP; t += 0.1) {
  const r = spikeOnScreen(t);
  if (r.baseInside) baseSeen = true;
  if (t >= 3.6 && t <= 16 && r.xIn !== null && Math.min(r.wIn, r.wOut) < SPIKE.full - 1e-3) restThin++;
  const s = stateAt(t), rep = report({ eye: s.eye, target: s.target, roll: s.roll, fov: s.fov }, barWorld(s.turn, s.shift), 0.3);
  angles.push(rep.angle);
}
ok('the slot (the bar\'s base) never shows', !baseSeen);
ok('from 3.6 s to 16 s the frame holds only the full bar (the wedge is past the corner)', restThin === 0, restThin ? `${restThin} samples thinner` : '');
ok('the bar lies at 20–25° all loop', angles.every((v) => v >= 19.5 && v <= 25), `${Math.min(...angles)}–${Math.max(...angles)}°`);
console.log(fails ? `${fails} failed` : 'all ok');
process.exitCode = fails ? 1 : 0;
