// Drivers: any number in a piece can move. A driver is data, evaluated on the CPU once per frame into the
// value a rule, an emitter, an effect, the camera, a drawable or a piece parameter reads. Nothing recompiles:
// rule and emitter numbers live in a uniform array (ps.rule), effects take their params per frame, drawables
// take set(). Pure functions of (spec, seed, frame clock, params): seeking to a frame gives the same value as
// playing up to it, so captures stay reproducible.
//
// In a document any number (or vector) may be written as a driver:
//   "strength": { "driver": "lfo", "wave": "sine", "base": 1, "amp": 0.5, "cycles": 2 }
//   "exposure": { "driver": "keys", "keys": [[0, 0.2], [0.5, 1.4, "outCubic"], [1, 0.2]] }
//   "radius":   { "driver": "noise", "base": 3, "amp": 0.4, "cycles": 3, "octaves": 2 }
//   "rate":     { "driver": "envelope", "attack": 0.05, "decay": 0.2, "sustain": 0.3, "release": 0.3, "gate": [0.1, 0.4], "amp": 20000 }
//   "glow":     { "driver": "follow", "source": "$level", "attack": 0.02, "release": 0.4 }
//   "angle":    { "driver": "expr", "expr": "TAU * phase + 0.2 * sin(TAU * phase * 3)" }
// or as a stack on a base value, applied in order, each with an op (add | mul | replace) and an amount:
//   "strength": { "value": "$spin", "drivers": [{ "driver": "lfo", "amp": 0.3 }, { "driver": "keys", "keys": [[0, 0], [0.1, 1]], "op": "mul" }] }
// Piece parameters take stacks too, and every "$name" then reads the driven value:
//   "params": { "spin": { "value": 1, "min": 0, "max": 4, "drivers": [{ "driver": "lfo", "amp": 0.5 }] } }
//
// Time: a driver runs `over` the loop phase (0..1, the default), "time" (seconds), "frame", or any parameter
// "$name" (a slider, a scroll position). LFOs and noise take `cycles` per loop (seamless) or `rate` in Hz.
// Outputs: `base` + `amp` × signal, or `range: [lo, hi]`; `clamp: [lo, hi]` limits any driver. Vectors work
// wherever numbers do (keys between colours, an LFO on a position); '#hex' colours become linear RGB.
//
// Code pieces: `ctx.drive(spec)` → (t) => value (seeded by the piece); or `drive(spec)` from here; easing
// functions as `ease.outBack(x)`, `easeFn('power2.out')`, `bezier(0.4, 0, 0.2, 1)`.

import { makeNoise } from './random.js';
import { easeCurve, graphCurve, CURVE_MODES } from './curves.js';

// ---- values: numbers and vectors, a number broadcasting over a vector ------------------------------------
const isNum = (v) => typeof v === 'number';
const fract = (x) => x - Math.floor(x);
function zip(a, b, f) {
  if (isNum(a) && isNum(b)) return f(a, b);
  const la = Array.isArray(a) ? a.length : 1, lb = Array.isArray(b) ? b.length : 1, n = Math.max(la, lb), out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = f(Array.isArray(a) ? a[Math.min(i, la - 1)] : a, Array.isArray(b) ? b[Math.min(i, lb - 1)] : b);
  return out;
}
const vadd = (a, b) => zip(a, b, (x, y) => x + y);
const vmul = (a, b) => zip(a, b, (x, y) => x * y);
const vlerp = (a, b, t) => zip(a, b, (x, y) => x + (y - x) * t);
const vaffine = (base, amp, w) => zip(base, amp, (b, a) => b + a * w);
const vclamp = (v, lo, hi) => zip(v, 0, (x) => Math.min(hi, Math.max(lo, x)));

