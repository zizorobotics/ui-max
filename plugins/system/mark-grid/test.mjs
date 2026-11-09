// system/mark-grid: the plugin's own test (node --test plugins/system/mark-grid/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { toneTable, packTones, markOf, gridWGSL, gridParams, linearRGB, starArc, MAX_CELLS } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} not within ${eps} of ${b}`);

test('system/mark-grid: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'system/mark-grid'), []);
});

test('system/mark-grid: rows become one tone per cell through the legend; digits are ninths', () => {
  const t = toneTable({ rows: ['0189', '8.  ', '1'], legend: { 8: 1, 1: 0.2 } });
  assert.equal(t.cols, 4);
  assert.equal(t.rows, 3);
  assert.deepEqual(Array.from(t.tones.slice(0, 4)), [0, 51, 255, 255], 'legend 1 -> 0.2, 8 -> 1, 9 -> 9/9');
  assert.deepEqual(Array.from(t.tones.slice(4, 8)), [255, 0, 0, 0], "'.' and ' ' are no mark");
  assert.deepEqual(Array.from(t.tones.slice(8, 12)), [51, 0, 0, 0], 'a short row is padded with no marks');
  const plain = toneTable({ rows: ['09'] });
  near(plain.tones[1] / 255, 1, 1e-9, 'digit 9 is full');
});

test('system/mark-grid: tones pack four to a word, low byte first', () => {
  const w = packTones(new Uint8Array([1, 2, 3, 4, 5]));
  assert.equal(w.length, 2);
  assert.equal(w[0], 1 | (2 << 8) | (3 << 16) | (4 << 24));
  assert.equal(w[1], 5);
});

test('system/mark-grid: a mark knows how far past its cell it reaches', () => {
  const dash = markOf({ shape: 'dash', size: [4, 19], lean: 6 }, [9.7, 22.2]);
  assert.deepEqual(dash.reach, [2, 1]);
  const star = markOf({ shape: 'star', size: [15, 15], stroke: 1.2 }, [7.5, 7.5]);
  assert.deepEqual(star.reach, [2, 2], 'a star on a half-pitch grid reaches two cells');
  assert.throws(() => markOf({ shape: 'star', size: [80, 80] }, [5, 5]), /at most 4/);
});

test('system/mark-grid: the shader carries the tones, the mark and a bounded neighbour search', () => {
  const w = gridWGSL({ origin: [10, 10], pitch: [9.7, 22.2], rows: ['0188', '8811'], legend: { 8: 1, 1: 0.2 }, mark: { shape: 'dash', size: [4, 19], lean: 6 } });
  assert.ok(w.includes('var<private> MG_T: array<u32, 2>'), 'eight cells in two words');
  assert.ok(w.includes('fn mg_mark(') && w.includes('abs(q.y)'), 'the dash body');
  assert.ok(w.includes('for (var dk = -1; dk <= 1; dk++)') && w.includes('for (var dj = -2; dj <= 2; dj++)'), 'the neighbours it can reach, no more');
  assert.ok(!/\bloop\s*\{|while\s*\(\s*true/.test(w), 'no unbounded loop');
  assert.ok(!w.includes('textureSampleLevel(src'), 'rows mode reads no layer');
  const s = gridWGSL({ sample: '@caps', size: [12, 9], pitch: 10, channel: 'luma', mark: { shape: 'star', size: [10, 10], stroke: 1 } });
  assert.ok(s.includes('textureSampleLevel(src') && s.includes('0.7152'), 'sample mode reads the layer at the cell centre');
  assert.ok(s.includes('d = abs(d) -'), 'a stroke makes an outline');
  for (const shape of ['capsule', 'disc', 'box']) assert.ok(gridWGSL({ rows: ['9'], mark: { shape, size: [4, 8] } }).includes('fn mg_mark('), shape);
});

test('system/mark-grid: the star arc passes through both tips and the waist', () => {
  for (const w of [1 - Math.SQRT1_2, 0.35, 0.4, 0.45]) {
    const { c, r } = starArc(w);
    near(Math.hypot(1 - c, 0 - c), r, 1e-9, `tip (1, 0) on the arc, waist ${w}`);
    near(Math.hypot(w - c, w - c), r, 1e-9, `waist (${w}, ${w}) on the arc`);
  }
  near(starArc(1 - Math.SQRT1_2).c, 1, 1e-9, 'the default star: a unit circle about the corner');
  assert.ok(gridWGSL({ rows: ['9'], mark: { shape: 'star', size: [20, 20], waist: 0.4, stroke: 1.2 } }).includes('length(a - vec2f('), 'the waist reaches the shader');
  assert.throws(() => markOf({ shape: 'star', waist: 0.6 }, [20, 20]), /waist/);
});

test('system/mark-grid: the lattice, edge and ink are live numbers', () => {
  const p = gridParams({ origin: [24.4, 58.7], pitch: [9.7, 22.17], edge: 2, ink: '#ffffff' });
  assert.deepEqual(p.origin, [24.4, 58.7]);
  assert.deepEqual(p.pitch, [9.7, 22.17]);
  assert.equal(p.edge, 2);
  assert.equal(p.gamma, 1, 'srgb by default, as 2D tools and video lay edges');
  near(linearRGB('#808080')[0], 0.2158605, 1e-6, 'sRGB 128 is linear 0.216');
  assert.equal(gridParams({ pitch: 8 }).origin[0], 4, 'the first cell centred half a pitch in');
});

test('system/mark-grid: refuses what it cannot do, with a clear message', () => {
  assert.throws(() => gridWGSL({ rows: [] }), /"rows" must list strings/);
  assert.throws(() => gridWGSL({ rows: ['x'] }), /neither a digit nor in the legend/);
  assert.throws(() => gridWGSL({ rows: ['9'], sample: '@a' }), /not both/);
  assert.throws(() => gridWGSL({ sample: 'caps', size: [2, 2] }), /must name a layer/);
  assert.throws(() => gridWGSL({ rows: ['9'], mark: { shape: 'heart' } }), /mark.shape must be one of/);
  assert.throws(() => gridWGSL({ sample: '@a', size: [MAX_CELLS, 2] }), /must be 1\.\./);
  assert.throws(() => gridParams({ edge: 0 }), /edge must be px > 0/);
  assert.throws(() => toneTable({ rows: ['9'], legend: { ab: 1 } }), /one character to a tone/);
});
