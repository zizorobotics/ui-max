// Drivers and curves: pure CPU evaluation (node --test tests/unit/drivers.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ease, easeFn, bezier, compileExpr, compileDriver, DriverSet, drive, isLive, applyOp, hexToLinear } from '../../lib/engine/drivers.js';
import { corners, graph, graphCurve, easeCurve, pathCurve, fit, sample } from '../../lib/engine/curves.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const clockAt = (frame, { fps = 30, loop = 60, seed = 1, params = {} } = {}) => ({ frame, time: frame / fps, dt: 1 / fps, phase: loop ? (frame % loop) / loop : 0, seed, fps, loop, params });
const range = (n) => Array.from({ length: n }, (_, i) => i);
// numeric slope and curvature of y(x) from the left and the right of x
const dLeft = (f, x, h = 1e-5) => (f(x) - f(x - h)) / h, dRight = (f, x, h = 1e-5) => (f(x + h) - f(x)) / h;
const d2 = (f, x, h = 1e-4) => (f(x + h) - 2 * f(x) + f(x - h)) / (h * h);

// ---- easing ---------------------------------------------------------------------------------------------
test('every named ease runs 0 → 1; the plain ones never leave 0..1 and never go back', () => {
  for (const [name, f] of Object.entries(ease)) {
    assert.ok(near(f(0), 0, 1e-9), `${name}(0) = ${f(0)}`);
    assert.ok(near(f(1), 1, 1e-9), `${name}(1) = ${f(1)}`);
    if (/Back|Elastic|Bounce/.test(name)) continue;
    let prev = -Infinity;
    for (const x of range(101).map((i) => i / 100)) { const y = f(x); assert.ok(y >= prev - 1e-12 && y >= -1e-12 && y <= 1 + 1e-12, `${name} at ${x}: ${y}`); prev = y; }
  }
  assert.ok(ease.outBack(0.7) > 1, 'outBack overshoots');
});

test('cubic-bezier matches CSS; names, GSAP names, steps and drawn shapes resolve', () => {
  assert.ok(near(easeFn('ease')(0.5), 0.8024033877399112, 1e-4), 'CSS ease at 50% ≈ 0.8024, got ' + easeFn('ease')(0.5));
  assert.ok(near(bezier(0, 0, 1, 1)(0.3), 0.3, 1e-6), 'the diagonal bezier is linear');
  assert.ok(near(easeFn('cubic-bezier(0.42, 0, 0.58, 1)')(0.5), 0.5, 1e-6), 'ease-in-out is symmetric');
  assert.equal(easeFn('power2.out'), ease.outCubic); assert.equal(easeFn('sine.inOut'), ease.inOutSine); assert.equal(easeFn('power0.in'), ease.linear);
  const st = easeFn('steps(4)'); assert.deepEqual([0, 0.24, 0.26, 0.99, 1].map(st), [0, 0, 0.25, 0.75, 1]);
  assert.throws(() => easeFn('wobbly'), /unknown "wobbly"/);
  assert.throws(() => bezier(1.2, 0, 0.5, 1), /x1 and x2 must lie in 0..1/);
  const drawn = easeFn({ curve: [[0.08, 0.9]], tension: 0.8 });
  assert.ok(near(drawn(0), 0) && near(drawn(1), 1), 'a drawn ease runs 0 → 1');
  assert.ok(drawn(0.08) > 0.75 && drawn(0.5) > 0.9, `steep rise then a flat run: f(0.08) ${drawn(0.08).toFixed(3)}, f(0.5) ${drawn(0.5).toFixed(3)}`);
});

