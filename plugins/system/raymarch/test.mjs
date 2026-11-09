// system/raymarch: the plugin's own test (node --test plugins/system/raymarch/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin, { sunLight, lightsOf, checkSpec, linear } from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('system/raymarch: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'system/raymarch'), []);
});

test('the sun stands where azimuth and elevation say, and lights a facing surface with its intensity', () => {
  const s = sunLight({ azimuth: 0, elevation: 90, intensity: 5, distance: 100 });
  assert.ok(close(s.pos[1], 100, 1e-6) && Math.abs(s.pos[0]) < 1e-6 && Math.abs(s.pos[2]) < 1e-6, 'straight up');
  assert.ok(close(s.intensity / (100 * 100), 5), 'irradiance at the scene = intensity');
  const r = sunLight({ azimuth: 90, elevation: 0, distance: 10 });
  assert.ok(close(r.pos[0], 10, 1e-6) && Math.abs(r.pos[1]) < 1e-6, 'azimuth 90 is the camera right (+x)');
  const f = sunLight({ azimuth: 0, elevation: 0, distance: 10 });
  assert.ok(close(f.pos[2], -10, 1e-6), 'azimuth 0 is ahead of the camera (-z)');
  const d = Math.hypot(...sunLight({ azimuth: 37, elevation: 21, distance: 500 }).pos);
  assert.ok(close(d, 500, 1e-6), 'at its distance');
  assert.ok(close(sunLight({ softness: 14, distance: 700 }).radius, 50), 'softness k = distance / radius');
  assert.ok(close(sunLight({ softness: 1000, distance: 128 }).radius, 1), 'softness capped at 128 (hard)');
});

test('lights: the sun first, the point lights after, at most four; colours are linear', () => {
  const ls = lightsOf({ sun: { azimuth: 10, elevation: 30 }, lights: [{ pos: [1, 2, 3], intensity: 4, color: '#ffffff' }] });
  assert.equal(ls.length, 2);
  assert.ok(ls[0].pos[1] > 0, 'the sun is up');
  assert.deepEqual(ls[1].pos, [1, 2, 3]);
  assert.deepEqual(ls[1].color, [1, 1, 1]);
  assert.ok(close(linear('#808080')[0], 0.21586, 1e-4), '#808080 is 0.216 linear');
  assert.throws(() => lightsOf({ sun: {}, lights: [{ pos: [0, 0, 0] }, { pos: [0, 0, 0] }, { pos: [0, 0, 0] }, { pos: [0, 0, 0] }] }), /at most 4/);
  assert.throws(() => lightsOf({ lights: [{ intensity: 3 }] }), /pos/);
});

test('the spec: a scene must define map(), a material goes on its own', () => {
  assert.ok(checkSpec({ scene: 'fn map(p: vec3f) -> vec2f { return vec2f(p.y, 1.0); }' }));
  assert.throws(() => checkSpec({ scene: 'fn other() {}' }), /fn map/);
  assert.throws(() => checkSpec({}), /fn map/);
  assert.throws(() => checkSpec({ scene: 'fn map(p: vec3f) -> vec2f { return vec2f(0.0); } fn material(id: f32, p: vec3f, n: vec3f) -> Material { var m: Material; return m; }' }), /material/);
  assert.ok(checkSpec({ scene: 'fn map(p: vec3f) -> vec2f { return vec2f(p.y, 1.0); }', material: 'fn material(id: f32, p: vec3f, n: vec3f) -> Material { var m: Material; return m; }' }));
  assert.throws(() => checkSpec({ scene: 'fn map(p: vec3f) -> vec2f { return vec2f(p.y, 1.0); }', material: 'nothing' }), /material/);
});

test('the system keeps live values: params merge, the sun moves', () => {
  if (globalThis.GPUBufferUsage) return;   // render needs a GPU; set() does not
  const sys = plugin.systems.raymarch({}, { scene: 'fn map(p: vec3f) -> vec2f { return vec2f(p.y, 1.0); }', params: { a: 1, b: 2 }, sun: { elevation: 20 } }, { name: 'x' });
  assert.equal(sys.depth, true);
  sys.set({ params: { b: 3 }, sun: { elevation: 40 } });
  const d = sys.describe();
  assert.deepEqual(d.params.sort(), ['a', 'b']);
  assert.equal(d.lights, 1);
});
