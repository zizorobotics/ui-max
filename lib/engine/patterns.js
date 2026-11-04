// Bitmap fills: the 1-bit pattern sheets of a paint program (MacPaint, Deluxe Paint), the screen-tone sheets of a
// paste-up (Zipatone, Letraset) and the fills of demo-scene logos, as one WGSL function with a JS twin.
//
//   #include <pattern>          registered on WGSL when this module is imported (print.js and index.js import it)
//   fn pattern(id: u32, cell: vec2f, tone: f32, uv: vec2f) -> f32
//     id    a pattern number: PATTERNS[name] in JS, or the WGSL constants PAT_CHECKER, PAT_BAYER, …
//     cell  the integer bit coordinate: floor(position / bit size), plus any offset a shape wants
//     tone  darkness 0..1: the share of ink bits for the tone patterns (bayer, rules, dots, grain, cloud …)
//     uv    0..1 across the shape (the gradient runs along uv.x)
//   → 1 for an ink bit, 0 for a paper bit ('flat' returns the tone itself: a flat tint, no bits)
//   bayer2 / bayer4 / bayer8(cell) → the ordered-dither threshold of that bit, 0..1 (each value once per tile)
//
// Every pattern is loop-free (no fbm loops inside), so it can sit inside a sample or shape loop without nesting
// loops (this machine's D3D12 driver fails pipelines with nested loops). Ink share per pattern (patternShare) is
// what a flat field of that pattern prints; tests check the GPU against the JS twin bit for bit.

import { WGSL } from './wgsl/lib.js';

// name → id. The order is the WGSL switch's; never renumber (recipes and shaders store numbers).
export const PATTERNS = {
  flat: 0,          // the tone as a flat tint (no bits)
  checker: 1,       // 1-bit checkerboard, 50 %
  diamonds: 2,      // a harlequin: a checker turned 45°, diamonds 7 bits wide and 8 tall on an 8-bit tile, 50 %
  bayer: 3,         // 8 × 8 ordered screen of the tone (64 levels)
  bayer4: 4,        // 4 × 4 ordered screen (16 levels)
  bayer2: 5,        // 2 × 2 ordered screen (4 levels)
  rules0: 6,        // horizontal rules 1 bit thick, spaced so the ink share is the tone (paper rules on ink past 50 %)
  rules90: 7,       // vertical rules
  rules45: 8,       // diagonal rules rising to the right, like /
  'rules-45': 9,    // diagonal rules falling to the right, like \
  crosshatch: 10,   // rules45 and rules-45 together
  bricks: 11,       // a brick wall: 8 × 4-bit bricks in 1-bit mortar, 34 %
  dots: 12,         // a grid of 1-bit dots spaced by the tone (paper dots on ink past 50 %)
  crosses: 13,      // plus signs on a 4-bit grid, 31 %
  grain: 14,        // white noise at the tone
  gradient: 15,     // an 8 × 8 ordered ramp across the shape, dark at uv.x = 1 (tone shifts it)
  cloud: 16,        // an ordered-dithered cloud: simplex noise about 11 bits across (tone shifts it)
};
export const PATTERN_NAMES = Object.keys(PATTERNS);

// a name (or a number) → its id, with a message that lists the names
export function patternId(p) {
  if (typeof p === 'number' && Number.isInteger(p) && p >= 0 && p < PATTERN_NAMES.length) return p;
  const id = PATTERNS[p];
  if (id === undefined) throw new Error(`pattern: unknown pattern ${JSON.stringify(p)} (known: ${PATTERN_NAMES.join(', ')})`);
  return id;
}

