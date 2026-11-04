// Print: what toner, ink and a 1-bit screen do to an image. The finishing processes behind the toner &
// grit and 1-bit & stipple vibes, each a model of how the mark is made, each (graph, src, params) → handle.
//
//   errorDiffuse  error diffusion done exactly on the GPU (Floyd–Steinberg, Atkinson, Jarvis, Stucki, Burkes,
//                 Sierra, Sierra-2, Sierra Lite) or a threshold screen (blue noise, Bayer, white noise)
//   hatch         line screens by tone: one family of lines in the light tones, crossing families in the
//                 dark ones, lines swelling with darkness; can follow a direction field, a normal map or a phase
//   stipple       pen dots laid out on blue noise: more dots and bigger dots where it is darker
//   toner         a photo as photocopier toner: threshold with grain-sized clumps of speckle
//   copyGeneration  the enlarged photocopy of a copy: a screen, softened by the enlargement, re-thresholded by the
//                 drum at the coverage midpoint (with streaks), repeated per generation
//   collage       cut, torn and keyed layers pasted on a board, with shadows, toner per layer, riso inks,
//                 bitmap fills (screen-tone sheets) and text fitted to a measured box
//   misregister   the colour plates of a copier or a riso press out of register
//   printLit      a lit mesh printed in stipple or hatching in object space: the marks belong to the surface
//                 and turn with it instead of crawling across it
//   blueNoise / blueNoiseTexture   void-and-cluster ranks (CPU, cached per size and seed)
//   errorDiffuseCPU                the reference implementation, integer for integer the same as the GPU
//
// Colours: '#hex' strings are sRGB, arrays are linear. ink is the colour of the marks, paper the ground.
// Tone is judged the way print tools judge it, on the display-encoded value (space: 'srgb'; 'linear' to
// work in linear light), after `exposure`. Every pattern is seeded and fixed: same seed and same input →
// same pixels, and nothing boils from frame to frame unless `animate: 1`.
// Tone spaces: blur (and any resampling) averages linear light, so a blurred 50 % dither is linear 0.5, which
// is sRGB 0.735. A step that thresholds after a blur either works in space: 'linear' (its 0.5 is then the
// midpoint) or is copyGeneration, which thresholds coverage itself.

import { screenPass } from './post.js';
import { Texture, Buffer, TextureUsage as T, BufferUsage as B, makeBindGroup } from './resources.js';
import { packParams } from './params.js';
import { color, litPipeline } from './shading.js';
import { makeRng } from './random.js';
import { textTexture } from './text.js';
import { patternId } from './patterns.js';   // also registers #include <pattern> (bayer8, pattern())

const lin = (c, fallback = [0, 0, 0]) => color(c, fallback);
const DEG = Math.PI / 180;
// a text texture ({ texture, canvas, ... }) or an image record stands for its texture
const unwrap = (s) => (s && !s.graph && !(s instanceof Texture) && s.texture ? s.texture : s);
const fmtOf = (s) => { const t = unwrap(s); return t?.format ?? t?.desc?.format ?? t?.handle?.format ?? ''; };
// 8-bit unorm textures drawn by a canvas (text, source2d) hold display-encoded sRGB; loadImage's sRGB textures
// decode in the sampler; textures marked colorSpace: 'linear' hold data
function isDisplayEncoded(src) {
  const t = unwrap(src);
  if (t?.colorSpace === 'linear') return false;
  return /^(rgba8unorm|bgra8unorm)$/.test(fmtOf(src));
}
const isUV = (r) => r.every((v) => Math.abs(v) <= 1);
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

// --- per-engine caches: blue-noise textures, scratch buffers -----------------------------------------
const ENGINES = new WeakMap();
function cacheOf(engine) {
  let c = ENGINES.get(engine);
  if (!c) {
    c = { masks: new Map(), texts: new Map(), scratch: null, blank: null, warned: new Set() };
    ENGINES.set(engine, c);
    // after a device loss the recreated textures are empty: drop them, they are rebuilt on next use
    engine.onRestore?.(() => {
      for (const t of c.masks.values()) t.destroy(); c.masks.clear();
      for (const t of c.texts.values()) t.destroy(); c.texts.clear();
      c.scratch?.destroy(); c.scratch = null;
      c.blank?.destroy(); c.blank = null;
    });
  }
  return c;
}
// a collage source given as text: { text, font, color, align, lineHeight, letterSpacing, width, height, … } (textTexture
// options), drawn once and kept per engine for as long as the spec stays the same
function textSource(engine, spec) {
  const c = cacheOf(engine), key = JSON.stringify(spec);
  let t = c.texts.get(key);
  if (!t) {
    if (c.texts.size > 64) { for (const v of c.texts.values()) v.destroy(); c.texts.clear(); }   // a driver changing the text every frame
    // a document hands colours over as linear arrays ('#hex' is linearised on the way in); the canvas wants CSS
    t = textTexture(engine, { ...spec, color: cssColor(spec.color ?? '#000'), ...(spec.background != null ? { background: cssColor(spec.background) } : {}) });
    c.texts.set(key, t);
  }
  return t;
}
// a linear [r, g, b] (or a grey number) → 'rgb(R, G, B)' in sRGB; CSS strings pass through
export function cssColor(c) {
  if (typeof c === 'string') return c;
  const v = typeof c === 'number' ? [c, c, c] : c;
  const enc = (x) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)));
  return `rgb(${enc(v[0])}, ${enc(v[1])}, ${enc(v[2])})`;
}
const isTextSpec = (s) => s && typeof s === 'object' && !s.graph && !(s instanceof Texture) && typeof s.text === 'string' && !s.texture;
function warnOnce(engine, key, msg) { const c = cacheOf(engine); if (!c.warned.has(key)) { c.warned.add(key); console.warn(msg); } }

// --- integer hash, identical in JS and WGSL (<hash>'s pcg) ---------------------------------------------
export function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}

// =====================================================================================================
// Blue noise: Ulichney's void-and-cluster on a torus. rank[i] is the order in which pixel i turns on, so
// thresholding at k/N gives the k best-spread pixels for every k: a dither mask, and a progressive point
// set for stipple. Phase 3 uses "largest void of the ones", which equals "tightest cluster of the zeros"
// because the zeros' energy is the kernel's total minus the ones' energy.
// =====================================================================================================
const BN_CACHE = new Map();
export function blueNoise(size = 64, seed = 1) {
  check(Number.isInteger(size) && size >= 4 && size <= 256 && (size & (size - 1)) === 0, `blueNoise: size must be a power of two from 4 to 256, got ${size}`);
  const key = `${size}:${seed}`;
  let r = BN_CACHE.get(key);
  if (!r) { r = voidAndCluster(size, seed); BN_CACHE.set(key, r); }
  return r;
}
function voidAndCluster(n, seed, sigma = 1.5) {
  const N = n * n, rng = makeRng((seed * 9973 + 17) | 0);
  const R = Math.min(Math.floor((n - 1) / 2), Math.ceil(sigma * 4)), K = 2 * R + 1;
  const ker = new Float64Array(K * K);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) ker[(dy + R) * K + dx + R] = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
  const bits = new Uint8Array(N), energy = new Float64Array(N), rank = new Uint32Array(N);
  const splat = (idx, sgn) => {
    const x0 = idx % n, y0 = (idx - x0) / n;
    for (let dy = -R; dy <= R; dy++) {
      const row = ((y0 + dy + n) % n) * n, krow = (dy + R) * K + R;
      for (let dx = -R; dx <= R; dx++) energy[row + ((x0 + dx + n) % n)] += sgn * ker[krow + dx];
    }
  };
  const tightest = () => { let b = -1, v = -Infinity; for (let i = 0; i < N; i++) if (bits[i] && energy[i] > v) { v = energy[i]; b = i; } return b; };
  const largestVoid = () => { let b = -1, v = Infinity; for (let i = 0; i < N; i++) if (!bits[i] && energy[i] < v) { v = energy[i]; b = i; } return b; };
  // the initial ~10 %: greedy largest-void insertion from an empty torus, ties broken by the seeded rng (a random
  // start leaves close pairs the relaxation never visits: 1.4 px at 10 % instead of 2), then relaxed: move the
  // tightest cluster to the largest void until it stays
  const ones = Math.max(1, Math.floor(N / 10)), ties = [];
  for (let k = 0; k < ones; k++) {
    let v = Infinity; for (let i = 0; i < N; i++) if (!bits[i] && energy[i] < v) v = energy[i];
    ties.length = 0; for (let i = 0; i < N; i++) if (!bits[i] && energy[i] <= v + 1e-9) ties.push(i);
    const pick = ties[Math.floor(rng() * ties.length)]; bits[pick] = 1; splat(pick, 1);
  }
  for (let guard = 0; guard < N * 4; guard++) {
    const c = tightest(); bits[c] = 0; splat(c, -1);
    const v = largestVoid();
    bits[v] = 1; splat(v, 1);
    if (v === c) break;
  }
  const proto = bits.slice(), protoE = energy.slice();
  // phase 1: take the prototype's ones away, tightest first, ranks counting down
  for (let r = ones - 1; r >= 0; r--) { const c = tightest(); bits[c] = 0; splat(c, -1); rank[c] = r; }
  // phases 2 and 3: from the prototype, fill the largest void, ranks counting up
  bits.set(proto); energy.set(protoE);
  for (let r = ones; r < N; r++) { const v = largestVoid(); bits[v] = 1; splat(v, 1); rank[v] = r; }
  return { size: n, seed, rank };
}
// the mask as a texture: rgba8unorm, rank scaled to 16 bits in r (high byte) and g (low byte), exact for
// textureLoad; WGSL bn_rank() reads it back as (rank + 0.5) / N
export function blueNoiseTexture(engine, { size = 64, seed = 1 } = {}) {
  const c = cacheOf(engine), key = `${size}:${seed}`;
  let t = c.masks.get(key);
  if (t) return t;
  const { rank } = blueNoise(size, seed), N = size * size, shift = 65536 / N, data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) { const r16 = Math.floor(rank[i] * shift); data[i * 4] = r16 >> 8; data[i * 4 + 1] = r16 & 255; data[i * 4 + 3] = 255; }
  t = new Texture(engine, { label: `blue noise ${key}`, width: size, height: size, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST | T.COPY_SRC });
  engine.device.queue.writeTexture({ texture: t.gpu }, data, { bytesPerRow: size * 4 }, [size, size]);
  t.blueNoise = { size, seed };
  c.masks.set(key, t);
  return t;
}
const BN_WGSL = /* wgsl */ `
// the blue-noise rank of integer cell p (the mask tiles): 0..1, each value once per tile
fn bn_rank(t: texture_2d<f32>, p: vec2i) -> f32 {
  let n = i32(textureDimensions(t).x);
  let q = ((p % n) + n) % n;
  let v = textureLoad(t, q, 0);
  return (round(v.r * 255.0) * 256.0 + round(v.g * 255.0) + 0.5) / 65536.0;
}`;
const TONE_WGSL = /* wgsl */ `
// the tone a print process sees: luma after exposure, display-encoded when srgb > 0.5
fn print_tone(c: vec3f, exposure: f32, srgb: f32) -> f32 {
  let l = max(luma(c) * exposure, 0.0);
  return select(saturate(l), linear_to_srgb(vec3f(l)).x, srgb > 0.5);
}`;