// ---- curves ---------------------------------------------------------------------------------------------
test('corners: tension 0 is one loose bend, tension 1 the sharp polyline, between them the bend tightens', () => {
  const P = [[0, 0], [0.1, 0.9], [1, 1]];
  const loose = corners(P, { tension: 0 });
  assert.equal(loose.length, 1); assert.equal(loose[0].kind, 'cubic');
  // tension 0 is a round bend by default: exactly the parabola (quadratic Bézier) P0 → P1 → P2
  const q = (s) => [0, 1].map((k) => (1 - s) ** 2 * P[0][k] + 2 * (1 - s) * s * P[1][k] + s * s * P[2][k]);
  const c = (s) => { const p = loose[0].p, u = 1 - s; return [0, 1].map((k) => u ** 3 * p[0][k] + 3 * u * u * s * p[1][k] + 3 * u * s * s * p[2][k] + s ** 3 * p[3][k]); };
  for (const s of [0.2, 0.5, 0.8]) assert.ok(near(c(s)[0], q(s)[0], 1e-12) && near(c(s)[1], q(s)[1], 1e-12), `round bend = parabola at ${s}`);
  // flow 1: the corner doubled (curvature zero at both ends); explicit flow overrides the default
  assert.deepEqual(corners(P, { tension: 0, flow: 1 })[0].p, [P[0], P[1], P[1], P[2]]);
  const sharp = corners(P, { tension: 1 });
  assert.ok(sharp.every((pc) => pc.kind === 'line') && sharp.length === 2, 'tension 1 leaves two straight lines');
  // the gap between the curve and the corner shrinks as tension rises
  let prev = Infinity;
  for (const t of [0, 0.3, 0.6, 0.9, 1]) { const g = graph(corners(P, { tension: t })); const gap = 0.9 - g.at(0.1); assert.ok(gap < prev - 1e-9 || (t === 1 && near(gap, 0, 1e-9)), `tension ${t}: gap ${gap}`); prev = gap; }
});

test('corners: bends have no kink in slope and zero curvature where they meet the straight runs', () => {
  const g = graph(corners([[0, 0], [0.3, 0.8], [0.7, 0.2], [1, 1]], { tension: 0.4 }));
  for (const pc of g.pieces) {
    const x = (pc.kind === 'line' ? pc.b : pc.p[3])[0];
    if (x <= 0 || x >= 1) continue;
    assert.ok(Math.abs(dLeft(g.at, x) - dRight(g.at, x)) < 2e-3, `slope jumps at x = ${x}: ${dLeft(g.at, x)} vs ${dRight(g.at, x)}`);
  }
  // curvature right at the bend's first point is ~0 (the straight run continues into it)
  const bendStart = g.pieces.find((pc) => pc.kind === 'cubic').p[0][0];
  assert.ok(Math.abs(d2(g.at, bendStart + 1e-3)) < 0.5, `curvature at the bend start ${d2(g.at, bendStart + 1e-3)}`);
});

test('corners: bias moves the bend toward the outgoing side; per-point tension tightens one bend only', () => {
  const P = [[0, 0], [0.5, 1], [1, 1]];
  const bendStart = (opts) => corners(P, opts).find((pc) => pc.kind === 'cubic').p[0][0];
  assert.ok(bendStart({ bias: 0.8 }) > bendStart({ bias: 0 }) + 0.1, 'positive bias starts the bend later');
  const two = (t) => graph(corners([[0, 0], [0.3, 1], [0.6, 0], [1, 1]], { tension: t }));
  const mixed = two([0, 0.95, 0, 0]), loose = two(0);
  assert.ok(Math.abs(mixed.at(0.3) - 1) < Math.abs(loose.at(0.3) - 1) / 4, 'the tight bend hugs its corner');
  assert.ok(near(mixed.at(0.6), loose.at(0.6), 1e-9), 'the other bend is unchanged');
});

test('graph refuses shapes that run back in time', () => {
  assert.throws(() => graph(corners([[0, 0], [0.5, 1], [0.3, 0.5], [1, 1]], { tension: 1 })), /turns back in x/);
  assert.throws(() => graphCurve([[0, 0], [0.5, 1], [0.4, 0]]), /x must never decrease/);
});

