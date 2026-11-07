// The pen in motion (lib/engine/pen.js): sigma-lognormal movements, plans fitted to drawn lines, a hand's variation,
// and writeText with a pen in motion or a captured hand (lib/engine/lettering.js). node --test tests/unit/pen.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPlan, runPlan, vary, joinPlans, mapPlan, spanOf } from '../../lib/engine/pen.js';
import { writeText } from '../../lib/engine/lettering.js';
import { makeRng } from '../../lib/engine/random.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// the furthest any point of `pts` lies from the polyline `line`
function farthest(pts, line) {
  let worst = 0;
  for (const p of pts) {
    let bd = Infinity;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      const f = L2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
      bd = Math.min(bd, Math.hypot(p[0] - a[0] - dx * f, p[1] - a[1] - dy * f));
    }
    worst = Math.max(worst, bd);
  }
  return worst;
}
const dense = (pts, n = 40) => pts.slice(1).flatMap((b, i) => { const a = pts[i]; return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }).concat([pts[pts.length - 1]]);

test('pen: one movement goes all the way to its target, fastest at its lognormal mode, along an arc between its tangents', () => {
  const sigma = 0.3;
  const straight = runPlan({ start: [0, 0], moves: [{ to: [6, 0], turn: 0, t0: 0, sigma }] }, { dt: 0.002 });
  assert.ok(dist(straight.pts[straight.pts.length - 1], [6, 0]) < 1e-3, `ends at ${straight.pts.at(-1)}`);
  assert.ok(dist(straight.pts[0], [0, 0]) < 1e-9);
  const k = straight.speed.indexOf(Math.max(...straight.speed));
  assert.ok(Math.abs(straight.t[k] - Math.exp(-sigma * sigma)) < 0.01, `fastest at t ${straight.t[k].toFixed(3)} (mode ${Math.exp(-sigma * sigma).toFixed(3)})`);
  // a quarter turn from (0,0) to (4,4): it leaves heading 45° below the chord and arrives 45° above it
  const arc = runPlan({ start: [0, 0], moves: [{ to: [4, 4], turn: Math.PI / 2, t0: 0, sigma }] }, { step: 0.01 });
  const p = arc.pts, a0 = Math.atan2(p[2][1] - p[0][1], p[2][0] - p[0][0]), a1 = Math.atan2(p.at(-1)[1] - p.at(-3)[1], p.at(-1)[0] - p.at(-3)[0]);
  assert.ok(Math.abs(a0 - 0) < 0.05 && Math.abs(a1 - Math.PI / 2) < 0.05, `tangents ${(a0 * 180 / Math.PI).toFixed(1)}° and ${(a1 * 180 / Math.PI).toFixed(1)}°`);
  assert.ok(dist(p.at(-1), [4, 4]) < 1e-3);
  // a quarter circle of radius 4 about (0, 4)
  assert.ok(p.every((q) => Math.abs(dist(q, [0, 4]) - 4) < 0.02), 'on the circle about (0, 4)');
});