// '#rgb' / '#rrggbb' (sRGB) → [r, g, b] linear, the convention of shading.js color()
export function hexToLinear(s) {
  const h = s.replace('#', ''), n = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
  return n.map((x) => { const c = parseInt(x, 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
}
const toValue = (v) => (typeof v === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v) ? hexToLinear(v) : v);
function checkValue(v, where) {
  const ok = isNum(v) ? Number.isFinite(v) : Array.isArray(v) && v.length > 0 && v.every((x) => isNum(x) && Number.isFinite(x));
  if (!ok) throw new Error(`${where}: expected a number, a vector or a '#hex' colour, got ${JSON.stringify(v)}`);
  return v;
}

// ---- easing ------------------------------------------------------------------------------------------------
const PI = Math.PI, C1 = 1.70158, C2 = C1 * 1.525, C3 = C1 + 1, C4 = (2 * PI) / 3, C5 = (2 * PI) / 4.5;
function bounceOut(x) {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) { x -= 1.5 / d; return n * x * x + 0.75; }
  if (x < 2.5 / d) { x -= 2.25 / d; return n * x * x + 0.9375; }
  x -= 2.625 / d; return n * x * x + 0.984375;
}
// x in 0..1 → 0..1 (back and elastic overshoot on purpose). Names follow CSS/Penner; quad has no suffix.
export const ease = {
  linear: (x) => x,
  smooth: (x) => x * x * (3 - 2 * x),
  smoother: (x) => x * x * x * (x * (x * 6 - 15) + 10),
  in: (x) => x * x, out: (x) => 1 - (1 - x) * (1 - x), inOut: (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  inCubic: (x) => x * x * x, outCubic: (x) => 1 - Math.pow(1 - x, 3), inOutCubic: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  inQuart: (x) => x ** 4, outQuart: (x) => 1 - Math.pow(1 - x, 4), inOutQuart: (x) => (x < 0.5 ? 8 * x ** 4 : 1 - Math.pow(-2 * x + 2, 4) / 2),
  inQuint: (x) => x ** 5, outQuint: (x) => 1 - Math.pow(1 - x, 5), inOutQuint: (x) => (x < 0.5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2),
  inSine: (x) => 1 - Math.cos((x * PI) / 2), outSine: (x) => Math.sin((x * PI) / 2), inOutSine: (x) => -(Math.cos(PI * x) - 1) / 2,
  inExpo: (x) => (x <= 0 ? 0 : Math.pow(2, 10 * x - 10)), outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  inOutExpo: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2),
  inCirc: (x) => 1 - Math.sqrt(1 - x * x), outCirc: (x) => Math.sqrt(1 - (x - 1) * (x - 1)),
  inOutCirc: (x) => (x < 0.5 ? (1 - Math.sqrt(1 - 4 * x * x)) / 2 : (Math.sqrt(1 - Math.pow(-2 * x + 2, 2)) + 1) / 2),
  inBack: (x) => C3 * x * x * x - C1 * x * x, outBack: (x) => 1 + C3 * Math.pow(x - 1, 3) + C1 * Math.pow(x - 1, 2),
  inOutBack: (x) => (x < 0.5 ? (Math.pow(2 * x, 2) * ((C2 + 1) * 2 * x - C2)) / 2 : (Math.pow(2 * x - 2, 2) * ((C2 + 1) * (x * 2 - 2) + C2) + 2) / 2),
  inElastic: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : -Math.pow(2, 10 * x - 10) * Math.sin((x * 10 - 10.75) * C4)),
  outElastic: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * C4) + 1),
  inOutElastic: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? -(Math.pow(2, 20 * x - 10) * Math.sin((20 * x - 11.125) * C5)) / 2 : (Math.pow(2, -20 * x + 10) * Math.sin((20 * x - 11.125) * C5)) / 2 + 1),
  inBounce: (x) => 1 - bounceOut(1 - x), outBounce: bounceOut,
  inOutBounce: (x) => (x < 0.5 ? (1 - bounceOut(1 - 2 * x)) / 2 : (1 + bounceOut(2 * x - 1)) / 2),
  step: (x) => (x < 1 ? 0 : 1),
};
ease.inQuad = ease.in; ease.outQuad = ease.out; ease.inOutQuad = ease.inOut;
const EASE_ALIASES = {
  ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1],
  hold: 'step', none: 'linear', smoothstep: 'smooth', smootherstep: 'smoother', 'in-out': 'inOut',
};
const GSAP_FAMILY = { quad: 'Quad', cubic: 'Cubic', quart: 'Quart', quint: 'Quint', strong: 'Quint', sine: 'Sine', expo: 'Expo', circ: 'Circ', back: 'Back', elastic: 'Elastic', bounce: 'Bounce' };
function gsapName(s) {
  const m = /^(power([0-4])|[a-z]+)\.(in|out|inout)$/i.exec(s);
  if (!m) return null;
  const fam = m[2] != null ? [null, 'Quad', 'Cubic', 'Quart', 'Quint'][+m[2]] : GSAP_FAMILY[m[1].toLowerCase()];
  if (m[2] === '0') return 'linear';
  if (!fam) return null;
  return { in: 'in', out: 'out', inout: 'inOut' }[m[3].toLowerCase()] + fam;
}

// CSS cubic-bezier(x1, y1, x2, y2): solve x(t) = x by Newton, falling back to bisection (WebKit's UnitBezier)
export function bezier(x1, y1, x2, y2) {
  if (![x1, y1, x2, y2].every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) throw new Error(`cubic-bezier(${x1}, ${y1}, ${x2}, ${y2}): x1 and x2 must lie in 0..1`);
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dsx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  const solve = (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-7) return t; const d = dsx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1; t = x;
    for (let i = 0; i < 64 && hi - lo > 1e-9; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-7) return t; if (x > v) lo = t; else hi = t; t = (lo + hi) / 2; }
    return t;
  };
  return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : sy(solve(x)));
}

