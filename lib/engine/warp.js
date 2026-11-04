// warp: a layer pushed through a moving field, its recent past drawn behind it as echo copies.
//
//   warp(graph, src, { layer, field, amp, freq, speed, window, echo, source, color }) → handle
//
// The finishing pass of kinetic type: the letters ride a smooth noise (or a curl: swirls that neither pile up nor thin
// out), and copies of the same letters at earlier field times, in a cycle of colours, show where the warp has just been,
// as contour stripes behind the current copy. Every copy re-evaluates the field at its own time, t − k·lag, so a frame
// depends only on its clock: captures and seeks are deterministic.
//
//   layer   the letters (a handle, or "@name" in a document): a coverage layer (alpha; glyphs, strokes, an image) or a
//           distance layer (glyphLayer({ output: 'distance' }), source: 'distance': edges stay crisp at any warp)
//   field   'noise' | 'curl'      amp px (or [ax, ay])      freq: noise cycles per px, [fx, fy] (or one number)
//   speed   noise time per second  time: seconds instead of the clock (a driver scrubs the warp)    seed
//   window  [x0, y0, x1, y1] px: the push fades to `edge` (0) at this box's sides, x at the left and right, y at the top
//           and bottom, so the letters stay in their block; outside it only `edge` of the push is left (0: they hold still)
//   echo    { copies (≤ 64), lag (s between copies), colors: ['#e31a21', '#0810ff'] (≤ 8, in turn), band (copies per
//           colour), opacity }: copies[k] = the layer at t − k·lag, drawn oldest first, under the current one
//   color   the current copy's colour (default: the layer's own; white for a distance layer)    opacity
//   sharpen coverage layers: re-cut the magnified edge to a pixel (default true)
// Without a layer the whole image is warped (no echo).
// Document: ["warp", { "layer": "@text", "amp": 40, "freq": [0.005, 0.0016], "window": [99, 106, 646, 620],
//                       "echo": { "copies": 24, "lag": 0.03, "colors": ["#e31a21", "#0810ff"], "band": 2 } }]

import { screenPass } from './post.js';
import { color as linear } from './shading.js';

export const WARP_FIELDS = ['noise', 'curl'];
export const WARP_MAX_COPIES = 64;
export const WARP_MAX_COLORS = 8;
// a distance layer's edge never spreads over more than this many layer px per screen px (beyond the glyphs' reach the
// field jumps to "far", and an unbounded width would draw a ghost line along every jump)
const MAX_EDGE_WIDTH = 4;

const pair = (v, what) => {
  const a = Array.isArray(v) ? v : [v, v];
  if (a.length !== 2 || !a.every((x) => Number.isFinite(+x))) throw new Error(`warp: ${what} takes a number or [x, y], got ${JSON.stringify(v)}`);
  return a.map(Number);
};