test('smooth: through every key, velocity continuous, flat at peaks, no overshoot between keys', () => {
  const keys = [[0, 0], [0.2, 0.8], [0.45, 1], [0.7, 0.3], [1, 0.35]];
  const g = graphCurve(keys);
  for (const [x, y] of keys) assert.ok(near(g.at(x), y, 1e-9), `passes through (${x}, ${y}): ${g.at(x)}`);
  for (const [x] of keys.slice(1, -1)) assert.ok(Math.abs(dLeft(g.at, x) - dRight(g.at, x)) < 2e-3, `velocity continuous at ${x}`);
  assert.ok(Math.abs(g.slope(0.45)) < 1e-9, 'the peak is flat (auto-clamped)');
  for (let i = 0; i < keys.length - 1; i++) {
    const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], lo = Math.min(y0, y1), hi = Math.max(y0, y1);
    for (const k of range(21)) { const y = g.at(x0 + ((x1 - x0) * k) / 20); assert.ok(y >= lo - 1e-9 && y <= hi + 1e-9, `overshoot between keys ${i} and ${i + 1}: ${y}`); }
  }
});

test('smooth: per-key tension, bias, slope, weight and handles do what they say', () => {
  const base = [[0, 0], { x: 0.5, y: 1 }, [1, 0.2]];
  const at = (opts) => graphCurve([[0, 0], { x: 0.5, y: 1, ...opts }, [1, 0.2]]);
  // tension 1 → zero handles at the key: the two sides leave in different directions (a tight turn)
  const tight = at({ tension: 1 }), loose = graphCurve(base);
  assert.ok(Math.abs(dLeft(tight.at, 0.5) - dRight(tight.at, 0.5)) > 0.5, 'tension 1 turns sharply at the key');
  assert.ok(Math.abs(dLeft(loose.at, 0.5) - dRight(loose.at, 0.5)) < 2e-3, 'tension 0 is smooth at the key');
  // explicit slope (both sides) and broken slopes
  assert.ok(near(at({ slope: 1.5 }).slope(0.5), 1.5, 1e-6), 'slope 1.5 at the key');
  const broken = at({ slope: [2, -2] });
  assert.ok(near(dLeft(broken.at, 0.5, 1e-7), 2, 1e-3) && near(dRight(broken.at, 0.5, 1e-7), -2, 1e-3), 'slope [in, out] breaks the tangent');
  // a longer out-handle (weight) keeps the slope longer: the value just after the key stays nearer the key's own level
  const w1 = at({ slope: 0, weight: [1 / 3, 1 / 3] }), w2 = at({ slope: 0, weight: [1 / 3, 0.9] });
  assert.ok(w2.at(0.6) > w1.at(0.6), 'heavier out-weight holds the flat tangent longer');
  // explicit Bézier handles, and bias leaning on the incoming chord
  const h = at({ in: [-0.1, 0], out: [0.2, 0.3] });
  assert.ok(near(h.slope(0.5 + 1e-9), 1.5, 1e-3), 'the out handle sets the outgoing slope 0.3 / 0.2');
  const biased = at({ bias: 1 }), unbiased = graphCurve([[0, 0], [0.5, 1], [1, 0.2]], { mode: 'smooth' });
  assert.ok(biased.slope(0.5) > unbiased.slope(0.5) + 0.5, `bias +1 leans on the rising incoming side: ${biased.slope(0.5)} vs ${unbiased.slope(0.5)}`);
  // handles reaching past the next key are pulled back in x, so the value never runs back in time
  const wild = graphCurve([{ x: 0, y: 0, out: [5, 3] }, { x: 1, y: 1, in: [-4, 0] }]);
  let prevX = -1; for (const pc of wild.pieces) for (const q of pc.p ?? [pc.a, pc.b]) { assert.ok(q[0] >= 0 - 1e-12 && q[0] <= 1 + 1e-12, 'handles stay in the span'); prevX = q[0]; }
});

