// CPU side of lib/engine/patterns.js and lib/engine/scatter.js: the pattern twin, the heap's layout, reseeding.
//   node --test tests/unit/scatter.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// scatter.js imports the GPU resource classes; their modules read these enums when they load
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
const PT = await import('../../lib/engine/patterns.js');
const S = await import('../../lib/engine/scatter.js');
const { WGSL } = await import('../../lib/engine/wgsl/lib.js');

test('patterns: every name has an id, the WGSL library is registered as <pattern>, unknown names list the known ones', () => {
  assert.equal(PT.PATTERN_NAMES.length, 17);
  PT.PATTERN_NAMES.forEach((n, i) => assert.equal(PT.patternId(n), i));
  assert.equal(PT.patternId(3), 3);
  assert.ok(WGSL.pattern && /fn pattern\(id: u32, cell: vec2f, tone: f32, uv: vec2f\) -> f32/.test(WGSL.pattern) && /fn bayer8/.test(WGSL.pattern));
  assert.throws(() => PT.patternId('zigzag'), /zigzag.*checker/s);
});

test('patterns: tone patterns print their tone (bayer to 1/64, rules and dots at their periods), fixed patterns their geometry', () => {
  for (const t of [0.125, 0.25, 0.5, 0.75]) {
    assert.ok(Math.abs(PT.patternShare('bayer', t) - t) < 1 / 64 + 1e-9, `bayer ${t}: ${PT.patternShare('bayer', t)}`);
    assert.ok(Math.abs(PT.patternShare('bayer4', t) - t) < 1 / 16 + 1e-9, `bayer4 ${t}`);
    for (const r of ['rules0', 'rules90', 'rules45', 'rules-45']) assert.ok(Math.abs(PT.patternShare(r, t) - t) < 0.02, `${r} ${t}: ${PT.patternShare(r, t)}`);
  }
  assert.equal(PT.patternShare('checker'), 0.5);
  assert.equal(PT.patternShare('diamonds'), 0.5);
  assert.ok(Math.abs(PT.patternShare('bricks') - 0.34375) < 1e-9);
  assert.ok(Math.abs(PT.patternShare('crosses') - 5 / 16) < 1e-9);
  assert.equal(PT.patternShare('dots', 0.25), 0.25);
  assert.equal(PT.patternShare('dots', 1 / 16), 1 / 16);
  // a dot every 4 bits at tone 1/16, paper dots on ink past the half
  assert.equal(PT.patternBit('dots', 0, 0, 1 / 16), 1);
  assert.equal(PT.patternBit('dots', 1, 0, 1 / 16), 0);
  assert.equal(PT.patternBit('dots', 0, 0, 15 / 16), 0);
  assert.equal(PT.patternBit('dots', 1, 0, 15 / 16), 1);
  // negative bit coordinates tile like positive ones
  // (shifted by 48 bits: a multiple of every period here, 2, 3, 4, 8 and 16)
  for (const n of ['checker', 'diamonds', 'bayer', 'bricks', 'crosses', 'rules45']) for (let k = 0; k < 16; k++) assert.equal(PT.patternBit(n, k - 48, k * 3 - 48, 0.4), PT.patternBit(n, k, k * 3, 0.4), `${n} tiles`);
  // the Bayer tile holds each threshold once
  const seen = new Set(); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) seen.add(PT.bayer8(x, y)); assert.equal(seen.size, 64);
  assert.equal(PT.patternBit('flat', 3, 4, 0.37), 0.37);
});

const J = { count: 560, seed: 1, place: { box: [310, 228, 162, 122], round: 0.6, wobble: 0.15 },
  shapes: [{ kind: 'rect', share: 0.62 }, { kind: 'splinter', share: 0.22 }, { kind: 'strip', share: 0.03 }, { kind: 'rag', share: 0.13 }],
  fill: { patterns: { checker: 5, bayer: 4, diamonds: 2 }, scale: [1, 3], invert: 0.7, stencil: 0.3, opacity: [0.5, 1], ink: '#ffffff', paper: { '#000000': 0.85, '#4d4d4d': 0.15 } } };
const rec = (L, k) => L.records.subarray(k * S.RECORD_FLOATS, (k + 1) * S.RECORD_FLOATS);

test('scatter layout: the same seed and throw give the same heap; another throw another; kinds follow their shares', () => {
  const a = S.scatterLayout(J, 3, { stage: [593, 474] }), b = S.scatterLayout(J, 3, { stage: [593, 474] }), c = S.scatterLayout(J, 4, { stage: [593, 474] });
  assert.deepEqual(Array.from(a.records), Array.from(b.records));
  let same = 0; for (let k = 0; k < 560; k++) if (rec(a, k)[0] === rec(c, k)[0]) same++;
  assert.ok(same < 5, `throw 4 should move the shapes (${same} kept their x)`);
  assert.equal(a.count, 560);
  const n = a.kinds;
  assert.ok(Math.abs(n.rect / 560 - 0.62) < 0.06 && Math.abs(n.splinter / 560 - 0.22) < 0.05 && Math.abs(n.rag / 560 - 0.13) < 0.04, JSON.stringify(n));
  // one shape's randoms depend only on (seed, throw, index): more shapes leave the first ones where they were
  const more = S.scatterLayout({ ...J, count: 600 }, 3, { stage: [593, 474] });
  assert.deepEqual(Array.from(rec(more, 100)), Array.from(rec(a, 100)));
});

