// See a driver or an easing as a picture: the value over the loop, its keys and Bézier handles, and its velocity
// underneath (smooth motion = a velocity line without jumps). No GPU.
//   node tools/curve.mjs '{"driver":"keys","keys":[[0,0],{"t":0.3,"v":1,"tension":0.6},[1,0]]}' --out renders/curve.png
//   node tools/curve.mjs '{"curve":[[0.08,0.9]],"tension":0.8}'                   an easing drawn as a shape
//   node tools/curve.mjs outBack                                                    any ease name, [x1,y1,x2,y2], cubic-bezier(…)
//   node tools/curve.mjs curves.json                                                { "curves": { "label": spec, … } } compared in one image
// Options: --out file.png (default renders/curve.png) · --loop 60 --fps 30 (the clock a driver sees; phase 0..1 spans
// the loop) · --params '{"spin":1}' · --width 960 --height 640. Prints a value table too.
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { DriverSet, easeFn, isDriver, isStack } from '../lib/engine/drivers.js';
import { graphCurve } from '../lib/engine/curves.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const input = args.find((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
if (!input) { console.error('usage: node tools/curve.mjs <driver | ease | file.json> [--out file.png] [--loop 60] [--fps 30] [--params json]'); process.exit(1); }
const loop = +opt('loop', 60), fps = +opt('fps', 30), W = +opt('width', 960), H = +opt('height', 640);
const params = JSON.parse(opt('params', '{}'));
const out = resolve(opt('out', 'renders/curve.png'));

// ---- what to plot: { label: spec } ----------------------------------------------------------------------
let specs;
const raw = existsSync(input) ? readFileSync(input, 'utf8') : input;
let parsed; try { parsed = JSON.parse(raw); } catch { parsed = raw; }
if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.curves) specs = parsed.curves;
else specs = { [typeof parsed === 'string' ? parsed : 'curve']: parsed };

const set = new DriverSet({ seed: 1 });
const clock = (u) => ({ phase: u, time: (u * loop) / fps, frame: u * loop, dt: 1 / fps, fps, loop, seed: 1, params });
function evaluator(spec) {
  if (isDriver(spec) || isStack(spec)) {
    set.prepare({ spec });
    return (u) => { const v = set.value(spec, clock(u), params); return Array.isArray(v) ? v[0] : v; };
  }
  const f = easeFn(spec);   // a name, [x1, y1, x2, y2], 'cubic-bezier(…)', { curve: […] }
  return f;
}
// the control polygon of a smooth keys driver or a drawn ease: key points and handle tips, for the picture
function controls(spec) {
  try {
    if (isDriver(spec) && spec.driver === 'keys' && (spec.over ?? 'phase') === 'phase') {
      const anyEase = spec.keys.some((k) => (Array.isArray(k) ? k[2] != null : k.ease != null));
      const interp = spec.interp ?? (anyEase || spec.ease != null ? 'ease' : 'smooth');
      const pts = spec.keys.map((k) => (Array.isArray(k) ? { x: k[0], y: Array.isArray(k[1]) ? k[1][0] : k[1] } : { ...k, x: k.t, y: Array.isArray(k.v ?? k.value) ? (k.v ?? k.value)[0] : k.v ?? k.value }));
      if (interp === 'ease') return { keys: pts.map((p) => [p.x, p.y]), pieces: [] };
      const g = graphCurve(pts, { mode: interp, tension: spec.tension, bias: spec.bias, continuity: spec.continuity, weight: spec.weight, wrap: spec.wrap, period: spec.period ?? 1 });
      return { keys: pts.map((p) => [p.x, p.y]), pieces: g.pieces };
    }
    if (spec && typeof spec === 'object' && Array.isArray(spec.curve)) {
      const pts = spec.curve.map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]));
      if (pts[0][0] > 0) pts.unshift([0, 0]); if (pts[pts.length - 1][0] < 1) pts.push([1, 1]);
      return { keys: pts, pieces: [], polygon: (spec.mode ?? 'corners') === 'corners' };
    }
  } catch { /* the plot still shows the values */ }
  return null;
}

// ---- sample ---------------------------------------------------------------------------------------------
const N = 600;
const series = Object.entries(specs).map(([label, spec]) => {
  const f = evaluator(spec);
  const xs = Array.from({ length: N + 1 }, (_, i) => i / N), ys = xs.map(f);
  const vel = xs.map((x, i) => { const a = Math.max(0, x - 1 / N), b = Math.min(1, x + 1 / N); return (f(b) - f(a)) / (b - a); });
  return { label, spec, xs, ys, vel, ctl: controls(spec) };
});
let lo = Math.min(...series.flatMap((s) => s.ys), ...series.flatMap((s) => s.ctl?.keys.map((k) => k[1]) ?? [])), hi = Math.max(...series.flatMap((s) => s.ys), ...series.flatMap((s) => s.ctl?.keys.map((k) => k[1]) ?? []));
if (hi - lo < 1e-9) { lo -= 0.5; hi += 0.5; }
const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
const vmax = Math.max(1e-9, ...series.flatMap((s) => s.vel.map(Math.abs).filter(Number.isFinite))) * 1.1;