test('pen: a fitted plan retraces lines, corners and curves within half a percent of the cap height, at any overlap', () => {
  const circle = Array.from({ length: 65 }, (_, i) => [3 + 3 * Math.cos(i / 64 * 2 * Math.PI), 5 + 5 * Math.sin(i / 64 * 2 * Math.PI)]);
  const s = Array.from({ length: 61 }, (_, i) => [4 * Math.sin(i / 60 * 2 * Math.PI), 10 * i / 60]);
  const shapes = { zigzag: [[0, 0], [2, 10], [4, 0], [6, 10], [8, 0]], L: [[0, 0], [0, 10], [6, 10]], circle, s };
  for (const overlap of [0.2, 0.45, 0.6]) for (const [name, pts] of Object.entries(shapes)) {
    const plan = fitPlan(pts, { overlap });
    const run = runPlan(plan, { step: 0.05 });
    const miss = farthest(dense(pts), run.pts);
    assert.ok(miss < 0.2, `${name} at overlap ${overlap}: the drawing lies up to ${miss.toFixed(3)} units off the pen's path`);
    assert.ok(Math.abs(plan.err - miss) < 0.06, `${name}: err ${plan.err.toFixed(3)} reports it (${miss.toFixed(3)})`);
  }
  // the pen slows into a corner: the zigzag's sharp points are kept, the S's smooth turns ride on
  const z = fitPlan(shapes.zigzag, { overlap: 0.6 }), gaps = z.moves.slice(1).map((m, i) => m.t0 - z.moves[i].t0);
  assert.ok(gaps.every((g) => g > 0.85 * spanOf(0.3)), `a cusp stops the pen: pauses ${gaps.map((g) => g.toFixed(2))} (a full movement ${spanOf(0.3).toFixed(2)})`);
  // every glyph of the base styles fits within 2 % of the cap
  const W = writeText({ text: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&@', size: 10, at: [0, 10], jitter: 0, pressure: 0 }, { pen: 1, tolerance: 0.02 });
  for (const p of W.paths) {
    if (p.points.length < 3) continue;
    const plan = fitPlan(p.points.map((q) => [q[0], q[1]]), { overlap: 0.45 });
    assert.ok(plan.err < 0.2, `a glyph stroke is retraced within ${plan.err.toFixed(3)} units`);
  }
});

test('pen: a hand repeats a plan with small, seeded errors; joined plans run on without lifting; equal-time marks spread where the pen is fast', () => {
  const plan = fitPlan([[0, 0], [2, 10], [4, 0], [6, 10]], { overlap: 0.45 });
  const noise = { place: 0.2, time: 0.1, turn: 4, spread: 0.1 };
  const a = runPlan(vary(plan, makeRng(3), noise)), b = runPlan(vary(plan, makeRng(3), noise)), c = runPlan(vary(plan, makeRng(4), noise));
  assert.deepEqual(a.pts, b.pts, 'same rng, same stroke');
  const base = runPlan(plan);
  const apart = farthest(c.pts, base.pts), close = farthest(base.pts, c.pts);
  assert.ok(apart > 0.05 && apart < 1.2 && close < 1.2, `another seed moves the stroke a little: ${apart.toFixed(3)} / ${close.toFixed(3)} units`);
  // two plans joined: the pen leaves the first's last target and lands on the second's start without a break
  const p1 = fitPlan([[0, 10], [2, 6], [4, 10]]), p2 = fitPlan([[5, 10], [7, 6], [9, 10]]);
  const j = runPlan(joinPlans(p1, p2), { step: 0.05 });
  for (let i = 1; i < j.pts.length; i++) assert.ok(dist(j.pts[i], j.pts[i - 1]) < 0.06, 'no jump in a joined stroke');
  assert.ok(dist(j.pts[0], [0, 10]) < 1e-6 && dist(j.pts.at(-1), [9, 10]) < 1e-3, 'from the first start to the last end');
  // mapped plans move with their points
  const moved = runPlan(mapPlan(p1, (x, y) => [x + 10, y * 2]));
  assert.ok(dist(moved.pts.at(-1), [14, 20]) < 1e-3);
  // equal times: wide spacing mid-stroke (fast), tight at the ends (slow)
  const line = runPlan({ start: [0, 0], moves: [{ to: [20, 0], turn: 0, t0: 0, sigma: 0.3 }] }, { dt: 0.08 });
  const steps = line.pts.slice(1).map((q, i) => dist(q, line.pts[i]));
  const mid = Math.max(...steps), first = steps[0], last = steps[steps.length - 2];
  assert.ok(mid > 4 * first && mid > 4 * last, `marks ${first.toFixed(3)} … ${mid.toFixed(3)} … ${last.toFixed(3)} units apart`);
});

test('pen: writeText with motion writes every stroke as movement: seeded, inside the same lines, joined when asked, or as marks', () => {
  const o = { text: 'minimum hand', style: 'hand', size: 20, at: [0, 30], seed: 2 };
  const still = writeText(o, { pen: 1 }), moving = writeText({ ...o, movement: true }, { pen: 1 }), again = writeText({ ...o, movement: true }, { pen: 1 });
  assert.deepEqual(moving.paths, again.paths, 'same seed, same movement');
  assert.notDeepEqual(moving.paths, still.paths);
  for (const k of [0, 1, 2, 3]) assert.ok(Math.abs(moving.ink[k] - still.ink[k]) < 2.5, `the ink box stays within a stroke of the still text: ${moving.ink} vs ${still.ink}`);
  // a pen in motion draws through every stroke: its paths are dense and carry pressure that follows speed
  const p = moving.paths.find((q) => q.points.length > 20);
  const pr = p.points.map((q) => q[2]);
  assert.ok(Math.max(...pr) - Math.min(...pr) > 0.1, 'pressure varies along a moving stroke');
  // joins: 1 joins the letters of each word wherever a stroke ends near the next one's start
  const joined = writeText({ ...o, movement: true, joins: 1 }, { pen: 1 });
  assert.ok(joined.paths.length < moving.paths.length, `joined: ${joined.paths.length} strokes against ${moving.paths.length}`);
  // dots: every mark is one point of the pen
  const marks = writeText({ ...o, movement: { dots: 8 } }, { pen: 1 });
  assert.ok(marks.paths.length > 3 * moving.paths.length && marks.paths.every((q) => q.points.length === 2 && dist(q.points[0], q.points[1]) === 0), `${marks.paths.length} marks`);
  assert.throws(() => writeText({ ...o, movement: { wobble: 1 } }), /movement\.wobble: takes numbers for overlap/);
  assert.throws(() => writeText({ ...o, joins: 2 }), /joins must be 0\.\.1/);
});

// a small hand: an o (one ring), an n (two strokes) and a dotted i, two instances of the o
const ring = (cx, r, ry) => Array.from({ length: 17 }, (_, i) => [cx + r * Math.cos(i / 16 * 2 * Math.PI), 10 - ry + ry * Math.sin(i / 16 * 2 * Math.PI)]).flatMap(([x, y]) => [x, y, 1]);
const HAND = {
  hand: 1, name: 'test hand', base: 'hand',
  metrics: { xHeight: 0.5, ascender: 1, descender: 0.4, slant: 0, gap: 0.1, space: 0.6, lineHeight: 1.8, stretch: 1 },
  pen: { width: 0.1, px: 2, pressure: 0 }, jitter: { size: 0, baseline: 0, rotate: 0, slant: 0, spacing: 0, wobble: 0, weight: 0 },
  joins: 0,
  letters: {
    o: [{ w: 4, s: [ring(2, 2, 2.5)] }, { w: 4.4, s: [ring(2.2, 2.2, 2.4)] }],
    n: [{ w: 3.5, s: [[0, 5, 1, 0, 10, 1], [0, 6.5, 1, 1.75, 5, 1, 3.5, 6.5, 1, 3.5, 10, 1]] }],
    i: [{ w: 0.2, s: [[0.1, 5, 1, 0.1, 10, 1], [0.1, 3, 1.2]] }],
  },
};

test('hands: a hand writes its own letters (picking among instances, or the typical one) and the rest in its base style at its lines', () => {
  const o = { text: 'noon in', hand: HAND, size: 30, at: [10, 60], movement: false };
  const a = writeText(o, { pen: 2 }), b = writeText(o, { pen: 2 });
  assert.deepEqual(a.paths, b.paths, 'seeded');
  // o, o: one ring each; n: two strokes; i: a stem and a dot (a dot is the pen pressed: two equal points)
  assert.equal(a.paths.length, 1 + 2 + 1 + 1 + 2 + 2 + 2 - 1, 'strokes: n(2) o(1) o(1) n(2) · i(2) n(2)');
  const dots = a.paths.filter((p) => p.points.length === 2 && dist(p.points[0], p.points[1]) === 0);
  assert.equal(dots.length, 1, 'the i keeps its dot');
  // the n stands on the baseline (y 60) and reaches the x-height (half the cap: y 45)
  const n0 = a.paths.filter((p) => p.vars.letter === 0).flatMap((p) => p.points);
  assert.ok(Math.abs(Math.max(...n0.map((q) => q[1])) - 60) < 1e-6 && Math.abs(Math.min(...n0.map((q) => q[1])) - 45) < 1e-6, 'the n on its lines');
  // pick typical: always the first o
  const typ = writeText({ ...o, pick: 'typical', text: 'oooooooo' }, { pen: 2 });
  const widths = new Set(typ.letters.map((l) => l.width.toFixed(3)));
  assert.deepEqual([...widths], ['4.000'], 'every o the typical one');
  const any = writeText({ ...o, text: 'oooooooooooo', seed: 3 }, { pen: 2 });
  assert.equal(new Set(any.letters.map((l) => l.width.toFixed(3))).size, 2, 'both instances get picked');
  // letters the hand lacks: the base style, set to the hand's x-height (an x: its top at half the cap)
  const x = writeText({ ...o, text: 'x', jitter: 0 }, { pen: 2 }).paths.flatMap((p) => p.points);
  assert.ok(Math.abs(Math.min(...x.map((q) => q[1])) - 45) < 0.01, `a fallback x reaches the hand's x-height: ${Math.min(...x.map((q) => q[1]))}`);
  // a hand as JSON text (what "file:hand.json" loads) writes the same
  assert.deepEqual(writeText({ ...o, hand: JSON.stringify(HAND) }, { pen: 2 }).paths, a.paths);
  // the hand's line height
  const two = writeText({ ...o, text: 'n\nn' }, { pen: 2 }).paths.flatMap((p) => p.points);
  assert.ok(Math.abs(Math.max(...two.map((q) => q[1])) - (60 + 1.8 * 30)) < 1e-6, 'the second line 1.8 caps down');
  assert.throws(() => writeText({ ...o, hand: { name: 'x' } }), /not a hand/);
  assert.throws(() => writeText({ ...o, hand: '{bad' }), /hand is not JSON/);
  assert.throws(() => writeText({ ...o, pick: 'best' }), /pick must be any/);
});

test('hands: boxFit width spans the box side to side and stands the letters on the given baseline at the given size', () => {
  const box = [100.3, 20, 180.7, 90];
  for (const pen of [1, 3]) {
    const w = writeText({ text: 'noon', hand: HAND, box, boxFit: 'width', at: [0, 70.5], size: 24, movement: false }, { pen });
    assert.ok(Math.abs(w.ink[0] - box[0]) < 1e-6 && Math.abs(w.ink[2] - box[2]) < 1e-6, `side to side: ${w.ink}`);
    const pts = w.paths.flatMap((p) => p.points);
    assert.ok(Math.abs(Math.max(...pts.map((q) => q[1])) - 70.5) < 1e-6 && Math.abs(Math.min(...pts.map((q) => q[1])) - (70.5 - 12)) < 1e-6, 'on the baseline, x-height 12 px');
  }
  assert.throws(() => writeText({ text: 'n', hand: HAND, box, boxFit: 'width' }), /boxFit "width" needs at/);
});
