// Where the bar sits over the loop: per time, the tip's place along the bar and on screen, the bar's thickness where
// it enters at the right edge and where it leaves (or ends) towards the top-left, and its angle.
//   node projects/yas-cuts-background/measure/track.mjs [t1,t2,...] [--layout C]
import { stateAt } from '../timeline.js';
import { barLine, SPIKE, spikeWidth } from '../bar.js';
import { poseMatrix } from '../../yas-y-background/pose.js';
import { project, toWorld } from '../camera.js';

export function spikeOnScreen(t, layout = 'C') {
  const s = stateAt(t, layout), M = poseMatrix(s.turn, s.shift), cam = { eye: s.eye, target: s.target, roll: s.roll, fov: s.fov };
  const { arm, d } = barLine(), P1 = arm[1];
  const px = (x) => { const q = project(toWorld(M, [P1[0] - d[0] * x, P1[1] - d[1] * x, 0]), cam, 16 / 9); return q && [(q[0] * 0.5 + 0.5) * 1920, (0.5 - q[1] * 0.5) * 1080]; };
  const inside = (p) => p && p[0] >= 0 && p[0] <= 1920 && p[1] >= 0 && p[1] <= 1080;
  // the visible stretch of the centre line, sampled along x
  let xIn = null, xOut = null;
  for (let x = SPIKE.base; x <= s.tip; x += 0.01) { if (inside(px(x))) { if (xIn === null) xIn = x; xOut = x; } }
  return { s, tip: s.tip, tipPx: px(s.tip), tipInside: inside(px(s.tip)), baseInside: inside(px(SPIKE.base)), xIn, xOut,
    wIn: xIn === null ? 0 : spikeWidth(s.tip - xIn), wOut: xOut === null ? 0 : spikeWidth(s.tip - xOut) };
}

if (process.argv[1] && process.argv[1].endsWith('track.mjs')) {
  const times = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '0,0.4,0.8,1.2,1.6,2,2.5,3,3.5,4,4.8,8,13,15.4,16.5,17.5,18.3,19,20').split(',').map(Number);
  const li = process.argv.indexOf('--layout'), layout = li > 0 ? process.argv[li + 1] : 'C';
  for (const t of times) {
    const r = spikeOnScreen(t, layout);
    const p = r.tipPx ? `(${Math.round(r.tipPx[0])}, ${Math.round(r.tipPx[1])})` : 'behind';
    const vis = r.xIn === null ? 'nothing in frame' : `in frame x ${r.xIn.toFixed(2)}…${r.xOut.toFixed(2)}, thickness ${r.wIn.toFixed(3)} at the right … ${r.wOut.toFixed(3)} at the far end`;
    console.log(`${t.toFixed(1).padStart(5)} s  tip x ${r.tip.toFixed(2)} at ${p}${r.tipInside ? ' (in frame)' : ''}  ${vis}  dolly ${r.s.dolly.toFixed(3)}${r.baseInside ? '  BASE IN FRAME' : ''}`);
  }
}