// an easing by name, as [x1, y1, x2, y2] (cubic-bezier), 'cubic-bezier(…)', 'steps(n)', CSS names
// (ease, ease-in, …), GSAP names (power2.out, sine.inOut, back.out …), or a drawn shape
// { curve: [[x, y], …], mode, tension, bias } (curves.js: as many points as the shape needs, each bend as tight
// as asked); a function passes through
export function easeFn(e) {
  if (e == null) return ease.linear;
  if (typeof e === 'function') return e;
  if (Array.isArray(e)) { if (e.length !== 4) throw new Error(`ease: a cubic-bezier needs 4 numbers, got ${JSON.stringify(e)}`); return bezier(...e.map(Number)); }
  if (typeof e === 'object') {
    if (Array.isArray(e.curve)) return easeCurve(e);
    if (Array.isArray(e.bezier)) return easeFn(e.bezier);
    throw new Error(`ease: an object ease needs "curve": [[x, y], …] (or "bezier": [x1, y1, x2, y2]), got ${JSON.stringify(e)}`);
  }
  const s = String(e).trim();
  if (ease[s]) return ease[s];
  let m = /^cubic-bezier\(([^,]+),([^,]+),([^,]+),([^)]+)\)$/i.exec(s.replace(/\s+/g, ''));
  if (m) return bezier(+m[1], +m[2], +m[3], +m[4]);
  m = /^steps\((\d+)(?:,(start|end|jump-start|jump-end))?\)$/i.exec(s.replace(/\s+/g, ''));
  if (m) { const n = Math.max(1, +m[1]), start = /start/i.test(m[2] ?? '') ? 1 : 0; return (x) => (x >= 1 ? 1 : Math.min(1, (Math.floor(x * n) + start) / n)); }
  const alias = EASE_ALIASES[s] ?? EASE_ALIASES[s.toLowerCase()] ?? gsapName(s);
  if (alias) return easeFn(alias);
  throw new Error(`ease: unknown "${e}". Known: ${Object.keys(ease).join(', ')}; [x1, y1, x2, y2]; 'cubic-bezier(…)'; 'steps(n)'; ease, ease-in, ease-out, ease-in-out; GSAP names such as power2.out`);
}

// ---- time --------------------------------------------------------------------------------------------------
// what a driver runs over: 'phase' | 'time' | 'frame' | '$param' | 'input.name' (the inputs module)
function overOf(over, clock, params) {
  if (over === 'phase') return clock.phase ?? 0;
  if (over === 'time') return clock.time ?? 0;
  if (over === 'frame') return clock.frame ?? 0;
  if (typeof over === 'string' && over[0] === '$') return num(params?.[over.slice(1)], over);
  if (typeof over === 'string' && over.startsWith('input.')) return num(lookupInput(clock, over.slice(6)), over);
  throw new Error(`driver: "over" must be phase, time, frame, "$param" or "input.name", got ${JSON.stringify(over)}`);
}
const paramValue = (p) => (p && typeof p === 'object' && !Array.isArray(p) && 'value' in p ? p.value : p);
function num(v, name) { const x = paramValue(v); if (typeof x === 'number') return x; if (x == null) throw new Error(`driver: "${name}" has no value`); const n = +x; if (!Number.isFinite(n)) throw new Error(`driver: "${name}" is not a number (${JSON.stringify(x)})`); return n; }
function lookupInput(clock, path) { let cur = clock.inputs; for (const k of path.split('.')) { if (cur == null) return undefined; cur = cur[k]; } return cur; }

// a clock for another frame of the same run (followers integrate over frames)
function clockAt(clock, frame) {
  const fps = clock.fps || (clock.dt ? 1 / clock.dt : 30), loop = clock.loop || 0;
  return { frame, time: frame / fps, dt: 1 / fps, phase: loop ? (((frame % loop) + loop) % loop) / loop : 0, seed: clock.seed, fps, loop,
    inputs: clock.inputsAt ? clock.inputsAt(frame) : clock.inputs, inputsAt: clock.inputsAt };
}

// ---- the driver kinds ----------------------------------------------------------------------------------
const WAVES = {
  sine: (x) => Math.sin(2 * PI * x),
  cosine: (x) => Math.cos(2 * PI * x),
  triangle: (x) => 1 - 4 * Math.abs(fract(x + 0.25) - 0.5),     // in phase with sine: 0 → 1 → 0 → −1
  saw: (x) => 2 * fract(x) - 1,                                    // −1 rising to 1 each cycle
  sawDown: (x) => 1 - 2 * fract(x),
  square: null, pulse: null,                                       // shaped below (duty, soft)
};
WAVES.ramp = WAVES.saw; WAVES.rampDown = WAVES.sawDown; WAVES.sin = WAVES.sine; WAVES.cos = WAVES.cosine; WAVES.tri = WAVES.triangle;
function squareWave(duty, soft) {
  const d = Math.min(0.999, Math.max(0.001, duty)), s = Math.min(Math.max(0, soft), d, 1 - d);
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return s <= 0 ? (x) => (fract(x) < d ? 1 : -1) : (x) => { const f = fract(x); return 2 * (sm(0, s, f) - sm(d, d + s, f)) - 1; };
}