// ---- raster: RGB, antialiased lines and dots, a 5×7 font --------------------------------------------------
const img = new Float32Array(W * H * 3);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const BG = hex('#0b0b0b'); for (let i = 0; i < W * H; i++) img.set(BG, i * 3);
function blend(x, y, c, a) { if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return; const i = (y * W + x) * 3; for (let k = 0; k < 3; k++) img[i + k] += (c[k] - img[i + k]) * Math.min(1, a); }
function line(x0, y0, x1, y1, c, w = 1.5, alpha = 1) {
  const minX = Math.floor(Math.min(x0, x1) - w - 1), maxX = Math.ceil(Math.max(x0, x1) + w + 1), minY = Math.floor(Math.min(y0, y1) - w - 1), maxY = Math.ceil(Math.max(y0, y1) + w + 1);
  const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const px = x + 0.5, py = y + 0.5, t = L > 0 ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L)) : 0;
    const d = Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
    blend(x, y, c, Math.max(0, Math.min(1, w / 2 + 0.5 - d)) * alpha);
  }
}
function dot(cx, cy, r, c, hollow = false) {
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    blend(x, y, c, hollow ? Math.max(0, 1 - Math.abs(d - r) * 1.2) : Math.max(0, Math.min(1, r + 0.5 - d)));
  }
}
const FONT = {
  '0': '01110100011001110101110011000101110', '1': '00100011000010000100001000010001110', '2': '01110100010000100010001000100011111',
  '3': '11111000100010000010000011000101110', '4': '00010001100101010010111110001000010', '5': '11111100001111000001000011000101110',
  '6': '00110010001000011110100011000101110', '7': '11111000010001000100010000100001000', '8': '01110100011000101110100011000101110',
  '9': '01110100011000101111000010001001100', A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110',
  C: '01110100011000010000100001000101110', D: '11100100101000110001100011001011100', E: '11111100001000011110100001000011111',
  F: '11111100001000011110100001000010000', G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '01110001000010000100001000010001110', J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001',
  L: '10000100001000010000100001000011111', M: '10001110111010110101100011000110001', N: '10001100011100110101100111000110001',
  O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101',
  R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010',
  X: '10001100010101000100010101000110001', Y: '10001100011000101010001000010000100', Z: '11111000010001000100010001000011111',
  '.': '00000000000000000000000000110001100', ',': '00000000000000000000011000010001000', '-': '00000000000000011111000000000000000',
  '+': '00000001000010011111001000010000000', ':': '00000011000110000000011000110000000', '(': '00010001000100001000010000010000010',
  ')': '01000001000001000010000100010001000', '/': '00000000010001000100010001000000000', '=': '00000000001111100000111110000000000',
  '%': '11000110010001000100010001001100011', '_': '00000000000000000000000000000011111', '[': '01110010000100001000010000100001110',
  ']': '01110000100001000010000100001001110', "'": '00100001000100000000000000000000000', '"': '01010010100101000000000000000000000',
  ' ': '00000000000000000000000000000000000', '<': '00010001000100010000010000010000010', '>': '01000001000001000001000100010001000',
  '#': '01010010101111101010111110101001010', '?': '01110100010000100010001000000000100', '!': '00100001000010000100001000000000100',
  '*': '00000001001010101110101010010000000', '{': '00110010000100011000010000100000110', '}': '01100000100001000011000100001001100',
};
function text(x, y, s, c, scale = 2) {
  for (const ch of String(s).toUpperCase()) {
    const g = FONT[ch] ?? FONT['?'];
    for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r * 5 + q] === '1') for (let a = 0; a < scale; a++) for (let b = 0; b < scale; b++) blend(x + q * scale + b, y + r * scale + a, c, 1);
    x += 6 * scale;
  }
}

