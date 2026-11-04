// Paper: ink on a sheet, then the sheet in a scanner. A finishing step, like post.*:
//
//   const ink = graph.texture('ink');                                  // strokes drawn white on black = ink coverage
//   lines.render(graph, { target: ink, load: 'clear', clear: [0, 0, 0, 1] });
//   const page = paper(graph, ink, { tone: '#efe6d2', ink: '#1b1712', bleed: 1.2, fibre: 0.5, skew: 0.4, vignette: 0.25 });
//   post.display(graph, page);
//   // in a document: "post": [["paper", { "tone": "#efe6d2", "ink": "#1b1712", "bleed": 1.2 }]]
//
// src is ink coverage: luma 0 = bare paper, 1 = a full layer of ink, above 1 where strokes pile up (additive
// strokes) — invert: true reads a dark drawing on a light ground instead. inks: ['#…', '#…', '#…'] reads three
// inks from src's red, green and blue (draw each pen in pure r, g or b).
//
// The process, in order:
//   run     wet dye drifts downstream before it soaks in and fades softly: run = px to fade to a third (or one per ink,
//           [r, g, b], up to 256), runDir = the flow ([0, 1] = down the sheet, gravity), carry = how much of the ink's
//           strength travels (above 1 concentrates it), front 0 a tail from the source … 1 a band that pools a run's
//           length away, spread = px sideways per px travelled (the run fans out). Inks that run different lengths
//           separate like chromatography.
//   wick    the wet ink spreads into the sheet (a blur, farther along the grain than across) and stains wherever its
//           concentration passes a level that follows the fibre, so the edge goes ragged along the grain; bleed = px,
//           or one per ink ([1, 12, 40]: the first ink stays put, the third blooms far), up to 64.
//   dry     a dry pen lays thin ink only on the tooth's peaks: faint lines and stroke edges break into speckle.
//   ink     a dye multiplies the paper (Beer–Lambert: paper × (ink / paper)^(coverage × density), density per ink), so crossings darken
//           like real ink; an opaque pigment (white ink on black paper) covers it instead. opaque: 'auto' picks the
//           pigment when the ink is lighter than the paper.
//   sheet   tone, large mottling, anisotropic fibre streaks and threads (fibreAngle, fibreScale), tooth, and with age
//           the sheet yellows from its edges and grows foxing spots.
//   scan    the sheet sits skewed by `skew` degrees (drawing and fibre rotate together; it is scaled to fill the frame,
//           or sits on the scanner bed with `edge` px around it), the lamp falls off toward the corners (vignette),
//           a photographed sheet's light falls off across it (light: { angle, amount }), and the sensor adds a
//           little still noise.
// Deterministic per seed (the piece seed plus `seed`) and still from frame to frame; boil: N reseeds the sheet N
// times a second (with strokes' tremor.boil, the hand-animated look). Film grain is post.silver's job, toner
// post.xerox's: paper models neither.

import { screenPass } from './post.js';

const srgbToLinear = (s) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));
// '#rgb' / '#rrggbb' (sRGB) or [r, g, b] (linear) → [r, g, b] linear
function linear(c, fallback) {
  if (c == null) return fallback;
  if (typeof c === 'number') return [c, c, c];
  if (typeof c === 'string') {
    let h = c.trim().replace(/^#/, '');
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`paper: bad colour "${c}" (use '#rrggbb' sRGB or [r, g, b] linear)`);
    return [0, 2, 4].map((k) => srgbToLinear(parseInt(h.slice(k, k + 2), 16) / 255));
  }
  if (Array.isArray(c) && c.length >= 3 && c.every((v) => Number.isFinite(+v))) return [+c[0], +c[1], +c[2]];
  throw new Error(`paper: bad colour ${JSON.stringify(c)}`);
}
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export const PAPER_DEFAULTS = {
  tone: '#efe6d2', ink: '#1b1712', inks: null, density: 1, opaque: 'auto', invert: false,
  bleed: 0, wick: 1.5, ragged: 0.6, level: 0.3, dry: 0, run: 0, runDir: [0, 1], spread: 0, front: 0, carry: 1,
  fibre: 0.5, fibreAngle: 0, fibreScale: 18, mottle: 1, tooth: 1, age: 0, foxing: 1,
  vignette: 0.15, light: null, skew: 0, edge: 0, bed: '#1d1d1f', noise: 0, seed: 0, boil: 0,
};

