// system/stamp: the plugin's own test (node --test plugins/system/stamp/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { stampShapes, spinePoints } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} not within ${eps} of ${b}`);
const ellipse = { shape: 'ellipse', r: [5, 20], fill: '#ffffff', stroke: '#000000', strokeWidth: 2 };

test('system/stamp: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'system/stamp'), []);
});

test('system/stamp: copies sit at equal arc length along a straight spine, ends included', () => {
  const c = stampShapes({ path: { points: [[10, 50], [110, 50]], smooth: 'linear' }, count: 11, shape: ellipse });
  assert.equal(c.length, 11);
  c.forEach((s, k) => { near(s.transform[4], 10 + 10 * k, 1e-6, `x of copy ${k}`); near(s.transform[5], 50, 1e-6, `y of copy ${k}`); });
  // heading right: no turn
  near(c[5].transform[0], 1, 1e-9, 'cos'); near(c[5].transform[1], 0, 1e-9, 'sin');
  // the stamp's own keys ride along
  assert.equal(c[3].shape, 'ellipse'); assert.deepEqual(c[3].r, [5, 20]); assert.equal(c[3].fill, '#ffffff');
});

test('system/stamp: spacing in px wins over count; range takes a share of the spine', () => {
  const c = stampShapes({ path: { points: [[0, 0], [0, 200]], smooth: 'linear' }, spacing: 4, range: [0.5, 1], shape: ellipse });
  assert.equal(c.length, 26);   // 100 px / 4 + 1
  near(c[0].transform[5], 100, 1e-6, 'first copy at the range start');
  near(c[25].transform[5], 200, 1e-6, 'last copy at the spine end');
  // heading down the screen: +90 deg (clockwise): x axis -> (0, 1)
  near(c[10].transform[0], 0, 1e-9, 'a'); near(c[10].transform[1], 1, 1e-9, 'b');
});

test('system/stamp: copies turn with a curved spine (a circle of radius 100) and stay on it', () => {
  const pts = Array.from({ length: 73 }, (_, k) => { const a = (k / 72) * 2 * Math.PI; return [200 + 100 * Math.cos(a), 200 + 100 * Math.sin(a)]; });
  const c = stampShapes({ path: { points: pts, smooth: 'linear' }, count: 37, shape: ellipse });
  for (const s of c.slice(1, -1)) {
    const [a, b, , , x, y] = s.transform;
    near(Math.hypot(x - 200, y - 200), 100, 0.1, 'on the circle');
    // the heading is the tangent: perpendicular to the radius
    near(a * (x - 200) + b * (y - 200), 0, 0.5, 'tangent . radius');
  }
  // align false keeps the page's axis; rotate adds degrees
  const d = stampShapes({ path: { points: pts, smooth: 'linear' }, count: 5, align: false, rotate: 90, shape: ellipse });
  for (const s of d) { near(s.transform[0], 0, 1e-9, 'cos 90'); near(s.transform[1], 1, 1e-9, 'sin 90'); }
});

test('system/stamp: scale follows the share along the range; order reverse puts the start on top', () => {
  const c = stampShapes({ path: [[0, 0], [100, 0]], count: 5, scale: [1, 3], shape: ellipse });
  near(Math.hypot(c[0].transform[0], c[0].transform[1]), 1, 1e-9, 'scale at the start');
  near(Math.hypot(c[2].transform[0], c[2].transform[1]), 2, 1e-9, 'scale halfway');
  near(Math.hypot(c[4].transform[0], c[4].transform[1]), 3, 1e-9, 'scale at the end');
  const k = stampShapes({ path: [[0, 0], [100, 0]], count: 3, scale: [[0, 1], [0.5, 4], [1, 2]], shape: ellipse });
  near(Math.hypot(k[1].transform[0], k[1].transform[1]), 4, 1e-9, 'keyed scale');
  const r = stampShapes({ path: [[0, 0], [100, 0]], count: 3, order: 'reverse', shape: ellipse });
  near(r[2].transform[4], 0, 1e-6, 'the start drawn last');
});

test('system/stamp: a smoothed spine passes through its points', () => {
  const P = spinePoints({ points: [[0, 0], [50, 40], [100, 0]], smooth: 'smooth' });
  assert.ok(P.some((p) => Math.hypot(p[0] - 50, p[1] - 40) < 1e-6), 'passes through the middle point');
  near(P[0][0], 0, 1e-9, 'starts at the first'); near(P[P.length - 1][0], 100, 1e-9, 'ends at the last');
});

test('system/stamp: refuses what it cannot do, with a clear message', () => {
  assert.throws(() => stampShapes({ path: [[0, 0], [10, 0]], shape: { ...ellipse, rotate: 30 } }), /cannot carry "rotate"/);
  assert.throws(() => stampShapes({ path: [[0, 0], [10, 0]] }), /"shape" must be one shape/);
  assert.throws(() => stampShapes({ path: [[0, 0], [10, 0]], count: 30000, shape: ellipse }), /at most 20000/);
  assert.throws(() => stampShapes({ path: [[0, 0], [10, 0]], range: [0.5, 0.2], shape: ellipse }), /range must be/);
  assert.throws(() => stampShapes({ path: 'nope', shape: ellipse }), /path must be/);
});
