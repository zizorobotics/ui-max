// Fibrous dust, on the CPU: the streak draw's exact coverage (the smoothed capsule lays down its true ink at any width)
// and the shadow's grain (speckle that keeps the mean light). The GPU tests (tests/gpu/fibres.tests.js) check the same
// numbers on the card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erf, bandProfile, discIntegral, streakInk, grainLight } from '../../lib/engine/rules.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tolerance ${tol})`);

test('fibres: erf matches the table to 1.5e-7 and is odd', () => {
  for (const [x, v] of [[0, 0], [0.1, 0.1124629160], [0.5, 0.5204998778], [1, 0.8427007929], [1.5, 0.9661051465], [2, 0.9953222650], [3, 0.9999779095]]) {
    close(erf(x), v, 1.5e-7, `erf(${x})`);
    close(erf(-x), -v, 1.5e-7, `erf(-${x})`);
  }
});

test('fibres: the smoothed strip integrates to 2h across at any smoothing (sub-pixel widths keep their ink)', () => {
  for (const h of [0.01, 0.1, 0.35, 1, 3]) for (const s of [0.5, 0.8, 2]) {
    let sum = 0; const dx = 0.002;
    for (let d = -12 - h; d <= 12 + h; d += dx) sum += bandProfile(d, h, s) * dx;
    close(sum, 2 * h, 2e-4 * Math.max(1, 2 * h), `strip h ${h} σ ${s}`);
  }
});

test('fibres: the disc integral is the closed form of the turned profile, πh² when sharp, 2√(2π)σh when tiny', () => {
  for (const h of [0.02, 0.2, 0.5, 1.5, 4]) for (const s of [0.5, 1]) {
    let sum = 0; const dr = 0.001;
    for (let r = dr / 2; r < h + 10 * s; r += dr) sum += bandProfile(r, h, s) * 2 * Math.PI * r * dr;
    close(discIntegral(h, s), sum, 2e-4 * Math.max(1, sum), `disc h ${h} σ ${s}`);
  }
  close(discIntegral(50, 0.5) / (Math.PI * 50 * 50), 1, 2e-4, 'a big sharp disc is πh²');
  close(discIntegral(1e-3, 0.5) / (2 * Math.sqrt(2 * Math.PI) * 0.5 * 1e-3), 1, 1e-3, 'a tiny disc spreads as 2√(2π)σh');
});

test('fibres: a streak lays down exactly its ink: the capsule for a fibre, the dot for motion blur, any width or length', () => {
  // integrate ink × profile(distance to the segment [0, len] × {0}) over the plane on a fine grid
  const lay = (h, len, soft, blur) => {
    const { sigma, ink } = streakInk({ half: h, len, soft, blur });
    const e = h + 7 * sigma, dx = Math.min(0.02, Math.max(h, 0.05) / 4);
    let sum = 0;
    for (let x = -e; x <= len + e; x += dx) for (let y = -e; y <= e; y += dx) {
      const ds = x - Math.min(Math.max(x, 0), len);
      sum += bandProfile(Math.hypot(ds, y), h, sigma) * dx * dx;
    }
    return sum * ink;
  };
  for (const [h, len, soft, blur] of [[0.05, 0, 0.25, 0], [0.35, 0, 0.25, 0], [0.35, 6, 0.25, 0], [0.35, 6, 0.25, 1], [1, 12, 0, 0], [2, 3, 1, 0.5]]) {
    const want = streakInk({ half: h, len, soft, blur }).area;
    const fibre = (2 * h * len + Math.PI * h * h), dot = Math.PI * h * h;
    close(want, fibre * (1 - blur) + dot * blur, 1e-12, 'the true ink');
    close(lay(h, len, soft, blur), want, 0.004 * want + 1e-6, `streak h ${h} len ${len} soft ${soft} blur ${blur}`);
  }
});

test('fibres: grain keeps the mean light at every transmittance and turns it into lit-or-dim grains', () => {
  for (const T of [0, 0.05, 0.33, 0.5, 0.9, 1]) for (const g of [0, 0.3, 0.6, 1]) {
    let sum = 0, lit = 0; const n = 20000;
    for (let i = 0; i < n; i++) { const v = grainLight(T, g, (i + 0.5) / n); sum += v; if (v === 1) lit++; }
    close(sum / n, T, 1e-4, `mean light at T ${T} grain ${g}`);
    if (g === 1) close(lit / n, T, 1e-4, `share fully lit at T ${T}`);
    if (g === 0) assert.equal(grainLight(T, 0, 0.3), T);
  }
  // grain 1: the dark grains are black, so a half shadow is half lit grains, half black ones
  assert.equal(grainLight(0.5, 1, 0.2), 1);
  assert.equal(grainLight(0.5, 1, 0.7), 0);
});