// one direction of the wicking blur, in sheet coordinates (= the drawing's pixels). The first pass also turns the
// source into per-ink coverage (luma for one ink, channels for three; inverted when asked).
// sigma is per ink (r, g, b): each ink wicks as far as its own bleed
const COVERAGE_WGSL = /* wgsl */ `fn coverage(uv: vec2f) -> vec3f {
  var c = textureSampleLevel(src, linear, uv, 0.0).rgb;
  if (U.convert > 0.5) {
    if (U.multi < 0.5) { c = vec3f(luma(c), 0.0, 0.0); }
    if (U.invert > 0.5) { c = select(vec3f(1.0 - c.x, 0.0, 0.0), vec3f(1.0) - c, U.multi > 0.5); }
  }
  return c;
}`;
// long reaches take every 2nd, 3rd … pixel so the cost stays at 2 × 96 taps (the wet ink is smooth by then)
const WICK_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let sigma = max(U.sigma, vec3f(0.25));
  let reach = 3.0 * max(sigma.x, max(sigma.y, sigma.z));
  let stride = max(1.0, ceil(reach / 96.0));
  let n = i32(clamp(ceil(reach / stride), 1.0, 96.0));
  var acc = vec3f(0.0);
  var wsum = vec3f(0.0);
  for (var k = -n; k <= n; k++) {
    let d = f32(k) * stride;
    let w = exp(-0.5 * d * d / (sigma * sigma));
    acc += coverage(i.uv + U.dir * (d * px)) * w;
    wsum += w;
  }
  return vec4f(acc / wsum, 1.0);
}`;
// the run: wet dye drifts downstream along dir (gravity by default), each ink as far as its own length; a one-sided
// exponential gathers what flowed down from above, and the ink's own place keeps its full strength. spread fans the run
// out as it travels (px sideways per px down, per ink): each step gathers from one spot across the fan, placed by an
// even golden-ratio sequence, so the fan fills in smoothly with a faint streak along the flow. front (per ink, 0..1)
// moves the dye from a tail that fades from its source (0) to a band that travels the run's length and pools there (1),
// the way each dye in chromatography stops at its own front.
const RUN_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let L = max(U.run, vec3f(0.01));
  let reach = 3.0 * max(L.x, max(L.y, L.z));
  let stride = max(1.0, ceil(reach / 192.0));
  let n = i32(clamp(ceil(reach / stride), 1.0, 192.0));
  let side = vec2f(-U.dir.y, U.dir.x);
  let fan = max(U.spread.x, max(U.spread.y, U.spread.z)) > 0.0;
  // each line along the flow starts the sequence elsewhere: the fan's sampling shows as streaks along the flow, not ghosts
  let lane = hash12(vec2f(floor(dot(i.pos.xy, side)), 17.0 + U.seed));
  var acc = vec3f(0.0);
  var wsum = vec3f(0.0);
  for (var k = 0; k <= n; k++) {
    let d = f32(k) * stride;
    let band = (vec3f(d) - L) / (0.25 * L);
    let w = mix(exp(-d / L), exp(-0.5 * band * band), U.front);
    let at = i.uv - U.dir * (d * px);
    if (fan) {
      let o = side * px * ((fract(f32(k) * 0.618034 + lane) * 2.0 - 1.0) * d);
      acc += vec3f(coverage(at + o * U.spread.x).x, coverage(at + o * U.spread.y).y, coverage(at + o * U.spread.z).z) * w;
    } else {
      acc += coverage(at) * w;
    }
    wsum += w;
  }
  return vec4f(max(coverage(i.uv), acc / wsum * U.carry), 1.0);
}`;

