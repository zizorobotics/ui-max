// generator/hull: the plugin's own test (node --test plugins/generator/hull/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { hullContours } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

const area = (loop) => { let a = 0; for (let n = 0; n < loop.length; n++) { const [x0, y0] = loop[n], [x1, y1] = loop[(n + 1) % loop.length]; a += x0 * y1 - x1 * y0; } return a / 2; };

test('generator/hull: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'generator/hull'), []);
});

test('generator/hull: one circle gives one loop at r + pad, clockwise, starting at its top', () => {
  const loops = hullContours([[100, 120, 30]], { pad: 10, smooth: 0, cell: 2 });
  assert.equal(loops.length, 1);
  const L = loops[0];
  for (const [x, y] of L) assert.ok(Math.abs(Math.hypot(x - 100, y - 120) - 40) < 0.6, `point ${x},${y} is off the radius 40`);
  assert.ok(area(L) > 0, 'clockwise on screen (y down)');
  assert.ok(Math.abs(L[0][1] - 80) < 1.5, `starts at the top (y ~80), got ${L[0][1]}`);
  // the loop's area is a circle's of radius 40 within 1 %
  assert.ok(Math.abs(area(L) / (Math.PI * 40 * 40) - 1) < 0.01);
});

test('generator/hull: near circles join through the smooth web, far ones stay apart', () => {
  const pair = [[100, 100, 30], [185, 100, 30]];   // padded by 10 they leave a 5 px gap
  assert.equal(hullContours(pair, { pad: 10, smooth: 0 }).length, 2, 'sharp union: two loops');
  assert.equal(hullContours(pair, { pad: 10, smooth: 12 }).length, 1, 'smooth union bridges the gap: one loop');
  assert.equal(hullContours([[100, 100, 30], [400, 100, 30]], { pad: 10, smooth: 12 }).length, 2, 'far apart: two loops');
  // an isolated circle keeps its padded radius under the smooth union (the web only forms between neighbours)
  const far = hullContours([[100, 100, 30], [400, 100, 30]], { pad: 10, smooth: 12, cell: 2 });
  for (const L of far) for (const [x, y] of L) { const d = Math.min(Math.hypot(x - 100, y - 100), Math.hypot(x - 400, y - 100)); assert.ok(Math.abs(d - 40) < 0.8); }
});

test('generator/hull: bounded on a huge spread, empty input gives nothing, the generator returns closed paths', () => {
  const t0 = Date.now();
  const loops = hullContours([[0, 0, 30], [50000, 0, 30], [0, 50000, 30]], { pad: 10, smooth: 10, cell: 1, maxCells: 300 });
  assert.ok(Date.now() - t0 < 5000, 'the grid is capped at maxCells a side');
  assert.ok(Array.isArray(loops));
  assert.deepEqual(hullContours([], {}), []);
  const out = plugin.generators.hull.make({ ...plugin.generators.hull.defaults, circles: [[50, 50, 20]] });
  assert.equal(out.length, 1);
  assert.equal(out[0].closed, true);
  assert.ok(out[0].points.length > 20);
});