// base + amp × w, or range [lo, hi] mapped from w in −1..1 (or 0..1 when unipolar)
function outputMap(spec, where, { bipolar = true } = {}) {
  if (spec.range != null) {
    if (!Array.isArray(spec.range) || spec.range.length !== 2) throw new Error(`${where}: range must be [lo, hi]`);
    const lo = checkValue(toValue(spec.range[0]), where), hi = checkValue(toValue(spec.range[1]), where);
    return bipolar ? (w) => vlerp(lo, hi, (w + 1) / 2) : (w) => vlerp(lo, hi, w);
  }
  const base = checkValue(toValue(spec.base ?? 0), where), amp = checkValue(toValue(spec.amp ?? 1), where);
  const uni = !!spec.unipolar && bipolar;
  return uni ? (w) => vaffine(base, amp, (w + 1) / 2) : (w) => vaffine(base, amp, w);
}
// x for oscillators: cycles per loop over the phase (seamless when whole), or rate in Hz over time
function oscPosition(spec, where) {
  if (spec.cycles != null && spec.rate != null) throw new Error(`${where}: give cycles (per loop) or rate (Hz), not both`);
  const offset = +(spec.offset ?? 0);
  if (spec.rate != null) { const r = +spec.rate; return { over: spec.over ?? 'time', at: (u) => u * r + offset }; }
  const c = +(spec.cycles ?? 1);
  return { over: spec.over ?? 'phase', at: (u) => u * c + offset };
}

function compileLfo(spec, where) {
  const wave = spec.wave ?? 'sine';
  const w = wave === 'square' ? squareWave(spec.duty ?? 0.5, spec.soft ?? 0) : wave === 'pulse' ? squareWave(spec.duty ?? 0.1, spec.soft ?? 0) : WAVES[wave];
  if (!w) throw new Error(`${where}: unknown wave "${wave}" (sine, triangle, square, saw, sawDown, pulse, cosine)`);
  const pos = oscPosition(spec, where), out = outputMap(spec, where);
  return { over: pos.over, defaultOp: 'add', at: (u) => out(w(pos.at(u))) };
}

function compileNoise(spec, where, seed) {
  const N = makeNoise(((spec.seed ?? seed) >>> 0) || 1);
  const octaves = Math.max(1, Math.min(8, Math.floor(spec.octaves ?? 1))), lac = spec.lacunarity ?? 2, gain = spec.gain ?? 0.5;
  const out = outputMap(spec, where);
  const offset = +(spec.offset ?? 0);
  let over, sample;
  if (spec.rate != null) {
    if (spec.cycles != null) throw new Error(`${where}: give cycles (per loop) or rate (Hz), not both`);
    over = spec.over ?? 'time';
    const r = +spec.rate;
    sample = (u, f, o) => N.noise2((u * r + offset) * f, 7.31 + o * 17.13);
  } else {
    // a circle through 2D noise: the value at phase 1 is the value at phase 0 (a seamless loop); ~`cycles` wiggles
    over = spec.over ?? 'phase';
    const c = +(spec.cycles ?? 1);
    sample = (u, f, o) => { const a = 2 * PI * (u + offset), R = (c * f) / PI; return N.noise2(Math.cos(a) * R + o * 31.7, Math.sin(a) * R + o * 17.1); };
  }
  return { over, defaultOp: 'add', at: (u) => { let s = 0, amp = 1, norm = 0, f = 1; for (let o = 0; o < octaves; o++) { s += amp * sample(u, f, o); norm += amp; amp *= gain; f *= lac; } return out(s / norm); } };
}

// Keys: [t, value, ease?] or { t, v, ease | tension, bias, continuity, slope, weight, in, out }.
// interp "smooth" (the default): one curve through every key, velocity continuous across keys, no overshoot
// between keys unless a key asks for it (curves.js: tension, bias, continuity, slope, weight, Bézier handles);
// "natural", "monotone", "corners" (keys are where the motion turns), "fit" (many measured keys), "linear", "step";
// "ease" (the default when any key names an ease): each segment shaped by its starting key's ease (CSS/GSAP style).
function compileKeys(spec, where) {
  if (!Array.isArray(spec.keys) || !spec.keys.length) throw new Error(`${where}: "keys" must be a non-empty list of [t, value, ease?] or { t, v, … }`);
  const keys = spec.keys.map((k, i) => {
    let t, v, e, o = null;
    if (Array.isArray(k)) [t, v, e] = k;
    else if (k && typeof k === 'object') { t = k.t; v = k.v ?? k.value; e = k.ease; o = k; }
    else throw new Error(`${where}: key ${i} must be [t, value, ease?] or { t, v, … }, got ${JSON.stringify(k)}`);
    if (!Number.isFinite(+t)) throw new Error(`${where}: key ${i} has no time (got ${JSON.stringify(k)})`);
    return { t: +t, v: checkValue(toValue(v), `${where} key ${i}`), e, o };
  }).sort((a, b) => a.t - b.t);
  const len = (v) => (Array.isArray(v) ? v.length : 1);
  if (keys.some((k) => len(k.v) !== len(keys[0].v))) throw new Error(`${where}: every key needs a value of the same size`);
  const over = spec.over ?? 'phase', n = keys.length;
  const wrap = !!spec.wrap, period = +(spec.period ?? (over === 'phase' ? 1 : keys[n - 1].t));
  if (wrap && !(period > 0)) throw new Error(`${where}: wrap needs a period > 0`);
  const anyEase = keys.some((k) => k.e != null);
  const interp = spec.interp ?? (anyEase || spec.ease != null ? 'ease' : 'smooth');
  if (interp !== 'ease') {
    if (!CURVE_MODES.includes(interp)) throw new Error(`${where}: interp must be ease or one of ${CURVE_MODES.join(', ')}, got "${interp}"`);
    if (anyEase) throw new Error(`${where}: a key's ease only applies with interp "ease"; interp "${interp}" shapes the whole curve (give keys tension, bias, continuity, slope, weight or in/out handles instead)`);
    const opts = { mode: interp, tension: spec.tension, bias: spec.bias, continuity: spec.continuity, weight: spec.weight, wrap, period, tolerance: spec.tolerance, where };
    const curve = (c) => graphCurve(keys.map((k) => ({ ...(k.o ?? {}), x: k.t, y: c < 0 ? k.v : k.v[c] })), opts);
    if (!Array.isArray(keys[0].v)) { const g = curve(-1); return { over, defaultOp: 'replace', at: g.at }; }
    const gs = keys[0].v.map((_, c) => curve(c));
    return { over, defaultOp: 'replace', at: (u) => gs.map((g) => g.at(u)) };
  }
  for (const k of keys) k.ease = easeFn(k.e ?? spec.ease);
  const at = (u) => {
    if (n === 1) return keys[0].v;
    if (wrap) {
      u = ((((u - keys[0].t) % period) + period) % period) + keys[0].t;
      if (u >= keys[n - 1].t) { const a = keys[n - 1], b = keys[0], span = b.t + period - a.t; return vlerp(a.v, b.v, a.ease(span > 0 ? (u - a.t) / span : 1)); }
    }
    if (u <= keys[0].t) return keys[0].v;
    if (u >= keys[n - 1].t) return keys[n - 1].v;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (keys[m].t <= u) lo = m; else hi = m; }
    const a = keys[lo], b = keys[hi];
    return vlerp(a.v, b.v, a.ease(b.t > a.t ? (u - a.t) / (b.t - a.t) : 1));
  };
  return { over, defaultOp: 'replace', at };
}

