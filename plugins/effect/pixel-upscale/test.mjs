// effect/pixel-upscale: the plugin's own test (node --test plugins/effect/pixel-upscale/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { keys, tent, tentCdf, exportWeights, keysCdf, exportCubicWeights, cellOf, readPixelOf, upscaleLine } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

test('effect/pixel-upscale: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/pixel-upscale'), []);
});

test('effect/pixel-upscale: Keys weights interpolate and sum to one at every phase, for any sharpness', () => {
  for (const a of [-0.5, -0.75, -1, 0]) {
    assert.equal(keys(0, a), 1);
    assert.ok(keys(1, a) === 0 && keys(2, a) === 0 && keys(2.5, a) === 0);   // === : the kernel may give -0
    for (let f = 0; f < 1; f += 0.05) {
      const s = keys(f + 1, a) + keys(f, a) + keys(f - 1, a) + keys(f - 2, a);
      assert.ok(Math.abs(s - 1) < 1e-12, `a ${a} f ${f}: weights sum to ${s}`);
    }
  }
  assert.equal(tent(0.25), 0.75);
});

test('effect/pixel-upscale: a cell is always read inside a document pixel the pixels system gave that cell', () => {
  // the invariant that lets the step read cells back from the nearest drawing: for any scale > 1 and any origin, the
  // pixel holding a cell's centre shows that cell (pixels.js: floor((doc + 0.5 - origin) / scale)); at exactly 1 a
  // half-pixel origin puts the centre on a pixel border, which is why the step refuses scales <= 1
  for (const scale of [1.01, 1.37, 2, 2.733831, 1080 / 395, 1200 / 439, 4.8, 8.6]) {
    for (const origin of [0, 0.3, -1.7, 12.5]) {
      for (let c = 0; c < 600; c++) {
        assert.equal(cellOf(readPixelOf(c, scale, origin), scale, origin), c, `scale ${scale} origin ${origin} cell ${c}`);
      }
    }
  }
});

test('effect/pixel-upscale: a step crosses one half exactly on the cell edge, with Catmull-Rom\'s small overshoot', () => {
  const s = 1080 / 395;
  const cells = [0, 0, 0, 0, 1, 1, 1, 1];
  const n = Math.floor(cells.length * s);
  const out = upscaleLine(cells, n, s);
  const edge = 4 * s;   // the boundary between cell 3 and cell 4 in document px
  for (let x = 0; x < n; x++) {
    const centre = x + 0.5;
    if (centre < edge - 1e-9) assert.ok(out[x] < 0.5, `x ${x} left of the edge reads ${out[x]}`);
    if (centre > edge + 1e-9) assert.ok(out[x] > 0.5, `x ${x} right of the edge reads ${out[x]}`);
  }
  // the ramp is short: by the next cell's centre the step is within a few percent of its level (clamped at 0 and 1)
  assert.ok(out[Math.floor(5.5 * s)] > 0.97 && out[Math.floor(2.5 * s)] < 0.03);
  // a raw Keys step overshoots by ~7 % (a = -0.5); the clamp keeps display values in 0 … 1
  assert.ok(out.every((v) => v >= 0 && v <= 1));
});

test('effect/pixel-upscale: a one-cell line keeps its darkness and its mass (what a blur would not)', () => {
  const s = 1080 / 395;
  const cells = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
  const n = Math.floor(cells.length * s);
  const out = upscaleLine(cells, n, s);
  const peak = Math.max(...out);
  assert.ok(peak > 0.9, `the line's peak ${peak}`);
  const mass = out.reduce((p, v) => p + v, 0);
  // the nearest drawing gives the cell a whole number of document pixels (2 or 3 at 2.734); the resample gives it its
  // true width, s, plus the kernel's negative lobes clipped at black (about 8 % at a = -0.5)
  let near = 0;
  for (let x = 0; x < n; x++) near += cells[Math.min(cells.length - 1, cellOf(x, s))];
  assert.ok(near === 2 || near === 3, `nearest mass ${near}`);
  assert.ok(mass > s && (mass - s) / s < 0.1, `mass ${mass} against the cell's width ${s}`);
});

test('effect/pixel-upscale: export weights are the cells\' exact shares of the tent: they sum to one, four cells suffice', () => {
  assert.equal(tentCdf(-1), 0);
  assert.equal(tentCdf(0), 0.5);
  assert.equal(tentCdf(1), 1);
  for (const scale of [1080 / 395, 1200 / 439, 4.8, 8.6, 1.5]) {
    for (const radius of [0.5, 1, Math.min(1.4, scale)]) {
      for (let c = 0.5; c < 40; c += 0.37) {
        const w = exportWeights(c, scale, 0.3, radius);
        const sum = w.reduce((s, v) => s + v.w, 0);
        assert.ok(Math.abs(sum - 1) < 1e-12, `scale ${scale} radius ${radius} centre ${c}: ${sum}`);
        assert.ok(w.every((v) => v.w >= -1e-15));
      }
    }
  }
});