// =====================================================================================================
// Error diffusion. Kernel taps are [dx, dy, weight] over `div`, dx along the scan. Atkinson passes on 6/8
// of the error by design (the lost quarter is its contrast). The GPU and errorDiffuseCPU run the same
// integer arithmetic: tones in 1/65536ths, shares truncated toward zero, the first tap of a mass-conserving
// kernel takes the remainder, so the result is bit-exact whatever order the contributions arrive in.
// =====================================================================================================
export const DIFFUSION_KERNELS = {
  floyd: { div: 16, taps: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]] },
  atkinson: { div: 8, taps: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]] },
  jarvis: { div: 48, taps: [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1]] },
  stucki: { div: 42, taps: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]] },
  burkes: { div: 32, taps: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2]] },
  sierra: { div: 32, taps: [[1, 0, 5], [2, 0, 3], [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2], [-1, 2, 2], [0, 2, 3], [1, 2, 2]] },
  sierra2: { div: 16, taps: [[1, 0, 4], [2, 0, 3], [-2, 1, 1], [-1, 1, 2], [0, 1, 3], [1, 1, 2], [2, 1, 1]] },
  sierralite: { div: 4, taps: [[1, 0, 2], [-1, 1, 1], [0, 1, 1]] },
};
// threshold screens: one comparison per pixel, nothing travels, so they are stable under any motion
export const THRESHOLD_KERNELS = ['bluenoise', 'bayer', 'random'];
export function kernelInfo(name) {
  const k = DIFFUSION_KERNELS[name];
  check(k, `errorDiffuse: unknown kernel "${name}" (known: ${[...Object.keys(DIFFUSION_KERNELS), ...THRESHOLD_KERNELS].join(', ')})`);
  const sum = k.taps.reduce((a, t) => a + t[2], 0);
  const reach = Math.max(0, ...k.taps.filter((t) => t[1] === 1).map((t) => Math.abs(t[0])));
  return { name, ...k, sum, conserving: sum === k.div, reach, keep: sum / k.div };
}
const quantParams = (levels, threshold) => {
  const L = Math.max(2, Math.min(256, Math.round(levels))), D = Math.floor(65536 / (L - 1));
  return { L, D, Tq: Math.floor((1 - threshold) * D + 0.5) };
};

// tones: Float32Array, w*h*channels values 0..1 (channel-interleaved) → Uint8Array of levels 0..L-1.
// tile 0 = one error field over the whole image (raster, or serpentine), error falling off the image is lost
// (the classic rule); tile > 0 = independent tiles: error that would leave a tile sideways is mirrored back
// inside it (into the next row when it was this row's), so a tile keeps its tone, and the first row and column
// start from a seeded error (edges: 1) so no start-up band shows. Exactly what errorDiffuse({ tile }) computes.
export function errorDiffuseCPU(tones, w, h, { kernel = 'floyd', levels = 2, serpentine = 0, threshold = 0.5, tile = 0, seed = 1, edges = 1, channels = 1 } = {}) {
  const K = kernelInfo(kernel), { L, D, Tq } = quantParams(levels, threshold), C = channels;
  const out = new Uint8Array(w * h * C);
  const tl = tile > 0 ? tile : Math.max(w, h), seeded = tile > 0 && edges, fold = tile > 0;
  const sh = pcg(seed >>> 0);
  for (let y0 = 0; y0 < h; y0 += tl) for (let x0 = 0; x0 < w; x0 += tl) {
    const tw = Math.min(tl, w - x0), th = Math.min(tl, h - y0), err = new Int32Array(tw * th * C);
    for (let ly = 0; ly < th; ly++) {
      const back = serpentine && (ly & 1), dir = back ? -1 : 1;
      for (let k = 0; k < tw; k++) {
        const lx = back ? tw - 1 - k : k, gx = x0 + lx, gy = y0 + ly;
        const sn = seeded && (ly === 0 || k === 0) ? ((pcg((gx + pcg((gy + sh) >>> 0)) >>> 0) >>> 16) % D) - Math.floor(D / 2) : 0;
        for (let c = 0; c < C; c++) {
          const v = Math.floor(tones[(gy * w + gx) * C + c] * 65536 + 0.5) + err[(ly * tw + lx) * C + c] + sn;
          const lv = Math.min(Math.floor(Math.max(v + Tq, 0) / D), L - 1), e = v - lv * D;
          const shares = K.taps.map((t) => Math.trunc((e * t[2]) / K.div));
          if (K.conserving) shares[0] = e - shares.slice(1).reduce((a, b) => a + b, 0);
          K.taps.forEach(([dx, dy], i) => {
            let tx = lx + dx * dir, ty = ly + dy;
            if (tx < 0 || tx >= tw) {
              if (!fold) return;
              tx = Math.min(tw - 1, Math.max(0, tx < 0 ? -tx - 1 : 2 * tw - 1 - tx));
              if (dy === 0) ty = ly + 1;
            }
            if (ty < th) err[(ty * tw + tx) * C + c] += shares[i];
          });
          out[(gy * w + gx) * C + c] = lv;
        }
      }
    }
  }
  return out;
}

// A kernel's tone transfer: the share of paper a flat field of tone t comes out with, measured with the
// reference diffuser (17 or 33 tones on a 64 × 64 field). Atkinson's is an S-curve: tones under 1/8 go solid,
// over 7/8 go blank, a 75 % grey prints 82 % paper. compensationCurve inverts it, so a tone run through the
// curve and then the kernel comes out at its own value (the kernel's texture, the input's tones).
const CURVES = new Map();
export function toneTransfer(kernel, { levels = 2, serpentine = 0, steps = 33 } = {}) {
  const w = 64, h = 64, L = quantParams(levels, 0.5).L, T = new Float32Array(steps);
  for (let j = 0; j < steps; j++) {
    const out = errorDiffuseCPU(new Float32Array(w * h).fill(j / (steps - 1)), w, h, { kernel, levels, serpentine });
    let s = 0; for (const v of out) s += v; T[j] = s / out.length / (L - 1);
  }
  for (let j = 1; j < steps; j++) T[j] = Math.max(T[j], T[j - 1]);   // monotone
  return T;
}
export function compensationCurve(kernel, opts = {}) {
  const key = `${kernel}:${opts.levels ?? 2}:${opts.serpentine ?? 0}`;
  if (CURVES.has(key)) return CURVES.get(key);
  const T = toneTransfer(kernel, opts), n = T.length, C = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const u = j / (n - 1);
    let k = 0; while (k < n - 2 && T[k + 1] < u) k++;   // the segment [k, k+1] where T crosses u
    const a = T[k], b = T[k + 1];
    C[j] = b > a ? Math.min(1, Math.max(0, (k + Math.min(1, Math.max(0, (u - a) / (b - a)))) / (n - 1))) : (u <= a ? k / (n - 1) : (k + 1) / (n - 1));
  }
  CURVES.set(key, C);
  return C;
}
// piecewise-linear lookup in a curve sampled evenly over 0..1 (what the tone pass does on the GPU)
export function applyCurve(curve, t) {
  const n = curve.length, x = Math.min(1, Math.max(0, t)) * (n - 1), i = Math.min(Math.floor(x), n - 2);
  return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
}
const MAX_CURVE = 36;
function curveParams(curve) {
  const c = curve ? Array.from(curve).slice(0, MAX_CURVE) : [0, 1];
  check(c.length >= 2, 'errorDiffuse: curve needs at least 2 values (evenly spaced over 0..1)');
  const pad = c.concat(new Array(MAX_CURVE - c.length).fill(c[c.length - 1]));
  const p = { curveN: c.length, curveOn: curve ? 1 : 0 };
  for (let k = 0; k < MAX_CURVE / 4; k++) p[`cv${k}`] = pad.slice(k * 4, k * 4 + 4);
  return p;
}

// --- WGSL: the diffusion shaders --------------------------------------------------------------------
const ED_PACK = packParams({ u_gw: 0, u_gh: 0, u_L: 2, i_D: 0, i_Tq: 0, u_tile: 0, u_tilesX: 0, u_ntiles: 0, u_serp: 0, u_steps: 0, u_rows: 0, u_skew: 0, u_seed: 0, u_edges: 0, u_stride: 0, u_fold: 0 });
const CH = ['r', 'g', 'b'];
function shareLines(K, put) {
  const t = K.taps, L = [];
  if (K.conserving) {
    for (let k = 1; k < t.length; k++) L.push(`let s${k} = (e * ${t[k][2]}) / ${K.div};`);
    L.push(`let s0 = e - (${t.slice(1).map((_, k) => `s${k + 1}`).join(' + ')});`);
  } else for (let k = 0; k < t.length; k++) L.push(`let s${k} = (e * ${t[k][2]}) / ${K.div};`);
  t.forEach(([dx, dy], k) => L.push(put(dx, dy, `s${k}`)));
  return L.join('\n      ');
}
const signed = (v) => (v >= 0 ? `+ ${v}` : `- ${-v}`);
function diffusionWGSL(kernel, chan) {
  const K = kernelInfo(kernel), ch = CH.slice(0, chan);
  const head = `#include <hash>
${ED_PACK.struct('EDP')}
@group(0) @binding(0) var tone: texture_2d<f32>;
@group(0) @binding(1) var lvOut: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var<uniform> U: EDP;
const G: u32 = 64u;            // the 256-byte guard header: data starts 64 words in
const CHN: u32 = ${chan}u;
fn quant(v: i32) -> i32 { return min(max(v + U.i_Tq, 0) / U.i_D, i32(U.u_L) - 1); }
fn finish(q_in: vec4f) -> vec4f { ${chan === 1 ? 'return vec4f(q_in.r, q_in.r, q_in.r, 1.0);' : 'return q_in;'} }
`;
  // the whole image as one field: a wavefront. Row y runs `skew` pixels behind row y-1, so every pixel's
  // inputs from the rows above are final before it runs; one workgroup, a barrier between steps, the error
  // field in storage with integer atomics (several rows add into the same cell in one step)
  const wave = `${head}
@group(0) @binding(2) var<storage, read_write> err: array<atomic<i32>>;
fn spread(x: i32, y: i32, c: u32, s: i32) {
  if (x < 0 || x >= i32(U.u_gw) || y >= i32(U.u_gh)) { return; }
  atomicAdd(&err[G + (u32(y) * U.u_gw + u32(x)) * CHN + c], s);
}
fn pixel(x: i32, y: i32) {
  let t = textureLoad(tone, vec2i(x, y), 0);
  let base = G + (u32(y) * U.u_gw + u32(x)) * CHN;
  var q = vec4f(0.0, 0.0, 0.0, 1.0);
  ${ch.map((c, ci) => `{
    let v = i32(floor(t.${c} * 65536.0 + 0.5)) + atomicLoad(&err[base + ${ci}u]);
    let lv = quant(v);
    let e = v - lv * U.i_D;
      ${shareLines(K, (dx, dy, s) => `spread(x ${signed(dx)}, y ${signed(dy)}, ${ci}u, ${s});`)}
    q.${c} = f32(lv) / f32(U.u_L - 1u);
  }`).join('\n  ')}
  textureStore(lvOut, vec2i(x, y), finish(q));
}
@compute @workgroup_size(256) fn wave(@builtin(local_invocation_index) li: u32) {
  let R = U.u_rows;
  let total = U.u_steps * R;
  for (var it = 0u; it < total; it++) {
    let t = it / R;
    let j = it - t * R;
    let y = li + j * 256u;
    let x = i32(t) - i32(U.u_skew * y);
    if (y < U.u_gh && x >= 0 && x < i32(U.u_gw)) { pixel(x, i32(y)); }
    if (j == R - 1u) { storageBarrier(); workgroupBarrier(); }
  }
}`;
  // tiles: one invocation runs one tile in scan order (raster or serpentine) with a 3-row ring of errors;
  // a cell is zeroed as soon as it is read, so the ring comes round clean
  const tiles = `${head}
@group(0) @binding(2) var<storage, read_write> err: array<i32>;
fn slot(ti: u32, row: u32, xs: i32, c: u32) -> u32 { return G + ((ti * 3u + row % 3u) * U.u_stride + u32(xs + 2)) * CHN + c; }
// error leaving the tile sideways: lost in one whole field (the classic rule), mirrored back in a tile
fn put(ti: u32, ly: u32, dy: u32, xs_in: i32, tw: u32, th: u32, c: u32, s: i32) {
  var xs = xs_in;
  var row = ly + dy;
  if (xs < 0 || xs >= i32(tw)) {
    if (U.u_fold == 0u) { return; }
    xs = clamp(select(2 * i32(tw) - 1 - xs, -xs - 1, xs < 0), 0, i32(tw) - 1);
    if (dy == 0u) { row = ly + 1u; }
  }
  if (row >= th) { return; }
  let k = slot(ti, row, xs, c);
  err[k] = err[k] + s;
}
@compute @workgroup_size(64) fn tiles(@builtin(global_invocation_id) gid: vec3u) {
  let ti = gid.x;
  if (ti >= U.u_ntiles) { return; }
  let x0 = (ti % U.u_tilesX) * U.u_tile;
  let y0 = (ti / U.u_tilesX) * U.u_tile;
  let tw = min(U.u_tile, U.u_gw - x0);
  let th = min(U.u_tile, U.u_gh - y0);
  let n = tw * th;
  for (var i = 0u; i < n; i++) {
    let ly = i / tw;
    let k = i - ly * tw;
    let back = U.u_serp == 1u && (ly & 1u) == 1u;
    let lx = select(k, tw - 1u - k, back);
    let dir = select(1, -1, back);
    let gx = x0 + lx;
    let gy = y0 + ly;
    let t = textureLoad(tone, vec2i(i32(gx), i32(gy)), 0);
    var sn = 0;
    if (U.u_edges == 1u && (ly == 0u || k == 0u)) { let h = pcg(gx + pcg(gy + U.u_seed)); sn = i32((h >> 16u) % u32(U.i_D)) - U.i_D / 2; }
    var q = vec4f(0.0, 0.0, 0.0, 1.0);
    ${ch.map((c, ci) => `{
      let ix = slot(ti, ly, i32(lx), ${ci}u);
      let v = i32(floor(t.${c} * 65536.0 + 0.5)) + err[ix] + sn;
      err[ix] = 0;
      let lv = quant(v);
      let e = v - lv * U.i_D;
      ${shareLines(K, (dx, dy, s) => `put(ti, ly, ${dy}u, i32(lx) + (${dx}) * dir, tw, th, ${ci}u, ${s});`)}
      q.${c} = f32(lv) / f32(U.u_L - 1u);
    }`).join('\n    ')}
    textureStore(lvOut, vec2i(i32(gx), i32(gy)), finish(q));
  }
}`;
  return { wave, tiles, K };
}

