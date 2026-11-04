// CPU side of lib/engine/print.js: the blue-noise mask, the diffusion kernels, the reference diffuser.
//   node --test tests/unit/print.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// print.js imports the GPU resource classes; their modules read these enums when they load
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
const { blueNoise, DIFFUSION_KERNELS, kernelInfo, errorDiffuseCPU, pcg, toneTransfer, compensationCurve, applyCurve } = await import('../../lib/engine/print.js');

// radially averaged power spectrum of an n×n field (naive separable DFT), bands in cycles per pixel
function radialPower(v, n) {
  const re = new Float64Array(n * n), im = new Float64Array(n * n), tr = new Float64Array(n * n), ti = new Float64Array(n * n);
  const cos = Array.from({ length: n * n }, (_, k) => Math.cos(2 * Math.PI * k / n)), sin = Array.from({ length: n * n }, (_, k) => Math.sin(2 * Math.PI * k / n));
  for (let y = 0; y < n; y++) for (let u = 0; u < n; u++) { let a = 0, b = 0; for (let x = 0; x < n; x++) { const k = (u * x) % n; a += v[y * n + x] * cos[k]; b -= v[y * n + x] * sin[k]; } tr[y * n + u] = a; ti[y * n + u] = b; }
  for (let u = 0; u < n; u++) for (let w = 0; w < n; w++) { let a = 0, b = 0; for (let y = 0; y < n; y++) { const k = (w * y) % n; a += tr[y * n + u] * cos[k] + ti[y * n + u] * sin[k]; b += ti[y * n + u] * cos[k] - tr[y * n + u] * sin[k]; } re[w * n + u] = a; im[w * n + u] = b; }
  return (lo, hi) => {
    let s = 0, c = 0;
    for (let w = 0; w < n; w++) for (let u = 0; u < n; u++) {
      const fx = (u <= n / 2 ? u : u - n) / n, fy = (w <= n / 2 ? w : w - n) / n, r = Math.hypot(fx, fy);
      if (r > lo && r <= hi) { s += re[w * n + u] ** 2 + im[w * n + u] ** 2; c++; }
    }
    return s / Math.max(c, 1);
  };
}

test('blue noise: every rank exactly once (a flat histogram), deterministic per seed, different across seeds', () => {
  const n = 64, N = n * n, { rank } = blueNoise(n, 1);
  const seen = new Uint8Array(N);
  for (const r of rank) { assert.ok(r < N, `rank ${r} out of range`); assert.equal(seen[r], 0, `rank ${r} appears twice`); seen[r] = 1; }
  const bins = new Array(16).fill(0); for (const r of rank) bins[Math.floor(r * 16 / N)]++;
  assert.deepEqual(bins, new Array(16).fill(N / 16), 'each sixteenth of the range holds N/16 pixels');
  assert.deepEqual(Array.from(blueNoise(n, 1).rank), Array.from(rank), 'same seed, same mask (and cached)');
  const other = blueNoise(n, 2).rank; let diff = 0; for (let i = 0; i < N; i++) if (other[i] !== rank[i]) diff++;
  assert.ok(diff > N * 0.9, `seed 2 should give a different mask, ${diff} of ${N} ranks differ`);
});

test('blue noise: the spectrum is high-pass (low frequencies starved, unlike a white-noise permutation)', () => {
  const n = 64, N = n * n, { rank } = blueNoise(n, 3);
  const v = Float64Array.from(rank, (r) => (r + 0.5) / N - 0.5);
  const P = radialPower(v, n), low = P(0, 0.1), high = P(0.3, 0.5);
  // white noise with the same values in a seeded random order: flat spectrum
  let s = 7; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const w = Float64Array.from(v); for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
  const Pw = radialPower(w, n), lowW = Pw(0, 0.1), highW = Pw(0.3, 0.5);
  assert.ok(low / high < 0.08, `blue noise: low-band power ${low.toFixed(1)} should be < 8% of the high band ${high.toFixed(1)} (ratio ${(low / high).toFixed(3)})`);
  assert.ok(lowW / highW > 0.5, `white-noise control: ratio ${(lowW / highW).toFixed(3)} should be near 1`);
  // the binary pattern at 10 %: no two points closer than 2 px (blue noise spreads them)
  let minD = Infinity; const pts = []; for (let i = 0; i < N; i++) if (rank[i] < N / 10) pts.push([i % n, Math.floor(i / n)]);
  for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
    const dx = Math.min(Math.abs(pts[a][0] - pts[b][0]), n - Math.abs(pts[a][0] - pts[b][0])), dy = Math.min(Math.abs(pts[a][1] - pts[b][1]), n - Math.abs(pts[a][1] - pts[b][1]));
    minD = Math.min(minD, Math.hypot(dx, dy));
  }
  assert.ok(minD >= 2, `10 % of the pixels should be at least 2 px apart, closest pair ${minD.toFixed(2)}`);
});

