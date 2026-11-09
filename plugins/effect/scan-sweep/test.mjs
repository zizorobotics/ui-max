// effect/scan-sweep: the plugin's own test (node --test plugins/effect/scan-sweep/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { offsetAt, packSteps, MAX_STEPS } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

test('effect/scan-sweep: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/scan-sweep'), []);
});

test('effect/scan-sweep: a held step gives its own offset, exactly, away from the slides', () => {
  const steps = [[0, -20, 325], [110, 80, 225], [470, 420, 28]];
  assert.deepEqual(offsetAt(steps, 50, 40), [-20, 325]);
  assert.deepEqual(offsetAt(steps, 300, 40), [80, 225]);
  assert.deepEqual(offsetAt(steps, 900, 40), [420, 28]);
});

test('effect/scan-sweep: half way through a slide the original is half way between the two steps', () => {
  const steps = [[0, 0, 0], [200, 100, -60]];
  const o = offsetAt(steps, 200, 80);
  assert.ok(Math.abs(o[0] - 50) < 1e-9 && Math.abs(o[1] + 30) < 1e-9, JSON.stringify(o));
  // the slide is monotone and confined to its width
  assert.deepEqual(offsetAt(steps, 160, 80), [0, 0]);
  assert.deepEqual(offsetAt(steps, 240, 80), [100, -60]);
  let last = -1;
  for (let at = 160; at <= 240; at += 4) { const x = offsetAt(steps, at, 80)[0]; assert.ok(x >= last); last = x; }
});

test('effect/scan-sweep: slide 0 jumps at the step', () => {
  const steps = [[0, 0, 0], [100, 30, 0]];
  assert.deepEqual(offsetAt(steps, 99.9, 0), [0, 0]);
  assert.deepEqual(offsetAt(steps, 100, 0), [30, 0]);
});

test('effect/scan-sweep: steps are packed for the shader and checked', () => {
  const p = packSteps([[0, 1, 2], [10, 3, 4]]);
  assert.equal(p.length, MAX_STEPS);
  assert.deepEqual(p[0], [0, 1, 2, 1]);
  assert.deepEqual(p[1], [10, 3, 4, 1]);
  assert.equal(p[2][3], 0);
  assert.throws(() => packSteps([]), /steps must be/);
  assert.throws(() => packSteps([[10, 0, 0], [5, 0, 0]]), /increasing/);
  assert.throws(() => packSteps([[0, 0]]), /step 0/);
  assert.throws(() => packSteps(Array.from({ length: 9 }, (_, i) => [i, 0, 0])), /steps must be/);
});