const PAPER_WGSL = /* wgsl */ `
// the fibre field: streaky noise along the grain, −1..1 (the stain's edge and the sheet's streaks follow it)
fn fibre_field(sp: vec2f, seed: f32) -> f32 {
  let g = rot2(sp, -U.fibreAngle);
  let fs = max(U.fibreScale, 1.0);
  return 0.65 * snoise2(g / vec2f(fs * 2.2, fs * 0.33) + vec2f(seed * 3.1, 7.0)) + 0.35 * snoise2(g / vec2f(fs * 0.9, fs * 0.12) + vec2f(11.0, seed * 1.9));
}
// the tooth: a fine bumpy height 0..1 (pixel-scale grain plus a slightly larger tooth)
fn tooth_height(sp: vec2f, seed: f32) -> f32 {
  return saturate(0.5 + 0.32 * snoise2(sp / 1.7 + vec2f(seed * 5.3, 3.0)) + 0.18 * (hash12(floor(sp) + vec2f(seed * 17.0, seed * 3.0)) - 0.5) * 2.0);
}
// the sheet's own texture as a relative change of its tone (0 = flat)
fn sheet_texture(sp: vec2f, seed: f32) -> f32 {
  if (U.fibre <= 0.0) { return 0.0; }
  let g = rot2(sp, -U.fibreAngle);
  let fs = max(U.fibreScale, 1.0);
  let mott = fbm2(sp / (fs * 14.0) + vec2f(seed * 1.7, seed * 0.3), 4);
  let streak = fbm2(g / vec2f(fs * 5.0, fs * 0.7) + vec2f(seed * 3.1, 11.0), 3);
  let thread = 1.0 - smoothstep(0.0, 0.045, abs(snoise2(g / vec2f(fs * 2.6, fs * 0.22) + vec2f(seed * 5.3, 2.0))));
  let tooth = tooth_height(sp, seed) - 0.5;
  // inclusions: the odd dark speck of bark or dust pressed into the pulp
  let speck = step(0.99935, hash12(floor(sp / 1.6) + vec2f(seed * 9.1, 4.0))) * (0.5 + 0.5 * hash12(floor(sp / 1.6) + 7.7));
  return U.fibre * (0.07 * U.mottle * mott + 0.03 * streak - 0.03 * thread + 0.05 * U.tooth * tooth - 0.35 * speck);
}
// foxing: rust spots where the sheet once got damp. They gather in patches (a slow noise), are mostly specks with
// the odd large one, ragged, darker at the rim, each its own strength. One chance per cell, a flat loop over 3×3.
fn foxing_at(sp: vec2f, seed: f32) -> f32 {
  let damp = smoothstep(0.05, 0.6, fbm2(sp / 380.0 + vec2f(seed * 0.7, 3.1), 3) * 0.5 + 0.5);
  if (damp <= 0.0) { return 0.0; }
  let cell = 34.0;
  let base = floor(sp / cell);
  var m = 0.0;
  for (var k = 0; k < 9; k++) {
    let id = base + vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0);
    let h = hash22(id + vec2f(seed * 7.7, seed * 2.9));
    if (h.x > 0.16) { continue; }
    let ctr = (id + 0.1 + 0.8 * hash22(id + 13.1 + seed)) * cell;
    let rad = 1.2 + 11.0 * h.y * h.y * h.y;
    let d = length(sp - ctr) / rad + 0.35 * snoise2(sp / 2.5 + id * 3.1);
    let spot = (1.0 - smoothstep(0.5, 1.0, d)) * (0.45 + 0.55 * smoothstep(0.2, 0.95, d));
    m = max(m, spot * (0.35 + 0.65 * hash12(id * 1.37 + seed)));
  }
  return m * damp;
}`;

