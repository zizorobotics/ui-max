// CPU-side tests for type & chrome: per-glyph layout (pure core with an injected measure), and proof that
// the environment / reflection additions leave every existing shader byte-identical when they are off.
//   node --test tests/unit/type.test.mjs        (PRINT_HASHES=1 prints the source fingerprints)
import { test } from 'node:test';
import assert from 'node:assert/strict';

// the engine modules touch WebGPU enums at import time; plain numbers stand in for them here
Object.assign(globalThis, {
  GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
  GPUMapMode: { READ: 1, WRITE: 2 },
});
const { fnv1a } = await import('../../lib/engine/shader.js');
const { sdfPass } = await import('../../lib/engine/sdf.js');
const { LitPipeline, lights, envParams, ENV_PRESETS, ENV_PACK } = await import('../../lib/engine/shading.js');
const { layoutGlyphs, MOTIONS, hash01 } = await import('../../lib/engine/text.js');
const { jfaSteps, materialOf } = await import('../../lib/engine/textsdf.js');

// a fake font: every letter 10 px wide, 'W' 14, spaces 4; the pair "AV" kerns by −3; ink box = the advance, 7 up, 2 down
const KERN = { AV: -3, VA: -3, To: -2 };
const fakeMeasure = (s) => {
  const w = (c) => (c === ' ' ? 4 : c === 'W' ? 14 : 10);
  const chars = Array.from(s); let width = chars.reduce((a, c) => a + w(c), 0);
  for (let i = 0; i + 1 < chars.length; i++) width += KERN[chars[i] + chars[i + 1]] ?? 0;
  return { width, left: 0, right: chars.length === 1 ? w(chars[0]) : width, ascent: 7, descent: 2 };
};
const lay = (text, o = {}) => layoutGlyphs(text, fakeMeasure, { size: 10, ascent: 8, descent: 2, lineHeight: 1.5, ...o });

test('layout: pen positions, kerning pairs and letter spacing', () => {
  const L = lay('AVA');
  assert.deepEqual(L.glyphs.map((g) => g.x), [0, 7, 14]);
  assert.equal(L.width, 24);
  assert.deepEqual(lay('AVA', { kerning: false }).glyphs.map((g) => g.x), [0, 10, 20]);
  const S = lay('AVA', { letterSpacing: 5 });
  assert.deepEqual(S.glyphs.map((g) => g.x), [0, 12, 24]);
  assert.equal(S.width, 34, 'spacing goes between glyphs, never after the last');
  assert.deepEqual(L.glyphs[1].bbox, [7, 1, 17, 10], 'ink box from the measure, at the baseline (ascent 8)');
  assert.deepEqual(L.ink, [0, 1, 24, 10]);
});

test('layout: wrapping at spaces, overlong words, explicit newlines, alignment and justify', () => {
  const L = lay('aaa bbb ccc ddd', { maxWidth: 70 });            // "aaa bbb" = 30 + 4 + 30 = 64
  assert.deepEqual(L.lines.map((l) => l.text), ['aaa bbb', 'ccc ddd']);
  assert.deepEqual(L.lines.map((l) => l.y), [8, 23]);
  assert.equal(L.height, 8 + 15 + 2);
  const O = lay('abcdefghij', { maxWidth: 35 });
  assert.deepEqual(O.lines.map((l) => l.text), ['abc', 'def', 'ghi', 'j']);
  const N = lay('ab\n\ncd');
  assert.deepEqual(N.lines.map((l) => l.text), ['ab', '', 'cd']);
  assert.deepEqual(N.glyphs.map((g) => g.index), [0, 1, 4, 5], 'indices count characters of the text');
  const C = lay('aaa bbb ccc', { maxWidth: 70, align: 'center' });
  assert.equal(C.lines[1].x, (70 - 30) / 2);
  const R = lay('aaa bbb ccc', { maxWidth: 70, align: 'right' });
  assert.equal(R.lines[0].x, 70 - 64);
  const J = lay('aa bb cc dd', { maxWidth: 70, align: 'justify' });
  const first = J.lines[0], last = J.glyphs[first.end - 1];
  assert.ok(Math.abs(last.x + last.width - 70) < 1e-9, 'a justified line ends at maxWidth');
  assert.equal(J.lines[J.lines.length - 1].width < 70, true, 'the last line stays ragged');
});