test('natural is C2; monotone never overshoots; linear and step; a repeated time is a jump', () => {
  const keys = [[0, 0], [0.25, 1], [0.5, 0.2], [0.75, 0.9], [1, 0]];
  const nat = graphCurve(keys, { mode: 'natural' });
  for (const [x, y] of keys) assert.ok(near(nat.at(x), y, 1e-9));
  for (const [x] of keys.slice(1, -1)) assert.ok(Math.abs(d2(nat.at, x - 1e-3, 1e-4) - d2(nat.at, x + 1e-3, 1e-4)) < 0.6, `curvature continuous at ${x}`);
  const mono = graphCurve([[0, 0], [0.1, 0.9], [0.2, 0.95], [1, 1]], { mode: 'monotone' });
  for (const k of range(101)) { const y = mono.at(k / 100); assert.ok(y >= -1e-12 && y <= 1 + 1e-12); }
  const lin = graphCurve([[0, 0], [1, 2]], { mode: 'linear' }); assert.ok(near(lin.at(0.25), 0.5));
  const st = graphCurve([[0, 0], [0.5, 1], [1, 2]], { mode: 'step' }); assert.equal(st.at(0.49), 0); assert.equal(st.at(0.75), 1);
  const jump = graphCurve([[0, 0], [0.5, 0.5], [0.5, 2], [1, 2.5]]);
  assert.ok(near(jump.at(0.4999999), 0.5, 1e-3) && near(jump.at(0.5000001), 2, 1e-3), `a cut at 0.5: ${jump.at(0.4999999)} → ${jump.at(0.5000001)}`);
});

test('wrap: a looping curve meets itself with the same value and velocity (smooth and corners)', () => {
  for (const mode of ['smooth', 'corners', 'natural']) {
    const g = graphCurve([[0, 0.2], [0.3, 1], [0.6, 0.1], [0.85, 0.5]], { mode, wrap: true, period: 1, tension: 0.3 });
    assert.ok(near(g.at(0), g.at(1), 1e-9), `${mode}: value at the seam ${g.at(0)} vs ${g.at(1)}`);
    assert.ok(Math.abs(dLeft(g.at, 1) - dRight(g.at, 0)) < 2e-3, `${mode}: velocity at the seam ${dLeft(g.at, 1)} vs ${dRight(g.at, 0)}`);
  }
});

test('fit: a freehand trace becomes few cubics within the tolerance', () => {
  const trace = range(201).map((i) => { const x = i / 200; return [x, ease.outCubic(x)]; });
  const g = graphCurve(trace, { mode: 'fit', tolerance: 0.002 });
  assert.ok(g.pieces.length <= 6, `${g.pieces.length} pieces for an outCubic trace`);
  let worst = 0; for (const [x, y] of trace) worst = Math.max(worst, Math.abs(g.at(x) - y));
  assert.ok(worst < 0.004, `worst error ${worst}`);
  // a 2D wobbly circle as a path
  const circle = range(120).map((i) => { const a = (i / 120) * Math.PI * 2; return [Math.cos(a) * 100, Math.sin(a) * 100]; });
  const pieces = fit(circle, { tolerance: 0.5, closed: true });
  assert.ok(pieces.length <= 12, `${pieces.length} pieces for a circle`);
  for (const p of sample(pieces, { tolerance: 0.1 })) assert.ok(Math.abs(Math.hypot(p[0], p[1]) - 100) < 1.5, 'the fitted circle stays on the circle');
});

