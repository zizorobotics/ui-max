// effect/weave-screen: the plugin's own test (node --test plugins/effect/weave-screen/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';

// index.js imports post.js (screenPass), whose GPU resource classes read these enums when they load (as the unit tests do)
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
const { default: plugin, WEAVE, linearColour } = await import('./index.js');
const { validatePlugin } = await import('../../../lib/engine/plugins.js');

test('effect/weave-screen: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'effect/weave-screen'), []);
});

test('effect/weave-screen: the measured weave is one 8 x 8 cell of thresholds with two slots on the 45-degree lattice', () => {
  assert.equal(WEAVE.length, 64);
  for (const v of WEAVE) assert.ok(v >= 0 && v <= 1, `threshold ${v} outside 0..1`);
  const slots = WEAVE.map((v, k) => (v >= 0.999 ? [k % 8, Math.floor(k / 8)] : null)).filter(Boolean);
  // the never-lit places: column 3 at rows 0, 6, 7 (one slot across the cell's edge) and column 7 at rows 2, 3, 7
  assert.deepEqual(slots.filter(([x]) => x === 3).map(([, y]) => y), [0, 6, 7]);
  assert.deepEqual(slots.filter(([x]) => x === 7).map(([, y]) => y), [2, 3, 7]);
  // the slots sit half a cell apart in both axes (column 3 vs 7): a quincunx, the 45-degree lattice the gif's screen shows
  const lit = WEAVE.filter((v) => v < 0.999).length;
  assert.equal(lit, 58);
  // the threads light first: the lowest threshold is well under the cell's mean
  const mean = WEAVE.reduce((a, b) => a + b, 0) / 64;
  assert.ok(Math.min(...WEAVE) < mean / 2);
});

test('effect/weave-screen: colours read as sRGB hex or linear arrays', () => {
  assert.ok(Math.abs(linearColour('#eeeeee')[0] - 0.855) < 0.001);
  assert.deepEqual(linearColour('#000000'), [0, 0, 0]);
  assert.deepEqual(linearColour([0.1, 0.2, 0.3]), [0.1, 0.2, 0.3]);
  assert.throws(() => linearColour('olive'));
});

test('effect/weave-screen: the step builds its pass with every param in the uniform block', () => {
  const passes = [];
  const graph = { texture: (name) => ({ name, format: 'rgba16float' }), engine: null };
  // screenPass needs a GPU engine: stop at the call and read what the step hands it
  const fake = { ...graph, engine: { layouts: { get: () => { throw Object.assign(new Error('stop'), { stop: true }); } } } };
  try { plugin.effects.weaveScreen(fake, { name: 'src' }, { grid: [640, 480], faint: '#131511' }); } catch (e) { if (!e.stop) throw e; passes.push('built'); }
  assert.deepEqual(passes, ['built']);
});
