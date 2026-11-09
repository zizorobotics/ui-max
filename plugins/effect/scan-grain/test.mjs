// effect/scan-grain: the plugin's own test (node --test plugins/effect/scan-grain/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { weight, weightOf, softSigma, neighbourCorrelation, smoothNoise } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

test('effect/scan-grain: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/scan-grain'), []);
});

test('effect/scan-grain: the weight peaks at mid grey and never falls below dark', () => {
  assert.equal(weight(0.5), 1);
  assert.equal(weight(0.05, 0.45), 0.45);
  assert.ok(Math.abs(weight(0.3, 0.45) - 0.84) < 1e-12);
  // the measured reference: sigma 4.4 / 7.7 / 6.2 at display luma ~0.18 / 0.43 / 0.68 (ratios 0.57 / 1 / 0.81)
  assert.ok(weight(0.18) / weight(0.43) > 0.5 && weight(0.18) / weight(0.43) < 0.65);
  assert.ok(weight(0.68) / weight(0.43) > 0.8 && weight(0.68) / weight(0.43) < 0.95);
});

test('effect/scan-grain: coverage puts the grain in part-laid inks, not in solids or on paper', () => {
  // the regions of arena-4000934 (display colours) and their measured mono grain (0-255): coverage 1 orders them as
  // the scan does (red and navy solids least, the part-laid green and violet most), luma does not (it puts red near
  // the top)
  const regions = { red: [[0.85, 0.25, 0.25], 5.4], navy: [[0.05, 0.14, 0.53], 4.1], green: [[0.39, 0.54, 0.4], 8.9],
    violet: [[0.53, 0.19, 0.5], 7.2], pink: [[0.89, 0.42, 0.51], 6.4] };
  const ratio = (cov) => Object.values(regions).map(([s, sig]) => sig / weightOf(s, { dark: 0, coverage: cov }));
  const spread = (r) => Math.max(...r) / Math.min(...r);
  assert.ok(spread(ratio(1)) < 1.3, `coverage spread ${spread(ratio(1))}`);
  assert.ok(spread(ratio(1)) < spread(ratio(0)), 'coverage fits the scan better than luma');
  assert.equal(weightOf([0.5, 0.5, 0.5], { dark: 0, coverage: 1 }), 1);
  assert.equal(weightOf([1, 1, 1], { dark: 0.3, coverage: 1 }), 0.3);      // bare paper: only the floor
  assert.equal(weightOf([0.5, 0.5, 0.5], { dark: 0, coverage: 0 }), weight(0.5, 0));
});

// a seeded Gaussian field (mulberry32 + Box-Muller): the kernel's arithmetic is the shader's, so its sigma and its
// neighbour correlation must be what the docs promise
function gaussians(n, seed) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const g = new Float64Array(n);
  for (let i = 0; i < n; i += 2) {
    const r = Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))), th = 2 * Math.PI * rnd();
    g[i] = r * Math.cos(th); if (i + 1 < n) g[i + 1] = r * Math.sin(th);
  }
  return g;
}
const stats = (f, width, height) => {
  let s = 0, s2 = 0, sx = 0, n = 0, nx = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const v = f[y * width + x]; s += v; s2 += v * v; n++;
    if (x < width - 2) { sx += v * f[y * width + x + 1]; nx++; }
  }
  const mean = s / n, varr = s2 / n - mean * mean;
  return { sigma: Math.sqrt(varr), lag1: (sx / nx - mean * mean) / varr };
};

for (const w of [0, 0.15, 0.3]) {
  test(`effect/scan-grain: soft ${w} keeps unit sigma and gives the promised neighbour correlation`, () => {
    const W = 300, H = 300;
    const f = smoothNoise(gaussians(W * H, 7 + Math.round(w * 100)), W, H, w);
    const { sigma, lag1 } = stats(f, W, H);
    assert.ok(Math.abs(sigma - 1) < 0.03, `sigma ${sigma}`);
    assert.ok(Math.abs(lag1 - neighbourCorrelation(w)) < 0.03, `lag1 ${lag1} vs ${neighbourCorrelation(w)}`);
  });
}

test('effect/scan-grain: the kernel sigma the shader divides out', () => {
  assert.equal(softSigma(0), 1);
  assert.ok(Math.abs(softSigma(0.15) - 0.535) < 1e-12);
  assert.ok(Math.abs(neighbourCorrelation(0.15) - 0.3925) < 1e-3);
  assert.ok(Math.abs(neighbourCorrelation(0.16) - 0.4236) < 1e-3);
});
