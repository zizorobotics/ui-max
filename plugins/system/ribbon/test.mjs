// system/ribbon: the plugin's own test (node --test plugins/system/ribbon/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { ribbonTables, ribbonWGSL, ribbonParams, linearRGB, MAX_POINTS } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} not within ${eps} of ${b}`);
const straight = { path: { points: [[10, 50], [110, 50]], smooth: 'linear' }, width: 20 };

test('system/ribbon: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'system/ribbon'), []);
});

test('system/ribbon: a spine is a table of (x, y, arc length) and each band knows its place in it', () => {
  const t = ribbonTables({ ribbons: [straight, { path: { points: [[0, 0], [0, 30], [40, 30]], smooth: 'linear' }, width: 10 }] });
  assert.equal(t.bands.length, 2);
  near(t.bands[0].length, 100, 1e-6, 'a straight 100 px spine');
  near(t.bands[0].half, 10, 1e-9, 'half the width');
  assert.equal(t.bands[1].start, t.bands[0].count, 'the second band starts after the first');
  near(t.bands[1].length, 70, 1e-6, 'an L of 30 + 40 px');
  const last = t.pts[t.bands[1].start + t.bands[1].count - 1];
  near(last[2], 70, 1e-6, 'the arc length runs to the end');
  // a smoothed spine passes through its points and is longer than its chords
  const s = ribbonTables({ ribbons: [{ path: [[0, 0], [50, 40], [100, 0]], width: 8 }] });
  assert.ok(s.pts.some((p) => Math.hypot(p[0] - 50, p[1] - 40) < 1e-6), 'through the middle point');
  assert.ok(s.bands[0].length > 2 * Math.hypot(50, 40) - 1e-6, 'a curve is no shorter than its chords');
});

test('system/ribbon: the shader has one block per band, the fill each band asked for, and reads the strips only for text', () => {
  const spec = { strips: '@strips', ribbons: [
    { ...straight, fill: { strip: [10, 10, 330, 48], period: 350, ink: '#000000', paper: '#ffffff' } },
    { ...straight, fill: { stripes: [12, 0.45] } },
    { ...straight, fill: { ramp: ['#46f0ff', [0.25, '#ffffff'], '#14207e'], period: 600 } },
    { ...straight, fill: '#ff3a14', ends: 'round' }] };
  const w = ribbonWGSL(spec);
  for (let i = 0; i < 4; i++) { assert.ok(w.includes(`// band ${i}:`), `band ${i} block`); assert.ok(w.includes(`U.draw${i}`), `draw${i} is live`); }
  assert.ok(w.includes('rb_strip(') && w.includes('textureSampleLevel(strips'), 'text band reads the strips layer');
  assert.ok(w.includes('fn rb_ramp2('), 'the ramp band has its ramp');
  assert.ok(!/\bloop\s*\{|while\s*\(\s*true/.test(w), 'no unbounded loop');
  assert.ok(w.includes(`k < ${MAX_POINTS}u`), 'the spine loop is bounded');
  const plain = ribbonWGSL({ ribbons: [straight] });
  assert.ok(!plain.includes('textureSampleLevel(strips'), 'no text band: no strips input');
  // a ramp with positions from even spacing
  const t = ribbonTables({ ribbons: [{ ...straight, fill: { ramp: ['#000000', '#ffffff', '#000000'] } }] });
  assert.deepEqual(t.bands[0].fill.stops.map((s) => s[0]), [0, 0.5, 1]);
});

test('system/ribbon: draw and phase are live numbers per band', () => {
  const p = ribbonParams({ ribbons: [{ draw: 0.25, phase: 12 }, {}] }, 2);
  assert.deepEqual(p, { draw0: 0.25, phase0: 12, draw1: 1, phase1: 0 });
});

test('system/ribbon: colours are sRGB hex or linear arrays', () => {
  near(linearRGB('#808080')[0], 0.2158605, 1e-6, 'sRGB 128 is linear 0.216');
  assert.deepEqual(linearRGB([0.5, 0.25, 1]), [0.5, 0.25, 1]);
});

test('system/ribbon: refuses what it cannot do, with a clear message', () => {
  assert.throws(() => ribbonTables({ ribbons: [] }), /must list one or more bands/);
  assert.throws(() => ribbonTables({ ribbons: [{ path: [[0, 0]] }] }), /at least two distinct points/);
  assert.throws(() => ribbonTables({ ribbons: [{ ...straight, width: 0 }] }), /width must be px > 0/);
  assert.throws(() => ribbonTables({ ribbons: [{ ...straight, fill: { strip: [10, 10, 330, 48], period: 100 } }] }), /period must be px >= the strip's width/);
  assert.throws(() => ribbonTables({ ribbons: [{ ...straight, fill: { stripes: [12, 1.5] } }] }), /stripes must be/);
  assert.throws(() => ribbonWGSL({ ribbons: [{ ...straight, fill: { strip: [0, 0, 10, 10] } }] }), /needs "strips"/);
  assert.throws(() => ribbonTables({ ribbons: Array.from({ length: 17 }, () => straight) }), /at most 16/);
  assert.throws(() => ribbonParams({ ribbons: [{ draw: 'all' }] }, 1), /draw must be a share/);
});