test('scatter layout: blocks land in the rounded box (± wobble, jitter), splinters fly out of it, fills come from the bank', () => {
  const L = S.scatterLayout({ ...J, place: { ...J.place, jitter: 0 } }, 0, { stage: [593, 474] });
  const pats = new Set(), kinds = { 0: 0, 1: 0, 2: 0 };
  let inside = 0, outsideBlocks = 0, flying = 0;
  for (let k = 0; k < L.count; k++) {
    const r = rec(L, k), dx = (r[0] - 310) / 162, dy = (r[1] - 228) / 122;
    pats.add(r[8]); kinds[r[5]]++;
    if (r[5] === 0 && r[3] < 40) { if (Math.abs(dx) <= 1.15 && Math.abs(dy) <= 1.15) inside++; else outsideBlocks++; }
    if (r[5] === 1 && Math.hypot(dx, dy) > 1) flying++;
    assert.ok(r[9] >= 0.84 && r[9] <= 3.5, `bit size ${r[9]}`);
    assert.ok(r[12] >= 0.5 && r[12] <= 1, `opacity ${r[12]}`);
    assert.ok(r[16] > 0.99 && Math.abs(r[20] - 0) < 1e-9 || Math.abs(r[20] - 0.302) < 0.01, `ink white, paper black or #4d4d4d: ${Array.from(r.subarray(16, 23))}`);
  }
  assert.ok(outsideBlocks === 0 && inside > 300, `${inside} blocks inside the box, ${outsideBlocks} outside`);
  assert.ok(flying > 20, `${flying} splinters fly out of the heap`);
  assert.deepEqual([...pats].sort(), [PT.PATTERNS.checker, PT.PATTERNS.diamonds, PT.PATTERNS.bayer].sort());
});

test('scatter: reseed "frame" cycles with the loop, a number holds each throw, "none" keeps one; fixed shapes sit under or over the heap', () => {
  assert.deepEqual([0, 1, 24, 25, 26, 49].map((f) => S.throwOf('frame', { frame: f, loop: 25 })), [0, 1, 24, 0, 1, 24]);
  assert.deepEqual([0, 1, 2, 3, 4].map((f) => S.throwOf(2, { frame: f, loop: 0 })), [0, 0, 1, 1, 2]);
  assert.equal(S.throwOf('none', { frame: 17, loop: 25 }), 0);
  assert.equal(S.throwOf('frame', { frame: 30, loop: 0 }, 4), 2);
  const L = S.scatterLayout({ count: 3, fixed: [{ kind: 'strip', at: [297, 268], size: [554, 2], pattern: 'rules90' }, { kind: 'rect', at: [10, 10], size: [4, 4], over: true }] }, 0, { stage: [593, 474] });
  assert.equal(L.count, 5);
  assert.deepEqual(Array.from(rec(L, 0).subarray(0, 4)), [297, 268, 277, 1]);
  assert.equal(rec(L, 0)[8], PT.PATTERNS.rules90);
  assert.deepEqual(Array.from(rec(L, 4).subarray(0, 2)), [10, 10]);
});

test('scatter: colours in display or linear space, clear errors for bad kinds, counts, colours and two images', () => {
  assert.deepEqual(S.colourIn('#ff0000', 'display'), [1, 0, 0]);
  assert.ok(Math.abs(S.colourIn('#808080', 'linear')[0] - 0.2158) < 1e-3);
  assert.ok(Math.abs(S.colourIn([0.214, 0.214, 0.214], 'display')[0] - 0.5) < 2e-3);
  assert.throws(() => S.scatterLayout({ shapes: [{ kind: 'triangle' }] }, 0), /rect, sliver, splinter, strip, rag.*triangle/s);
  assert.throws(() => S.scatterLayout({ count: -3 }, 0), /count/);
  assert.throws(() => S.scatterLayout({ fill: { ink: 'red' } }, 0), /colour/);
  assert.throws(() => S.scatterLayout({ supersample: 9 }, 0), /supersample/);
  assert.throws(() => S.scatterImage({ fill: { image: '@a' }, shapes: [{ kind: 'rect', fill: { image: '@b' } }] }), /one image/);
  assert.equal(S.scatterImage({ fill: {}, shapes: [{ kind: 'rect', fill: { image: '@b' } }] }), '@b');
});