test('diffusion kernels: weights sum to the divisor (Atkinson keeps 6/8 by design) and every tap points forward', () => {
  const expect = { floyd: 16, jarvis: 48, stucki: 42, burkes: 32, sierra: 32, sierra2: 16, sierralite: 4 };
  for (const [name, div] of Object.entries(expect)) {
    const k = kernelInfo(name);
    assert.equal(k.sum, div, `${name}: weights sum to ${k.sum}, expected ${div}`);
    assert.ok(k.conserving, `${name} passes on all of the error`);
  }
  const a = kernelInfo('atkinson');
  assert.equal(a.sum, 6); assert.equal(a.div, 8); assert.equal(a.keep, 0.75); assert.ok(!a.conserving);
  for (const [name, k] of Object.entries(DIFFUSION_KERNELS)) for (const [dx, dy] of k.taps) assert.ok(dy > 0 || (dy === 0 && dx > 0), `${name}: tap [${dx}, ${dy}] must point forward in scan order`);
  assert.equal(kernelInfo('floyd').reach, 1); assert.equal(kernelInfo('jarvis').reach, 2); assert.equal(kernelInfo('atkinson').reach, 1);
  assert.throws(() => kernelInfo('nope'), /unknown kernel "nope"/);
});

const inkShare = (out) => { let paper = 0; for (const v of out) { assert.ok(v === 0 || v === 1, 'two levels only'); paper += v; } return 1 - paper / out.length; };

test('reference diffuser: a 75 % grey (25 % ink) stays 25 % ± 1 % for every mass-conserving kernel, raster and serpentine, whole and tiled', () => {
  const w = 128, h = 128, tones = new Float32Array(w * h).fill(0.75);
  for (const name of Object.keys(DIFFUSION_KERNELS)) for (const serpentine of [0, 1]) for (const tile of [0, 32]) {
    if (!kernelInfo(name).conserving) continue;
    const ink = inkShare(errorDiffuseCPU(tones, w, h, { kernel: name, serpentine, tile }));
    assert.ok(Math.abs(ink - 0.25) <= 0.01, `${name} serpentine ${serpentine} tile ${tile}: ink ${(ink * 100).toFixed(2)} %`);
  }
});

test('Atkinson: the lost quarter of the error gives its S-curve (75 % grey → 18 % ink, under 1/8 solid, over 7/8 blank); compensate restores 25 % ± 1 %', () => {
  const w = 128, h = 128, fill = (t) => new Float32Array(w * h).fill(t);
  const ink = inkShare(errorDiffuseCPU(fill(0.75), w, h, { kernel: 'atkinson' }));
  assert.ok(Math.abs(ink - 0.177) <= 0.01, `authentic Atkinson at 75 % grey: ${(ink * 100).toFixed(2)} % ink, expected ≈ 17.7 %`);
  assert.equal(inkShare(errorDiffuseCPU(fill(0.9), w, h, { kernel: 'atkinson' })), 0, 'a 90 % grey prints no ink at all');
  assert.equal(inkShare(errorDiffuseCPU(fill(0.1), w, h, { kernel: 'atkinson' })), 1, 'a 10 % grey prints solid');
  const T = toneTransfer('atkinson');
  for (let j = 1; j < T.length; j++) assert.ok(T[j] >= T[j - 1], 'transfer is monotone');
  const C = compensationCurve('atkinson');
  for (const t of [0.25, 0.5, 0.75]) {
    const comp = inkShare(errorDiffuseCPU(fill(applyCurve(C, t)), w, h, { kernel: 'atkinson' }));
    assert.ok(Math.abs(comp - (1 - t)) <= 0.01, `compensated Atkinson at tone ${t}: ink ${(comp * 100).toFixed(2)} %, expected ${((1 - t) * 100).toFixed(0)} % ± 1`);
  }
});

test('reference diffuser: tiles are independent (changing one tile leaves the others bit-identical); one field is not', () => {
  const w = 96, h = 96, a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = b[y * w + x] = 0.2 + 0.6 * x / w;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) b[y * w + x] = 0.9;   // tile (0, 0) changes
  const outside = (o1, o2) => { let d = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x >= 32 || y >= 32) && o1[y * w + x] !== o2[y * w + x]) d++; return d; };
  assert.equal(outside(errorDiffuseCPU(a, w, h, { kernel: 'floyd', tile: 32 }), errorDiffuseCPU(b, w, h, { kernel: 'floyd', tile: 32 })), 0, 'tiled: no pixel outside the changed tile moves');
  assert.ok(outside(errorDiffuseCPU(a, w, h, { kernel: 'floyd' }), errorDiffuseCPU(b, w, h, { kernel: 'floyd' })) > 50, 'one error field: the change re-flows below and to the right');
});

test('reference diffuser: multi-level and colour output keep the mean tone; the integer hash matches WGSL pcg', () => {
  const w = 64, h = 64, tones = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) { tones[i * 3] = 0.3; tones[i * 3 + 1] = 0.55; tones[i * 3 + 2] = 0.8; }
  const out = errorDiffuseCPU(tones, w, h, { kernel: 'stucki', levels: 4, channels: 3 });
  const mean = [0, 0, 0]; for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) { assert.ok(out[i * 3 + c] <= 3); mean[c] += out[i * 3 + c] / 3 / (w * h); }
  [0.3, 0.55, 0.8].forEach((t, c) => assert.ok(Math.abs(mean[c] - t) < 0.01, `channel ${c}: mean ${mean[c].toFixed(4)} vs ${t}`));
  // the JS pcg (Math.imul, >>> 0) against the WGSL definition evaluated in exact BigInt arithmetic mod 2^32
  const M = 0xffffffffn;
  const pcgBig = (v) => { const s = (BigInt(v) * 747796405n + 2891336453n) & M; const w = (((s >> ((s >> 28n) + 4n)) ^ s) * 277803737n) & M; return Number(((w >> 22n) ^ w) & M); };
  for (const v of [0, 1, 2, 77, 65535, 123456789, 0x7fffffff, 0xffffffff]) assert.equal(pcg(v), pcgBig(v), `pcg(${v})`);
});