const PAPER_FS = /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let res = vec2f(textureDimensions(src));
  let ctr = res * 0.5;
  let px = i.pos.xy;
  // the sheet point under this pixel (sheet coordinates = the drawing's pixels): the scan sees the sheet skewed
  let sp = rot2(px - ctr, -U.skew) / U.sheetScale + ctr;
  let uv = sp / res;
  let seed = U.seed + F.seed * 1.37 + select(0.0, floor(F.time * U.boil + 1e-4) * 7.13, U.boil > 0.0);
  // ink coverage per ink
  let raw = textureSampleLevel(src, linear, uv, 0.0).rgb;
  var c = select(vec3f(luma(raw), 0.0, 0.0), raw, U.multi > 0.5);
  if (U.invert > 0.5) { c = select(vec3f(1.0 - c.x, 0.0, 0.0), vec3f(1.0) - raw, U.multi > 0.5); }
  c = max(c, vec3f(0.0));
  // wick: an ink that bleeds (wetInk) stains where its spread passes a level that follows the fibre, so its edge is a
  // ragged tide line along the grain; run: an ink that runs (runInk) leaves its drift as a soft tail that fades away
  let wet = U.wetInk + U.runInk;
  if (max(wet.x, max(wet.y, wet.z)) > 0.5) {
    let w = max(textureSampleLevel(wick, linear, uv, 0.0).rgb, vec3f(0.0));
    let lvl = max(U.level * (1.0 + U.ragged * fibre_field(sp, seed)), 0.02);
    let stain = smoothstep(vec3f(lvl * 0.75), vec3f(lvl * 1.25), w * (1.0 + 0.5 * U.bleed));
    c = max(c, stain * mix(vec3f(0.72), vec3f(1.0), saturate(w * 2.0)) * U.wetInk);
    c = max(c, w * U.runInk);
  }
  // a dry pen: the thinner the ink, the higher up the tooth it stays (a full layer reaches every valley)
  if (U.dry > 0.0) {
    let th = tooth_height(sp, seed);
    let reach = U.dry * (1.0 - min(c, vec3f(1.0)));
    c = c * smoothstep(reach - 0.08, reach + 0.08, vec3f(th));
  }
  // the sheet
  let k = sheet_texture(sp, seed);
  var P = U.tone * (1.0 + k);
  let lo = vec2f(U.edge);
  let hi = res - vec2f(U.edge);
  if (U.age > 0.0) {
    let dEdge = min(min(sp.x - lo.x, hi.x - sp.x), min(sp.y - lo.y, hi.y - sp.y)) + 30.0 * fbm2(sp / 70.0 + vec2f(seed * 2.3, 1.0), 4);
    let oxid = U.age * (0.3 + 0.7 * (1.0 - smoothstep(0.0, 0.18 * min(res.x, res.y), dEdge)));
    P = mix(P, P * vec3f(0.86, 0.70, 0.46), oxid);
    P = mix(P, P * vec3f(0.62, 0.43, 0.27), saturate(U.age * U.foxing * foxing_at(sp, seed)));
  }
  // ink on it: a dye multiplies (crossings darken), a pigment covers
  let dn = U.density;
  let dye = P * pow(U.t0, vec3f(c.x * dn.x)) * pow(U.t1, vec3f(c.y * dn.y)) * pow(U.t2, vec3f(c.z * dn.z));
  let tex = 1.0 + 0.5 * k;
  let pig = mix(mix(mix(P, U.ink0 * tex, saturate(c.x * dn.x)), U.ink1 * tex, saturate(c.y * dn.y)), U.ink2 * tex, saturate(c.z * dn.z));
  var o = mix(dye, pig, U.opaque);
  // the scan: the bed round the sheet, the lamp's falloff, the sensor's noise
  let inside = saturate(min(min(sp.x - lo.x, hi.x - sp.x), min(sp.y - lo.y, hi.y - sp.y)) * U.sheetScale + 0.5);
  o = select(o, mix(U.bed, o, inside), U.edge > 0.0);
  let dv = (px / res - 0.5) * 2.0;
  o *= 1.0 - U.vignette * pow(saturate(0.55 * dv.x * dv.x + 0.45 * dv.y * dv.y), 1.25);
  // a photographed sheet: the light falls off linearly across it (0 on the lit side, amount on the far one)
  o *= 1.0 - U.lightAmount * saturate((dot(px, U.lightDir) - U.lightSpan.x) / max(U.lightSpan.y - U.lightSpan.x, 1.0));
  o += (hash12(px + vec2f(seed * 41.0, seed * 7.0)) - 0.5) * U.noise * (0.35 + 0.65 * sqrt(max(luma(o), 0.0)));
  return vec4f(max(o, vec3f(0.0)), 1.0);
}`;

// the frame scale that lets a sheet skewed by `deg` still fill a w × h frame
export function sheetFill(deg, w, h) {
  const a = Math.abs(deg) * Math.PI / 180;
  return Math.cos(a) + Math.max(w / h, h / w) * Math.sin(a);
}

// a number, or one per ink: [r, g, b] (bleed and run)
function perInk(v, name) {
  const a = Array.isArray(v) ? [0, 1, 2].map((k) => +(v[k] ?? v[v.length - 1])) : [+v, +v, +v];
  if (!a.every((x) => Number.isFinite(x) && x >= 0)) throw new Error(`paper: ${name} must be a number ≥ 0 or one per ink [r, g, b], got ${JSON.stringify(v)}`);
  return a;
}
export function paper(graph, src, params = {}) {
  const o = { ...PAPER_DEFAULTS, ...params };
  if (!src) throw new Error('paper: needs a source (ink coverage: strokes drawn white on black)');
  for (const k of ['wick', 'ragged', 'level', 'dry', 'carry', 'fibre', 'fibreAngle', 'fibreScale', 'mottle', 'tooth', 'age', 'foxing', 'vignette', 'skew', 'edge', 'noise', 'seed', 'boil']) {
    if (!Number.isFinite(+o[k])) throw new Error(`paper: ${k} must be a number, got ${JSON.stringify(o[k])}`);
  }
  const bleed = perInk(o.bleed, 'bleed'), run = perInk(o.run, 'run'), spread = perInk(o.spread, 'spread'), front = perInk(o.front, 'front').map((x) => Math.min(1, x)), density = perInk(o.density, 'density');
  const runDir = Array.isArray(o.runDir) && o.runDir.length === 2 ? o.runDir.map(Number) : [0, 1];
  // light: { angle (deg, the way it falls off: 0 darker to the right, 90 darker downward), amount 0..1 }
  const light = (() => {
    if (!o.light) return { amount: 0, dir: [1, 0], span: [0, 1] };
    const a = (+(o.light.angle ?? 90)) * Math.PI / 180, dir = [Math.cos(a), Math.sin(a)];
    const proj = [[0, 0], [src.width, 0], [0, src.height], [src.width, src.height]].map(([x, y]) => x * dir[0] + y * dir[1]);
    const amount = +(o.light.amount ?? 0.1);
    if (!Number.isFinite(amount) || !Number.isFinite(a)) throw new Error(`paper: light must be { angle, amount }, got ${JSON.stringify(o.light)}`);
    return { amount, dir, span: [Math.min(...proj), Math.max(...proj)] };
  })();
  const rl = Math.hypot(runDir[0], runDir[1]) || 1;
  const tone = linear(o.tone, [0.85, 0.79, 0.65]);
  const multi = Array.isArray(o.inks) && o.inks.length > 0;
  const inks = multi ? [0, 1, 2].map((k) => linear(o.inks[k], tone)) : [linear(o.ink, [0.01, 0.009, 0.007]), tone, tone];
  const trans = (ink) => ink.map((v, k) => Math.min(1, Math.max(1e-4, v / Math.max(tone[k], 1e-4))));
  const opaque = o.opaque === 'auto' || o.opaque == null ? (luma(inks[0]) > luma(tone) ? 1 : 0) : Math.min(1, Math.max(0, +o.opaque));
  const W = src.width, H = src.height;
  const fmt = src.format ?? src.desc?.format ?? 'rgba16float';
  // the wet ink: first the run (downstream drift), then the wick (a blur farther along the grain than across); the first
  // pass that runs turns the source into per-ink coverage
  let wick = src, converted = false;
  const conv = () => { const c = converted ? 0 : 1; converted = true; return c; };
  if (Math.max(...run) > 0) {
    const r = graph.texture('paper-run', { format: fmt, width: W, height: H });
    screenPass(graph, { name: 'paper-run', out: r, inputs: { src: wick }, extra: COVERAGE_WGSL, params: { dir: [runDir[0] / rl, runDir[1] / rl], run: run.map((x) => Math.min(x, 256)), spread, front, seed: +o.seed, carry: +o.carry, convert: conv(), multi: multi ? 1 : 0, invert: o.invert ? 1 : 0 }, fs: RUN_FS });
    wick = r;
  }
  if (Math.max(...bleed) > 0) {
    const g = o.fibreAngle * Math.PI / 180, along = [Math.cos(g), Math.sin(g)], across = [-Math.sin(g), Math.cos(g)];
    const a = graph.texture('paper-wick-along', { format: fmt, width: W, height: H }), b = graph.texture('paper-wick-across', { format: fmt, width: W, height: H });
    screenPass(graph, { name: 'paper-wick-along', out: a, inputs: { src: wick }, extra: COVERAGE_WGSL, params: { dir: along, sigma: bleed.map((x) => Math.min(96, x * Math.max(1, o.wick))), convert: conv(), multi: multi ? 1 : 0, invert: o.invert ? 1 : 0 }, fs: WICK_FS });
    screenPass(graph, { name: 'paper-wick-across', out: b, inputs: { src: a }, extra: COVERAGE_WGSL, params: { dir: across, sigma: bleed.map((x) => Math.min(64, x)), convert: 0, multi: multi ? 1 : 0, invert: 0 }, fs: WICK_FS });
    wick = b;
  }
  const out = graph.texture('paper', { format: fmt, width: W, height: H });
  screenPass(graph, { name: 'paper', out, inputs: { src, wick }, extra: PAPER_WGSL, fs: PAPER_FS,
    params: {
      tone, ink0: inks[0], ink1: inks[1], ink2: inks[2], t0: trans(inks[0]), t1: trans(inks[1]), t2: trans(inks[2]),
      density, opaque, multi: multi ? 1 : 0, invert: o.invert ? 1 : 0,
      bleed, wetInk: bleed.map((x) => (x > 0 ? 1 : 0)), runInk: run.map((x) => (x > 0 ? 1 : 0)), level: +o.level, ragged: +o.ragged, dry: +o.dry,
      fibre: +o.fibre, fibreAngle: o.fibreAngle * Math.PI / 180, fibreScale: +o.fibreScale, mottle: +o.mottle, tooth: +o.tooth, age: +o.age, foxing: +o.foxing,
      vignette: +o.vignette, skew: o.skew * Math.PI / 180, sheetScale: o.edge > 0 ? 1 : sheetFill(o.skew, W, H), edge: +o.edge, bed: linear(o.bed, [0.012, 0.012, 0.013]),
      noise: +o.noise, seed: +o.seed, boil: +o.boil,
      lightAmount: light.amount, lightDir: light.dir, lightSpan: light.span,
    } });
  return out;
}