test('the user\'s three drawn easings: tight elbow, loose bend, rise-plateau-rise', () => {
  const elbow = easeCurve({ curve: [[0.06, 0.88]], tension: 0.85 });
  assert.ok(elbow(0.03) > 0.35 && elbow(0.06) > 0.75 && elbow(0.2) > 0.89 && elbow(0.9) < 1, 'steep rise, tight turn, long flat run');
  const bend = easeCurve({ curve: [[0.35, 0.75]] });
  assert.ok(bend(0.1) > 0.15 && bend(0.1) < 0.35 && bend(0.9) > 0.95, 'one loose bend');
  const s = easeCurve({ curve: [[0.05, 0.4], [0.25, 0.47], [0.55, 0.47], [0.8, 0.88], [0.95, 0.98]], tension: 0.5 });
  assert.ok(Math.abs(s(0.4) - 0.47) < 0.01 && Math.abs(dRight(s, 0.4)) < 0.05, `a flat plateau around 0.4: ${s(0.4)}, slope ${dRight(s, 0.4)}`);
  let prev = -1; for (const k of range(101)) { const y = s(k / 100); assert.ok(y >= prev - 1e-9, 'never goes back down'); prev = y; }
});

test('paths: corners rounds a closed square inside its corners; smooth passes through points; 3D works', () => {
  const sq = pathCurve([[0, 0], [100, 0], [100, 100], [0, 100]], { mode: 'corners', tension: 0.6, closed: true, tolerance: 0.1 });
  assert.ok(sq.every(([x, y]) => x >= -1e-9 && x <= 100 + 1e-9 && y >= -1e-9 && y <= 100 + 1e-9), 'inside the square');
  assert.ok(!sq.some(([x, y]) => near(x, 100, 1e-6) && near(y, 100, 1e-6)), 'the corner itself is rounded off');
  assert.ok(sq.some(([x, y]) => near(x, 50, 1e-6) && near(y, 0, 1e-6)) || sq.some(([x, y]) => y === 0), 'straight runs stay on the edges');
  const pts = [[0, 0], [40, 30], [80, -10], [120, 20]];
  const sm = pathCurve(pts, { mode: 'smooth', tolerance: 0.05 });
  for (const p of pts) assert.ok(sm.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6), `smooth passes through ${p}`);
  const helix = pathCurve(range(12).map((i) => [Math.cos(i), Math.sin(i), i * 0.3]), { mode: 'smooth', tolerance: 0.01 });
  assert.ok(helix.length > 12 && helix.every((p) => p.length === 3), '3D points stay 3D');
});

// ---- drivers --------------------------------------------------------------------------------------------
test('lfo: waves, cycles per loop (seamless), rate in Hz, range and unipolar', () => {
  const v = (spec, frame, o) => compileDriver({ driver: 'lfo', ...spec }).evaluate(clockAt(frame, o), {});
  assert.ok(near(v({ cycles: 1 }, 15), 1, 1e-9), 'sine peaks a quarter through the loop (frame 15 of 60)');
  assert.ok(near(v({ wave: 'triangle', cycles: 1 }, 15), 1, 1e-9) && near(v({ wave: 'triangle', cycles: 1 }, 45), -1, 1e-9), 'triangle in phase with sine');
  assert.equal(v({ wave: 'square', cycles: 1, duty: 0.25 }, 10), 1); assert.equal(v({ wave: 'square', cycles: 1, duty: 0.25 }, 20), -1);
  assert.ok(near(v({ wave: 'saw', cycles: 1 }, 30), 0, 1e-9), 'saw crosses 0 at mid-cycle');
  assert.ok(near(v({ cycles: 3, base: 2, amp: 0.5 }, 0), v({ cycles: 3, base: 2, amp: 0.5 }, 60), 1e-9), 'whole cycles per loop: frame 0 = frame 60');
  assert.ok(near(v({ rate: 2 }, 3, { fps: 24 }), Math.sin(2 * Math.PI * 2 * (3 / 24)), 1e-9), 'rate in Hz over time');
  assert.ok(near(v({ cycles: 1, range: [10, 20] }, 15), 20, 1e-9) && near(v({ cycles: 1, range: [10, 20] }, 45), 10, 1e-9), 'range maps −1..1 to lo..hi');
  assert.ok(near(v({ cycles: 1, unipolar: true, amp: 4 }, 45), 0, 1e-9), 'unipolar runs 0..amp');
  assert.deepEqual(v({ cycles: 1, base: [1, 2], amp: [0, 1] }, 15), [1, 3], 'vectors');
});