function scratchBuffer(engine, bytes) {
  const c = cacheOf(engine);
  if (!c.scratch || c.scratch.size < bytes) {
    c.scratch?.destroy();
    c.scratch = new Buffer(engine, { label: 'errorDiffuse scratch', size: Math.ceil(bytes / (1 << 20)) * (1 << 20), usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
  }
  return c.scratch;
}
const MAX_SEQUENTIAL = 512 * 512;   // one invocation scanning more than this is too slow for a frame

// the tone grid: each cell the average of its scale × scale block of the source, as the print process sees it
function tonePass(graph, src, out, { name, scale, srgb, exposure, mono, curve = null }) {
  const cp = curveParams(curve);
  screenPass(graph, { name, out, inputs: { src }, params: { scale, srgb: srgb ? 1 : 0, exposure, mono: mono ? 1 : 0, ...cp },
    extra: `fn tone_curve(t: f32) -> f32 {
  var c = array<f32, ${MAX_CURVE}>(${Array.from({ length: MAX_CURVE }, (_, k) => `U.cv${k >> 2}.${'xyzw'[k & 3]}`).join(', ')});
  let x = saturate(t) * (U.curveN - 1.0);
  let i = min(u32(floor(x)), u32(U.curveN) - 2u);
  return mix(c[i], c[i + 1u], x - f32(i));
}`,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src));
  let centre = i.pos.xy * U.scale;
  var c = vec3f(0.0);
  if (U.scale <= 1.0) {
    c = textureSampleLevel(src, nearest, centre / dims, 0.0).rgb;
  } else {
    for (var k = 0; k < 16; k++) {
      let o = (vec2f(f32(k % 4), f32(k / 4)) - 1.5) * (U.scale * 0.25);
      c += textureSampleLevel(src, linear, (centre + o) / dims, 0.0).rgb;
    }
    c = c / 16.0;
  }
  var t = max(c * U.exposure, vec3f(0.0));
  if (U.mono > 0.5) { t = vec3f(luma(t)); }
  t = select(sat3(t), linear_to_srgb(t), U.srgb > 0.5);
  if (U.curveOn > 0.5) { t = vec3f(tone_curve(t.r), tone_curve(t.g), tone_curve(t.b)); }
  return vec4f(t, 1.0);
}` });
  return out;
}

// errorDiffuse(graph, src, { kernel, serpentine, levels, mono, ink, paper, scale, space, exposure, threshold,
//   tile, seed, edges, animate, mask }) → handle (linear rgba16float, frame size)
//   kernel     'floyd' | 'atkinson' | 'jarvis' | 'stucki' | 'burkes' | 'sierra' | 'sierra2' | 'sierralite'
//              (error diffusion) or 'bluenoise' | 'bayer' | 'random' (threshold screens)
//   scale      cell size in pixels: 1 = per pixel, 4 = chunky 4 × 4 cells (the source is averaged per cell)
//   levels     tones per channel (2 = 1-bit); mono: 1 diffuses luma into ink/paper, 0 each RGB channel
//   tile       0 = one error field over the frame, the classic algorithm and its exact texture (a change
//              anywhere re-flows everything below and right of it); N = independent N × N-cell tiles whose
//              edges start from a seeded error: only tiles whose input changed can change, which keeps an
//              animation's still parts still
//   serpentine alternate the scan direction per row (tile 0 + serpentine runs as one sequential scan)
//   threshold  0.5 rounds; higher puts down more ink. animate: 1 lets the random / bluenoise screens move
//   curve      a tone curve applied before the screen: values evenly spaced over 0..1 (2 to 36 of them)
//   compensate 1: the curve that undoes the kernel's own tone transfer (Atkinson's S-curve), so the output
//              keeps the input's tones with the kernel's texture; 0 (default) is the kernel as it is
export function errorDiffuse(graph, src, params = {}) {
  const { kernel = 'floyd', serpentine = 0, levels = 2, mono = 1, ink = [0, 0, 0], paper = [1, 1, 1], scale = 1, space = 'srgb', exposure = 1,
    threshold = 0.5, tile = 0, seed = 1, edges = 1, animate = 0, mask = 64, curve = null, compensate = 0 } = params;
  const e = graph.engine;
  const sc = Math.max(1, +scale || 1), W = src.width, H = src.height, gw = Math.ceil(W / sc), gh = Math.ceil(H / sc);
  const chan = mono ? 1 : 3, inkC = lin(ink), paperC = lin(paper, [1, 1, 1]);
  let cv = curve;
  if (compensate && DIFFUSION_KERNELS[kernel]) {
    const comp = compensationCurve(kernel, { levels, serpentine });
    cv = curve ? Array.from(comp, (_, j) => applyCurve(comp, applyCurve(curve, j / (comp.length - 1)))) : comp;
  }
  const tone = tonePass(graph, src, graph.texture('errorDiffuse-tone', { format: 'rgba16float', width: gw, height: gh }),
    { name: 'errorDiffuse-tone', scale: sc, srgb: space !== 'linear', exposure, mono, curve: cv });
  const out = graph.texture('errorDiffuse', { format: 'rgba16float', width: W, height: H });
  const { L, D, Tq } = quantParams(levels, threshold);
  if (THRESHOLD_KERNELS.includes(kernel)) {
    const inputs = { tone };
    if (kernel === 'bluenoise') inputs.bn = blueNoiseTexture(e, { size: mask, seed });
    const th = { bluenoise: `bn_rank(bn, cell + vec2i(select(vec2f(0.0), floor(fract(F.frame * vec2f(0.7548777, 0.5698403)) * f32(textureDimensions(bn).x)), U.animate > 0.5)))`,
      bayer: 'bayer8(vec2f(cell)) + 0.5 / 64.0',
      random: 'hash12(vec2f(cell) + vec2f(U.seedf * 17.31, U.seedf * 7.13) + select(0.0, F.frame * 1.618, U.animate > 0.5))' }[kernel];
    screenPass(graph, { name: 'errorDiffuse', out, inputs, params: { scale: sc, levels: L, threshold, animate, seedf: seed, ink: inkC, paper: paperC },
      extra: `${BN_WGSL}
#include <pattern>`,
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let cell = vec2i(floor(i.pos.xy / U.scale));
  let t = textureLoad(tone, cell, 0).rgb;
  let th = ${th};
  let n = U.levels - 1.0;
  let q = clamp(floor(t * n + vec3f(th + 0.5 - U.threshold)), vec3f(0.0), vec3f(n)) / n;
  return vec4f(mix(U.ink, U.paper, q), 1.0);
}` });
    return out;
  }
  const lv = graph.texture('errorDiffuse-levels', { format: 'rgba8unorm', width: gw, height: gh, storage: true });
  diffusePass(graph, tone, lv, { kernel, chan, L, D, Tq, serpentine: !!serpentine, tile: Math.max(0, Math.round(tile)), seed, edges: !!edges });
  screenPass(graph, { name: 'errorDiffuse-ink', out, inputs: { lv }, params: { scale: sc, ink: inkC, paper: paperC },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let q = textureLoad(lv, vec2i(floor(i.pos.xy / U.scale)), 0).rgb;
  return vec4f(mix(U.ink, U.paper, q), 1.0);
}` });
  return out;
}

function diffusePass(graph, tone, lvTex, { kernel, chan, L, D, Tq, serpentine, tile, seed, edges }) {
  const e = graph.engine, gw = tone.width, gh = tone.height;
  const src = diffusionWGSL(kernel, chan);
  let mode = 'wave', tl = 0, tiled = false;
  if (tile > 0) { mode = 'tiles'; tl = tile; tiled = true; }
  else if (serpentine) {
    mode = 'tiles'; tl = Math.max(gw, gh);
    if (gw * gh > MAX_SEQUENTIAL) { tl = 256; tiled = true; warnOnce(e, 'serp', `errorDiffuse: a serpentine scan of ${gw}×${gh} cells in one pass is too slow for a frame; running 256-cell tiles instead (use a larger scale for the exact serpentine texture)`); }
  }
  const edgesOn = tiled && edges;
  const tilesX = mode === 'tiles' ? Math.ceil(gw / tl) : 0, ntiles = mode === 'tiles' ? tilesX * Math.ceil(gh / tl) : 0;
  const skew = src.K.reach + 1;
  const u = e.uniform(ED_PACK.size);
  ED_PACK.write(u.f32, { u_gw: gw, u_gh: gh, u_L: L, i_D: D, i_Tq: Tq, u_tile: tl, u_tilesX: tilesX, u_ntiles: ntiles, u_serp: serpentine ? 1 : 0,
    u_steps: gw + skew * (gh - 1), u_rows: Math.ceil(gh / 256), u_skew: skew, u_seed: pcg(seed >>> 0), u_edges: edgesOn ? 1 : 0, u_stride: tl + 4, u_fold: tiled ? 1 : 0 }, u.u32);
  const words = mode === 'wave' ? gw * gh * chan : ntiles * 3 * (tl + 4) * chan;
  const bytes = 256 + words * 4;
  scratchBuffer(e, bytes);
  const layout = e.layouts.get([{ texture: 'unfilterable-float', visibility: 'compute' }, { storageTexture: 'rgba8unorm', visibility: 'compute' },
    { buffer: 'storage', visibility: 'compute' }, { buffer: 'uniform', dynamic: true, minSize: ED_PACK.size, visibility: 'compute' }], 'errorDiffuse/layout');
  graph.transfer('errorDiffuse-clear', { sideEffects: true }, (enc) => { const sb = cacheOf(e).scratch; enc.clearBuffer(sb.gpu, 0, Math.min(sb.size, Math.ceil(bytes / 4) * 4)); });
  graph.compute('errorDiffuse-scan', { reads: [tone], writes: [lvTex] }, (pass) => {
    const sb = cacheOf(e).scratch;   // the buffer as grown by every call this frame
    const pipe = e.shaders.computePipeline({ label: `errorDiffuse/${mode}/${kernel}/${chan}`, src: mode === 'wave' ? src.wave : src.tiles, entry: mode, layouts: [layout] });
    const bg = makeBindGroup(e, layout, [tone, lvTex, { buffer: sb.gpu, offset: 0, size: sb.size }, { buffer: e.uniforms.buf, offset: 0, size: ED_PACK.size }], 'errorDiffuse');
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg, [u.offset]);
    pass.dispatchWorkgroups(mode === 'wave' ? 1 : Math.ceil(ntiles / 64));
  });
}

