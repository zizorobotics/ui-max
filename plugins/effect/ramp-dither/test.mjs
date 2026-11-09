// effect/ramp-dither: the plugin's own test (node --test plugins/effect/ramp-dither/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { buildRamps, threshold, ditherCell, linearColour, oklab, MAX_ENTRIES } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

// the UNDERGROUND LABEL palette (arena-32412198, pixelgrid.py): the ground and its shadow, the crystal's range, the type
const GROUND = ['#131727', '#1f1f2f'];
const CRYSTAL = ['#131727', '#1b1b27', '#1f2337', '#272737', '#2b2f3f', '#2f334f', '#373b57', '#3f4367', '#4b4f7b', '#5f5f9b', '#6b6ba7'];
const RAMPS = [GROUND, CRYSTAL, ['#f3f3ff']];
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
// a colour t of the way from a to b in OKLab, back in linear rgb (the inverse of oklab(), for the test's inputs)
function labToLinear([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
const between = (a, b, t) => labToLinear(mix(oklab(linearColour(a)), oklab(linearColour(b)), t));

test('effect/ramp-dither: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/ramp-dither'), []);
});

test('effect/ramp-dither: ramps flatten into entries and neighbour segments; a lone colour is a ramp of one', () => {
  const T = buildRamps(RAMPS);
  assert.equal(T.linear.length, 2 + 11 + 1);
  assert.deepEqual(T.segments.slice(0, 2), [[0, 1], [2, 3]]);
  assert.equal(T.segments.length, 1 + 10 + 1);
  assert.deepEqual(T.segments.at(-1), [13, 13]);
  assert.ok(Math.abs(T.linear[13][0] - linearColour('#f3f3ff')[0]) < 1e-12);
  assert.throws(() => buildRamps([]), /list of ramps/);
  assert.throws(() => buildRamps([['#12345']]), /'#rrggbb'/);
  assert.throws(() => buildRamps([Array.from({ length: MAX_ENTRIES + 1 }, () => '#808080')]), /at most/);
});

test('effect/ramp-dither: the 2 x 2 screen is Bayer, half a step up (a checker at one half)', () => {
  assert.deepEqual([[0, 0], [1, 0], [0, 1], [1, 1]].map((p) => threshold(p, 1)), [0.125, 0.625, 0.875, 0.375]);
  const four = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) four.push(threshold([x, y], 2));
  assert.deepEqual([...four].sort((a, b) => a - b).map((v) => Math.round((v - 0.03125) * 16)), [...Array(16).keys()]);
});

test('effect/ramp-dither: a soft shadow edge halfway between ground and shadow becomes their one-pixel checker, not a third colour', () => {
  const T = buildRamps(RAMPS);
  const half = between('#131727', '#1f1f2f', 0.5);
  const cells = [[0, 0], [1, 0], [0, 1], [1, 1]].map((p) => ditherCell(half, p, T));
  assert.deepEqual(cells, [1, 0, 0, 1]);                       // ground on one diagonal, shadow on the other
  // the reason for the plugin: a global nearest-colour snap (amiga) sends that midpoint to the crystal's #1b1b27
  const all = T.lab.map((v, k) => [k, v.reduce((s, x, j) => s + (x - oklab(half)[j]) ** 2, 0)]).sort((a, b) => a[1] - b[1]);
  assert.equal(all[0][0], 3);                                   // entry 3 = '#1b1b27', a crystal shade
});

test('effect/ramp-dither: along a lit facet each cell takes one of its two neighbouring entries, in the share t asks', () => {
  const T = buildRamps(RAMPS);
  for (const t of [0.25, 0.5, 0.75]) {
    const c = between('#4b4f7b', '#5f5f9b', t);
    const picks = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) picks.push(ditherCell(c, [x, y], T, { dither: 'bayer4' }));
    assert.ok(picks.every((k) => k === 10 || k === 11), `t ${t}: only #4b4f7b (10) and #5f5f9b (11), got ${picks}`);
    assert.equal(picks.filter((k) => k === 11).length, Math.round(16 * t));
  }
});

test('effect/ramp-dither: hold keeps entries flat, bias leans the transition, reach leaves foreign colours alone', () => {
  const T = buildRamps(RAMPS);
  const near = between('#373b57', '#3f4367', 0.2);
  const p4 = [[0, 0], [1, 0], [0, 1], [1, 1]];
  assert.ok(p4.some((p) => ditherCell(near, p, T) === 9));                         // without hold, 1 cell in 4 lifts
  assert.deepEqual(p4.map((p) => ditherCell(near, p, T, { hold: 0.15 })), [8, 8, 8, 8]);
  const half = between('#373b57', '#3f4367', 0.5);
  assert.deepEqual(p4.map((p) => ditherCell(half, p, T, { bias: 0.5 })), [9, 9, 9, 9]);
  assert.equal(ditherCell(linearColour('#ff0000'), [0, 0], T, { reach: 0.1 }), -1);
  assert.equal(ditherCell([0.9, 0.9, 0.95], [1, 0], T), 13);                         // near white: the type's white
});