test('noise: seeded, seamless over the loop with cycles, roughly within −1..1', () => {
  const a = compileDriver({ driver: 'noise', cycles: 3, octaves: 2 }, { seed: 5 }), b = compileDriver({ driver: 'noise', cycles: 3, octaves: 2 }, { seed: 6 });
  const va = range(61).map((f) => a.evaluate(clockAt(f), {}));
  assert.ok(near(va[0], va[60], 1e-9), 'phase 0 meets phase 1');
  assert.ok(va.every((x) => Math.abs(x) <= 1.2) && Math.max(...va) - Math.min(...va) > 0.3, 'moves, within range');
  assert.notEqual(va[10], b.evaluate(clockAt(10), {}), 'another seed, another curve');
  assert.equal(va[10], compileDriver({ driver: 'noise', cycles: 3, octaves: 2 }, { seed: 5 }).evaluate(clockAt(10), {}), 'same seed, same value');
});

test('keys: smooth by default, per-segment eases on request, vectors and hex colours, holds outside', () => {
  const k = (spec, frame) => compileDriver({ driver: 'keys', ...spec }).evaluate(clockAt(frame), {});
  assert.ok(near(k({ keys: [[0, 0], [0.5, 1], [1, 0]] }, 30), 1, 1e-9) && k({ keys: [[0, 0], [0.5, 1], [1, 0]] }, 15) > 0.55, 'smooth hump through the keys');
  assert.ok(near(k({ keys: [[0, 0], [0.5, 1, 'linear'], [1, 0]] }, 15), 0.5, 1e-9), 'an explicit ease switches to per-segment easing');
  assert.ok(near(k({ keys: [[0, 0], [1, 1]], ease: 'in' }, 30), 0.25, 1e-9), 'a driver-wide ease');
  assert.deepEqual(k({ keys: [[0, [0, 0, 0]], [1, '#ffffff']], interp: 'linear' }, 30), [0.5, 0.5, 0.5], '#hex values become linear colours');
  assert.ok(near(k({ keys: [[0.2, 3], [0.6, 5]] }, 0), 3) && near(k({ keys: [[0.2, 3], [0.6, 5]] }, 50), 5), 'holds before the first and after the last key');
  assert.ok(near(k({ keys: [[0, 0], [1, 10]], over: 'time', interp: 'linear' }, 15), 5, 1e-9), 'over time in seconds');
  assert.throws(() => compileDriver({ driver: 'keys', keys: [[0, 0], [1, 1, 'out']], interp: 'smooth' }), /ease only applies with interp "ease"/);
  const tight = k({ keys: [[0, 0], { t: 0.1, v: 0.9, tension: 0.9 }, [1, 1]], interp: 'corners' }, 6);
  assert.ok(tight > 0.75, `corners keys hug a tight bend: ${tight}`);
});

test('envelope: attack, decay, sustain, release over a gate; retriggers with every', () => {
  const env = compileDriver({ driver: 'envelope', attack: 0.1, decay: 0.1, sustain: 0.5, release: 0.2, gate: [0.1, 0.5] });
  const at = (ph) => env.evaluate({ phase: ph, time: 0, frame: 0 }, {});
  assert.equal(at(0.05), 0); assert.ok(near(at(0.15), 0.5, 1e-9)); assert.ok(near(at(0.2), 1, 1e-9));
  assert.ok(near(at(0.25), 0.75, 1e-9)); assert.ok(near(at(0.4), 0.5, 1e-9)); assert.ok(near(at(0.6), 0.25, 1e-9)); assert.equal(at(0.75), 0);
  const early = compileDriver({ driver: 'envelope', attack: 0.2, release: 0.2, gate: [0, 0.1] });
  assert.ok(near(early.evaluate({ phase: 0.2 }, {}), 0.25, 1e-9), 'released mid-attack: falls from where it was');
  const rep = compileDriver({ driver: 'envelope', attack: 0.05, release: 0.05, every: 0.25, hold: 0.1 });
  assert.ok(near(rep.evaluate({ phase: 0.07 }, {}), rep.evaluate({ phase: 0.57 }, {}), 1e-9), 'every 0.25 repeats');
});

