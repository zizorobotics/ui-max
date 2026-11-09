// system/tube: the plugin's own test (node --test plugins/system/tube/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { pathWGSL, tubeWGSL, tubeParams, linearRGB, MAX_SAMPLES } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

test('system/tube: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'system/tube'), []);
});

test('system/tube: knots are analytic paths with their tangents', () => {
  const tre = pathWGSL({ knot: 'trefoil', size: 65, depth: 50 });
  assert.match(tre.kind, /trefoil/);
  assert.match(tre.wgsl, /fn tb_path\(s: f32\)/);
  assert.match(tre.wgsl, /fn tb_tangent\(s: f32\)/);
  assert.match(tre.wgsl, /65\.0 \* \(sin\(s\) \+ 2\.0 \* sin\(2\.0 \* s\)\)/);
  assert.match(tre.wgsl, /-50\.0 \* sin\(3\.0 \* s\)/);   // depth enters as -depth sin 3t
  const tor = pathWGSL({ knot: 'torus', p: 2, q: 3, ring: 140, lobe: 60 });
  assert.match(tor.kind, /torus \(2, 3\)/);
  assert.match(tor.wgsl, /cos\(3\.0 \* s\)/);
});

test('system/tube: drawn points become a closed Catmull-Rom in a small private array', () => {
  const pts = [[0, 0, 0], [100, 0, 10], [100, 100, -10], [0, 100, 0]];
  const w = pathWGSL({ points: pts });
  assert.match(w.kind, /points \(4/);
  assert.match(w.wgsl, /array<vec3f, 4>/);
  assert.match(w.wgsl, /vec3f\(100\.0, 0\.0, 10\.0\)/);
  assert.match(pathWGSL({ points: [[0, 0], [1, 0], [1, 1], [0, 1]] }).wgsl, /vec3f\(1\.0, 1\.0, 0\.0\)/);   // z defaults to 0
});

test('system/tube: the shader loops over the samples and keeps the nearest front sphere', () => {
  const fs = tubeWGSL({ path: { knot: 'trefoil', size: 60, depth: 40 }, samples: 360 });
  assert.match(fs, /for \(var k = 0u; k < 360u;/);
  assert.match(fs, /if \(zf > zbest\)/);
  assert.match(fs, /@fragment fn fs/);
  assert.match(fs, /dpdx\(q1\)/);   // stripe edges from the screen derivative, outside any branch
});

test('system/tube: params in degrees become radians; colours become linear; stripes may be off', () => {
  const p = tubeParams({ center: [250, 260], radius: 46.5, spin: 90, tilt: -30, wobble: 2, fill: '#000000', stripes: { count: 5, width: 0.09, roll: 1, offset: 0.52, color: '#ffffff' } });
  assert.ok(Math.abs(p.spin - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(p.tilt + Math.PI / 6) < 1e-12);
  assert.deepEqual(p.fill, [0, 0, 0]);
  assert.deepEqual(p.stripe, [1, 1, 1]);
  assert.equal(p.striped, 1);
  assert.equal(p.count, 5);
  assert.equal(tubeParams({ radius: 10 }).striped, 0);
  assert.equal(tubeParams({ radius: 10, stripes: { count: 0 } }).striped, 0);
  assert.ok(Math.abs(linearRGB('#808080', 'x')[0] - 0.2158605) < 1e-6);
});

test('system/tube: refusals say what is wrong', () => {
  assert.throws(() => tubeWGSL({ samples: MAX_SAMPLES + 1 }), /samples/);
  assert.throws(() => pathWGSL({ knot: 'figure-eight' }), /trefoil, torus/);
  assert.throws(() => pathWGSL({ points: [[0, 0, 0], [1, 1, 1]] }), /4\.\.64 points/);
  assert.throws(() => pathWGSL({ knot: 'torus', p: 2.5, q: 3 }), /whole p and q/);
  assert.throws(() => tubeParams({ radius: -1 }), /radius/);
  assert.throws(() => tubeParams({ radius: 5, stripes: { width: 1.5 } }), /share of the spacing/);
  assert.throws(() => tubeParams({ radius: 5, center: [1] }), /center/);
});