test('layout: deterministic, and every ink glyph of the text appears once in order', () => {
  const text = 'To be, or not to be: that is the question.';
  const a = JSON.stringify(lay(text, { maxWidth: 120 })), b = JSON.stringify(lay(text, { maxWidth: 120 }));
  assert.equal(a, b);
  const L = JSON.parse(a);
  assert.equal(L.glyphs.filter((g) => !g.space).map((g) => g.ch).join(''), text.replace(/\s/g, ''));
  for (const l of L.lines) assert.ok(l.width <= 120 + 1e-9, `line "${l.text}" ${l.width}`);
});

test('glyph motions: wave, jitter, enter and arc are pure functions of glyph and clock', () => {
  const L = lay('ABCDE'), g = { cx: 25, cy: 4 }, t = { time: 1.25, phase: 0.25, frame: 30 };
  const run = (m, k = 2) => { const out = { dx: 0, dy: 0, rot: 0, scale: 1, opacity: 1 }; MOTIONS[m.type](m, k, 5, g, L, t, out); return out; };
  const w = run({ type: 'wave', amp: [0, 10], freq: 0, cycles: 1 });
  assert.ok(Math.abs(w.dy - 10) < 1e-9, `wave at phase 0.25 peaks: ${w.dy}`);
  assert.deepEqual(run({ type: 'jitter', offset: [5, 5], seed: 3 }), run({ type: 'jitter', offset: [5, 5], seed: 3 }));
  assert.notDeepEqual(run({ type: 'jitter', offset: [5, 5], seed: 3 }), run({ type: 'jitter', offset: [5, 5], seed: 4 }));
  const done = run({ type: 'enter', progress: 1, from: [0, 100], opacity: 0 }), start = run({ type: 'enter', progress: 0, from: [0, 100], opacity: 0 });
  assert.equal(done.dy, 0); assert.equal(done.opacity, 1); assert.equal(start.dy, 100); assert.equal(start.opacity, 0);
  const mid0 = run({ type: 'enter', progress: 0.5, stagger: 0.5, from: [0, 100] }, 0), mid4 = run({ type: 'enter', progress: 0.5, stagger: 0.5, from: [0, 100] }, 4);
  assert.ok(mid0.dy < mid4.dy, 'staggered: the first glyph is further along than the last');
  const arc = run({ type: 'arc', radius: 100 }, 2);
  assert.ok(Math.abs(arc.dx) < 1e-9 && Math.abs(arc.rot) < 1e-9, 'the middle glyph sits at the top of the arc, upright');
  for (let i = 0; i < 1000; i++) { const h = hash01(7, i, 3); assert.ok(h >= 0 && h < 1); }
});

test('jump flood schedule, environment presets and materials resolve to numbers', () => {
  assert.deepEqual(jfaSteps(32, 512, 512), [32, 16, 8, 4, 2, 1, 1]);
  assert.deepEqual(jfaSteps(20, 64, 64), [32, 16, 8, 4, 2, 1, 1]);
  for (const name of Object.keys(ENV_PRESETS)) {
    const v = envParams({ preset: name });
    for (const f of ENV_PACK.fields) assert.ok([].concat(v[f.name]).every(Number.isFinite), `${name}.${f.name} = ${v[f.name]}`);
  }
  const over = envParams({ preset: 'chrome90s', sky: '#ffffff', rotate: 90, intensity: 2 });
  assert.deepEqual(over.sky, [1, 1, 1]); assert.ok(Math.abs(over.rot - Math.PI / 2) < 1e-12); assert.equal(over.intensity, 2);
  assert.throws(() => envParams({ preset: 'nope' }), /unknown preset "nope"/);
  assert.equal(materialOf({ preset: 'gold' }).metallic, 1);
  assert.deepEqual(materialOf({ albedo: [0.5, 0.5, 0.5] }).albedo, [0.5, 0.5, 0.5]);
  assert.throws(() => materialOf({ preset: 'unobtainium' }), /unknown preset/);
});

