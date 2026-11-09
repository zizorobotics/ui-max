// effect/shear: the plugin's own test (node --test plugins/effect/shear/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { skewPoint, sourceOf, skewOfSlope } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('effect/shear: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/shear'), []);
});

test('effect/shear: the read is the inverse of the skew, for one axis and for both', () => {
  for (const skew of [[-13.28, 0], [0, -13.28], [20, -10], [-35, 25]]) {
    for (const p of [[0, 0], [158, 332.4], [431.7, 107.5], [12.25, 600.5]]) {
      const q = sourceOf(skewPoint(p, skew, [158, 31.2]), skew, [158, 31.2]);
      assert.ok(close(q[0], p[0], 1e-9) && close(q[1], p[1], 1e-9), `${JSON.stringify(skew)} ${p} -> ${q}`);
    }
  }
});

test('effect/shear: one axis moves pixels along that axis only (edges along it stay exact)', () => {
  // a horizontal skew keeps every row: the read of a pixel centre stays on its row
  const r = sourceOf([200.5, 77.5], [-13.28, 0], [0, 31.2]);
  assert.equal(r[1], 77.5);
  // a vertical skew keeps every column: stems stay upright
  const c = sourceOf([300.5, 210.5], [0, -13.28], [158, 0]);
  assert.equal(c[0], 300.5);
});

test('effect/shear: the measured poster (arena-179934) is one skew of 13.3 degrees', () => {
  // BAM!: the B's stem bottom at x = 158 is y 332.34, the M's right stem bottom at x = 388 is y 278.17, the dot of !
  // at x = 432 ends at 267.92; one baseline (y 332.4 upright) skewed by -13.28 deg about x = 158 puts them there
  const ay = -skewOfSlope(0.236);
  for (const [x, y] of [[158, 332.34], [388, 278.17], [432, 267.92]]) {
    const [, yy] = skewPoint([x, 332.4], [0, ay], [158, 0]);
    assert.ok(Math.abs(yy - y) < 0.5, `x ${x}: ${yy} against ${y}`);
  }
  // TALI: the L's stem, upright at x 308.9 (left edge), leans to 302.07 at y 60, 295.0 at y 90 and 286.92 at y 125
  const ax = -skewOfSlope(0.236);
  for (const [y, x] of [[60, 302.07], [90, 295.0], [125, 286.92]]) {
    const [xx] = skewPoint([308.9, y], [ax, 0], [0, 31.2]);
    assert.ok(Math.abs(xx - x) < 0.5, `y ${y}: ${xx} against ${x}`);
  }
  assert.ok(close(skewOfSlope(0.236), 13.28, 0.01));
});

test('effect/shear: the convention is the shape system\'s (x\' = x + tan(ax) y, y\' = tan(ay) x + y)', () => {
  const [x, y] = skewPoint([10, 20], [45, 0], [0, 0]);
  assert.ok(close(x, 30) && close(y, 20));
  const [x2, y2] = skewPoint([10, 20], [0, 45], [0, 0]);
  assert.ok(close(x2, 10) && close(y2, 30));
});