// ADSR over one or more gates (in the units of `over`: phase by default). gate: [on, off]; gates: [[on, off], …];
// or every: period with hold: gate length (and start). Overlapping gates take the larger value.
function compileEnvelope(spec, where) {
  const A = Math.max(0, +(spec.attack ?? 0)), D = Math.max(0, +(spec.decay ?? 0)), S = +(spec.sustain ?? 1), R = Math.max(0, +(spec.release ?? 0));
  const shape = spec.curve === 'exp' ? (x) => 1 - Math.pow(1 - x, 3) : (x) => x;
  const held = (x) => (x < A ? shape(x / A) : x < A + D ? 1 - (1 - S) * shape((x - A) / D) : S);   // level while the gate is open
  const one = (u, on, off) => {
    if (u < on) return 0;
    if (u < off) return held(u - on);
    const L = held(off - on), x = u - off;
    return x >= R ? 0 : L * (1 - shape(R > 0 ? x / R : 1));
  };
  const out = outputMap(spec, where, { bipolar: false });
  let gates = null, every = null;
  if (spec.every != null) { every = { period: +spec.every, hold: +(spec.hold ?? spec.every / 2), start: +(spec.start ?? 0) }; if (!(every.period > 0)) throw new Error(`${where}: every must be > 0`); }
  else gates = spec.gates ?? (spec.gate ? [spec.gate] : [[0, Infinity]]);
  if (gates && !gates.every((g) => Array.isArray(g) && g.length === 2 && +g[1] >= +g[0])) throw new Error(`${where}: gate(s) must be [on, off] with off ≥ on`);
  const at = (u) => {
    let v = 0;
    if (every) {
      const k = Math.floor((u - every.start) / every.period);
      for (let j = k - Math.ceil((every.hold + R) / every.period); j <= k; j++) { if (j < 0) continue; const on = every.start + j * every.period; v = Math.max(v, one(u, on, on + every.hold)); }
    } else for (const [on, off] of gates) v = Math.max(v, one(u, +on, +off));
    return out(v);
  };
  return { over: spec.over ?? 'phase', defaultOp: 'mul', at };
}