// --- shader sources without a GPU ------------------------------------------------------------------
const fakeEngine = () => ({
  layouts: { get: (spec) => ({ spec }) }, onRestore() {}, frameLayout: {}, samplers: { linear: {}, nearest: {} },
  uniforms: { buf: {}, generation: 0 }, stats: { draws: 0 },
  uniform: (bytes) => ({ offset: 0, size: bytes, f32: new Float32Array(bytes / 4 + 64), u32: new Uint32Array(bytes / 4 + 64) }),
});
// the WGSL sdfPass would compile for these options
function sdfSource(opts) {
  const e = fakeEngine(); let src = null;
  e.shaders = { renderPipeline: (d) => { src = d.vertex.src; return {}; } };
  const passes = [];
  const graph = { engine: e, passes, pass(name, io, fn) { passes.push({ allWrites: [], fn }); return {}; }, bindGroup: () => ({}) };
  sdfPass(graph, { out: { format: 'rgba16float' }, ...opts });
  passes[0].fn({ setPipeline() {}, setBindGroup() {}, draw() {} }, { frameBindGroup: {}, frameOffset: 0 });
  return src;
}
const litSource = (opts) => new LitPipeline(fakeEngine(), opts).src;

const SPHERE = 'fn map(p: vec3f) -> vec2f { return vec2f(sd_sphere(p, 1.0), 1.0); }';
const MATERIAL = 'fn material(id: f32, p: vec3f, n: vec3f) -> Material { var m: Material; m.albedo = vec3f(0.9); m.emissive = vec3f(0.0); m.roughness = 0.3; m.metallic = 1.0; return m; }';
const CONFIGS = {
  sdfPlain: () => sdfSource({ scene: SPHERE }),
  sdfDepthLit: () => sdfSource({ scene: SPHERE, depth: { format: 'depth32float' }, material: MATERIAL, lights: [{ pos: [2, 3, 3], intensity: 30 }], params: { k: 1, tint: [1, 0, 0] } }),
  sdfDebug: () => sdfSource({ scene: SPHERE, debug: 't', resources: { vol: { desc: { dimension: '3d' } } } }),
  litDefault: () => litSource({}),
  litTextured: () => litSource({ textures: { txt: {} }, extra: '// extra', cull: 'none', depth: false, fs: '@fragment fn fs(i: VOut) -> @location(0) vec4f { return vec4f(1.0); }' }),
  litLambert: () => litSource({ material: { albedo: '#d8c9a8', roughness: 0.4 }, lights: lights.studio(), targets: ['bgra8unorm'], blend: 'additive' }),
};
// fingerprints of the sources as they were before environment reflections existed (2026-11-04, HEAD 9356582)
const BEFORE_ENV = {
  sdfPlain: 'c769f317:17935', sdfDepthLit: '8cc5c5c4:17962', sdfDebug: '92b68875:17982',
  litDefault: 'bdf0e742:6246', litTextured: '7a1fbbd9:6208', litLambert: 'bdf0e742:6246',
};

test('env off: sdfPass and litPipeline generate byte-identical shaders to the pre-environment engine', () => {
  const now = Object.fromEntries(Object.entries(CONFIGS).map(([k, f]) => { const s = f(); return [k, `${fnv1a(s)}:${s.length}`]; }));
  if (process.env.PRINT_HASHES) console.log(JSON.stringify(now, null, 2));
  for (const [k, v] of Object.entries(BEFORE_ENV)) assert.equal(now[k], v, `${k}: the shader source changed with env off`);
  assert.ok(Object.keys(BEFORE_ENV).length === Object.keys(CONFIGS).length, 'every configuration has a recorded fingerprint');
});