export function warp(graph, src, opts = {}) {
  const { layer = null, field = 'noise', amp = 20, freq = 0.005, speed = 0.3, time = null, seed = 0, window = null, edge = 0,
    echo = null, source = 'coverage', color = null, opacity = 1, sharpen = true, name = 'warp' } = opts;
  if (!src) throw new Error('warp: needs the image to draw over (src)');
  if (!WARP_FIELDS.includes(field)) throw new Error(`warp: field "${field}" (${WARP_FIELDS.join(' | ')})`);
  if (source !== 'coverage' && source !== 'distance') throw new Error(`warp: source "${source}" (coverage | distance)`);
  if (typeof layer === 'string') throw new Error(`warp: layer "${layer}" is a name: a document resolves "@name", code passes the handle`);
  if (window != null && (!Array.isArray(window) || window.length !== 4)) throw new Error(`warp: window takes [x0, y0, x1, y1] px, got ${JSON.stringify(window)}`);
  const e = echo ?? {}, copies = echo ? Math.round(+(e.copies ?? 16)) : 0;
  if (copies < 0 || copies > WARP_MAX_COPIES) throw new Error(`warp: echo.copies ${copies} (0 … ${WARP_MAX_COPIES})`);
  const cols = e.colors ?? ['#e31a21', '#0810ff'];
  if (!Array.isArray(cols) || !cols.length || cols.length > WARP_MAX_COLORS) throw new Error(`warp: echo.colors takes 1 to ${WARP_MAX_COLORS} colours, got ${JSON.stringify(cols)}`);
  const W = src.width, H = src.height;
  const params = {
    amp: pair(amp, 'amp'), freq: pair(freq, 'freq'), speed: +speed, tOn: time == null ? 0 : 1, time: +(time ?? 0), seed: (+seed * 17.13) % 289,
    win: window ? window.map(Number) : [0, 0, W, H], winOn: window ? 1 : 0, edge: +edge,
    copies, lag: +(e.lag ?? 0.03), band: Math.max(1, Math.round(+(e.band ?? 1))), nCol: cols.length, echoOpacity: +(e.opacity ?? 1),
    tint: color == null ? [1, 1, 1] : linear(color), tintOn: color == null ? 0 : 1, opacity: +opacity, sharpen: sharpen ? 1 : 0,
  };
  for (let k = 0; k < WARP_MAX_COLORS; k++) params[`ec${k}`] = linear(cols[k % cols.length]);
  const out = graph.texture(name, { format: src.format ?? src.desc?.format ?? 'rgba16float', width: W, height: H });
  const disp = field === 'curl'
    // a stream function's curl, divergence-free in pixel space: (fy ψ_w, −fx ψ_u), scaled so `amp` is its usual reach
    ? `let h = 0.05;
  let du = (snoise3(vec3f(q.x + h, q.y, z)) - snoise3(vec3f(q.x - h, q.y, z))) / (2.0 * h);
  let dw = (snoise3(vec3f(q.x, q.y + h, z)) - snoise3(vec3f(q.x, q.y - h, z))) / (2.0 * h);
  return U.amp * vec2f(U.freq.y * dw, -U.freq.x * du) / (2.5 * max(max(U.freq.x, U.freq.y), 1e-6));`
    : 'return U.amp * vec2f(snoise3(vec3f(q, z)), snoise3(vec3f(q.x + 31.7, q.y + 11.3, z + 7.1)));';
  const cover = source === 'distance'
    ? `let d = textureSampleLevel(layer, linear, x * F.invRes, 0.0).r;            // px, + outside
  return clamp(0.5 - d / clamp(fwidth(d), 1e-4, ${MAX_EDGE_WIDTH}.0), 0.0, 1.0);`
    : `let a = textureSampleLevel(layer, linear, x * F.invRes, 0.0).a;
  return select(clamp(a, 0.0, 1.0), clamp((a - 0.5) / max(fwidth(a), 1e-3) + 0.5, 0.0, 1.0), U.sharpen > 0.5);`;
  const extra = /* wgsl */ `
// the field's displacement (px) at frame px p and field time z
fn w_field(p: vec2f, z: f32) -> vec2f {
  let q = p * U.freq;
  ${disp}
}
// full strength inside the window, falling to U.edge at its sides: each axis's push fades toward its own two sides
// (letters slide along the border, never over it); outside the window only U.edge is left (0: nothing moves)
fn w_weight(p: vec2f) -> vec2f {
  if (U.winOn < 0.5) { return vec2f(1.0); }
  let r = (p - U.win.xy) / max(U.win.zw - U.win.xy, vec2f(1.0));
  let inside = select(vec2f(0.0), vec2f(1.0), (r > vec2f(0.0)) & (r < vec2f(1.0)));
  let s = max(sin(PI * clamp(r, vec2f(0.0), vec2f(1.0))), vec2f(0.0));
  return U.edge + (1.0 - U.edge) * s * inside.yx;
}
fn w_time() -> f32 { return select(F.time, U.time, U.tOn > 0.5); }
// where pixel p reads the layer at clock time t
fn w_at(p: vec2f, t: f32) -> vec2f { return p + w_weight(p) * w_field(p, t * U.speed + U.seed); }
// the layer's coverage at frame px x (called in uniform control flow only: it differentiates)
fn w_cover(x: vec2f) -> f32 {
  ${cover}
}
fn w_band(k: i32) -> vec3f {
  let ci = (max(k - 1, 0) / max(i32(U.band), 1)) % max(i32(U.nCol), 1);
  var c = U.ec0;
${Array.from({ length: WARP_MAX_COLORS - 1 }, (_, k) => `  c = select(c, U.ec${k + 1}, ci == ${k + 1});`).join('\n')}
  return c;
}`;
  const fs = layer ? /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let t = w_time();
  let x = w_at(p, t);
  let a = w_cover(x);
  var col = textureSampleLevel(src, nearest, i.uv, 0.0).rgb;
  let n = i32(U.copies);
  for (var j = 0; j < n; j++) {                                             // the oldest copy first; only what the current copy
    let k = n - j;                                                          // leaves uncovered (no fringe where they coincide)
    col = mix(col, w_band(k), max(w_cover(w_at(p, t - f32(k) * U.lag)) - a, 0.0) * U.echoOpacity);
  }
  let s = textureSampleLevel(layer, linear, x * F.invRes, 0.0);
  let own = select(s.rgb / max(s.a, 1e-4), vec3f(1.0), ${source === 'distance' ? 'true' : 'false'});
  col = mix(col, select(own, U.tint, U.tintOn > 0.5), a * U.opacity);
  return vec4f(col, 1.0);
}` : /* wgsl */ `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(src, linear, w_at(i.pos.xy, w_time()) * F.invRes, 0.0).rgb, 1.0);
}`;
  screenPass(graph, { name, out, inputs: layer ? { src, layer } : { src }, params, extra, fs });
  return out;
}

// effects a document names in its post chain (post.js re-exports these)
export const WARP_EFFECTS = { warp };