// ---- expressions: a small safe language (no eval) --------------------------------------------------------
// numbers, names (phase, time/t, frame, dt, fps, loop, seed, value, PI, TAU, E, any parameter, input.a.b),
// + - * / % ^ (power), comparisons, && || !, cond ? a : b, and the functions below.
const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil,
  round: Math.round, trunc: Math.trunc, fract, mod: (a, b) => a - b * Math.floor(a / b), min: Math.min, max: Math.max,
  clamp: (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix: (a, b, t) => a + (b - a) * t, lerp: (a, b, t) => a + (b - a) * t,
  step: (e, x) => (x < e ? 0 : 1), smoothstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); },
  remap: (x, a, b, c, d) => c + ((d - c) * (x - a)) / (b - a), pow: Math.pow, sqrt: Math.sqrt, exp: Math.exp, log: Math.log,
  log2: Math.log2, log10: Math.log10, hypot: Math.hypot, deg: (r) => (r * 180) / PI, rad: (d) => (d * PI) / 180,
  tri: (x) => WAVES.triangle(x), saw: (x) => WAVES.saw(x), square: (x, duty = 0.5) => (fract(x) < duty ? 1 : -1), pulse: (x, duty = 0.1) => (fract(x) < duty ? 1 : 0),
};
const CONSTS = { PI, TAU: 2 * PI, E: Math.E };
function tokenize(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const rest = src.slice(i);
    let m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(rest);
    if (m) { out.push({ k: 'num', v: +m[0], at: i }); i += m[0].length; continue; }
    m = /^\$?[A-Za-z_][\w]*(\.[A-Za-z_][\w]*)*/.exec(rest);
    if (m) { out.push({ k: 'name', v: m[0], at: i }); i += m[0].length; continue; }
    m = /^("([^"]*)"|'([^']*)')/.exec(rest);
    if (m) { out.push({ k: 'str', v: m[2] ?? m[3], at: i }); i += m[0].length; continue; }
    m = /^(<=|>=|==|!=|&&|\|\||[-+*/%^()<>!?:,])/.exec(rest);
    if (m) { out.push({ k: 'op', v: m[0], at: i }); i += m[0].length; continue; }
    throw new Error(`expr: unexpected "${c}" at ${i} in "${src}"`);
  }
  out.push({ k: 'end', at: src.length });
  return out;
}
// → a closure (env) => number, where env.get(name) resolves names
export function compileExpr(src, { seed = 0 } = {}) {
  if (typeof src !== 'string' || !src.trim()) throw new Error('expr: needs an expression string');
  const toks = tokenize(src); let p = 0;
  const N = makeNoise((seed >>> 0) || 1);
  const peek = () => toks[p], next = () => toks[p++];
  const fail = (t, msg) => { throw new Error(`expr: ${msg} at ${t.at} in "${src}"`); };
  const expect = (v) => { const t = next(); if (t.k !== 'op' || t.v !== v) fail(t, `expected "${v}"`); };
  const isOp = (...vs) => peek().k === 'op' && vs.includes(peek().v);
  const bin = (sub, ops, f) => () => { let l = sub(); while (isOp(...ops)) { const o = next().v, r = sub(), a = l; l = (env) => f(o, a(env), r(env)); } return l; };
  const ternary = () => {
    const c = or();
    if (!isOp('?')) return c;
    next(); const a = ternary(); expect(':'); const b = ternary();
    return (env) => (c(env) ? a(env) : b(env));
  };
  const unary = () => {
    if (isOp('-')) { next(); const a = unary(); return (env) => -a(env); }
    if (isOp('+')) { next(); return unary(); }
    if (isOp('!')) { next(); const a = unary(); return (env) => (a(env) ? 0 : 1); }
    return power();
  };
  const power = () => { const b = primary(); if (isOp('^')) { next(); const e = unary(); return (env) => Math.pow(b(env), e(env)); } return b; };
  const primary = () => {
    const t = next();
    if (t.k === 'num') return () => t.v;
    if (t.k === 'op' && t.v === '(') { const e = ternary(); expect(')'); return e; }
    if (t.k === 'name') {
      if (isOp('(')) {
        next();
        const args = []; const strs = [];
        if (!isOp(')')) for (;;) { if (peek().k === 'str') { strs[args.length] = next().v; args.push(null); } else args.push(ternary()); if (isOp(',')) { next(); continue; } break; }
        expect(')');
        const name = t.v;
        if (name === 'ease') {
          if (args.length !== 2 || strs[0] == null) fail(t, 'ease() takes ("name", x)');
          const f = easeFn(strs[0]), x = args[1];
          return (env) => f(Math.min(1, Math.max(0, x(env))));
        }
        if (name === 'noise') {
          if (args.length < 1 || args.length > 3) fail(t, 'noise() takes 1 to 3 numbers');
          const [a, b, c] = args;
          return args.length === 1 ? (env) => N.noise2(a(env), 0.5) : args.length === 2 ? (env) => N.noise2(a(env), b(env)) : (env) => N.noise3(a(env), b(env), c(env));
        }
        if (name === 'rand') {
          if (args.length !== 1) fail(t, 'rand() takes one number');
          const a = args[0];
          return (env) => hash01(a(env), seed);
        }
        const f = FUNCS[name];
        if (!f) fail(t, `unknown function "${name}" (${['ease', 'noise', 'rand', ...Object.keys(FUNCS)].join(', ')})`);
        if (strs.some((s) => s != null)) fail(t, `${name}() takes numbers`);
        return (env) => f(...args.map((a) => a(env)));
      }
      const name = t.v;
      if (name in CONSTS) { const v = CONSTS[name]; return () => v; }
      return (env) => env.get(name);
    }
    fail(t, t.k === 'end' ? 'unexpected end' : `unexpected "${t.v}"`);
  };
  const mul = bin(unary, ['*', '/', '%'], (o, a, b) => (o === '*' ? a * b : o === '/' ? a / b : a - b * Math.floor(a / b)));
  const add = bin(mul, ['+', '-'], (o, a, b) => (o === '+' ? a + b : a - b));
  const rel = bin(add, ['<', '>', '<=', '>='], (o, a, b) => +(o === '<' ? a < b : o === '>' ? a > b : o === '<=' ? a <= b : a >= b));
  const eq = bin(rel, ['==', '!='], (o, a, b) => +(o === '==' ? a === b : a !== b));
  const and = bin(eq, ['&&'], (o, a, b) => +(a && b));
  const or = bin(and, ['||'], (o, a, b) => +(a || b));
  const root = ternary();
  if (peek().k !== 'end') fail(peek(), `unexpected "${peek().v}"`);
  return root;
}
function hash01(x, seed) {
  let h = (Math.floor(x * 1000003) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function compileExprDriver(spec, where, seed) {
  const f = compileExpr(spec.expr, { seed: spec.seed ?? seed });
  return { over: null, defaultOp: 'replace', expr: f };
}
function exprEnv(clock, params, below) {
  return { get(name) {
    switch (name) {
      case 'phase': return clock.phase ?? 0;
      case 'time': case 't': return clock.time ?? 0;
      case 'frame': return clock.frame ?? 0;
      case 'dt': return clock.dt ?? 0;
      case 'fps': return clock.fps ?? (clock.dt ? 1 / clock.dt : 0);
      case 'loop': return clock.loop ?? 0;
      case 'seed': return clock.seed ?? 0;
      case 'value': if (below == null) throw new Error('expr: "value" is the value under a driver in a stack; this driver has none'); return isNum(below) ? below : below[0];
    }
    if (name.startsWith('input.')) { const v = lookupInput(clock, name.slice(6)); if (v == null) throw new Error(`expr: no input "${name}"`); return +v; }
    const key = name[0] === '$' ? name.slice(1) : name;
    if (params && key in params) return num(params[key], name);
    // inside a system that repeats an element (a strokes path, an instance), i and n are its index and the count;
    // evaluated once for the whole system they are 0 and 1
    if (name === 'i') return 0;
    if (name === 'n') return 1;
    throw new Error(`expr: unknown name "${name}" (phase, time, frame, dt, fps, loop, seed, value, i, n, PI, TAU, E${params ? ', ' + Object.keys(params).join(', ') : ''})`);
  } };
}

// follower: a one-pole smoother on a source (another driver, a "$param", a number), separate attack and
// release times in seconds. Integrated frame by frame from frame 0, so a seek lands where playback would.
function compileFollow(spec, where, seed, set) {
  if (spec.source == null) throw new Error(`${where}: "source" is required (a driver, "$param" or "input.name")`);
  const atk = Math.max(0, +(spec.attack ?? 0.01)), rel = Math.max(0, +(spec.release ?? 0.2));
  const src = spec.source;
  const read = (clock, params) => {
    if (typeof src === 'string' && src.startsWith('input.')) return num(lookupInput(clock, src.slice(6)), src);
    const v = set.value(src, clock, params);
    return isNum(v) ? v : Math.hypot(...v);
  };
  const out = spec.range != null || spec.base != null || spec.amp != null ? outputMap(spec, where, { bipolar: false }) : (v) => v;
  let lastFrame = -1, y = 0;
  const stepTo = (clock, params) => {
    const f = clock.frame ?? 0;
    if (f === lastFrame) return y;
    if (f < lastFrame || lastFrame < 0) { lastFrame = -1; y = 0; }
    for (let k = lastFrame + 1; k <= f; k++) {
      const c = k === f ? clock : clockAt(clock, k), x = read(c, params);
      if (k === 0) { y = x; continue; }
      const dt = c.dt ?? 1 / 30, tau = x > y ? atk : rel;
      y += (x - y) * (tau > 0 ? 1 - Math.exp(-dt / tau) : 1);
    }
    lastFrame = f;
    return y;
  };
  return { over: null, defaultOp: 'replace', stateful: true, follow: (clock, params) => out(stepTo(clock, params)), reset() { lastFrame = -1; y = 0; } };
}

const KINDS = { lfo: compileLfo, noise: compileNoise, keys: compileKeys, keyframes: compileKeys, envelope: compileEnvelope, adsr: compileEnvelope, expr: compileExprDriver, expression: compileExprDriver, follow: compileFollow, follower: compileFollow };
export const DRIVER_KINDS = ['keys', 'lfo', 'noise', 'envelope', 'follow', 'expr'];
const OPS = ['add', 'mul', 'replace'];

// ---- detection ---------------------------------------------------------------------------------------------
export const isDriver = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.driver === 'string';
export const isStack = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.drivers);
// does this value change from frame to frame (a "$param", a driver, a stack, or a container holding one)?
export function isLive(v) {
  if (typeof v === 'string') return v[0] === '$';
  if (Array.isArray(v)) return v.some(isLive);
  if (v && typeof v === 'object') return isDriver(v) || isStack(v) || Object.values(v).some(isLive);
  return false;
}

// ---- compiled drivers ----------------------------------------------------------------------------------
// compileDriver(spec, { seed, set }) → { evaluate(clock, params, below), stateful, reset() }
export function compileDriver(spec, { seed = 0, set = null, where = `driver "${spec?.driver}"` } = {}) {
  if (!isDriver(spec)) throw new Error(`not a driver: ${JSON.stringify(spec)}`);
  const make = KINDS[spec.driver];
  if (!make) throw new Error(`${where}: unknown driver "${spec.driver}" (${DRIVER_KINDS.join(', ')})`);
  const d = make(spec, where, seed, set ?? new DriverSet({ seed }));
  const op = spec.op ?? d.defaultOp;
  if (!OPS.includes(op)) throw new Error(`${where}: op must be add, mul or replace, got "${op}"`);
  const amount = +(spec.amount ?? 1);
  const clampTo = spec.clamp;
  if (clampTo != null && !(Array.isArray(clampTo) && clampTo.length === 2)) throw new Error(`${where}: clamp must be [lo, hi]`);
  const over = spec.over ?? d.over;
  const raw = d.follow ? d.follow : d.expr ? (clock, params, below) => d.expr(exprEnv(clock, params, below)) : (clock, params) => d.at(overOf(over, clock, params));
  const evaluate = (clock, params, below) => {
    let v = raw(clock, params, below);
    if (clampTo) v = vclamp(v, +clampTo[0], +clampTo[1]);
    return v;
  };
  return { kind: spec.driver, op, amount, stateful: !!d.stateful, evaluate, reset: d.reset ?? (() => {}) };
}
// combine a driver's output with the value under it
export function applyOp(op, below, out, amount = 1) {
  if (below == null || op === 'replace') return below == null || amount === 1 ? out : vlerp(below, out, amount);
  if (op === 'add') return vadd(below, amount === 1 ? out : vmul(out, amount));
  return vmul(below, amount === 1 ? out : vlerp(1, out, amount));   // mul
}

// One per running piece: compiles each driver once (keyed by its spec object), seeds it from the piece seed
// and its path in the document, keeps follower state, resolves whole subtrees per frame.
export class DriverSet {
  constructor({ seed = 0 } = {}) { this.seed = seed >>> 0; this.cache = new WeakMap(); this.stateful = new Set(); }
  // compile every driver in a document up front so each gets a seed from its path (stable across edits elsewhere)
  prepare(doc) { const walk = (v, path) => { if (isDriver(v)) this.get(v, path); if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k); }; walk(doc, ''); return this; }
  get(spec, path = null) {
    let d = this.cache.get(spec);
    if (!d) {
      const seed = (hashString(path ?? JSON.stringify(spec)) ^ Math.imul(this.seed + 1, 0x9e3779b1)) >>> 0;
      d = compileDriver(spec, { seed, set: this, where: `driver "${spec.driver}"${path ? ` at ${path}` : ''}` });
      this.cache.set(spec, d);
      if (d.stateful) this.stateful.add(d);
    }
    return d;
  }
  // the value of anything that may be live: numbers pass, "$param" reads, drivers and stacks evaluate
  value(v, clock, params = clock.params) {
    // strings pass through ('#hex' included: a drawable or effect converts its own colours; drivers convert theirs)
    if (typeof v === 'string') return v[0] === '$' ? paramValue(params?.[v.slice(1)]) : v;
    if (isDriver(v)) return this.get(v).evaluate(clock, params, undefined);
    if (isStack(v)) {
      let cur = v.value === undefined ? undefined : this.value(v.value, clock, params);
      if (typeof cur === 'string') cur = toValue(cur);
      for (const s of v.drivers) {
        if (!isDriver(s)) throw new Error(`a stack's drivers must be drivers, got ${JSON.stringify(s)}`);
        const d = this.get(s);
        cur = applyOp(d.op, cur, d.evaluate(clock, params, cur), d.amount);
      }
      if (v.clamp) cur = vclamp(cur, +v.clamp[0], +v.clamp[1]);
      return cur;
    }
    if (Array.isArray(v)) return v.some(isLive) ? v.map((x) => this.value(x, clock, params)) : v;
    return v;
  }
  // a copy of obj with every live value resolved for this frame (the document runner calls this per frame)
  resolve(obj, clock, params = clock.params) {
    if (isDriver(obj) || isStack(obj) || typeof obj === 'string') return this.value(obj, clock, params);
    if (Array.isArray(obj)) return obj.map((x) => this.resolve(x, clock, params));
    if (obj && typeof obj === 'object') { const out = {}; for (const [k, x] of Object.entries(obj)) out[k] = this.resolve(x, clock, params); return out; }
    return obj;
  }
  // only the live fields of a rule / emitter / drawable spec, resolved (null when nothing moves)
  live(spec, clock, params = clock.params) {
    let out = null;
    for (const [k, v] of Object.entries(spec)) if (k !== 'rule' && k !== 'id' && k !== 'type' && isLive(v)) (out ??= {})[k] = this.resolve(v, clock, params);
    return out;
  }
  // piece parameters this frame: base values (sliders, URL) with each definition's driver stack applied
  params(defs, base, clock) {
    let out = null;
    for (const [k, def] of Object.entries(defs ?? {})) {
      if (!def || typeof def !== 'object' || Array.isArray(def) || !Array.isArray(def.drivers)) continue;
      out ??= { ...base };
      out[k] = this.value({ value: base[k] ?? def.value, drivers: def.drivers, clamp: def.clamp }, clock, base);
    }
    return out ?? base;
  }
  reset() { for (const d of this.stateful) d.reset(); }
}

function hashString(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }

// for code pieces: a driver as a function of the frame clock t (frame, time, phase, params …)
//   const wobble = drive({ driver: 'lfo', amp: 0.3, cycles: 2 }); … wobble(t)
export function drive(spec, { seed = 0, set = null } = {}) {
  const s = set ?? new DriverSet({ seed });
  return (clock, params = clock?.params) => s.value(spec, clock, params);
}
