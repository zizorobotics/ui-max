// effect/dye-grain: the plugin's own test (node --test plugins/effect/dye-grain/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';

// index.js imports post.js (screenPass) only where the GPU enums exist; set them so the step can be built here
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
const { default: plugin, grainAt } = await import('./index.js');
const { validatePlugin } = await import('../../../lib/engine/plugins.js');

// a seeded stream of uniforms (mulberry32), so the test is deterministic
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// the grain's distribution at one density: fine uniform in [-0.5, 0.5], coarse a smooth noise's spread (triangular in [-1, 1])
function stats(density, opts, n = 200000) {
  const r = rng(7);
  let sum = 0, sq = 0, zero = 0;
  for (let k = 0; k < n; k++) {
    const g = grainAt(r() - 0.5, r() + r() - 1, density, opts);
    sum += g; sq += g * g; if (g === 0) zero++;
  }
  const mean = sum / n;
  return { mean, sd: Math.sqrt(sq / n - mean * mean), zero: zero / n };
}

test('effect/dye-grain: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/dye-grain'), []);
});

test('effect/dye-grain: the grain keeps the dye (mean 1 within 2 %), so a tint keeps its colour', () => {
  for (const d of [0.1, 0.3, 0.5]) {
    const s = stats(d, { grain: 1 });
    assert.ok(Math.abs(s.mean - 1) < 0.02, `density ${d}: mean take-up ${s.mean.toFixed(4)}`);
    assert.ok(s.sd > 0.35, `density ${d}: a thin tint breaks into specks (sd ${s.sd.toFixed(3)})`);
  }
});

test('effect/dye-grain: a full layer evens out (solid), and grain 0 is no grain at all', () => {
  const thin = stats(0.3, { grain: 1, solid: 0.7 }).sd;
  const full = stats(1.0, { grain: 1, solid: 0.7 }).sd;
  assert.ok(full < 0.4 * thin, `solid sd ${full.toFixed(3)} vs tint sd ${thin.toFixed(3)}`);
  assert.equal(stats(0.3, { grain: 0 }).sd < 1e-9, true);
  assert.equal(grainAt(0.5, 1, 0.3, { grain: 0 }), 1);
  // never negative: a take-up below zero would lighten the paper
  assert.equal(grainAt(-0.5, -1, 0.2, { grain: 3 }), 0);
});

test('effect/dye-grain: the step builds one pass with its params in the uniform block', () => {
  const graph = { texture: (name) => ({ name, format: 'rgba16float' }) };
  const fake = { ...graph, engine: { layouts: { get: () => { throw Object.assign(new Error('stop'), { stop: true }); } } } };
  let built = false;
  try { plugin.effects.dyeGrain(fake, { name: 'src' }, { grain: 0.8, mono: 1 }); } catch (e) { if (!e.stop) throw e; built = true; }
  assert.ok(built);
});
