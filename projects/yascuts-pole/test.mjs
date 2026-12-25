// The page's side of the choreography, checked with no browser: where the pole's frame lies on pages of every shape,
// the matte that uncovers the text, that the page and the path tracer's reference frames (../stage.js) keep one time
// and one turn, and the arithmetic of the paint's edges. ("film": the pole's frame, from when the pole was a film.)
//   node projects/yascuts-pole/test.mjs
import { INTRO, INTRO_END, filmLayout, filmPose, bezier, turnAt, turnRate } from './site/timeline.js';
import { METRICS as F, stateAt, ROLL, INTRO_END as FILM_END } from './stage.js';

let failed = 0, passed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`  FAIL  ${name}${detail ? `   (${detail})` : ''}`); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const VIEWS = [[1920, 1080], [1366, 768], [1024, 768], [3840, 2160], [2560, 1080], [1057, 1192], [390, 844], [360, 640], [844, 390]];
const K = INTRO, t1 = K.hold, t2 = t1 + K.snap, t3 = t2 + K.travel;

for (const [W, H] of VIEWS) {
  const L = filmLayout(W, H, F), tag = `${W}×${H}`;
  const poleW = 2 * L.reach, shows = Math.min(W, L.xRight + L.reach) - (L.xRight - L.reach);
  ok(`${tag}: there is somewhere to travel`, L.xRight - L.xLeft > L.reach, `${(L.xRight - L.xLeft).toFixed(0)} px`);
  ok(`${tag}: the travel starts with the whole pole on the page`, L.xLeft - L.reach >= L.edge - 1e-6);
  ok(`${tag}: at rest the pole's left side is a margin inside its column`, near(L.xRight - L.reach, W - L.col + L.edge, 1e-6));
  ok(`${tag}: the column takes at most a quarter of the page`, L.col <= 0.24 * W + 1e-6 && (W - L.col) / W >= 0.75, `${(L.col / W).toFixed(2)}`);
  ok(`${tag}: at rest at least a third of the pole shows, and all of it when there is room`, shows / poleW >= 0.33 && (poleW + 2 * L.edge > 0.24 * W || near(shows, poleW, 1e-6)), `${(shows / poleW).toFixed(2)} of it`);
  ok(`${tag}: zoomed, the drum's left side is just past the page's left edge`, near(filmPose(0, L).x - K.scale * L.drum, -K.startPast * W, 1e-6));

  // sampled finely: no jump, no reversal, no overshoot, and the matte's edge always under the pole
  const dt = 1 / 600; let prev = filmPose(0, L), jumps = 0, back = 0, over = 0, off = 0, rvBack = 0, zoomUp = 0;
  for (let t = dt; t <= INTRO_END + 0.5; t += dt) {
    const p = filmPose(t, L);
    if (Math.abs(p.x - prev.x) / dt > 12 * W) jumps++;
    if (t > t2 + dt && p.x < prev.x - 1e-9) back++;
    if (p.x > L.xRight + 1e-6) over++;
    if (p.zoom > prev.zoom + 1e-9) zoomUp++;
    // the cut rides on the pole's axis: inside the drum, so the solid pole hides it
    if (p.reveal !== Infinity && p.reveal > 0 && Math.abs(p.reveal - p.x) > 0.5 * L.drum) off++;
    if (p.reveal !== Infinity && prev.reveal !== Infinity && p.reveal < prev.reveal - 1e-6) rvBack++;
    prev = p;
  }
  ok(`${tag}: no jump, no turning back, no overshoot`, jumps === 0 && back === 0 && over === 0 && zoomUp === 0, `${jumps} ${back} ${over} ${zoomUp}`);
  ok(`${tag}: the matte's edge stays under the pole and only advances`, off === 0 && rvBack === 0, `${off} ${rvBack}`);
  ok(`${tag}: nothing is uncovered before the pole travels`, filmPose(t2 - 1e-3, L).reveal === 0 && filmPose(0, L).reveal === 0);
  ok(`${tag}: the snap hands over to the travel without a step`, near(filmPose(t2 - 1e-6, L).x, filmPose(t2 + 1e-6, L).x, 0.01) && near(filmPose(t2, L).x, L.xLeft, 1e-6));
  const end = filmPose(INTRO_END, L);
  ok(`${tag}: it ends docked, the whole page uncovered`, end.done && near(end.x, L.xRight, 1e-6) && end.reveal === Infinity && end.zoom === 1);
}