export const PATTERN_WGSL = /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
const PAT_FLAT: u32 = 0u;
const PAT_CHECKER: u32 = 1u;
const PAT_DIAMONDS: u32 = 2u;
const PAT_BAYER: u32 = 3u;
const PAT_BAYER4: u32 = 4u;
const PAT_BAYER2: u32 = 5u;
const PAT_RULES0: u32 = 6u;
const PAT_RULES90: u32 = 7u;
const PAT_RULES45: u32 = 8u;
const PAT_RULES_45: u32 = 9u;
const PAT_CROSSHATCH: u32 = 10u;
const PAT_BRICKS: u32 = 11u;
const PAT_DOTS: u32 = 12u;
const PAT_CROSSES: u32 = 13u;
const PAT_GRAIN: u32 = 14u;
const PAT_GRADIENT: u32 = 15u;
const PAT_CLOUD: u32 = 16u;
// a mod m, always 0..m (negative bit coordinates tile like positive ones)
fn pmod(a: f32, m: f32) -> f32 { return a - m * floor(a / m); }
// ordered-dither thresholds: the bit's rank in a 2 × 2, 4 × 4 or 8 × 8 Bayer tile, 0..1 (reduced mod 2 first, so
// any bit coordinate is exact in f32)
fn bayer2(a_in: vec2f) -> f32 { let a = floor(a_in); let m = a - 2.0 * floor(a * 0.5); return fract(m.x * 0.5 + m.y * 0.75); }
fn bayer4(a: vec2f) -> f32 { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
fn bayer8(a: vec2f) -> f32 { return bayer2(0.25 * a) * 0.0625 + bayer2(0.5 * a) * 0.25 + bayer2(a); }
// 1-bit marks every p bits along one coordinate, p chosen so the ink share is t: ink marks up to 50 %, paper marks on
// ink past it
fn pat_rules(x: f32, t: f32) -> f32 {
  if (t <= 0.0) { return 0.0; }
  if (t >= 1.0) { return 1.0; }
  let light = t <= 0.5;
  let p = clamp(floor(1.0 / select(1.0 - t, t, light) + 0.5), 2.0, 16.0);
  let mark = 1.0 - step(0.5, pmod(x, p));
  return select(1.0 - mark, mark, light);
}
fn pat_dots(q: vec2f, t: f32) -> f32 {
  if (t <= 0.0) { return 0.0; }
  if (t >= 1.0) { return 1.0; }
  let light = t <= 0.5;
  let p = clamp(floor(1.0 / sqrt(select(1.0 - t, t, light)) + 0.5), 2.0, 16.0);
  let mark = (1.0 - step(0.5, pmod(q.x, p))) * (1.0 - step(0.5, pmod(q.y, p)));
  return select(1.0 - mark, mark, light);
}
fn pat_screen(th: f32, t: f32) -> f32 { return step(th, t); }
fn pattern(id: u32, cell: vec2f, tone: f32, uv: vec2f) -> f32 {
  let q = floor(cell);
  let t = saturate(tone);
  switch (id) {
    case 0u: { return t; }
    case 1u: { return pmod(q.x + q.y, 2.0); }
    case 2u: { return select(0.0, 1.0, abs(pmod(q.x, 8.0) - 3.0) + abs(pmod(q.y, 8.0) - 3.5) <= 3.5); }
    case 3u: { return pat_screen(bayer8(q) + 0.5 / 64.0, t); }
    case 4u: { return pat_screen(bayer4(q) + 0.5 / 16.0, t); }
    case 5u: { return pat_screen(bayer2(q) + 0.5 / 4.0, t); }
    case 6u: { return pat_rules(q.y, t); }
    case 7u: { return pat_rules(q.x, t); }
    case 8u: { return pat_rules(q.x + q.y, t); }
    case 9u: { return pat_rules(q.x - q.y, t); }
    case 10u: { return max(pat_rules(q.x + q.y, t * 0.5), pat_rules(q.x - q.y, t * 0.5)); }
    case 11u: {
      let mortarY = 1.0 - step(0.5, pmod(q.y, 4.0));
      let mortarX = 1.0 - step(0.5, pmod(q.x + pmod(floor(q.y / 4.0), 2.0) * 4.0, 8.0));
      return max(mortarY, mortarX);
    }
    case 12u: { return pat_dots(q, t); }
    case 13u: {
      let a = pmod(q.x, 4.0);
      let b = pmod(q.y, 4.0);
      return max((1.0 - step(0.5, abs(a - 1.0))) * (1.0 - step(2.5, b)), (1.0 - step(0.5, abs(b - 1.0))) * (1.0 - step(2.5, a)));
    }
    case 14u: { return pat_screen(hash12(q + vec2f(0.5, 0.5)), t); }
    case 15u: { return pat_screen(bayer8(q) + 0.5 / 64.0, saturate(uv.x + t - 0.5)); }
    case 16u: {
      let n = (snoise2(q * 0.09) * 0.5 + snoise2(q * 0.18 + vec2f(17.1, 3.7)) * 0.25 + snoise2(q * 0.36 + vec2f(34.2, 9.1)) * 0.125) / 0.875;
      return pat_screen(bayer8(q) + 0.5 / 64.0, saturate(t + 0.9 * n));
    }
    default: { return t; }
  }
}
`;
WGSL.pattern = PATTERN_WGSL;

// ---- the JS twin (every pattern but grain and cloud, whose hashes are the GPU's float arithmetic) -------------
const pmod = (a, m) => a - m * Math.floor(a / m);
const fract = (x) => x - Math.floor(x);
export function bayer2(x, y) { const ax = Math.floor(x), ay = Math.floor(y); const mx = ax - 2 * Math.floor(ax * 0.5), my = ay - 2 * Math.floor(ay * 0.5); return fract(mx * 0.5 + my * 0.75); }
export function bayer4(x, y) { return bayer2(0.5 * x, 0.5 * y) * 0.25 + bayer2(x, y); }
export function bayer8(x, y) { return bayer2(0.25 * x, 0.25 * y) * 0.0625 + bayer2(0.5 * x, 0.5 * y) * 0.25 + bayer2(x, y); }
const sat = (v) => Math.min(1, Math.max(0, v));
// periods are rounded as the GPU rounds them (floor(x + 0.5), in f32); tones within an ULP of a half-step can differ
const f32 = Math.fround;
function rules(x, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const light = t <= 0.5, p = Math.min(16, Math.max(2, Math.floor(f32(f32(1 / f32(light ? t : 1 - t)) + 0.5))));
  const mark = pmod(x, p) < 0.5 ? 1 : 0;
  return light ? mark : 1 - mark;
}
function dots(x, y, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const light = t <= 0.5, p = Math.min(16, Math.max(2, Math.floor(f32(f32(1 / f32(Math.sqrt(f32(light ? t : 1 - t)))) + 0.5))));
  const mark = pmod(x, p) < 0.5 && pmod(y, p) < 0.5 ? 1 : 0;
  return light ? mark : 1 - mark;
}
// patternBit(name | id, cx, cy, tone, u = 0.5) → 1 ink, 0 paper (flat: the tone). The WGSL pattern(), bit for bit.
export function patternBit(p, cx, cy, tone = 0.5, u = 0.5) {
  const id = patternId(p), x = Math.floor(cx), y = Math.floor(cy), t = sat(tone);
  switch (id) {
    case 0: return t;
    case 1: return pmod(x + y, 2);
    case 2: return Math.abs(pmod(x, 8) - 3) + Math.abs(pmod(y, 8) - 3.5) <= 3.5 ? 1 : 0;
    case 3: return bayer8(x, y) + 0.5 / 64 <= t ? 1 : 0;
    case 4: return bayer4(x, y) + 0.5 / 16 <= t ? 1 : 0;
    case 5: return bayer2(x, y) + 0.5 / 4 <= t ? 1 : 0;
    case 6: return rules(y, t);
    case 7: return rules(x, t);
    case 8: return rules(x + y, t);
    case 9: return rules(x - y, t);
    case 10: return Math.max(rules(x + y, t * 0.5), rules(x - y, t * 0.5));
    case 11: { const my = pmod(y, 4) < 0.5 ? 1 : 0, mx = pmod(x + pmod(Math.floor(y / 4), 2) * 4, 8) < 0.5 ? 1 : 0; return Math.max(my, mx); }
    case 12: return dots(x, y, t);
    case 13: { const a = pmod(x, 4), b = pmod(y, 4); return Math.max(Math.abs(a - 1) < 0.5 && b < 2.5 ? 1 : 0, Math.abs(b - 1) < 0.5 && a < 2.5 ? 1 : 0); }
    case 15: return bayer8(x, y) + 0.5 / 64 <= sat(u + t - 0.5) ? 1 : 0;
    default: throw new Error(`patternBit: "${PATTERN_NAMES[id]}" has no exact JS twin (its noise is the GPU's float arithmetic)`);
  }
}
// the ink share a flat field of the pattern prints at a tone (measured on a 64 × 64-bit tile; grain and cloud: the
// tone itself, their expectation)
export function patternShare(p, tone = 0.5) {
  const id = patternId(p);
  if (id === PATTERNS.grain || id === PATTERNS.cloud || id === PATTERNS.flat) return sat(tone);
  let s = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) s += patternBit(id, x, y, tone, (x + 0.5) / 64);
  return s / 4096;
}