// =====================================================================================================
// Hatching: families of parallel lines. Family k covers the darkness range from tones[k] to tones[k+1]: its
// coverage is chosen so the union of all families so far covers exactly the darkness (crossing families
// overlap independently), and a line's width is its family's coverage times the spacing, so lines swell
// with darkness and merge to solid at black. Box-filtered (each pixel gets the exact share of line it
// overlaps), so the lines are antialiased at any width.
// =====================================================================================================
export const HATCH_WGSL = /* wgsl */ `
// coverage of one pixel by the nearest line of a family: phi in lines (a line at every integer + 0.5 offset
// grid), px_per_line the spacing on screen, c the family's area coverage, wmax the width cap in px
fn line_cov(phi: f32, px_per_line: f32, c: f32, wmax: f32) -> f32 {
  let dist = abs(fract(phi) - 0.5) * px_per_line;
  let w = min(c * px_per_line, wmax);
  return clamp(min(dist + 0.5, 0.5 * w) - max(dist - 0.5, -0.5 * w), 0.0, 1.0);
}
// the coverage family k must add so the union of families 0..k covers min(d, t_next): t_k is where it starts
fn family_cov(d: f32, t_k: f32, t_next: f32) -> f32 {
  return saturate(1.0 - (1.0 - min(d, t_next)) / max(1.0 - min(d, t_k), 1e-4));
}`;

// hatch(graph, src, { angles, spacing, width, tones, ink, paper, wobble, wobbleScale, direction, field,
//   space, exposure, gamma, invert, seed, binary, phase }) → handle
//   angles     degrees per family, at most 4 (0 = horizontal lines, 90 = vertical, positive turns clockwise
//              on screen); the first family is the light one
//   tones      darkness where each family starts (default evenly spaced from 0); darkness below tones[0]
//              stays paper (engraving highlights)
//   spacing    px between lines; width: the cap on a line's width in px (default: spacing, lines can merge)
//   direction  a texture so the hatching follows form. field: 'vector' (rg = a direction the lines run
//              along), 'normal' (rgb = a view-space normal in -1..1: lines run around the form, along its
//              contours), 'phase' (r, g, b, a = a scalar per family whose level sets are the lines, one line
//              per unit: the exact way, e.g. an object's local coordinate rendered to a texture)
//   wobble     line wander in spacings (hand engraving), wobbleScale its wavelength in px
//   invert     1: marks follow brightness (light lines on a dark ground); binary: 1 thresholds to 1-bit
export function hatch(graph, src, params = {}) {
  const { angles = [45, -45], spacing = 6, width = null, tones = null, ink = [0, 0, 0], paper = [1, 1, 1], wobble = 0, wobbleScale = 40,
    direction = null, field = 'vector', space = 'srgb', exposure = 1, gamma = 1, invert = 0, seed = 1, binary = 0, phase = 0 } = params;
  const list = Array.isArray(angles) ? angles : [angles];
  const n = Math.max(1, Math.min(4, list.length));
  const ts = tones ?? Array.from({ length: n }, (_, k) => k / n);
  const t0 = Math.min(0.999, Math.max(0, ts[0] ?? 0));
  const tr = [0, 1, 2, 3, 4].map((k) => (k < n ? Math.min(1, Math.max(0, ((ts[k] ?? 1) - t0) / (1 - t0))) : 1));
  check(['vector', 'normal', 'phase'].includes(field), `hatch: field must be 'vector', 'normal' or 'phase', got "${field}"`);
  const inputs = { src };
  if (direction) inputs.dirTex = unwrap(direction);
  const out = graph.texture('hatch', { format: 'rgba16float', width: src.width, height: src.height });
  const dirCode = !direction ? 'let base = 0.0;'
    : field === 'vector' ? 'let dv = textureSample(dirTex, linear, i.uv).xy; let base = select(0.0, atan2(dv.y, dv.x), dot(dv, dv) > 1e-10);'
      : field === 'normal' ? 'let nv = textureSample(dirTex, linear, i.uv).xyz; let base = select(0.0, atan2(-nv.y, nv.x) + 0.5 * PI, dot(nv.xy, nv.xy) > 1e-10);'
        : 'let ph = textureSample(dirTex, linear, i.uv); let base = 0.0;';
  const fam = Array.from({ length: n }, (_, k) => {
    const geo = direction && field === 'phase'
      ? `let u${k} = ph.${'rgba'[k]} + wob${k}; let g${k} = 1.0 / max(length(vec2f(dpdx(ph.${'rgba'[k]}), dpdy(ph.${'rgba'[k]}))), 1e-5);`
      : `let a${k} = U.ang.${'xyzw'[k]} + base; let u${k} = dot(p, vec2f(-sin(a${k}), cos(a${k}))) / U.spacing + U.phase + wob${k}; let g${k} = U.spacing;`;
    return `let wob${k} = U.wobble * snoise2(p / U.wobbleScale + vec2f(U.seedf * 7.31 + ${k * 13.7}, ${k * 5.1}));
  ${geo}
  paperLeft *= 1.0 - line_cov(u${k}, g${k}, family_cov(d, U.tones.${'xyzw'[k]}, ${k + 1 < 4 ? `U.tones.${'xyzw'[k + 1]}` : 'U.tlast'}), U.width);`;
  }).join('\n  ');
  screenPass(graph, { name: 'hatch', out, inputs, extra: `${TONE_WGSL}${HATCH_WGSL}`,
    params: { ang: [0, 1, 2, 3].map((k) => (k < n ? list[k] * DEG : 0)), tones: tr.slice(0, 4), tlast: tr[4], t0, spacing, width: width ?? 1e6, wobble, wobbleScale,
      srgb: space === 'linear' ? 0 : 1, exposure, gamma, invert, seedf: seed, binary, phase, ink: lin(ink), paper: lin(paper, [1, 1, 1]) },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let c = textureSample(src, linear, i.uv).rgb;
  let t = pow(print_tone(c, U.exposure, U.srgb), U.gamma);
  let d0 = select(1.0 - t, t, U.invert > 0.5);
  let d = saturate((d0 - U.t0) / max(1.0 - U.t0, 1e-4));
  ${dirCode}
  var paperLeft = 1.0;
  ${fam}
  var inkAmt = 1.0 - paperLeft;
  if (U.binary > 0.5) { inkAmt = step(0.5, inkAmt); }
  return vec4f(mix(U.paper, U.ink, inkAmt), 1.0);
}` });
  return out;
}

// =====================================================================================================
// Stipple: candidate dots on a grid of `spacing`-pixel cells, one per cell, jittered, each with a rank from a
// blue-noise mask. A dot is drawn when the darkness at its centre beats its rank (so any tone shows the
// best-spread subset of dots), and it grows from nothing as the darkness passes its rank (so a changing tone
// swells dots instead of popping them). Size follows tone from minSize (light) to size (dark).
// =====================================================================================================
// stipple(graph, src, { spacing, size, minSize, density, jitter, gamma, grow, ink, paper, invert, space,
//   exposure, seed, animate, mask }) → handle
//   spacing   px between neighbouring dots at full density; size / minSize: dot radius in px in the dark /
//             light tones (defaults 0.55 / 0.25 × spacing); density: share of candidates allowed (0..1)
//   jitter    0 = a grid, 1 = anywhere in the cell; animate: 1 re-scatters every frame (a boiling hand
//             animation); 0 keeps every dot where it is, so motion never crawls
export function stipple(graph, src, params = {}) {
  const { spacing = 6, size = null, minSize = null, density = 1, jitter = 0.85, gamma = 1, grow = 10, ink = [0, 0, 0], paper = [1, 1, 1], invert = 0,
    space = 'srgb', exposure = 1, seed = 1, animate = 0, mask = 64 } = params;
  const sp = Math.max(1, spacing), sz = size ?? sp * 0.55, mn = minSize ?? sp * 0.25;
  const R = Math.max(1, Math.ceil(Math.max(sz, mn) / sp + jitter * 0.5 - 0.5)), Wd = 2 * R + 1;
  const out = graph.texture('stipple', { format: 'rgba16float', width: src.width, height: src.height });
  screenPass(graph, { name: 'stipple', out, inputs: { src, bn: blueNoiseTexture(graph.engine, { size: mask, seed }) }, extra: `${TONE_WGSL}${BN_WGSL}`,
    params: { spacing: sp, size: sz, minSize: mn, density, jitter, gamma, grow, invert, srgb: space === 'linear' ? 0 : 1, exposure, seedf: seed, animate, ink: lin(ink), paper: lin(paper, [1, 1, 1]) },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let dims = vec2f(textureDimensions(src));
  let b = floor(p / U.spacing);
  let shake = select(0.0, F.frame * 1.618, U.animate > 0.5);
  var paperLeft = 1.0;
  for (var k = 0; k < ${Wd * Wd}; k++) {
    let c = b + vec2f(f32(k % ${Wd}) - ${R}.0, f32(k / ${Wd}) - ${R}.0);
    let rank = bn_rank(bn, vec2i(c));
    let h = hash22(c + vec2f(U.seedf * 17.31 + shake, U.seedf * 3.71 + shake * 0.7));
    let centre = (c + 0.5 + (h - 0.5) * U.jitter) * U.spacing;
    let t = print_tone(textureSampleLevel(src, linear, centre / dims, 0.0).rgb, U.exposure, U.srgb);
    let d = select(1.0 - t, t, U.invert > 0.5);
    let r = mix(U.minSize, U.size, d) * saturate((U.density * pow(d, U.gamma) - rank) * U.grow);
    let dist = length(p - centre);
    paperLeft *= 1.0 - saturate(r - dist + 0.5) * saturate(2.0 * r);
  }
  return vec4f(mix(U.paper, U.ink, 1.0 - paperLeft), 1.0);
}` });
  return out;
}

