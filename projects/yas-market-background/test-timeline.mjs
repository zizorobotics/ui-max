// Hero 3's timeline, on the CPU: the loop closes, the motion is smooth, and the phone stays where the user put it (big,
// in the right half, its top inside the frame, running off the bottom).
//   node projects/yas-market-background/test-timeline.mjs
import { stateAt, LOOP } from './timeline.js';
import { frameAt } from './measure/frame.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const flat = (s) => [...s.eye, ...s.target, s.roll, ...s.turn, ...s.shift];

const a = flat(stateAt(0)), b = flat(stateAt(LOOP));
ok('the loop closes (state at 20 s = state at 0 s)', a.every((v, i) => Math.abs(v - b[i]) < 1e-9));
let worst = 0;
for (let f = 0; f < LOOP * 30; f++) {
  const p = flat(stateAt((f - 1) / 30)), c = flat(stateAt(f / 30)), n = flat(stateAt((f + 1) / 30));
  for (let i = 0; i < 10; i++) worst = Math.max(worst, Math.abs(n[i] - 2 * c[i] + p[i]));
}
ok('the motion is smooth (second difference per frame)', worst < 0.01, `max ${worst.toExponential(2)}`);
let left = Infinity, right = -Infinity, top = Infinity, bottom = Infinity;
for (let t = 0; t < LOOP; t += 0.5) {
  const [x0, y0, x1, y1] = frameAt(t).box;
  left = Math.min(left, x0); right = Math.max(right, x1); top = Math.min(top, y0); bottom = Math.min(bottom, y1);
}
ok('in the right half (its left edge right of 820 px)', left > 820, `${left} px`);
ok('its top inside the frame, with a margin', top > 40, `${top} px`);
ok('running off the bottom all loop', bottom > 1080 + 100, `the least ${bottom - 1080} px past`);
ok('at most a sliver past the right edge', right < 1920 + 60, `${right - 1920} px`);
console.log(fails ? `${fails} failed` : 'all ok');
process.exitCode = fails ? 1 : 0;