test('follow: one-pole attack and release in seconds; a seek lands where playback would', () => {
  const set = new DriverSet({ seed: 1 });
  const spec = { driver: 'follow', source: { driver: 'keys', keys: [[0, 0], [0.5, 0], [0.5, 1], [1, 1]], interp: 'linear' }, attack: 0.2, release: 1 };
  const d = set.get(spec);
  const seq = range(60).map((f) => d.evaluate(clockAt(f), {}));
  assert.equal(seq[29], 0);
  const afterTau = seq[30 + 6];   // 6 frames = 0.2 s after the step
  assert.ok(Math.abs(afterTau - (1 - Math.exp(-1))) < 0.06, `≈63% one attack time after the step, got ${afterTau}`);
  const fresh = new DriverSet({ seed: 1 }).get(spec);
  assert.equal(fresh.evaluate(clockAt(45), {}), seq[45], 'seeking straight to frame 45 = playing up to it');
  assert.equal(d.evaluate(clockAt(10), {}), seq[10], 'seeking back recomputes from the start');
});

test('expressions: precedence, functions, names, ease(), errors with positions', () => {
  const env = (vars) => ({ get: (n) => { if (n in vars) return vars[n]; throw new Error('unknown ' + n); } });
  const ev = (src, vars = {}) => compileExpr(src)(env(vars));
  assert.equal(ev('2 + 3 * 4 ^ 2'), 50); assert.equal(ev('-2 ^ 2'), -4); assert.equal(ev('2 ^ 3 ^ 2'), 512);
  assert.equal(ev('1 < 2 ? 10 : 20'), 10); assert.equal(ev('(1 + 2) * 3'), 9); assert.equal(ev('7 % 3'), 1); assert.equal(ev('!0 && 1'), 1);
  assert.ok(near(ev('sin(TAU * phase)', { phase: 0.25 }), 1, 1e-12)); assert.equal(ev('clamp(x, 0, 1)', { x: 3 }), 1);
  assert.ok(near(ev('ease("outBack", 0.7)'), ease.outBack(0.7), 1e-12)); assert.equal(ev('mix(a, b, 0.5)', { a: 2, b: 4 }), 3);
  assert.throws(() => ev('foo(1)'), /unknown function "foo"/); assert.throws(() => ev('1 + * 2'), /unexpected "\*" at 4/); assert.throws(() => ev('(1 + 2'), /expected "\)"/);
  const d = compileDriver({ driver: 'expr', expr: 'value * 2 + $spin' });
  assert.equal(d.evaluate(clockAt(0), { spin: 1 }, 3), 7, 'value (the stack beneath) and $params');
  assert.throws(() => compileDriver({ driver: 'expr', expr: 'nope + 1' }).evaluate(clockAt(0), { a: 1 }), /unknown name "nope"/);
});