// =====================================================================================================
// Toner: a photo as a photocopier prints it. Contrast about mid grey, then toner lands where the darkness
// beats a threshold perturbed by grain-sized clumps (value noise at `grain` px plus finer speckle), so
// midtones break into the copier's mottle while solids and paper stay clean.
// =====================================================================================================
const TONER_WGSL = /* wgsl */ `
// toner coverage at pixel p for a colour c: tp = [level, soft, contrast, exposure], tq = [speckle, grain, seed, linear]
// (tq.w 1: the tone is linear luma, so 0.5 is the midpoint of a blurred screen; 0: display-encoded, as print tools judge)
fn toner_cov(c: vec3f, p: vec2f, tp: vec4f, tq: vec4f) -> f32 {
  let lum = max(luma(c) * tp.w, 0.0);
  var l = select(linear_to_srgb(vec3f(lum)).x, saturate(lum), tq.w > 0.5);
  l = (l - 0.5) * tp.z + 0.5;
  let g = max(tq.y, 0.5);
  let n = snoise2(p / (g * 2.0) + tq.z * 13.7) * 0.5 + (hash12(floor(p / g) + vec2f(tq.z * 3.1, 7.7)) - 0.5) * 0.8 + (hash12(p + tq.z * 5.3) - 0.5) * 0.3;
  return smoothstep(tp.x - tp.y, tp.x + tp.y, 1.0 - l + n * tq.x);
}`;
// toner(graph, src, { level, soft, contrast, exposure, speckle, grain, ink, paper, seed, space }) → handle
//   level  darkness where toner starts landing; contrast pivots about tone 0.5
//   space  'srgb' (default): tone is display-encoded luma, as print tools judge it; 'linear': linear luma, so after a
//          blur level 0.5 sits at the midpoint of the screen being blurred (in 'srgb' that midpoint is level 0.265)
export function toner(graph, src, { level = 0.5, soft = 0.06, contrast = 1.3, exposure = 1, speckle = 0.35, grain = 1.5, ink = '#151412', paper = '#f3f1ea', seed = 1, space = 'srgb' } = {}) {
  check(space === 'srgb' || space === 'linear', `toner: space must be 'srgb' or 'linear', got "${space}"`);
  const out = graph.texture('toner', { format: 'rgba16float', width: src.width, height: src.height });
  screenPass(graph, { name: 'toner', out, inputs: { src }, extra: TONER_WGSL,
    params: { tp: [level, soft, contrast, exposure], tq: [speckle, grain, seed, space === 'linear' ? 1 : 0], ink: lin(ink), paper: lin(paper, [1, 1, 1]) },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = textureSample(src, linear, i.uv).rgb;
  return vec4f(mix(U.paper, U.ink, toner_cov(c, i.pos.xy, U.tp, U.tq)), 1.0);
}` });
  return out;
}

// =====================================================================================================
// Copy generations: the enlarged photocopy of a copy. A copier never prints a grey: its master is already a
// screen of cell-sized dots (a dither, a clumpy random grain, an ordered screen). Enlarged, every dot spreads into
// a soft blob (the lens, the toner's spread); the drum charges where the spread holds more toner than paper and
// prints solid toner there, unevenly across the drum (streaks run along the paper path). A copy of that copy
// softens and re-thresholds again: blobs round off, lone dots drop out, neighbours merge, and forms survive only
// where the original was strong. The screen is 0/1 coverage and the spread averages coverage, so the threshold
// sits at the coverage midpoint by construction: a 50 % field stays 50 %, in whatever space the photo was read.
// =====================================================================================================
// a separable gaussian of sigma px along `dir`, on the r channel (coverage), with clamped edges; one flat loop
const SOFTEN_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let hi = vec2i(textureDimensions(src)) - vec2i(1);
  let s = max(U.sigma, 1e-3);
  let r = i32(min(ceil(s * 3.0), 48.0));
  let d = vec2i(U.dir);
  var acc = 0.0;
  var wsum = 0.0;
  for (var k = -r; k <= r; k++) {
    let w = exp(-f32(k * k) / (2.0 * s * s));
    acc += w * textureLoad(src, clamp(p + d * k, vec2i(0), hi), 0).r;
    wsum += w;
  }
  return vec4f(vec3f(acc / wsum), 1.0);
}`;
const COPY_WGSL = /* wgsl */ `
// toner the drum lays at pixel p from c, the toner share after the spread: 1 solid toner, 0 paper (edge: AA width)
fn copy_toner(c: vec2f, p: vec2f) -> f32 {
  let along = select(p.x, p.y, U.dir > 0.5);   // across the drum: streaks run along the paper path
  let streak = (fbm2(vec2f(along * 0.08, U.sd.x), 4) * 0.5 + fbm2(vec2f(along * 0.9, U.sd.x + 3.0), 3) * 0.15) * U.streaks;
  let rough = snoise2(p / max(U.cell * 0.7, 0.75) + U.sd.yz) * U.rough * 0.25;
  let speck = (hash12(p + U.sd.yz * 31.0) - 0.5) * U.speckle;
  let e = c.x + streak + rough + speck - (1.0 - U.threshold);
  return select(step(0.0, e), saturate(e / max(c.y * U.edge, 1e-4) + 0.5), U.edge > 0.0);
}`;
const SCREENS = [...Object.keys(DIFFUSION_KERNELS), ...THRESHOLD_KERNELS];
// contrast about tone 0.5 folded into a curve (after `curve` when both are given), evenly sampled for errorDiffuse
function contrastCurve(contrast, curve) {
  if (contrast == null || contrast === 1) return curve;
  const n = 33, base = curve ? Array.from(curve) : null;
  return Array.from({ length: n }, (_, j) => { const u = base ? applyCurve(base, j / (n - 1)) : j / (n - 1); return Math.min(1, Math.max(0, (u - 0.5) * contrast + 0.5)); });
}
// copyGeneration(graph, src, { cell, screen, soften, generations, threshold, streaks, speckle, rough, uneven, grain,
//   edge, direction, exposure, contrast, curve, space, ink, paper, seed, serpentine, tile, compensate, animate }) → handle
//   cell        px per dot of the master screen (the copy's dots before they spread): count the smallest blobs
//   screen      the master: 'random' (clumpy grain, the classic copier mottle; default) | 'bluenoise' | 'bayer' |
//               an error-diffusion kernel ('floyd' worms, 'atkinson', 'jarvis', …): errorDiffuse's kernels
//   soften      px (gaussian sigma) each dot spreads in the enlargement; [x, y] spreads unevenly ([1.5, 3]: blobs
//               drawn out along the paper path). Blob size ≈ cell + 2 × soften
//   generations copies of copies: each one softens and re-thresholds again (rounder, fewer, bigger blobs)
//   threshold   where the drum cuts the spread toner, as its share: 0.5 is the midpoint (a 50 % field stays 50 %);
//               higher prints more toner (a dark copy), lower less (a washed-out one)
//   streaks     the drum's uneven charge across its width: toner runs in bands along the paper path (xerox's)
//   speckle     stray toner and dropouts at the threshold, per pixel; rough: ragged blob outlines (noise at the
//               cell's scale); uneven: ink density wandering over the page (a riso drum, a tired toner cartridge);
//               grain: paper showing through the solids in specks of 1–2 px (toner particles, ink on porous paper)
//   edge        1: blob edges antialiased (a photo of a print); 0: hard 1-bit edges
//   direction   'vertical' (default: the paper path runs down the page) | 'horizontal'
//   exposure, contrast (about tone 0.5), curve, space ('srgb' | 'linear'): how the screen reads the photo's tone
//   ink, paper  '#hex' (sRGB) or linear arrays; seed; serpentine, tile, compensate, animate: errorDiffuse's
export function copyGeneration(graph, src, params = {}) {
  const { cell = 5, screen = 'random', soften = 2, generations = 1, threshold = 0.5, streaks = 0.3, speckle = 0.05, rough = 0.15, uneven = 0, grain = 0,
    edge = 1, direction = 'vertical', exposure = 1, contrast = 1, curve = null, space = 'srgb', ink = '#141414', paper = '#f4f2ea', seed = 1,
    serpentine = 0, tile = 0, compensate = 0, animate = 0 } = params;
  check(SCREENS.includes(screen), `copyGeneration: screen must be one of ${SCREENS.join(', ')}, got "${screen}"`);
  check(space === 'srgb' || space === 'linear', `copyGeneration: space must be 'srgb' or 'linear', got "${space}"`);
  check(direction === 'vertical' || direction === 'horizontal', `copyGeneration: direction must be 'vertical' or 'horizontal', got "${direction}"`);
  const G = Math.max(1, Math.min(8, Math.round(+generations || 1)));
  const [sx, sy] = (Array.isArray(soften) ? [soften[0], soften[1] ?? soften[0]] : [soften, soften]).map((v) => Math.max(0, Math.min(16, +v || 0)));
  const W = src.width, H = src.height, inkC = lin(ink), paperC = lin(paper, [1, 1, 1]);
  // the master: 0 = toner, 1 = paper, in cells of `cell` px
  let cur = errorDiffuse(graph, src, { kernel: screen, scale: cell, ink: [0, 0, 0], paper: [1, 1, 1], space, exposure, curve: contrastCurve(contrast, curve),
    seed, serpentine, tile, compensate, animate, threshold: 0.5 });
  const sd = (g) => [(seed * 7.31) % 97, ((seed * 13 + g * 101) % 389) * 0.731, ((seed * 29 + g * 37) % 211) * 1.37];
  for (let g = 1; g <= G; g++) {
    for (const [axis, sigma, dir] of [['h', sx, [1, 0]], ['v', sy, [0, 1]]]) {
      if (sigma < 0.05) continue;
      const out = graph.texture(`copyGeneration-soften${g}-${axis}`, { format: 'rgba16float', width: W, height: H });
      screenPass(graph, { name: `copyGeneration-soften${g}-${axis}`, out, inputs: { src: cur }, params: { sigma, dir }, fs: SOFTEN_FS });
      cur = out;
    }
    const last = g === G;
    const out = graph.texture(last ? 'copyGeneration' : `copyGeneration-${g}`, { format: 'rgba16float', width: W, height: H });
    screenPass(graph, { name: last ? 'copyGeneration' : `copyGeneration-${g}`, out, inputs: { soft: cur }, extra: COPY_WGSL,
      params: { threshold, streaks, speckle, rough, uneven: last ? uneven : 0, grain: last ? grain : 0, edge: last ? edge : 0, cell, dir: direction === 'horizontal' ? 1 : 0, sd: sd(g), ink: inkC, paper: paperC, last: last ? 1 : 0 },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let c = 1.0 - textureLoad(soft, vec2i(p), 0).r;
  let t = copy_toner(vec2f(c, fwidth(c)), p);
  if (U.last < 0.5) { return vec4f(vec3f(1.0 - t), 1.0); }
  var dens = 1.0 - U.uneven * saturate(0.5 + 0.6 * fbm2(p / 160.0 + U.sd.yz, 3));
  dens *= 1.0 - U.grain * smoothstep(0.35, 1.0, hash12(floor(p / 1.5) + U.sd.yz * 7.0));
  return vec4f(mix(U.paper, U.ink, t * dens), 1.0);
}` });
    cur = out;
  }
  return cur;
}

// =====================================================================================================
// Collage: layers pasted on a board, one pass each, in order. A layer is a piece of paper: its shape (mask)
// is cut with scissors, torn, keyed out by brightness or given by a texture; it casts a shadow on what is
// under it; its image can be put through toner or printed in one ink; it blends normally or like ink.
// =====================================================================================================
const BLENDS = { normal: 'mix(b, col, a)', multiply: 'mix(b, b * col, a)', screen: 'mix(b, vec3f(1.0) - (vec3f(1.0) - b) * (vec3f(1.0) - col), a)',
  darken: 'mix(b, min(b, col), a)', lighten: 'mix(b, max(b, col), a)', add: 'b + col * a' };
const COLLAGE_WGSL = /* wgsl */ `
fn box_sdf(q: vec2f, hs: vec2f) -> f32 { let d = abs(q) - hs; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }
// layer-local px (relative to the layer's centre, unrotated, unscaled) of frame pixel p
fn layer_q(p: vec2f) -> vec2f { return rot2(p - U.rect.xy, -U.xf.x) / U.xf.y; }
// rect-local 0..1 → source uv (fit, then crop)
fn layer_uv(q: vec2f) -> vec2f { let cu = (q / (2.0 * U.rect.zw)) * U.fit + 0.5; return mix(U.crop.xy, U.crop.zw, cu); }
// inside the image (contain leaves paper around it)
fn in_fit(q: vec2f) -> f32 { let cu = (q / (2.0 * U.rect.zw)) * U.fit + 0.5; let o = step(vec2f(0.0), cu) * step(cu, vec2f(1.0)); return o.x * o.y; }
fn src_col(c: vec4f) -> vec3f { return select(c.rgb, srgb_to_linear(c.rgb), U.decode > 0.5); }
// a scissor cut: four straight edges, each tilted by a small seeded angle (never quite square) and bowed by
// a slow wobble of bow px (a hand guiding the blade: a fifth of the roughness for a cut, none under a tear)
fn cut_sdf(q: vec2f, hs: vec2f, bow: f32) -> f32 {
  let s = U.edge.w;
  let h = vec4f(hash12(vec2f(U.seedf, 1.7)), hash12(vec2f(U.seedf, 2.9)), hash12(vec2f(U.seedf, 4.3)), hash12(vec2f(U.seedf, 5.1))) * 2.0 - 1.0;
  let dR = dot(q, rot2(vec2f(1.0, 0.0), h.x * s)) - hs.x + bow * snoise2(vec2f(q.y * 0.006, U.seedf + 1.0));
  let dL = dot(q, rot2(vec2f(-1.0, 0.0), h.y * s)) - hs.x + bow * snoise2(vec2f(q.y * 0.006, U.seedf + 2.0));
  let dB = dot(q, rot2(vec2f(0.0, 1.0), h.z * s)) - hs.y + bow * snoise2(vec2f(q.x * 0.006, U.seedf + 3.0));
  let dT = dot(q, rot2(vec2f(0.0, -1.0), h.w * s)) - hs.y + bow * snoise2(vec2f(q.x * 0.006, U.seedf + 4.0));
  return max(max(dR, dL), max(dB, dT));
}
// a tear: the line wanders (low octaves, a wavelength of a few roughnesses) and frays (fine fibres pulled
// out of the edge, and spikes where a fibre bundle held), always within ±rough of the cut line
fn tear(q: vec2f) -> f32 {
  let r = max(U.edge.x, 0.5);
  let f = U.edge.z / r;
  let wander = fbm2(q * f * 0.32 + vec2f(U.seedf * 7.13, 1.3), 4);
  let fibre = snoise2(q * f * 2.4 + vec2f(U.seedf * 3.3, 1.7));
  let spikes = pow(abs(snoise2(q * f * 4.5 + vec2f(9.1, U.seedf))), 3.0);
  return clamp(wander * 1.7 + fibre * 0.3 + spikes * 0.9 - 0.3, -1.0, 1.0) * r;
}
// the board under the layer darkens where the layer's paper, lifted off it, blocks the light
fn shade_base(b: vec3f, shadow: f32) -> vec3f { return mix(b, b * U.shc, saturate(shadow * U.sh.w)); }
fn layer_colour(c: vec3f, p: vec2f) -> vec3f {
  if (U.mode > 1.5) { return mix(U.paperc, U.inkc, toner_cov(c, p, U.tp, U.tq)); }                           // toner
  if (U.mode > 0.5) { return mix(U.paperc, U.inkc, 1.0 - linear_to_srgb(vec3f(max(luma(c), 0.0))).x); }      // one ink (riso)
  return c;
}
// a bitmap fill (a screen-tone sheet): the pattern's bits in the layer's own frame (they turn with it), ink on the
// fill's paper, or over the layer's image; fl = [on, pattern, px per bit, tone], fm = [tone from the image, invert,
// stencil, has an image], fo = [bit offset x, y, angle]. Returns the colour and the share that lands (stencil).
fn layer_fill(col: vec3f, srcc: vec3f, q: vec2f) -> vec4f {
  if (U.fl.x < 0.5) { return vec4f(col, 1.0); }
  let cell = floor(rot2(q, -U.fo.z) / max(U.fl.z, 1e-3) + U.fo.xy);
  let tone = select(U.fl.w, 1.0 - linear_to_srgb(vec3f(max(luma(srcc), 0.0))).x, U.fm.x > 0.5);
  var b = pattern(u32(U.fl.y + 0.5), cell, tone, q / (2.0 * U.rect.zw) + 0.5);
  b = select(b, 1.0 - b, U.fm.y > 0.5);
  let under = select(U.fpaper, col, U.fm.w > 0.5 && U.fm.x < 0.5);
  return vec4f(mix(under, U.fink, b), select(1.0, b, U.fm.z > 0.5));
}`;
// a 1 × 1 white texture: the source of a layer that is only a fill
function blankTexture(engine) {
  const c = cacheOf(engine);
  if (!c.blank) {
    c.blank = new Texture(engine, { label: 'collage blank', width: 1, height: 1, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST });
    engine.device.queue.writeTexture({ texture: c.blank.gpu }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]);
    c.blank.colorSpace = 'linear';
  }
  return c.blank;
}
// the ink box of a text texture (alpha ≥ 50 %), in its pixels [x0, y0, x1, y1]; measured once per texture
function inkBox(t) {
  if (t.inkBox) return t.inkBox;
  const W = t.width, H = t.height, d = t.canvas.getContext('2d').getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] >= 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  t.inkBox = x1 < 0 ? [0, 0, W, H] : [x0, y0, x1 + 1, y1 + 1];
  return t.inkBox;
}
const fontSize = (font) => { const m = /(\d+(?:\.\d+)?)px/.exec(String(font ?? '')); return m ? +m[1] : 0; };
const withFontSize = (font, px) => String(font).replace(/(\d+(?:\.\d+)?)px/, `${px}px`);
// text whose ink lands exactly on a box measured in the reference (frame px [x0, y0, x1, y1]): redrawn at the size that
// gives the box's height (crisp, whatever size the spec's font says), then its ink box cropped and placed.
//   fit 'stretch' (default, like glyphLayer): the ink fills the box both ways; 'height': the ink's height is the box's,
//   its width the font's own, anchored by align (left | center | right)
function boxedText(engine, spec, box, { fit = 'stretch', align = 'center', idx }) {
  check(fit === 'stretch' || fit === 'height', `collage: layer ${idx} boxFit must be 'stretch' or 'height', got "${fit}"`);
  const bw = box[2] - box[0], bh = box[3] - box[1];
  check(bw > 0 && bh > 0, `collage: layer ${idx} box must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0, got ${JSON.stringify(box)}`);
  const { width: _w, height: _h, padding: _p, ...base } = spec;   // the canvas is sized to the text; the box places it
  let t = textSource(engine, base), ib = inkBox(t);
  const size = fontSize(base.font);
  if (size > 0 && ib[3] > ib[1]) {
    const want = Math.min(1024, Math.max(4, Math.round(size * bh / (ib[3] - ib[1]) * 2) / 2));
    if (Math.abs(want / size - 1) > 0.04) { t = textSource(engine, { ...base, font: withFontSize(base.font, want) }); ib = inkBox(t); }
  }
  const crop = [ib[0] / t.width, ib[1] / t.height, ib[2] / t.width, ib[3] / t.height];
  if (fit === 'stretch') return { src: t, crop, rect: [box[0], box[1], bw, bh] };
  const w = bh * (ib[2] - ib[0]) / Math.max(ib[3] - ib[1], 1);
  const x = align === 'left' ? box[0] : align === 'right' ? box[2] - w : (box[0] + box[2] - w) / 2;
  return { src: t, crop, rect: [x, box[1], w, bh] };
}
function layerParams(L, idx, { k, W, H, seed, engine }) {
  const isText = isTextSpec(L.src);
  const fill = L.fill ? (typeof L.fill === 'string' ? { pattern: L.fill } : L.fill) : null;
  const hasSrc = L.src != null;
  check(hasSrc || fill, `collage: layer ${idx} has no src (a Texture from loadImage, a graph handle, a text texture or { text, font }) and no fill`);
  check(typeof L.src !== 'string', `collage: layer ${idx} src "${L.src}" is a name, not a texture (documents resolve "@name" from "images")`);
  let crop = L.crop ?? [0, 0, 1, 1], src, fit = L.fit ?? (hasSrc ? 'cover' : 'stretch');
  let rect = L.rect ?? [0, 0, 1, 1];
  rect = isUV(rect) ? [rect[0] * W, rect[1] * H, rect[2] * W, (rect[3] ?? 0) * H] : rect.map((v) => v * k);
  const box = L.box ? (check(Array.isArray(L.box) && L.box.length === 4, `collage: layer ${idx} box must be [x0, y0, x1, y1], got ${JSON.stringify(L.box)}`),
    isUV(L.box) ? [L.box[0] * W, L.box[1] * H, L.box[2] * W, L.box[3] * H] : L.box.map((v) => v * k)) : null;
  if (isText && box) {
    const fitted = boxedText(engine, L.src, box, { fit: L.boxFit ?? 'stretch', align: L.src.align ?? 'center', idx });
    src = fitted.src; crop = fitted.crop; rect = fitted.rect; fit = 'stretch';
  } else {
    src = !hasSrc ? blankTexture(engine) : isText ? textSource(engine, L.src) : L.src;
    if (box) rect = [box[0], box[1], box[2] - box[0], box[3] - box[1]];   // any other layer: the box is its rect by corners
  }
  const tex = unwrap(src), sw = tex.width, sh = tex.height;
  check(sw > 0 && sh > 0, `collage: layer ${idx} src has no size`);
  const cw = (crop[2] - crop[0]) * sw, ch = (crop[3] - crop[1]) * sh;
  if (!(rect[3] > 0)) rect[3] = hasSrc ? rect[2] * ch / cw : rect[2];                 // height from the source's aspect
  const ra = rect[2] / rect[3], ca = cw / ch;
  let fs = [1, 1];
  if (fit === 'cover') fs = ca > ra ? [ra / ca, 1] : [1, ca / ra];
  else if (fit === 'contain') fs = ca > ra ? [1, ca / ra] : [ra / ca, 1];
  else check(fit === 'stretch', `collage: layer ${idx} fit must be 'cover', 'contain' or 'stretch', got "${fit}"`);
  const off = (L.offset ?? [0, 0]).map((v) => v * k);
  const mask = L.mask ?? (isText ? 'alpha' : 'rect'), isTorn = mask === 'torn';
  const edge = { rough: isTorn ? 5 : 1, white: isTorn ? 2.5 : 0.8, detail: 1, skew: isTorn ? 1.2 : 0.35, ...(L.edge ?? {}) };
  const shadow = L.shadow ? { offset: [3, 4], blur: 4, opacity: 0.35, color: [0, 0, 0], ...L.shadow } : null;
  const tone = L.tone ?? (L.threshold != null ? { level: L.threshold } : null);
  const t = tone ? { level: 0.5, soft: 0.06, contrast: 1.3, exposure: 1, speckle: 0.35, grain: 1.5, ...tone } : null;
  const mode = t ? 2 : L.ink != null ? 1 : 0;
  const f = fill ? { pattern: 'checker', scale: 1, tone: 0.5, ink: '#000000', paper: '#ffffff', invert: 0, stencil: 0, angle: 0, offset: [0, 0], ...fill } : null;
  const fromSrc = f && (f.tone === 'src' || f.tone === 'image');
  if (f) check(!fromSrc || hasSrc, `collage: layer ${idx} fill.tone "${f.tone}" reads the layer's image, but the layer has no src`);
  const paperC = lin(L.paper ?? t?.paper ?? (f && !hasSrc ? f.paper : mode === 1 ? [1, 1, 1] : '#f4f2ec'), [1, 1, 1]);
  const key = { level: 0.5, soft: 0.1, invert: 0, ...(L.key ?? {}) };
  const decode = !hasSrc ? 0 : L.decode === 'srgb' ? 1 : L.decode === 'linear' ? 0 : isDisplayEncoded(src) ? 1 : 0;
  return {
    tex, mask, blend: L.blend ?? 'normal',
    params: {
      rect: [rect[0] + rect[2] / 2 + off[0], rect[1] + rect[3] / 2 + off[1], rect[2] / 2, rect[3] / 2], crop,
      xf: [(L.rotate ?? 0) * DEG, L.scale ?? 1], fit: fs,
      edge: [edge.rough * k, edge.white * k, edge.detail, edge.skew * DEG],
      sh: shadow ? [shadow.offset[0] * k, shadow.offset[1] * k, shadow.blur * k, shadow.opacity] : [0, 0, 0, 0], shc: lin(shadow?.color ?? [0, 0, 0]),
      tp: t ? [t.level, t.soft, t.contrast, t.exposure] : [0.5, 0.06, 1.3, 1], tq: t ? [t.speckle, t.grain * k, (L.seed ?? seed + idx * 7), t.space === 'linear' ? 1 : 0] : [0, 1, 0, 0],
      key: [key.level, key.soft, key.invert ? 1 : 0, 0],
      inkc: lin(L.ink ?? t?.ink ?? '#151412'), paperc: paperC, edgec: lin(edge.color ?? paperC, paperC),
      opacity: L.opacity ?? 1, seedf: L.seed ?? (seed * 31 + idx * 17) % 997, mode, decode, round: Math.min((edge.radius ?? 0) * k, rect[2] / 2, rect[3] / 2),
      fl: f ? [1, patternId(f.pattern), Math.max(1e-3, +f.scale || 1) * k, fromSrc ? 0 : +f.tone] : [0, 0, 1, 0],
      fm: f ? [fromSrc ? 1 : 0, f.invert ? 1 : 0, f.stencil ? 1 : 0, hasSrc ? 1 : 0] : [0, 0, 0, 0],
      fo: f ? [f.offset?.[0] ?? 0, f.offset?.[1] ?? 0, (f.angle ?? 0) * DEG, 0] : [0, 0, 0, 0],
      fink: lin(f?.ink ?? '#000000'), fpaper: lin(f?.paper ?? '#ffffff', [1, 1, 1]),
    },
  };
}
function layerShader(mask, blend, hasMaskTex) {
  check(BLENDS[blend], `collage: blend must be one of ${Object.keys(BLENDS).join(', ')}, got "${blend}"`);
  // rounded corners (edge.radius) replace the tilted cut with a rounded box (a sticker, a label, a die-cut card)
  const sdfKind = { rect: 'select(cut_sdf(q, U.rect.zw, U.edge.x * 0.2), box_sdf(q, U.rect.zw - U.round) - U.round, U.round > 0.0)',
    torn: 'cut_sdf(q, U.rect.zw, 0.0) + tear(q)', none: 'box_sdf(q, U.rect.zw - U.round) - U.round' }[mask];
  if (sdfKind) {
    const band = mask === 'torn'
      ? 'smoothstep(-wb - 0.75, -wb + 0.75, sd) * (0.75 + 0.25 * snoise2(q * 0.5 + U.seedf))'
      : 'smoothstep(-wb - 0.5, -wb + 0.5, sd)';
    return `fn mask_sdf(q: vec2f) -> f32 { return ${sdfKind}; }
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let q = layer_q(p);
  let s = textureSample(img, linear, clamp(layer_uv(q), vec2f(0.0), vec2f(1.0)));
  let sd = mask_sdf(q);
  let m = saturate(0.5 - sd);
  let wb = U.edge.y * ${mask === 'torn' ? '(0.55 + 0.45 * snoise2(q * 0.07 + U.seedf * 2.1))' : '1.0'};
  let band = select(0.0, ${band}, U.edge.y > 0.01) * m;
  let sds = mask_sdf(layer_q(p - U.sh.xy));
  let shadow = select(saturate(0.5 - sds), 1.0 - smoothstep(-U.sh.z, U.sh.z, sds), U.sh.z > 0.5);
  var col = layer_colour(src_col(s), p);
  col = mix(U.paperc, col, in_fit(q));
  let fv = layer_fill(col, src_col(s), q);
  col = mix(fv.rgb, U.edgec * (0.93 + 0.07 * snoise2(p * 0.6 + U.seedf)), saturate(band) * (1.0 - U.fm.z));
  let b = shade_base(textureLoad(base, vec2i(p), 0).rgb, shadow);
  let a = m * U.opacity * fv.a;
  return vec4f(${BLENDS[blend]}, 1.0);
}`;
  }
  const maskAt = mask === 'luma'
    ? `let c = textureSampleLevel(img, linear, clamp(layer_uv(q), vec2f(0.0), vec2f(1.0)), 0.0);
  let l = linear_to_srgb(vec3f(max(luma(src_col(c)), 0.0))).x;
  let k = smoothstep(U.key.x - U.key.y, U.key.x + U.key.y, 1.0 - l);
  return select(k, 1.0 - k, U.key.z > 0.5) * in_fit(q) * saturate(0.5 - box_sdf(q, U.rect.zw));`
    : mask === 'alpha'
      ? `let c = textureSampleLevel(img, linear, clamp(layer_uv(q), vec2f(0.0), vec2f(1.0)), 0.0);
  return c.a * in_fit(q) * saturate(0.5 - box_sdf(q, U.rect.zw));`
      : `let mk = textureSampleLevel(mtex, linear, clamp(q / (2.0 * U.rect.zw) + 0.5, vec2f(0.0), vec2f(1.0)), 0.0);
  let k = mk.a * luma(mk.rgb);
  return select(k, 1.0 - k, U.key.z > 0.5) * saturate(0.5 - box_sdf(q, U.rect.zw));`;
  check(mask === 'luma' || mask === 'alpha' || hasMaskTex, `collage: mask must be 'rect', 'torn', 'luma', 'alpha', 'none' or a texture, got "${mask}"`);
  return `fn mask_at(p: vec2f) -> f32 {
  let q = layer_q(p);
  ${maskAt}
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let q = layer_q(p);
  let s = textureSample(img, linear, clamp(layer_uv(q), vec2f(0.0), vec2f(1.0)));
  let m = mask_at(p);
  var shadow = 0.0;
  if (U.sh.w > 0.0) {
    let rot = hash12(p) * 6.2831853;
    for (var k = 0; k < 8; k++) {
      let ang = f32(k) * 2.3999632 + rot;
      let rr = sqrt((f32(k) + 0.5) / 8.0) * U.sh.z;
      shadow += mask_at(p - U.sh.xy + vec2f(cos(ang), sin(ang)) * rr);
    }
    shadow = shadow / 8.0;
  }
  var col = layer_colour(src_col(s), p);
  col = mix(U.paperc, col, in_fit(q));
  let fv = layer_fill(col, src_col(s), q);
  col = fv.rgb;
  let b = shade_base(textureLoad(base, vec2i(p), 0).rgb, shadow);
  let a = m * U.opacity * fv.a;
  return vec4f(${BLENDS[blend]}, 1.0);
}`;
}

// collage(graph, base, { layers, misregister, background, canvas, seed }) → handle
//   background  start from a flat board of this colour instead of `base` (base still sets the size)
//   canvas      [w, h]: the pixel size every px value is written in (rect, offset, edge, shadow, grain,
//               misregister); default the frame's size. Rects whose values are all within ±1 are frame uv.
//   layers[]    { src,                       a Texture (loadImage), a graph handle (a render), a text texture, or
//                                            { text, font, color, background, align, lineHeight, padding, width,
//                                            height } (drawn once and kept; masked by its alpha unless mask is set;
//                                            text '' with a background and width/height 8 is a solid card)
//                 rect: [x, y, w, h],        where the piece of paper goes (h 0: from the source's aspect)
//                 crop: [u0, v0, u1, v1],    which part of the source was cut out (default all of it)
//                 fit: 'cover' | 'contain' | 'stretch',  how the crop fills the rect (default cover)
//                 rotate (degrees, clockwise), scale, offset: [dx, dy],
//                 mask: 'rect' (scissors: straight, never quite square, a hair of white at the edge) |
//                       'torn' (ragged fibrous edge with the paper's light core showing) |
//                       'luma' (keyed by brightness: a photocopied cut-out; key: { level, soft, invert }) |
//                       'alpha' (the source's alpha: text) | 'none' (a plain rectangle) | a mask texture,
//                 edge: { rough (px), white (px of light edge / core), detail, skew (degrees), color,
//                         radius (px: rounded corners for 'rect' and 'none', a sticker or a die-cut label) },
//                 shadow: { offset: [dx, dy], blur, opacity, color },  paper lifted off the board
//                 blend: 'normal' | 'multiply' (inks, toner) | 'screen' | 'darken' | 'lighten' | 'add', opacity,
//                 tone: { level, soft, contrast, exposure, speckle, grain, ink, paper, space }  the photo as toner
//                 (threshold: n is shorthand for tone: { level: n }), or ink (+ paper): printed in one ink,
//                 paper: the layer's own paper colour, seed, decode: 'auto' | 'srgb' | 'linear',
//                 fill: { pattern, scale, tone, ink, paper, invert, stencil, angle, offset }  a bitmap fill
//                       (patterns.js names; scale px per bit; tone a number, or 'src' for the image's darkness:
//                       a photo screened by the pattern). No src: the layer is a sheet of that pattern (a screen-tone
//                       sheet: stencil 1 leaves only the ink bits, like Zipatone film). With a src: ink bits over the
//                       image. The bits turn with the layer. A string is shorthand for { pattern }.
//                 box: [x0, y0, x1, y1]: for a text source the ink of the text lands exactly on this measured box,
//                       redrawn at the size its height asks for; boxFit 'stretch' (default) | 'height' (the
//                       font's own width, anchored by the text's align). For any other layer: its rect by corners }
//   misregister { r, g, b: [dx, dy], rotate: [r, g, b] degrees, scale: [r, g, b] }: the plates of a colour
//               copier, applied to the finished board
export function collage(graph, base, params = {}) {
  const { layers = [], misregister: mis = null, background = null, canvas = null, seed = 1 } = params;
  check(base?.width, 'collage: needs a base (the image so far: it sets the size, and is the board unless background is set)');
  const W = base.width, H = base.height, k = canvas ? W / canvas[0] : 1;
  let cur = base;
  if (background != null) {
    cur = graph.texture('collage-board', { format: 'rgba16float', width: W, height: H });
    screenPass(graph, { name: 'collage-board', out: cur, params: { bg: lin(background) }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(U.bg, 1.0); }' });
  }
  layers.forEach((L, idx) => {
    if (!L || L.enabled === false) return;
    const P = layerParams(L, idx, { k, W, H, seed, engine: graph.engine });
    const hasMaskTex = typeof P.mask === 'object';
    const inputs = { base: cur, img: P.tex };
    if (hasMaskTex) inputs.mtex = unwrap(P.mask);
    const out = graph.texture(`collage-${idx + 1}`, { format: 'rgba16float', width: W, height: H });
    screenPass(graph, { name: `collage-${idx + 1}`, out, inputs, params: P.params, extra: `#include <pattern>\n${TONER_WGSL}${COLLAGE_WGSL}`, fs: layerShader(hasMaskTex ? 'texture' : P.mask, P.blend, hasMaskTex) });
    cur = out;
  });
  if (mis) cur = misregister(graph, cur, { ...mis, canvas });
  return cur;
}

// misregister(graph, src, { r, g, b, rotate, scale, canvas }) → handle: each colour plate shifted by its own
// [dx, dy] px, turned by its own angle (degrees) and scaled about the frame's centre (a colour copier's
// three passes, or separated plates on a press)
export function misregister(graph, src, { r = [0, 0], g = [0, 0], b = [0, 0], rotate = [0, 0, 0], scale = [1, 1, 1], canvas = null } = {}) {
  const k = canvas ? src.width / canvas[0] : 1;
  const out = graph.texture('misregister', { format: 'rgba16float', width: src.width, height: src.height });
  const rot = Array.isArray(rotate) ? rotate : [rotate, 0, -rotate], scl = Array.isArray(scale) ? scale : [scale, 1, 1 / scale];
  screenPass(graph, { name: 'misregister', out, inputs: { src }, params: { offR: [r[0] * k, r[1] * k], offG: [g[0] * k, g[1] * k], offB: [b[0] * k, b[1] * k], rot: rot.map((x) => x * DEG), scl },
    fs: `fn plate(p: vec2f, off: vec2f, a: f32, s: f32) -> vec2f {
  let d = vec2f(textureDimensions(src));
  let c = d * 0.5;
  return (c + rot2(p - off - c, -a) / s) / d;
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let r = textureSample(src, linear, plate(p, U.offR, U.rot.x, U.scl.x)).r;
  let g = textureSample(src, linear, plate(p, U.offG, U.rot.y, U.scl.y)).g;
  let b = textureSample(src, linear, plate(p, U.offB, U.rot.z, U.scl.z)).b;
  return vec4f(r, g, b, 1.0);
}` });
  return out;
}

// =====================================================================================================
// Printed in object space: a lit material whose marks are attached to the surface. Stipple dots belong to
// points scattered on a jittered 3D lattice in the mesh's local space (one per cell, each with a rank); the
// points within half a cell of the surface are its dots. Each is drawn where it stands on the surface, as a
// round pen dot on the screen: the fragment's local-position derivatives map the point's offset along the
// tangent plane back to pixels. So the dots turn with the object (they never crawl), stay round at any angle,
// keep one size for one tone, and crowd where the surface turns away (the darker rim of a drawn sphere).
// Hatching is the level sets of local coordinates along chosen axes (latitude-like rings on a sphere), so the
// lines wrap the form. Tone comes from the lit colour, judged as the screen-space passes judge it. Needs
// nothing from the mesh but positions: any mesh, any instance transform.
// =====================================================================================================
export const PRINT_WGSL = /* wgsl */ `${HATCH_WGSL}
// q: position in lattice cells; jx, jy: dpdx(q), dpdy(q) (cells per pixel, taken in uniform control flow);
// d: darkness 0..1; size / min_size: dot radius in cells as seen face-on, in the dark / light tones.
// Returns ink coverage, antialiased over a pixel.
fn surface_stipple(q: vec3f, jx: vec3f, jy: vec3f, d: f32, size: f32, min_size: f32, density: f32, jitter: f32, grow: f32, seed: u32) -> f32 {
  let nraw = cross(jx, jy);
  let nl = length(nraw);
  let gxx = dot(jx, jx); let gxy = dot(jx, jy); let gyy = dot(jy, jy);
  let det = gxx * gyy - gxy * gxy;
  if (nl < 1e-12 || det < 1e-24) { return 0.0; }
  let n = nraw / nl;
  // pixels per cell along the surface's least foreshortened direction: 1 / the smaller singular value of [jx jy]
  let tr = gxx + gyy;
  let smin2 = 0.5 * (tr - sqrt(max(tr * tr - 4.0 * det, 0.0)));
  let r_px = mix(min_size, size, d) * inverseSqrt(max(smin2, 1e-12));
  let b = floor(q);
  var paper_left = 1.0;
  for (var k = 0; k < 27; k++) {
    let c = b + vec3f(f32(k % 3) - 1.0, f32((k / 3) % 3) - 1.0, f32(k / 9) - 1.0);
    let hu = pcg3d(vec3u(vec3i(c) + vec3i(1048576)) ^ vec3u(seed, seed * 3u + 1u, seed * 7u + 2u));
    let centre = c + 0.5 + (vec3f(u2f(hu.x), u2f(hu.y), u2f(hu.z)) - 0.5) * jitter;
    let rank = u2f(pcg(hu.x ^ (hu.y >> 3u) ^ (hu.z << 5u)));
    let v = centre - q;
    let h = dot(v, n);
    let t = v - h * n;                                             // the point's foot on this tangent plane
    let sx = (gyy * dot(jx, t) - gxy * dot(jy, t)) / det;           // t = sx·jx + sy·jy: its offset in pixels
    let sy = (gxx * dot(jy, t) - gxy * dot(jx, t)) / det;
    let rr = r_px * saturate((density * d - rank) * grow) * (1.0 - smoothstep(0.35, 0.5, abs(h)));
    paper_left *= 1.0 - saturate(rr - length(vec2f(sx, sy)) + 0.5) * saturate(2.0 * rr);
  }
  return 1.0 - paper_left;
}`;
const PRINT_TEXELS = 9;
// float32 → float16 bits (round to nearest)
function toHalf(v) {
  const f = new Float32Array([v]), x = new Uint32Array(f.buffer)[0];
  const s = (x >>> 16) & 0x8000, m = x & 0x7fffff;
  let e = ((x >>> 23) & 0xff) - 112;
  if (e <= 0) { if (e < -10) return s; return s | (((m | 0x800000) >> (1 - e)) + 0x1000 >> 13); }
  if (e >= 31) return s | 0x7c00;
  return s | ((e << 10) + ((m + 0x1000) >> 13));
}

// printLit(engine, { style, cell, size, minSize, density, jitter, grow, lines, spacing, width, wobble, ink,
//   paper, exposure, gamma, invert, seed, outline, ...litPipeline options (material, lights, label, targets) })
//   → a LitPipeline (draw(pass, mesh, instances) as usual) plus setPrint(partial) and describe()
//   style    'stipple': cell = lattice spacing in the mesh's local units (≈ the distance between dots), size /
//            minSize = dot radius in cells in the dark / light tones (defaults 0.75 / 0.3), density, jitter,
//            grow (how fast a dot swells as darkness passes its rank)
//            'hatch': lines = up to 4 families [{ axis: [x, y, z], tone }] (lines are the level sets of
//            dot(local, axis), `spacing` local units apart; tone = darkness where the family starts),
//            width = cap in px, wobble = wander in spacings
//            'outline': the inverted hull, `outline` local units wide, drawn in ink (cull front; draw it with
//            the same mesh and instances as the print, before or after)
//   Tone: luma of the lit colour × exposure, sRGB-encoded, ^gamma; darkness = 1 - tone (tone with invert: 1).
export function printLit(engine, opts = {}) {
  const { style = 'stipple', cell = 0.05, size = 0.75, minSize = 0.3, density = 1, jitter = 1, grow = 8, lines = [{ axis: [0, 1, 0] }, { axis: [1, 0, 0], tone: 0.5 }],
    spacing = 0.05, width = null, wobble = 0, ink = [0.012, 0.012, 0.012], paper = [0.92, 0.9, 0.85], exposure = 1, gamma = 1, invert = 0, seed = 1, outline = 0.02, ...litOpts } = opts;
  check(['stipple', 'hatch', 'outline'].includes(style), `printLit: style must be 'stipple', 'hatch' or 'outline', got "${style}"`);
  const state = { cell, size, minSize, density, jitter, grow, lines, spacing, width, wobble, ink, paper, exposure, gamma, invert, seed };
  const tex = new Texture(engine, { label: `print-${style}/params`, width: PRINT_TEXELS, height: 1, format: 'rgba16float', usage: T.TEXTURE_BINDING | T.COPY_DST });
  const nl = Math.max(1, Math.min(4, (lines ?? []).length));
  const upload = () => {
    const s = state, ik = lin(s.ink), pc = lin(s.paper, [1, 1, 1]);
    const ls = (s.lines ?? []).slice(0, 4);
    const v = [s.cell, s.size, s.minSize, s.density, s.jitter, s.seed, s.exposure, s.gamma, ik[0], ik[1], ik[2], s.grow, pc[0], pc[1], pc[2], s.invert ? 1 : 0,
      s.spacing, s.width ?? 60000, s.wobble, ls.length];
    for (let k = 0; k < 4; k++) { const L = ls[k] ?? { axis: [0, 1, 0], tone: 1 }; const a = L.axis ?? [0, 1, 0], al = Math.hypot(...a) || 1; v.push(a[0] / al, a[1] / al, a[2] / al, L.tone ?? (k / Math.max(1, ls.length))); }
    const halfs = new Uint16Array(PRINT_TEXELS * 4);
    for (let i = 0; i < halfs.length; i++) halfs[i] = toHalf(v[i] ?? 0);
    engine.device.queue.writeTexture({ texture: tex.gpu }, halfs, { bytesPerRow: PRINT_TEXELS * 8 }, [PRINT_TEXELS, 1]);
  };
  upload();
  engine.onRestore?.(() => upload());
  const head = `fn pp(k: i32) -> vec4f { return textureLoad(printParams, vec2i(k, 0), 0); }
fn print_dark(c: vec3f) -> f32 {
  let P1 = pp(1); let P3 = pp(3);
  let t = pow(linear_to_srgb(vec3f(max(luma(c) * P1.z, 0.0))).x, P1.w);
  return select(1.0 - t, t, P3.w > 0.5);
}`;
  const fsStipple = `${head}
@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let P0 = pp(0); let P1 = pp(1); let P2 = pp(2); let P3 = pp(3);
  let q = i.local / P0.x;
  let jx = dpdx(q);
  let jy = dpdy(q);
  let d = print_dark(lit(i, front));
  let ink = surface_stipple(q, jx, jy, d, P0.y, P0.z, P0.w, P1.x, P2.w, u32(P1.y));
  return vec4f(mix(P3.rgb, P2.rgb, ink), 1.0);
}`;
  const famH = Array.from({ length: nl }, (_, k) => `let A${k} = pp(${5 + k});
  let phi${k} = dot(i.local, A${k}.xyz) / P4.x + P4.z * snoise3(i.local * (1.5 / P4.x) * 0.1 + vec3f(${k * 7.3}, P1.y, 0.0));
  let g${k} = 1.0 / max(length(vec2f(dpdx(phi${k}), dpdy(phi${k}))), 1e-5);`).join('\n  ');
  const covH = Array.from({ length: nl }, (_, k) => `paper_left *= 1.0 - line_cov(phi${k}, g${k}, family_cov(dd, tr${k}, ${k + 1 < nl ? `tr${k + 1}` : '1.0'}), P4.y);`).join('\n  ');
  const fsHatch = `${head}
@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let P1 = pp(1); let P2 = pp(2); let P3 = pp(3); let P4 = pp(4);
  ${famH}
  let d = print_dark(lit(i, front));
  let t0 = pp(5).w;
  let dd = saturate((d - t0) / max(1.0 - t0, 1e-4));
  ${Array.from({ length: nl }, (_, k) => `let tr${k} = saturate((pp(${5 + k}).w - t0) / max(1.0 - t0, 1e-4));`).join('\n  ')}
  var paper_left = 1.0;
  ${covH}
  return vec4f(mix(P3.rgb, P2.rgb, 1.0 - paper_left), 1.0);
}`;
  const fsOutline = `${head}
@fragment fn fs(i: VOut) -> @location(0) vec4f { return vec4f(pp(2).rgb, 1.0); }`;
  const vsOutline = `@vertex fn vs(v: VIn) -> VOut {
  var o = mesh_vertex(v);
  let w = o.world + o.nrm * ${(+outline).toFixed(6)};
  o.clip = F.viewProj * vec4f(w, 1.0);
  o.world = w;
  return o;
}`;
  const pipe = litPipeline(engine, {
    label: `print-${style}`, ...litOpts, textures: { ...(litOpts.textures ?? {}), printParams: tex }, extra: `${litOpts.extra ?? ''}\n${PRINT_WGSL}`,
    fs: style === 'stipple' ? fsStipple : style === 'hatch' ? fsHatch : fsOutline,
    ...(style === 'outline' ? { vs: vsOutline, cull: 'front' } : {}),
  });
  pipe.printParams = tex;
  pipe.setPrint = (partial = {}) => { Object.assign(state, partial); upload(); return pipe; };
  pipe.describe = () => ({ kind: 'printLit', style, ...JSON.parse(JSON.stringify(state)), outline });
  const destroy = pipe.destroy?.bind(pipe);
  pipe.destroy = () => { destroy?.(); tex.destroy(); };
  return pipe;
}
