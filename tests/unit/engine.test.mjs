// CPU-side engine tests: node --test tests/unit/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mat4, vec3, quat, alignTo } from '../../lib/engine/math.js';
import { packParams } from '../../lib/engine/params.js';
import { resolveQuality } from '../../lib/engine/quality.js';
import { makeRng, makeNoise } from '../../lib/engine/random.js';

const near = (a, b, eps = 1e-5) => Math.abs(a - b) <= eps;

test('alignTo rounds up to the alignment', () => {
  assert.equal(alignTo(0, 256), 0); assert.equal(alignTo(1, 256), 256); assert.equal(alignTo(256, 256), 256); assert.equal(alignTo(300, 16), 304);
});

test('mat4: multiply, invert, compose round-trip', () => {
  const t = vec3.create(1, 2, 3), r = quat.fromAxisAngle(quat.create(), [0, 1, 0], 0.7), s = vec3.create(2, 2, 2);
  const m = mat4.compose(mat4.create(), t, r, s);
  const inv = mat4.invert(mat4.create(), m);
  const id = mat4.multiply(mat4.create(), m, inv);
  for (let i = 0; i < 16; i++) assert.ok(near(id[i], i % 5 === 0 ? 1 : 0), `identity[${i}] = ${id[i]}`);
  const p = vec3.transformMat4(vec3.create(), [0, 0, 0], m);
  assert.deepEqual(Array.from(p), [1, 2, 3]);
});

test('mat4: reversed-Z infinite projection maps near → 1 and far → 0', () => {
  const pr = mat4.perspectiveReversedInfinite(mat4.create(), Math.PI / 3, 16 / 9, 0.1);
  assert.ok(near(vec3.transformMat4(vec3.create(), [0, 0, -0.1], pr)[2], 1));
  assert.ok(vec3.transformMat4(vec3.create(), [0, 0, -1e5], pr)[2] < 1e-5);
  assert.ok(vec3.transformMat4(vec3.create(), [0, 0, -1], pr)[2] > vec3.transformMat4(vec3.create(), [0, 0, -2], pr)[2], 'nearer is larger');
});

test('packParams follows WGSL uniform layout rules', () => {
  const P = packParams({ a: 1, v: [1, 2, 3], b: 2, d: [4, 5], u_count: 7 });
  assert.deepEqual(P.fields.map((f) => [f.name, f.offset, f.type]), [['a', 0, 'f32'], ['v', 16, 'vec3f'], ['b', 28, 'f32'], ['d', 32, 'vec2f'], ['u_count', 40, 'u32']]);
  assert.equal(P.size, 48);
  assert.equal(P.struct('T'), 'struct T { a: f32, v: vec3f, b: f32, d: vec2f, u_count: u32 };');
  const buf = new ArrayBuffer(P.size), f32 = new Float32Array(buf), u32 = new Uint32Array(buf);
  P.write(f32, { a: 9 }, u32);
  assert.equal(f32[0], 9); assert.deepEqual(Array.from(f32.slice(4, 7)), [1, 2, 3]); assert.equal(f32[7], 2); assert.equal(u32[10], 7);
  const E = packParams({});
  assert.equal(E.size, 16); assert.match(E.struct(), /_pad: f32/);
});

test('resolveQuality picks the tier and falls back web → master', () => {
  const def = { quality: { particles: { master: 4e6, web: 3e5, mobile: 4e4 }, scale: { master: 2, web: 1 }, substeps: 3 } };
  assert.deepEqual(resolveQuality(def, 'mobile'), { tier: 'mobile', particles: 4e4, scale: 1, substeps: 3 });
  assert.deepEqual(resolveQuality(def, 'master'), { tier: 'master', particles: 4e6, scale: 2, substeps: 3 });
  assert.equal(resolveQuality({}, 'web').scale, 1);
});

test('camera dolly takes any easing name (CSS, GSAP, drawn curves), not only the four built in', async () => {
  const { Camera } = await import('../../lib/engine/camera.js');
  const cam = new Camera();
  cam.dolly([0, 0, 0], [10, 0, 0], 0.5, { ease: 'inOutCubic', target: [0, 0, -1] });
  assert.ok(near(cam.position[0], 5), `inOutCubic at 0.5 is the midpoint, got ${cam.position[0]}`);
  cam.dolly([0, 0, 0], [10, 0, 0], 0.25, { ease: 'power2.out', target: [0, 0, -1] });
  assert.ok(near(cam.position[0], 10 * (1 - Math.pow(0.75, 3))), 'GSAP names');
  cam.dolly([0, 0, 0], [10, 0, 0], 0.5, { ease: 'smooth', target: [0, 0, -1] });
  assert.ok(near(cam.position[0], 5), 'the built-in names still work');
});

test('rng and noise are deterministic per seed', () => {
  const a = makeRng(42), b = makeRng(42), c = makeRng(43);
  const sa = [a(), a(), a.gauss()], sb = [b(), b(), b.gauss()];
  assert.deepEqual(sa, sb); assert.notEqual(sa[0], c());
  const n1 = makeNoise(7), n2 = makeNoise(7);
  assert.equal(n1.noise2(1.3, 2.1), n2.noise2(1.3, 2.1));
  assert.ok(Math.abs(n1.noise3(0.5, 0.25, 0.75)) <= 1);
});
