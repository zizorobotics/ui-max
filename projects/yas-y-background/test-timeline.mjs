// The timeline, checked on the CPU: the loop closes (the camera and the turn at 20 s are the ones at 0 s), nothing jumps
// from one frame to the next, and the skin's numbers are hard at both ends.
// usage: node projects/yas-y-background/test-timeline.mjs
import { stateAt, skinAt, LOOP } from './timeline.js';

let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) failed++; };
const flat = (s) => [...s.eye, ...s.target, ...s.turn];
const fps = 30, N = LOOP * fps;

// the loop closes: frame N is frame 0 again, and the last frame steps into frame 0 like any other step
const a = flat(stateAt(0)), b = flat(stateAt(LOOP)), last = flat(stateAt((N - 1) / fps));
ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-9), 'camera and turn at 20 s equal those at 0 s');
// a jump is a sudden change of speed: the second difference over three frames (on the loop, so the seam counts too)
let maxStep = 0, maxAcc = 0, at = 0;
const S = (f) => flat(stateAt((((f % N) + N) % N) / fps));
for (let f = 0; f < N; f++) {
  const p = S(f - 1), q = S(f), r = S(f + 1);
  maxStep = Math.max(maxStep, ...q.map((v, i) => Math.abs(r[i] - v)));
  const acc = Math.max(...q.map((v, i) => Math.abs(p[i] - 2 * v + r[i])));
  if (acc > maxAcc) { maxAcc = acc; at = f; }
}
const seam = Math.max(...last.map((v, i) => Math.abs(v - a[i])));
console.log(`     fastest move ${maxStep.toFixed(3)} per frame (degrees or scene units)`);
ok(maxAcc < 0.005, `no jump: the largest change of speed is ${maxAcc.toExponential(2)} per frame² (frame ${at})`);
ok(seam <= maxStep + 1e-9, `the seam (frame ${N - 1} → 0) steps ${seam.toExponential(2)}, no more than any other frame`);

// the skin: hard at 0–1.2 s and from 18 s, soft in between
const k0 = skinAt(0), k18 = skinAt(18), k20 = skinAt(19.99), k5 = skinAt(5);
ok(k18.firm === 1 && k20.firm === 1 && k18.pressure === 0 && k20.pressure === 0, 'from 18 s: firm 1, no pressure');
ok(k0.firm === 0 && k0.pressure === 0, 'at 0 s: no pressure (the core holds through the release front, which starts at 1.2 s)');
ok(k5.pressure > 0 && k5.firm === 0 && k5.slackA === 0, 'at 5 s: inflated, taut along the bar, not firming');
const c17 = skinAt(17), c175 = skinAt(17.5);
ok(c17.firmCore < 0.1 && c175.firmCore > c17.firmCore, `the core returns late: firmCore ${c17.firmCore.toFixed(3)} at 17 s, ${c175.firmCore.toFixed(3)} at 17.5 s`);
console.log(failed ? `\n${failed} check(s) failed` : '\nall ok');
process.exitCode = failed ? 1 : 0;