// ---- layout ---------------------------------------------------------------------------------------------
const L = 90, R = W - 30, top = 56, mid = Math.round(H * 0.66), vTop = mid + 40, bottom = H - 34;
const X = (u) => L + u * (R - L), Y = (v) => mid - ((v - lo) / (hi - lo)) * (mid - top), VY = (v) => (vTop + bottom) / 2 - (v / vmax) * ((bottom - vTop) / 2);
const GRID = hex('#1e1e1e'), AXIS = hex('#3a3a3a'), INK = hex('#9a9a9a'), COLORS = ['#7dff8a', '#ffb35c', '#6cc7ff', '#ff6b9a', '#d9d9d9', '#c39bff'].map(hex);
for (let k = 0; k <= 8; k++) { line(X(k / 8), top, X(k / 8), mid, GRID, 1); line(X(k / 8), vTop, X(k / 8), bottom, GRID, 1); }
for (let k = 0; k <= 4; k++) line(L, top + ((mid - top) * k) / 4, R, top + ((mid - top) * k) / 4, GRID, 1);
line(L, top, L, mid, AXIS, 1); line(L, mid, R, mid, AXIS, 1); line(L, vTop, L, bottom, AXIS, 1); line(L, VY(0), R, VY(0), AXIS, 1);
const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
text(8, top - 4, fmt(hi), INK); text(8, mid - 14, fmt(lo), INK); text(L - 4, mid + 6, '0', INK); text(R - 12, mid + 6, '1', INK);
text(8, vTop - 4, '+' + fmt(vmax), INK); text(8, bottom - 14, '-' + fmt(vmax), INK);
text(L + 120, mid + 6, 'VELOCITY BELOW (SMOOTH = NO JUMPS)', INK);
text(L, 14, `VALUE OVER THE LOOP (PHASE 0..1)${series.length > 1 ? '' : '   ' + series[0].label.slice(0, 48)}`, INK);

series.forEach((s, si) => {
  const c = COLORS[si % COLORS.length];
  if (s.ctl) {
    const dim = c.map((v) => v * 0.45);
    if (s.ctl.polygon) for (let i = 1; i < s.ctl.keys.length; i++) line(X(s.ctl.keys[i - 1][0]), Y(s.ctl.keys[i - 1][1]), X(s.ctl.keys[i][0]), Y(s.ctl.keys[i][1]), dim, 1);
    for (const pc of s.ctl.pieces) if (pc.kind === 'cubic') {
      const [p0, p1, p2, p3] = pc.p;
      line(X(p0[0]), Y(p0[1]), X(p1[0]), Y(p1[1]), dim, 1); line(X(p3[0]), Y(p3[1]), X(p2[0]), Y(p2[1]), dim, 1);
      dot(X(p1[0]), Y(p1[1]), 3, dim, true); dot(X(p2[0]), Y(p2[1]), 3, dim, true);
    }
  }
  for (let i = 1; i <= N; i++) {
    if (Number.isFinite(s.ys[i - 1]) && Number.isFinite(s.ys[i])) line(X(s.xs[i - 1]), Y(s.ys[i - 1]), X(s.xs[i]), Y(s.ys[i]), c, 2.2);
    if (Number.isFinite(s.vel[i - 1]) && Number.isFinite(s.vel[i])) line(X(s.xs[i - 1]), VY(s.vel[i - 1]), X(s.xs[i]), VY(s.vel[i]), c, 1.6, 0.9);
  }
  if (s.ctl) for (const k of s.ctl.keys) dot(X(k[0]), Y(k[1]), 4.5, c);
});
// the legend last, on its own dark plate, so curves never hide it
if (series.length > 1) {
  const lx = R - 300, ly = mid - 14 - series.length * 18;
  for (let y = ly - 6; y < ly + series.length * 18 + 2; y++) for (let x = lx - 8; x < R; x++) blend(x, y, BG, 0.85);
  series.forEach((s, si) => { const c = COLORS[si % COLORS.length]; line(lx, ly + si * 18 + 7, lx + 24, ly + si * 18 + 7, c, 3); text(lx + 32, ly + si * 18, s.label.slice(0, 22), c); });
}

// ---- PNG --------------------------------------------------------------------------------------------------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const rows = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) { rows[y * (W * 3 + 1)] = 0; for (let x = 0; x < W * 3; x++) rows[y * (W * 3 + 1) + 1 + x] = Math.round(Math.min(1, Math.max(0, img[y * W * 3 + x])) * 255); }
const chunk = (type, body) => { const b = Buffer.alloc(12 + body.length); b.writeUInt32BE(body.length, 0); b.write(type, 4, 'ascii'); body.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + body.length)), 8 + body.length); return b; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));

// ---- the numbers ----------------------------------------------------------------------------------------
for (const s of series) {
  const at = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((u) => s.ys[Math.round(u * N)]);
  const jumps = s.vel.slice(2).map((v, i) => Math.abs(v - s.vel[i + 1])).reduce((m, d) => Math.max(m, d), 0);
  console.log(`${s.label.slice(0, 40)}\n  value at phase 0, .1 … 1: ${at.map((v) => +v.toFixed(4)).join('  ')}\n  largest velocity step between samples: ${jumps.toFixed(4)} (of max |velocity| ${vmax.toFixed(3)})`);
}
console.log(out);