test('stacks: add, mul and replace with amounts; clamp', () => {
  assert.equal(applyOp('add', 1, 0.5), 1.5); assert.equal(applyOp('mul', 2, 0.5), 1); assert.equal(applyOp('replace', 2, 5), 5);
  assert.equal(applyOp('replace', 2, 4, 0.5), 3); assert.equal(applyOp('mul', 2, 0, 0.5), 1); assert.deepEqual(applyOp('add', [1, 2], 1), [2, 3]);
  const set = new DriverSet();
  const stack = { value: '$spin', drivers: [{ driver: 'lfo', amp: 0.5, cycles: 1 }, { driver: 'keys', keys: [[0, 0], [0.5, 1]], op: 'mul', interp: 'linear' }], clamp: [0, 1.2] };
  assert.equal(set.value(stack, clockAt(0), { spin: 1 }), 0, 'mul by keys at 0');
  assert.ok(near(set.value(stack, clockAt(15), { spin: 1 }), 0.75, 1e-9), '(1 + 0.5) × 0.5 at phase 0.25');
  assert.ok(near(set.value(stack, clockAt(30), { spin: 1 }), 1, 1e-9));
  assert.equal(set.value({ value: 5, drivers: [], clamp: [0, 2] }, clockAt(0), {}), 2, 'clamp');
});

test('DriverSet: resolves documents, finds live fields, drives params, seeds by path', () => {
  const doc = { a: { driver: 'noise', cycles: 2 }, b: { driver: 'noise', cycles: 2 }, rules: [{ rule: 'curl', strength: '$spin', scale: 2 }, { rule: 'drag', k: 0.3 }] };
  const doc2 = JSON.parse(JSON.stringify(doc));
  const s1 = new DriverSet({ seed: 7 }).prepare(doc), s2 = new DriverSet({ seed: 7 }).prepare(doc2);
  const c = clockAt(12, { params: { spin: 3 } });
  const r1 = s1.resolve(doc, c), r2 = s2.resolve(doc2, c);
  assert.equal(r1.a, r2.a, 'same document, same seed → same values');
  assert.notEqual(r1.a, r1.b, 'two drivers at two paths get two seeds');
  assert.equal(r1.rules[0].strength, 3);
  assert.equal(s1.value('#a0b0c0', c), '#a0b0c0', "strings pass through: a system converts its own '#hex' colours");
  assert.deepEqual(s1.resolve({ color: '#fff', k: { driver: 'keys', keys: [[0, '#000000'], [1, '#ffffff']], interp: 'linear' } }, c).color, '#fff');
  assert.deepEqual(s1.live(doc.rules[0], c), { strength: 3 }); assert.equal(s1.live(doc.rules[1], c), null);
  assert.ok(isLive({ x: [0, { driver: 'lfo' }] }) && !isLive({ x: [0, 1], tex: 'trail' }));
  const defs = { spin: { value: 1, min: 0, max: 4, drivers: [{ driver: 'lfo', amp: 0.5, cycles: 1 }] }, k: { value: 2 } };
  const p = s1.params(defs, { spin: 1, k: 2 }, clockAt(15));
  assert.ok(near(p.spin, 1.5, 1e-9) && p.k === 2, 'param drivers stack on the slider value');
  const f = drive({ driver: 'lfo', range: [0, 10], cycles: 1 });
  assert.ok(near(f(clockAt(15)), 10, 1e-9), 'drive() for code pieces');
  assert.deepEqual(hexToLinear('#ffffff'), [1, 1, 1]);
});

test('drivers: i and n in expressions are an element index and count, 0 and 1 unless given', () => {
  const s = new DriverSet();
  const spec = { driver: 'expr', expr: '10 * i + n' };
  const c = { phase: 0.25, time: 1, frame: 30, params: {} };
  assert.equal(s.value(spec, c), 1, 'evaluated once for a whole system: i = 0, n = 1');
  assert.equal(s.value(spec, c, { i: 3, n: 20 }), 50, 'per element: i = 3, n = 20');
  const lag = { driver: 'expr', expr: '7 * cos(TAU * (phase - 0.55 * i / n))' };
  const a = s.value(lag, c, { i: 0, n: 20 }), b = s.value(lag, c, { i: 19, n: 20 });
  assert.ok(Math.abs(a - b) > 0.5, `one expression lags each element: ${a.toFixed(3)} vs ${b.toFixed(3)}`);
});