test('effect/pixel-upscale: export keeps a cell\'s exact width as its mass and puts the step\'s half on the edge', () => {
  const s = 1080 / 395;
  const line = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
  const out = upscaleLine(line, Math.floor(line.length * s), s, { kernel: 'export' });
  const mass = out.reduce((p, v) => p + v, 0);
  assert.ok(Math.abs(mass - s) < 1e-9, `mass ${mass} against the cell's width ${s}`);   // no lobes, nothing clipped
  const step = [0, 0, 0, 0, 1, 1, 1, 1];
  const o2 = upscaleLine(step, Math.floor(step.length * s), s, { kernel: 'export' });
  for (let x = 0; x < o2.length; x++) {
    const d = x + 0.5 - 4 * s;   // pixel centre minus the edge
    assert.ok(Math.abs(o2[x] - tentCdf(d)) < 1e-12, `x ${x}: ${o2[x]} against T(${d})`);
  }
  // the continuous 10-90 % rise of a tent of radius 1 is 2 (1 - sqrt(0.2)) = 1.11 px: the reference's measured edges are
  // 1.61 px wide on pixels (metrics.py), the model's 1.59
  assert.ok(Math.abs(2 * (1 - Math.sqrt(0.2)) - 1.1056) < 1e-3);
});

test('effect/pixel-upscale: export-cubic weights are the cells\' exact shares of Keys\' kernel: its integral, summing to one', () => {
  for (const a of [-0.5, -0.75]) {
    assert.equal(keysCdf(-2, a), 0);
    assert.equal(keysCdf(0, a), 0.5);
    assert.equal(keysCdf(2, a), 1);
    assert.equal(keysCdf(3.5, a), 1);
    assert.ok(Math.abs(keysCdf(1, a) - (0.5 + (6 - a) / 12)) < 1e-12);   // past 1: the lobes' overshoot
    // its slope is the kernel everywhere on -2 … 2 (a central difference)
    for (let u = -1.95; u < 2; u += 0.1) {
      const h = 1e-5, d = (keysCdf(u + h, a) - keysCdf(u - h, a)) / (2 * h);
      assert.ok(Math.abs(d - keys(u, a)) < 1e-6, `a ${a} u ${u}: slope ${d} against the kernel ${keys(u, a)}`);
    }
  }
  for (const scale of [1080 / 395, 4.8, 8.6, 1.5]) {
    for (let c = 0.5; c < 40; c += 0.37) {
      const sum = exportCubicWeights(c, scale, 0.3, 1).reduce((s, v) => s + v.w, 0);
      assert.ok(Math.abs(sum - 1) < 1e-12, `scale ${scale} centre ${c}: ${sum}`);
    }
  }
});

test('effect/pixel-upscale: export-cubic puts a step\'s half on the edge, is sharper than export, keeps a line\'s mass', () => {
  const s = 4.8;
  const step = [0, 0, 0, 0, 1, 1, 1, 1];
  const out = upscaleLine(step, Math.floor(step.length * s), s, { kernel: 'export-cubic' });
  for (let x = 0; x < out.length; x++) {
    const d = x + 0.5 - 4 * s;   // pixel centre minus the edge
    assert.ok(Math.abs(out[x] - Math.min(1, Math.max(0, keysCdf(d)))) < 1e-12, `x ${x}: ${out[x]} against C(${d})`);
  }
  // half a pixel from an edge the bicubic has collected less than the tent: a sharper ramp (1.40 px on arena-4351190
  // against the tent's 1.56, the reference's 1.44)
  assert.ok(keysCdf(-0.5) < tentCdf(-0.5) && keysCdf(0.5) > tentCdf(0.5));
  const line = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
  const o2 = upscaleLine(line, Math.floor(line.length * s), s, { kernel: 'export-cubic' });
  const mass = o2.reduce((p, v) => p + v, 0);
  // the cell's true width, give or take the lobes clipped on both sides: the overshoot past white in the middle and
  // the undershoot past black outside (4.78 against 4.8 at a 4.8 px pitch)
  assert.ok(Math.abs(mass - s) / s < 0.05, `mass ${mass} against the cell's width ${s}`);
  assert.ok(Math.max(...o2) === 1, 'the overshoot is clamped at white');
});

test('effect/pixel-upscale: the tent (linear) reproduces each cell exactly at its centre, and in between mixes two', () => {
  const s = 3;
  const cells = [0.2, 0.8, 0.4, 1, 0];
  const out = upscaleLine(cells, cells.length * s, s, { kernel: 'linear' });
  for (let c = 0; c < cells.length; c++) assert.ok(Math.abs(out[c * s + 1] - cells[c]) < 1e-12);   // centre of cell c is pixel 3c + 1
  assert.ok(Math.abs(out[2] - (cells[0] * 2 / 3 + cells[1] / 3)) < 1e-12);
});