// ---- the page and the film keep one time ---------------------------------------------------------------------------
{
  const L = filmLayout(1920, 1080, F);
  let drift = 0;
  for (let t = 0; t <= INTRO_END + 1; t += 1 / 240) drift = Math.max(drift, Math.abs(filmPose(t, L).zoom - stateAt(t).zoom));
  ok('the page and the film agree on the zoom at every moment', drift < 1e-12, `${drift}`);
  ok('they agree on when the intro ends', near(INTRO_END, FILM_END, 1e-12));
  // the roll baked into the film is a roller's turn over a 16 : 9 page's travel
  const turn = (L.xRight - L.xLeft) / L.drum;
  ok('the film\'s roll is the turn of a roller crossing a 16 : 9 page', near(turn, ROLL, 0.1), `${turn.toFixed(2)} rad against ${ROLL}`);
  let mono = true, last = -1;
  for (let x = 0; x <= 1.0001; x += 0.001) { const y = bezier(K.ease, x).y; if (y < last - 1e-9) mono = false; last = y; }
  ok('the travel curve runs 0 → 1 without turning back', mono && near(bezier(K.ease, 0).y, 0, 1e-9) && near(bezier(K.ease, 1).y, 1, 1e-9));
  ok('the performance is short', INTRO_END <= 4 && t3 <= 2.5, `${t3.toFixed(1)} s to dock, ${INTRO_END.toFixed(1)} s to rest`);
  ok('the film\'s frame holds the pole and the zoomed drum', F.height < 0.9 && 2 * F.reach < 0.5 * F.aspect && 2 * F.drum * F.zoom < 0.85 * F.aspect);
}

// ---- the turn: the page turns the pole itself, by the same function the path tracer's reference frames use ----------
{
  let gap = 0, back = 0, slope = 0, prev = turnAt(0);
  for (let i = 0; i <= (INTRO_END + 2) * 240; i++) {
    const t = i / 240, a = turnAt(t);
    gap = Math.max(gap, Math.abs(a - stateAt(t).yaw * Math.PI / 180));
    if (a < prev - 1e-12) back++;
    prev = a;
    // the speed the page blurs by is the turn's own slope (but at the two instants the roll starts and stops)
    if (Math.abs(t - t2) > 0.01 && Math.abs(t - t3) > 0.01) { const h = 1e-5, num = (turnAt(t + h) - turnAt(t - h)) / (2 * h); slope = Math.max(slope, Math.abs(num - turnRate(t)) / Math.max(1, Math.abs(num))); }
  }
  ok('the page and the reference frames turn the pole by one function', gap < 1e-12, `${gap}`);
  ok('the pole never turns backwards in the intro', back === 0);
  ok('the speed the page blurs by is the slope of the turn', slope < 1e-4, `${slope.toExponential(2)}`);
  ok('the intro hands over to rest at the pole\'s own speed', near(turnRate(INTRO_END), K.spinIdle, 1e-9) && near(turnRate(INTRO_END + 3), K.spinIdle, 1e-12));
}

// ---- the paint's edges: the share of a band a pixel holds, as the page's shader works it out (pole.js band2) -------
// The same arithmetic written here in JS and set against the plain sum it stands for: a band [0, len) of every whole
// number, averaged over a window wa wide and then over one wb wide (a pixel's width and its height across an edge).
{
  const fr = (x) => x - Math.floor(x);
  const hsum = (f, len) => (f < len ? 0.5 * (1 - len) * f * f : 0.5 * (1 - len) * len * len + len * ((f - len) - 0.5 * (f * f - len * len))) - 0.5 * len * (1 - len) * f;
  const band2 = (x, wa, wb, len) => { const p = 0.5 * (wa + wb), q = 0.5 * (wb - wa); return len + (hsum(fr(x + p), len) - hsum(fr(x + q), len) - hsum(fr(x - q), len) + hsum(fr(x - p), len)) / (wa * wb); };
  const brute = (x, wa, wb, len) => { let s = 0; const n = 400; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) s += fr(x + wa * ((i + 0.5) / n - 0.5) + wb * ((j + 0.5) / n - 0.5)) < len ? 1 : 0; return s / (n * n); };
  let worst = 0, rnd = 12345; const next = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 60; k++) {
    const len = [0.27, 0.035, 0.625][k % 3], x = next() * 3 - 1, wa = 0.002 + next() * (k % 2 ? 0.4 : 0.03), wb = 0.002 + next() * (k % 2 ? 0.4 : 0.03);
    worst = Math.max(worst, Math.abs(band2(x, wa, wb, len) - brute(x, wa, wb, len)));
  }
  ok('a slanted edge through a pixel: the share the shader works out is the true one', worst < 4e-3, `worst gap ${worst.toExponential(2)}`);
  ok('the twice-summed band closes on itself (no seam where the band repeats)', [0.27, 0.035, 0.625].every((len) => Math.abs(hsum(1 - 1e-12, len)) < 1e-9 && hsum(0, len) === 0));
}

console.log(failed ? `\n${failed} failed, ${passed} passed` : `all ok (${passed} checks)`);
process.exit(failed ? 1 : 0);
