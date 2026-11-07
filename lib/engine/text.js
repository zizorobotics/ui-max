// Text as textures: Canvas2D draws it, the GPU samples it. textTexture() for titles, captions and
// numbers (multi-line, re-rendered in place with upload()), glyphAtlas() + asciiPass() for the
// ASCII-art family (luma per cell → a glyph), textOverlay() to composite a text texture on a frame.
// Per glyph: layoutText() measures every glyph (kerning, wrap, alignment) and glyphLayer() draws them
// one quad each, with position, rotation, scale, colour and opacity per glyph per frame (kinetic,
// scattered and editorial type). Signed-distance text and extrusion live in textsdf.js.
//
// Colour: the textures are rgba8unorm holding exactly what the canvas drew — display-referred sRGB
// with straight alpha. TEXT_WGSL's text_sample() linearises on the way in; the alpha is coverage.

import { Texture, TextureUsage as T, Buffer, BufferUsage as B, makeBindGroup } from './resources.js';
import { screenPass } from './post.js';
import { Blend } from './shader.js';
import { packParams } from './params.js';
import { color as linearColor } from './shading.js';
import { easeFn } from './drivers.js';
import { jumpFloodSDF } from './textsdf.js';

const USAGE = T.TEXTURE_BINDING | T.COPY_DST | T.COPY_SRC | T.RENDER_ATTACHMENT;   // copyExternalImageToTexture wants COPY_DST + RENDER_ATTACHMENT; COPY_SRC lets tests read it back
const fontPx = (font) => +(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
const dim = (engine, v) => Math.max(1, Math.min(engine.limits?.maxTextureDimension2D ?? 8192, Math.ceil(v)));
function cssRgb(color) {
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = color; x.fillRect(0, 0, 1, 1);
  return x.getImageData(0, 0, 1, 1).data;
}
// 1-bit coverage: every pixel either fully the ink colour or clear (the bitmap-font look; sample with `nearest`)
function harden(ctx, w, h, ink) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const on = d[i + 3] >= 128; d[i] = on ? ink[0] : 0; d[i + 1] = on ? ink[1] : 0; d[i + 2] = on ? ink[2] : 0; d[i + 3] = on ? 255 : 0; }
  ctx.putImageData(img, 0, 0);
}

export const TEXT_WGSL = /* wgsl */ `
// text textures hold display-referred sRGB with straight alpha: linear rgb + coverage out (needs <color>)
fn text_sample(t: texture_2d<f32>, s: sampler, uv: vec2f) -> vec4f { let c = textureSample(t, s, uv); return vec4f(srgb_to_linear(c.rgb), c.a); }
fn text_ink(t: texture_2d<f32>, s: sampler, uv: vec2f) -> f32 { return textureSample(t, s, uv).a; }
`;

// textTexture(engine, { text, font, color, background, width, height, align, baseline, lineHeight, letterSpacing, padding, pixelated })
//   → { texture, width, height, lines, canvas, measure(text), upload(text), destroy() }
// Size comes from the text unless width / height are given; '\n' breaks lines; upload(newText) re-renders
// into the same texture (same size: a counter, a clock, a changing word).
export function textTexture(engine, opts = {}) {
  const o = { text: '', font: '600 120px "Inter", sans-serif', color: '#fff', background: 'transparent', width: null, height: null,
    align: 'center', baseline: 'middle', lineHeight: 1.1, letterSpacing: 0, padding: null, pixelated: false, ...opts };
  const size = fontPx(o.font), pad = o.padding ?? Math.round(size * 0.25);
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  const scratch = o.pixelated ? document.createElement('canvas') : null, sctx = scratch?.getContext('2d', { willReadFrequently: true });
  const setFont = (c) => { c.font = o.font; c.letterSpacing = `${o.letterSpacing}px`; c.fontKerning = o.pixelated ? 'none' : 'normal'; c.textAlign = o.align; c.textBaseline = 'middle'; };
  const measure = (text = o.text) => {
    setFont(ctx);
    const lines = String(text).split('\n'), widths = lines.map((l) => ctx.measureText(l).width), lineHeight = size * o.lineHeight;
    return { lines, widths, lineHeight, width: Math.ceil(Math.max(0, ...widths) + pad * 2), height: Math.ceil(lines.length * lineHeight + pad * 2) };
  };
  const m0 = measure();
  const W = dim(engine, o.width ?? m0.width), H = dim(engine, o.height ?? m0.height);
  canvas.width = W; canvas.height = H; if (scratch) { scratch.width = W; scratch.height = H; }
  const texture = new Texture(engine, { label: 'text', width: W, height: H, format: 'rgba8unorm', usage: USAGE });
  const render = (text) => {
    const m = measure(text);
    ctx.clearRect(0, 0, W, H);
    if (o.background && o.background !== 'transparent') { ctx.fillStyle = o.background; ctx.fillRect(0, 0, W, H); }
    const c = sctx ?? ctx;
    if (sctx) sctx.clearRect(0, 0, W, H);
    setFont(c); c.fillStyle = o.color; c.imageSmoothingEnabled = !o.pixelated;
    const x = o.align === 'left' ? pad : o.align === 'right' ? W - pad : W / 2;
    const block = m.lines.length * m.lineHeight;
    const y0 = o.baseline === 'top' ? pad : o.baseline === 'bottom' ? H - pad - block : (H - block) / 2;
    m.lines.forEach((line, i) => c.fillText(line, x, y0 + (i + 0.5) * m.lineHeight));
    if (sctx) { harden(sctx, W, H, cssRgb(o.color)); ctx.drawImage(scratch, 0, 0); }
    texture.upload(canvas);
    return m;
  };
  const m = render(o.text);
  return { texture, width: W, height: H, lines: m.lines, canvas, measure,
    upload(text = o.text) { o.text = text; this.lines = render(text).lines; return this; },
    destroy() { texture.destroy(); } };
}

// glyphAtlas(engine, { font, chars, color, padding, cols, pixelated }) → { texture, chars, count, cols, rows,
//   cell: { width, height }, width, height, index(ch), uv(i) → [u0, v0, u1, v1], wgsl }
// One cell per character, chars ordered dark → light for ASCII art (' .:-=+*#%@'). `wgsl` declares
// atlas_uv(index, cellUV), atlas_index(luma) and atlas_sample(tex, sampler, index, cellUV) → coverage.
export function glyphAtlas(engine, { font = '400 32px monospace', chars = ' .:-=+*#%@', color = '#fff', background = 'transparent', padding = 1, cols = null, pixelated = false } = {}) {
  const list = Array.from(chars), count = list.length;
  if (!count) throw new Error('glyphAtlas: no chars');
  const size = fontPx(font);
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: pixelated });
  ctx.font = font;
  const ref = ctx.measureText('Hg');
  const cw = Math.ceil(Math.max(...list.map((ch) => ctx.measureText(ch).width))) + padding * 2;
  const ch = Math.ceil((ref.fontBoundingBoxAscent ?? size) + (ref.fontBoundingBoxDescent ?? size * 0.25)) + padding * 2;
  const nc = cols ?? Math.ceil(Math.sqrt(count)), nr = Math.ceil(count / nc);
  const W = dim(engine, nc * cw), H = dim(engine, nr * ch);
  canvas.width = W; canvas.height = H;
  if (background && background !== 'transparent') { ctx.fillStyle = background; ctx.fillRect(0, 0, W, H); }
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fontKerning = 'none';
  list.forEach((g, i) => ctx.fillText(g, (i % nc) * cw + cw / 2, Math.floor(i / nc) * ch + ch / 2));
  if (pixelated) harden(ctx, W, H, cssRgb(color));
  const texture = new Texture(engine, { label: 'glyph atlas', width: W, height: H, format: 'rgba8unorm', usage: USAGE });
  texture.upload(canvas);
  const wgsl = /* wgsl */ `
const ATLAS_COUNT: u32 = ${count}u; const ATLAS_COLS: u32 = ${nc}u;
const ATLAS_GRID: vec2f = vec2f(${nc}.0, ${nr}.0);
const ATLAS_INSET: vec2f = vec2f(${0.5 / cw}, ${0.5 / ch});   // half a texel: filtering never bleeds a neighbour in
// uv 0..1 within a cell (y down) → atlas uv of the glyph at index
fn atlas_uv(index: u32, uv: vec2f) -> vec2f { let i = min(index, ATLAS_COUNT - 1u); let cell = vec2f(f32(i % ATLAS_COLS), f32(i / ATLAS_COLS)); return (cell + clamp(uv, ATLAS_INSET, 1.0 - ATLAS_INSET)) / ATLAS_GRID; }
// luma 0..1 → glyph index (chars ordered dark → light)
fn atlas_index(l: f32) -> u32 { return u32(clamp(l, 0.0, 1.0) * f32(ATLAS_COUNT - 1u) + 0.5); }
fn atlas_sample(t: texture_2d<f32>, s: sampler, index: u32, uv: vec2f) -> f32 { return textureSampleLevel(t, s, atlas_uv(index, uv), 0.0).a; }
`;
  return { texture, chars: list, count, cols: nc, rows: nr, cell: { width: cw, height: ch }, width: W, height: H, canvas, wgsl,
    index: (g) => list.indexOf(g),
    uv: (i) => [(i % nc) * cw / W, Math.floor(i / nc) * ch / H, ((i % nc) + 1) * cw / W, (Math.floor(i / nc) + 1) * ch / H],
    destroy() { texture.destroy(); } };
}

// ASCII art as a pass: one glyph per cell, chosen by the cell's perceptual luma. cell: height in pixels
// (width follows the atlas cell's aspect); colorize: the glyph takes the cell's own colour.
export function asciiPass(graph, src, atlas, { cell = 8, ink = [1, 1, 1], paper = [0, 0, 0], invert = 0, colorize = 0, gamma = 1 } = {}) {
  const out = graph.texture('ascii', { format: src.format ?? src.desc?.format ?? 'rgba16float', width: src.width, height: src.height });
  screenPass(graph, { name: 'ascii', out, inputs: { src, glyphs: atlas.texture }, params: { cell, aspect: atlas.cell.width / atlas.cell.height, ink, paper, invert, colorize, gamma }, extra: atlas.wgsl,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let cellPx = vec2f(max(U.cell, 1.0) * U.aspect, max(U.cell, 1.0));
  let id = floor(i.pos.xy / cellPx);
  let cuv = (i.pos.xy - id * cellPx) / cellPx;
  let c = textureSampleLevel(src, linear, (id + 0.5) * cellPx * px, 0.0).rgb;
  let l = pow(linear_to_srgb(vec3f(luma(c))).x, U.gamma);          // glyph density follows how bright the cell looks
  let idx = atlas_index(select(l, 1.0 - l, U.invert > 0.5));
  let a = atlas_sample(glyphs, linear, idx, cuv);
  let inkc = select(U.ink, c * U.ink / max(luma(c), 1e-3), U.colorize > 0.5);
  return vec4f(mix(U.paper, inkc, a), 1.0);
}` });
  return out;
}

// composite a text texture over a frame. pos: centre in 0..1 frame units; height: the text's height as
// a fraction of the frame (width follows the texture's aspect); tint multiplies (linear); additive: 1 adds
// light instead of covering (a glow title over a dark piece).
export function textOverlay(graph, src, text, { pos = [0.5, 0.5], height = 0.2, tint = [1, 1, 1], opacity = 1, additive = 0, filter = 'linear' } = {}) {
  const out = graph.texture('text-overlay', { format: src.format ?? src.desc?.format ?? 'rgba16float', width: src.width, height: src.height });
  const aspect = text.width / text.height;
  screenPass(graph, { name: 'text-overlay', out, inputs: { src, txt: text.texture }, params: { pos, size: [height * aspect * (src.height / src.width), height], tint, opacity, additive }, extra: TEXT_WGSL,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let base = textureSample(src, nearest, i.uv).rgb;
  let tuv = (i.uv - U.pos) / U.size + 0.5;
  let inside = all(tuv >= vec2f(0.0)) && all(tuv <= vec2f(1.0));
  let t = text_sample(txt, ${filter}, clamp(tuv, vec2f(0.0), vec2f(1.0)));   // sampled either way: textureSample wants uniform control flow
  let a = select(0.0, t.a * U.opacity, inside);
  let ink = t.rgb * U.tint;
  return vec4f(select(mix(base, ink, a), base + ink * a, U.additive > 0.5), 1.0);
}` });
  return out;
}

// ---------------------------------------------------------------------------------------------
// per-glyph layout

// layoutGlyphs(text, measure, opts): the pure core of layoutText (no canvas: node tests, other measurers).
//   measure(s) → { width, left, right, ascent, descent }: the advance width of the string s and, for a single
//   character, its ink box as Canvas2D's actualBoundingBox* report it (left of the pen, right of it, above and
//   below the baseline). opts: size (font px), ascent / descent (the font's line metrics), letterSpacing (px
//   between glyphs), lineHeight (× size), align 'left' | 'center' | 'right' | 'justify', maxWidth (px: wraps
//   at spaces; a word wider than a line breaks between letters), kerning (pair adjustments: measure(a + b)).
// Glyph `index` counts code points of the text (Array.from), so emoji and accents count once.
export function layoutGlyphs(text, measure, { size = 16, ascent = null, descent = null, letterSpacing = 0, lineHeight = 1.2, align = 'left', maxWidth = null, kerning = true, font = null } = {}) {
  const chars = Array.from(String(text ?? ''));
  const asc = ascent ?? size * 0.8, desc = descent ?? size * 0.2, lh = size * lineHeight, ls = +letterSpacing || 0;
  const wide = maxWidth != null && maxWidth > 0 ? maxWidth : null;
  const w1 = new Map(), k2 = new Map();
  const adv = (c) => { let v = w1.get(c); if (v === undefined) { v = measure(c).width; w1.set(c, v); } return v; };
  const kern = (a, b) => {
    if (!kerning) return 0;
    const key = a + b; let v = k2.get(key);
    if (v === undefined) { v = measure(key).width - adv(a) - adv(b); if (Math.abs(v) < 1e-6) v = 0; k2.set(key, v); }
    return v;
  };
  const isSpace = (c) => /\s/.test(c);
  // pen positions of a run of character indices on one line, and the run's width (no trailing spacing)
  const run = (idx) => {
    const xs = []; let x = 0;
    for (let k = 0; k < idx.length; k++) { xs.push(x); const c = chars[idx[k]]; x += adv(c) + (k + 1 < idx.length ? kern(c, chars[idx[k + 1]]) + ls : 0); }
    return { xs, width: idx.length ? x : 0 };
  };
  const width = (idx) => run(idx).width;
  // paragraphs at '\n'; a paragraph becomes one or more lines
  const paras = [[]];
  chars.forEach((c, i) => { if (c === '\n') paras.push([]); else if (c !== '\r') paras[paras.length - 1].push(i); });
  const lines = [];
  for (const para of paras) {
    if (!wide) { lines.push({ idx: para, last: true }); continue; }
    const tokens = [];
    for (const i of para) { const sp = isSpace(chars[i]); const tk = tokens[tokens.length - 1]; if (tk && tk.sp === sp) tk.idx.push(i); else tokens.push({ sp, idx: [i] }); }
    let line = [], gap = [], hasWord = false;
    for (const tk of tokens) {
      if (tk.sp) { if (hasWord) gap = tk.idx; else line = line.concat(tk.idx); continue; }   // leading spaces indent
      if (hasWord) {
        const cand = line.concat(gap, tk.idx);
        if (width(cand) <= wide) line = cand; else { lines.push({ idx: line, last: false }); line = tk.idx; }
      } else line = line.concat(tk.idx);
      gap = []; hasWord = true;
      while (line.length > 1 && width(line) > wide) {                                         // longer than a line: break inside the word
        let n = 1; while (n < line.length - 1 && width(line.slice(0, n + 1)) <= wide) n++;
        lines.push({ idx: line.slice(0, n), last: false }); line = line.slice(n);
      }
    }
    lines.push({ idx: line, last: true });                                                     // the trailing gap is dropped
  }
  const data = lines.map((l) => ({ ...l, ...run(l.idx) }));
  const W = wide ?? Math.max(0, ...data.map((l) => l.width));
  const glyphs = [], outLines = [];
  let ink = null;
  data.forEach((l, L) => {
    let xs = l.xs, lw = l.width;
    if (align === 'justify' && !l.last && wide) {
      const spaces = l.idx.filter((i) => isSpace(chars[i])).length;
      if (spaces) { const extra = (W - lw) / spaces; let shift = 0; xs = l.idx.map((i, k) => { const x = l.xs[k] + shift; if (isSpace(chars[i])) shift += extra; return x; }); lw = W; }
    }
    const x0 = align === 'center' ? (W - lw) / 2 : align === 'right' ? W - lw : 0;
    const y = asc + L * lh, start = glyphs.length;
    l.idx.forEach((i, k) => {
      const c = chars[i], m = measure(c), x = x0 + xs[k], space = isSpace(c);
      const next = k + 1 < l.idx.length ? x0 + xs[k + 1] : x + adv(c);
      const a = space ? 0 : (m.ascent ?? asc), d = space ? 0 : (m.descent ?? 0);
      const bbox = space ? [x, y, x, y] : [x - (m.left ?? 0), y - a, x + (m.right ?? adv(c)), y + d];
      if (!space) ink = ink ? [Math.min(ink[0], bbox[0]), Math.min(ink[1], bbox[1]), Math.max(ink[2], bbox[2]), Math.max(ink[3], bbox[3])] : [...bbox];
      glyphs.push({ ch: c, index: i, line: L, x, y, advance: next - x, width: adv(c), ascent: a, descent: d, space, bbox });
    });
    outLines.push({ text: l.idx.map((i) => chars[i]).join(''), start, end: glyphs.length, x: x0, y, width: lw });
  });
  return { glyphs, lines: outLines, width: W, height: lines.length ? asc + (lines.length - 1) * lh + desc : 0, ink: ink ?? [0, 0, 0, 0],
    metrics: { size, ascent: asc, descent: desc, lineHeight: lh, letterSpacing: ls, font } };
}

let measureCanvas = null;
function measureContext() {
  if (!measureCanvas) measureCanvas = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas')).getContext('2d');
  return measureCanvas;
}
// fontMeasure(font, { kerning }) → { measure(s), size, ascent, descent }: Canvas2D metrics for a CSS font, cached
export function fontMeasure(font, { kerning = true } = {}) {
  const ctx = measureContext(), cache = new Map();
  const use = () => { ctx.font = font; ctx.letterSpacing = '0px'; ctx.fontKerning = kerning ? 'normal' : 'none'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; };
  const measure = (s) => {
    let m = cache.get(s);
    if (!m) { use(); const t = ctx.measureText(s); m = { width: t.width, left: t.actualBoundingBoxLeft, right: t.actualBoundingBoxRight, ascent: t.actualBoundingBoxAscent, descent: t.actualBoundingBoxDescent }; cache.set(s, m); }
    return m;
  };
  use();
  const ref = ctx.measureText('Hg');
  return { measure, size: fontPx(font), ascent: ref.fontBoundingBoxAscent ?? fontPx(font) * 0.8, descent: ref.fontBoundingBoxDescent ?? fontPx(font) * 0.2 };
}

// layoutText({ text, font, letterSpacing, lineHeight, align, maxWidth, kerning }) →
//   { glyphs: [{ ch, index, line, x, y (baseline), advance, width, ascent, descent, space, bbox: [x0, y0, x1, y1] }],
//     lines: [{ text, start, end, x, y, width }], width, height, ink: [x0, y0, x1, y1], metrics: { size, ascent, descent, lineHeight } }
// Pixels, origin at the block's top-left, y down; deterministic for a font. Web fonts: await document.fonts.load(font) first.
export function layoutText({ text = '', font = '700 96px sans-serif', letterSpacing = 0, lineHeight = 1.2, align = 'left', maxWidth = null, kerning = true } = {}) {
  const fm = fontMeasure(font, { kerning });
  return layoutGlyphs(text, fm.measure, { size: fm.size, ascent: fm.ascent, descent: fm.descent, letterSpacing, lineHeight, align, maxWidth, kerning, font });
}

// is a font family installed (not falling back)? Compares widths against three generic fallbacks.
export function fontAvailable(family, weight = 400) {
  const ctx = measureContext(), sample = 'mmmmmmmmmmlli WAVE 0123 Qg';
  return ['monospace', 'serif', 'sans-serif'].some((base) => {
    ctx.font = `${weight} 72px ${base}`; const w0 = ctx.measureText(sample).width;
    ctx.font = `${weight} 72px "${family}", ${base}`; return Math.abs(ctx.measureText(sample).width - w0) > 0.01;
  });
}
// display faces worth trying for posters and logos (fontAvailable() tells which this machine has)
export const DISPLAY_FONTS = ['Impact', 'Arial Black', 'Bahnschrift', 'Segoe UI Black', 'Haettenschweiler', 'Century Gothic', 'Franklin Gothic Medium',
  'Arial Narrow', 'Agency FB', 'Bebas Neue', 'Eurostile', 'Futura', 'Helvetica Neue', 'Georgia', 'Times New Roman', 'Courier New', 'Consolas'];

// ---------------------------------------------------------------------------------------------
// glyphLayer: one instanced quad per glyph, every glyph movable per frame

const DEG = Math.PI / 180;
const GLYPH_FLOATS = 16;          // per instance: pos(2) size(2) rot scale pad(2) color(4) uv(4) = 64 bytes
const GUARD_BYTES = 256;          // guard header ahead of the instances (this machine's stray-word fault)
const REGIONS = 4;                // a layer may draw four times per frame with different transforms
const clamp01 = (x) => Math.min(1, Math.max(0, x));
// easings are the drivers' vocabulary (names, cubic-bezier arrays, GSAP names, drawn curves), resolved once per spec
const easeCache = new Map();
function easeOf(e) {
  const key = typeof e === 'string' ? e : JSON.stringify(e);
  let f = easeCache.get(key);
  if (!f) { f = easeFn(e); easeCache.set(key, f); }
  return f;
}
// a deterministic random in [0, 1) from small integers (seed, glyph, salt)
export function hash01(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2654435761); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// per-glyph motions, evaluated on the CPU every frame from the clock (t: { time, phase, frame }); k = ink glyph
// number, n = ink glyphs, g = { cx, cy } the glyph's rest centre in block px, L = the layout. Each adds to
// out = { dx, dy, rot (degrees), scale (×), opacity (×) }. Every number may be a driver in a document.
//   wave    { amp: [dx, dy] px, rotate: deg, scale, freq (cycles across the text), cycles (per loop), phase }
//   jitter  { offset: [px, px], rotate: deg, scale, seed, rate (new values per second; 0 = still) }
//   enter   { progress 0..1, stagger 0..1, ease, from: [dx, dy], rotate, scale, opacity, random (scatter within
//             radius instead of `from`), radius, seed, order: 'forward' | 'reverse' | 'center' | 'random' }
//   arc     { radius px (negative: the other way), angle (deg, rotates the whole arc) } — type on a circle
export const MOTIONS = {
  wave(m, k, n, g, L, t, out) {
    const s = Math.sin(2 * Math.PI * ((m.cycles ?? 1) * t.phase + (m.freq ?? 1) * k / Math.max(n, 1) + (m.phase ?? 0)));
    const amp = Array.isArray(m.amp) ? m.amp : [0, m.amp ?? 20];
    out.dx += amp[0] * s; out.dy += amp[1] * s; out.rot += (m.rotate ?? 0) * s; out.scale *= 1 + (m.scale ?? 0) * s;
  },
  jitter(m, k, n, g, L, t, out) {
    const step = m.rate ? Math.floor(t.time * m.rate) : 0, seed = m.seed ?? 1;
    const r = (j) => hash01(seed, k * 8 + j, step) * 2 - 1, off = Array.isArray(m.offset) ? m.offset : [m.offset ?? 0, m.offset ?? 0];
    out.dx += off[0] * r(1); out.dy += off[1] * r(2); out.rot += (m.rotate ?? 0) * r(3); out.scale *= 1 + (m.scale ?? 0) * r(4);
  },
  enter(m, k, n, g, L, t, out) {
    const seed = m.seed ?? 1, order = m.order ?? 'forward';
    const pos = order === 'reverse' ? n - 1 - k : order === 'center' ? Math.abs(k - (n - 1) / 2) * 2 : order === 'random' ? Math.floor(hash01(seed, k, 99) * n) : k;
    const st = Math.min(0.999, Math.max(0, m.stagger ?? 0.5));
    const u = clamp01(((m.progress ?? 1) - st * pos / Math.max(n - 1, 1)) / (1 - st));
    const away = 1 - easeOf(m.ease ?? 'outCubic')(u);
    let fx = m.from?.[0] ?? 0, fy = m.from?.[1] ?? 0, fr = m.rotate ?? 0;
    if (m.random) { const a = hash01(seed, k, 1) * 2 * Math.PI, r = (m.radius ?? 300) * Math.sqrt(hash01(seed, k, 2)); fx += Math.cos(a) * r; fy += Math.sin(a) * r; fr *= hash01(seed, k, 3) * 2 - 1; }
    out.dx += fx * away; out.dy += fy * away; out.rot += fr * away;
    out.scale *= 1 + ((m.scale ?? 1) - 1) * away; out.opacity *= 1 - (1 - (m.opacity ?? 1)) * away;
  },
  arc(m, k, n, g, L, t, out) {
    const R = m.radius ?? 300, base = L.lines[0]?.y ?? L.metrics.ascent;
    if (Math.abs(R) < 1e-3) return;
    const th = (m.angle ?? 0) * DEG + (g.cx - L.width / 2) / R, rr = R - (g.cy - base);
    out.dx += L.width / 2 + rr * Math.sin(th) - g.cx; out.dy += base + R - rr * Math.cos(th) - g.cy; out.rot += th / DEG;
  },
};

export const GLYPH_DEFAULTS = {
  text: '', font: '700 96px sans-serif', letterSpacing: 0, lineHeight: 1.2, align: 'left', maxWidth: null, kerning: true,
  position: null,            // [x, y] target px where the anchor lands (null: the target's centre)
  anchor: [0.5, 0.5],        // the point of the text block placed at `position`: [0, 0] top-left … [1, 1] bottom-right
  scale: 1, rotate: 0,       // the whole block, about the anchor (degrees, clockwise on screen)
  stretch: [1, 1],           // non-uniform scale on top of `scale`: [0.7, 1] condenses a face
  box: null,                 // [x0, y0, x1, y1] target px: fit the text's ink box exactly into this rectangle (a word measured
                             // in a reference); sets position, anchor and stretch, `scale` and `rotate` still apply
  color: '#ffffff', opacity: 1, palette: null,   // palette: ['#hex', …] cycles over the glyphs
  mode: 'sdf',               // 'sdf': crisp at any scale, outline and glow | 'bitmap': the canvas pixels (pixelated fonts)
  fill: 1, outline: 0, outlineColor: '#000000', glow: 0, glowColor: null, glowStrength: 1, softness: 0,   // px on screen
  grow: 0,                   // px on screen: every glyph's ink grows by this on every side (negative thins), from its distance
                             // field; with a `box` the fit shrinks by 2 × grow, so the grown ink fills the measured box
  spread: null,              // SDF reach in atlas px (default from glow / outline; a grow raises it to what it needs at the drawn size)
  pixelated: false, blend: 'premultiplied',   // 'premultiplied' (over) | 'additive'
  gamma: 'linear',           // 'srgb': edges laid on as display-space alpha, as Illustrator, browsers and canvases composite
                             // type (dark type on light reads its true weight; white type on black is not bold)
  output: 'coverage',        // 'coverage': ink colour and alpha | 'distance': the signed distance in target px (+ outside) in
                             // r, g and b (alpha 1), the union of the glyphs; far from them it reads GLYPH_FAR. Its own layer:
                             // warps and magnification stay crisp (coverage = clamp(0.5 − d / fwidth(d), 0, 1))
  motion: null,              // [{ type: 'wave' | 'jitter' | 'enter' | 'arc', … }] (MOTIONS)
  glyphs: null,              // per glyph overrides by ink-glyph number: [{ offset: [dx, dy], rotate, scale, color, opacity }]
  label: 'glyphs',
};
// what a distance layer reads where no glyph reaches (px): any value past the glyphs' reach works as "outside"
export const GLYPH_FAR = 10000;
const GEOMETRY_KEYS = ['text', 'font', 'letterSpacing', 'lineHeight', 'align', 'maxWidth', 'kerning', 'mode', 'spread', 'pixelated'];
const SPREAD_MAX = 128;           // the farthest a glyph's field reaches by default (atlas px): grow, outline and glow stop there
const LAYER_PACK = packParams({ res: [1, 1], mode: 1, fill: 1, outline: 0, softness: 0, glow: 0, glowStrength: 1, spread: 8, white: 0, distance: 0, gamma: 0, grow: 0, outlineColor: [0, 0, 0, 1], glowColor: [1, 1, 1, 1] });
// a distance layer keeps the nearest glyph's distance where glyphs overlap: the union of their shapes
const BLEND_MIN = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'min' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'min' } };
const GLYPH_WGSL = /* wgsl */ `
struct Glyph { pos: vec2f, size: vec2f, rot: f32, scale: f32, stretch: vec2f, color: vec4f, uv: vec4f };
struct Glyphs { guard: array<vec4f, 16>, g: array<Glyph> };
${LAYER_PACK.struct('LayerP')}
@group(0) @binding(0) var<storage, read> G: Glyphs;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> P: LayerP;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) color: vec4f, @location(2) k: f32, @location(3) km: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let g = G.g[ii];
  var corner = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let c = corner[vi];
  let l = (c - 0.5) * g.size * g.scale * g.stretch;
  let cs = cos(g.rot); let sn = sin(g.rot);
  let px = g.pos + vec2f(cs * l.x - sn * l.y, sn * l.x + cs * l.y);     // y down: positive angles turn clockwise
  var o: VO;
  o.pos = vec4f(px.x / P.res.x * 2.0 - 1.0, 1.0 - px.y / P.res.y * 2.0, 0.0, 1.0);
  o.uv = mix(g.uv.xy, g.uv.zw, c);
  o.color = select(g.color, vec4f(1.0), P.white > 0.5);
  o.k = abs(g.scale) * sqrt(abs(g.stretch.x * g.stretch.y));            // target px per atlas px (exact for an even scale)
  o.km = abs(g.scale) * max(abs(g.stretch.x), abs(g.stretch.y));        // the same along the least shrunk axis
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let s = textureSample(atlas, samp, i.uv);
  let d = s.r;                                         // sdf mode: signed distance in atlas px, + outside
  let w = max(fwidth(d), 1e-4);                         // atlas px per screen px (scale, rotation)
  // atlas px per screen px across the edge (fwidth sums the axes: √2 on a diagonal), never below what a distance field has
  // along the least shrunk axis, which holds it up where the gradient folds at a stroke's middle (no spine on a thinned stroke)
  let gl = max(length(vec2f(dpdx(d), dpdy(d))), 1.0 / max(i.km, 1e-6));
  if (P.distance > 0.5) {                               // distance output: px in the target, min-blended into a union
    if (i.color.a <= 0.001) { discard; }
    let dt = d * i.k - P.grow;
    return vec4f(dt, dt, dt, 1.0);
  }
  var a = s.a; var rgb = i.color.rgb; var glow = vec3f(0.0);
  if (P.mode > 0.5) {
    let ds = (d - P.grow * gl) / w;                      // screen px, from the edge moved grow px outward
    let fillA = clamp(0.5 - ds / (1.0 + 2.0 * P.softness), 0.0, 1.0) * P.fill;
    let ring = select(0.0, clamp(0.5 - (abs(ds) - 0.5 * P.outline), 0.0, 1.0) * P.outlineColor.a, P.outline > 0.0);
    a = ring + fillA * (1.0 - ring);
    rgb = (P.outlineColor.rgb * ring + i.color.rgb * fillA * (1.0 - ring)) / max(a, 1e-5);
    let reach = 1.0 - smoothstep(0.7, 1.0, d / max(P.spread, 1e-3));   // the field is clamped at the spread
    glow = P.glowColor.rgb * P.glowStrength * select(0.0, exp(-max(ds, 0.0) / max(P.glow, 1e-3)), P.glow > 0.0) * reach * (1.0 - a);
  }
  var af = a * i.color.a;
  if (P.gamma > 0.5 && af > 0.0 && af < 1.0) { af = saturate(glyph_gamma_alpha(af, rgb)); }
  return vec4f(rgb * af + glow * i.color.a, af);
}
// gamma 'srgb': the linear alpha that lands where a display-space blend would (a light ink on dark shows a × ink in sRGB,
// a dark ink on light 1 − a × (1 − ink))
fn glyph_lin(s: f32) -> f32 { return select(pow((s + 0.055) / 1.055, 2.4), s / 12.92, s <= 0.04045); }
fn glyph_srgb(l: f32) -> f32 { return select(1.055 * pow(max(l, 1e-9), 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308); }
fn glyph_gamma_alpha(a: f32, c: vec3f) -> f32 {
  let m = saturate(max(max(c.r, c.g), c.b));
  let ms = glyph_srgb(m);
  if (m >= 0.214) { return glyph_lin(a * ms) / max(m, 1e-6); }
  return (1.0 - glyph_lin(1.0 - a * (1.0 - ms))) / max(1.0 - m, 1e-6);
}`;

// glyphLayer(engine, opts) → { render(graph, { target, load, clear }), renderMask(graph, target), set(o), glyph(k, o),
//   each(fn), rects(), describe(), destroy(), layout, inkGlyphs, count }  (options: GLYPH_DEFAULTS; output: 'distance'
//   writes signed px distances instead of ink, for a warp or a magnification that stays crisp)
// Draws into any colour target in target pixels (y down), premultiplied over what is there. The motion clock is the
// frame's (engine.clock): no t argument. Per-glyph overrides index ink glyphs (spaces skipped): layer.inkGlyphs[k].
export function glyphLayer(engine, opts = {}) { return new GlyphLayer(engine, opts); }

export class GlyphLayer {
  constructor(engine, opts = {}) {
    this.engine = engine; this.o = { ...GLYPH_DEFAULTS, ...opts }; this.label = this.o.label;
    if (this.o.gamma !== 'linear' && this.o.gamma !== 'srgb') throw new Error(`${this.label}: gamma must be linear or srgb, got "${this.o.gamma}"`);
    this.overrides = []; this.eachFn = null; this._calls = 0; this._frame = -1; this._bg = null; this._bgKey = '';
    this.build();
  }
  // layout, atlas (+ its distance field), instance buffer: only when text, font or mode change
  build() {
    const o = this.o, e = this.engine;
    this.layout = layoutText(o);
    this.inkGlyphs = this.layout.glyphs.filter((g) => !g.space);
    this.count = this.inkGlyphs.length;
    const fm = fontMeasure(o.font, { kerning: o.kerning });
    const sdf = o.mode !== 'bitmap';
    const spread = this.spread = this.spreadNeeded();
    const pad = sdf ? spread + 1 : 2;
    // shelf-pack one cell per distinct character: the ink box rounded out, plus padding
    const cells = new Map(); let x = 0, y = 0, rowH = 0, maxW = 0;
    for (const g of this.inkGlyphs) {
      if (cells.has(g.ch)) continue;
      const m = fm.measure(g.ch);
      const left = Math.ceil(m.left ?? 0), right = Math.ceil(m.right ?? m.width), asc = Math.ceil(m.ascent ?? fm.ascent), desc = Math.ceil(m.descent ?? 0);
      const w = Math.max(1, left + right) + 2 * pad, h = Math.max(1, asc + desc) + 2 * pad;
      if (x + w > 2048 && x > 0) { x = 0; y += rowH; rowH = 0; }
      cells.set(g.ch, { x, y, w, h, left, asc, pad }); x += w; rowH = Math.max(rowH, h); maxW = Math.max(maxW, x);
    }
    const W = Math.max(1, maxW), H = Math.max(1, y + rowH);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: o.pixelated });
    ctx.font = o.font; ctx.fontKerning = 'none'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
    for (const [ch, c] of cells) ctx.fillText(ch, c.x + c.pad + c.left, c.y + c.pad + c.asc);
    if (o.pixelated) harden(ctx, W, H, [255, 255, 255]);
    this.atlas?.destroy(); this.sdf?.destroy();
    this.atlas = new Texture(e, { label: `${this.label}/atlas`, width: W, height: H, format: 'rgba8unorm', usage: USAGE });
    this.atlas.upload(canvas);
    this.sdf = sdf ? jumpFloodSDF(e, this.atlas, { spread, channel: 'alpha', label: `${this.label}/atlas-sdf` }) : null;
    this.cells = cells; this.atlasSize = [W, H];
    // instances: REGIONS slices, each with its guard header
    this.regionBytes = Math.ceil((GUARD_BYTES + Math.max(1, this.count) * GLYPH_FLOATS * 4) / 256) * 256;
    this.buf?.destroy();
    this.buf = new Buffer(e, { label: `${this.label}/instances`, size: this.regionBytes * REGIONS, usage: B.STORAGE | B.COPY_DST });
    this.data = new Float32Array(Math.max(1, this.count) * GLYPH_FLOATS);
    this._bg = null;
    // every ink glyph's rest centre (block px) and atlas rectangle
    this.rest = this.inkGlyphs.map((g) => { const c = cells.get(g.ch); const x0 = g.x - c.left - c.pad, y0 = g.y - c.asc - c.pad; return { cx: x0 + c.w / 2, cy: y0 + c.h / 2, w: c.w, h: c.h, uv: [c.x / W, c.y / H, (c.x + c.w) / W, (c.y + c.h) / H] }; });
  }
  // target px per layout (atlas) px along x and y: the box fit's, the grown ink filling the box, or scale × stretch
  fitScales() {
    const o = this.o, bs = +o.scale || 0;
    if (!o.box) return [(o.stretch?.[0] ?? 1) * bs, (o.stretch?.[1] ?? 1) * bs];
    const [x0, y0, x1, y1] = o.box, ink = this.layout.ink, g = +o.grow || 0;
    const w = x1 - x0 - 2 * g, h = y1 - y0 - 2 * g;
    if (!(w > 0 && h > 0)) throw new Error(`glyphLayer "${this.label}": grow ${g} px leaves no room in the box ${JSON.stringify(o.box)} (${x1 - x0} × ${y1 - y0} px)`);
    return [w / Math.max(ink[2] - ink[0], 1e-6) * bs, h / Math.max(ink[3] - ink[1], 1e-6) * bs];
  }
  // the atlas px the distance field must reach. The spread asked for, or the default from outline and glow; a grow raises it
  // to what the grown edge with its outline and glow needs at the drawn size: screen px over the smallest target px per atlas
  // px (a 400 px face fitted to a 40 px box needs ten times the reach), in steps of 8 so a driver growing the letters
  // rebuilds a few times, not every frame
  spreadNeeded() {
    const o = this.o, grow = Math.abs(+o.grow || 0);
    const asked = o.spread ?? Math.min(64, Math.max(6, o.outline + 2, o.glow * 3) / Math.max(+o.scale || 1, 0.25) + 2);
    if (!grow) return Math.max(2, Math.round(asked));
    const [sx, sy] = this.fitScales(), k = Math.max(Math.min(Math.abs(sx), Math.abs(sy)), 1 / 64);
    const need = (grow + Math.max(o.outline + 2, o.glow * 3, 2)) / k + 2;
    return Math.max(2, Math.round(need > asked ? Math.min(SPREAD_MAX, Math.ceil(need / 8) * 8) : asked));
  }
  // numbers change per frame without rebuilding; text / font / mode / spread rebuild, and so does a grow the field no longer
  // reaches (with its outline, glow and fit)
  set(partial = {}) {
    let rebuild = false;
    for (const k of GEOMETRY_KEYS) {
      if (!(k in partial)) continue;
      const a = partial[k], b = this.o[k];
      if (a !== b && (typeof a !== 'object' || a === null || JSON.stringify(a) !== JSON.stringify(b))) { rebuild = true; break; }
    }
    Object.assign(this.o, partial);
    if (rebuild || (this.sdf && +this.o.grow && this.spreadNeeded() > this.spread)) this.build();
    return this;
  }
  // per-glyph override by ink-glyph number: { offset: [dx, dy], rotate (deg), scale, color, opacity }
  glyph(k, over) { this.overrides[k] = over ? { ...(this.overrides[k] ?? {}), ...over } : null; return this; }
  // a function (glyph, k, n, t) → override, called for every glyph every frame (code pieces)
  each(fn) { this.eachFn = fn; return this; }

  // the instance data for this frame (target px)
  instances(tw, th) {
    const o = this.o, n = this.count, L = this.layout, t = this.engine.clock ?? { time: 0, phase: 0, frame: 0 };
    let pos = o.position ?? [tw / 2, th / 2], anchor = [L.width * (o.anchor?.[0] ?? 0.5), L.height * (o.anchor?.[1] ?? 0.5)];
    const bs = +o.scale || 0, br = (+o.rotate || 0) * DEG, cb = Math.cos(br), sb = Math.sin(br);
    const [sx, sy] = this.fitScales();
    if (o.box) {   // the ink box onto the rectangle: centre on centre, stretched to its size (less the grow on every side)
      const [x0, y0, x1, y1] = o.box, ink = L.ink;
      anchor = [(ink[0] + ink[2]) / 2, (ink[1] + ink[3]) / 2]; pos = [(x0 + x1) / 2, (y0 + y1) / 2];
    }
    const base = linearColor(o.color, [1, 1, 1]), pal = o.palette?.length ? o.palette.map((c) => linearColor(c)) : null;
    const motions = Array.isArray(o.motion) ? o.motion : o.motion ? [o.motion] : [];
    const listed = Array.isArray(o.glyphs) ? o.glyphs : o.glyphs && typeof o.glyphs === 'object' ? o.glyphs : null;
    const d = this.data, out = [];
    for (let k = 0; k < n; k++) {
      const g = this.rest[k], m = { dx: 0, dy: 0, rot: 0, scale: 1, opacity: 1 };
      for (const mo of motions) { const f = MOTIONS[mo?.type]; if (!f) throw new Error(`glyphLayer: unknown motion "${mo?.type}" (known: ${Object.keys(MOTIONS).join(', ')})`); f(mo, k, n, g, L, t, m); }
      const ov = [listed?.[k], this.overrides[k], this.eachFn?.(this.inkGlyphs[k], k, n, t)];
      let col = pal ? pal[k % pal.length] : base;
      for (const v of ov) {
        if (!v) continue;
        if (v.offset) { m.dx += v.offset[0] ?? 0; m.dy += v.offset[1] ?? 0; }
        if (v.rotate != null) m.rot += v.rotate; if (v.scale != null) m.scale *= v.scale; if (v.opacity != null) m.opacity *= v.opacity;
        if (v.color != null) col = linearColor(v.color);
      }
      const lx = (g.cx + m.dx - anchor[0]) * sx, ly = (g.cy + m.dy - anchor[1]) * sy;
      const px = pos[0] + cb * lx - sb * ly, py = pos[1] + sb * lx + cb * ly;
      const rot = br + m.rot * DEG, a = (o.opacity ?? 1) * m.opacity, i = k * GLYPH_FLOATS;
      d[i] = px; d[i + 1] = py; d[i + 2] = g.w; d[i + 3] = g.h; d[i + 4] = rot; d[i + 5] = m.scale; d[i + 6] = sx; d[i + 7] = sy;
      d[i + 8] = col[0]; d[i + 9] = col[1]; d[i + 10] = col[2]; d[i + 11] = a;
      d[i + 12] = g.uv[0]; d[i + 13] = g.uv[1]; d[i + 14] = g.uv[2]; d[i + 15] = g.uv[3];
      out.push({ k, ch: this.inkGlyphs[k].ch, centre: [px, py], size: [g.w * Math.abs(sx * m.scale), g.h * Math.abs(sy * m.scale)], rotate: rot / DEG, opacity: a });
    }
    this.lastRects = out;
    return d;
  }
  // the glyph quads of the last render (target px): { k, ch, centre, size, rotate, opacity } — emitter regions, hit tests
  rects() { return this.lastRects ?? []; }

  pipeline(format, blend) {
    const e = this.engine;
    this.layoutGPU ??= e.layouts.get([{ buffer: 'read-only-storage', dynamic: true, visibility: 'vertex', minSize: GUARD_BYTES + 64 },
      { texture: 'float', visibility: 'fragment' }, { sampler: 'filtering', visibility: 'fragment' }, { buffer: 'uniform', dynamic: true, visibility: 'all', minSize: LAYER_PACK.size }], 'glyphs/layout');
    return e.shaders.renderPipeline({ label: 'glyphs', layouts: [this.layoutGPU], vertex: { src: GLYPH_WGSL, entry: 'vs' },
      fragment: { entry: 'fs', targets: [{ format, blend: blend === 'min' ? BLEND_MIN : Blend[blend] ?? Blend.premultiplied }] } });
  }

  // render(graph, { target, load: 'load' | 'clear', clear: { r, g, b, a }, white }) → target. `load` decides; without
  // it a given `clear` colour clears first, otherwise the glyphs draw over what is there. `clear` is only the colour.
  // output 'distance': a clearing load clears to GLYPH_FAR whatever `clear` says (the layer holds distances, not colour)
  render(graph, { target, load = null, clear = null, white = false, name = null } = {}) {
    if (!target) throw new Error('glyphLayer.render: `target` (a colour handle) is required');
    const e = this.engine, o = this.o;
    if (o.output !== 'coverage' && o.output !== 'distance') throw new Error(`glyphLayer: output "${o.output}" (coverage | distance)`);
    const distance = o.output === 'distance' && !white;
    if (distance && !this.sdf) throw new Error(`glyphLayer "${this.label}": output 'distance' needs mode 'sdf' (a bitmap layer has no distance field)`);
    if (+o.grow && !this.sdf) throw new Error(`glyphLayer "${this.label}": grow needs mode 'sdf' (a bitmap layer has no distance field to grow along)`);
    const tw = target.width, th = target.height;
    if (this._frame !== e.frameIndex) { this._frame = e.frameIndex; this._calls = 0; }
    const region = this._calls++ % REGIONS;
    const data = this.instances(tw, th);
    if (this.count) e.device.queue.writeBuffer(this.buf.gpu, region * this.regionBytes + GUARD_BYTES, data.buffer, data.byteOffset, this.count * GLYPH_FLOATS * 4);
    const u = e.uniform(LAYER_PACK.size);
    const sdf = !!this.sdf && !white;
    LAYER_PACK.write(u.f32, { res: [tw, th], mode: this.sdf ? 1 : 0, fill: white ? 1 : o.fill, outline: white ? 0 : (o.outline ?? 0), softness: o.softness ?? 0,
      glow: sdf ? (o.glow ?? 0) : 0, glowStrength: o.glowStrength ?? 1, spread: this.spread, white: white ? 1 : 0, distance: distance ? 1 : 0, gamma: !white && o.gamma === 'srgb' ? 1 : 0, grow: +o.grow || 0,
      outlineColor: [...linearColor(o.outlineColor, [0, 0, 0]), 1], glowColor: [...linearColor(o.glowColor ?? o.color, [1, 1, 1]), 1] }, u.u32);
    const format = target.format ?? target.desc?.format;
    const blend = distance ? 'min' : white ? 'premultiplied' : (o.blend === 'additive' ? 'additive' : 'premultiplied');
    const far = { r: GLYPH_FAR, g: GLYPH_FAR, b: GLYPH_FAR, a: 1 };
    graph.pass(name ?? `glyphs: ${this.label}${white ? ' mask' : distance ? ' distance' : ''}`, { color: [{ handle: target, load: load ?? (clear ? 'clear' : 'load'), clear: distance ? far : clear ?? { r: 0, g: 0, b: 0, a: 0 } }] }, (pass) => {
      if (!this.count) return;
      pass.setPipeline(this.pipeline(format, blend));
      const key = `${e.bindGeneration}|${this.sdf ? 's' : 'b'}|${o.pixelated}`;
      if (!this._bg || this._bgKey !== key) {
        this._bg = makeBindGroup(e, this.layoutGPU, [{ buffer: this.buf, offset: 0, size: this.regionBytes }, this.sdf?.texture ?? this.atlas,
          o.pixelated && !this.sdf ? e.samplers.nearest : e.samplers.linear, { buffer: e.uniforms.buf, offset: 0, size: LAYER_PACK.size }], `${this.label}/bg`);
        this._bgKey = key;
      }
      pass.setBindGroup(0, this._bg, [region * this.regionBytes, u.offset]);
      pass.draw(6, this.count);
      e.stats.draws++;
    });
    return target;
  }
  // the glyphs in white, no outline or glow: a mask for particle emitters (shape 'texture') or jumpFlood
  renderMask(graph, target, opts = {}) { return this.render(graph, { target, white: true, ...opts }); }
  describe() { return { type: 'glyphs', ...JSON.parse(JSON.stringify(this.o)), glyphCount: this.count, width: this.layout.width, height: this.layout.height, lines: this.layout.lines.map((l) => l.text) }; }
  destroy() { this.atlas?.destroy(); this.sdf?.destroy(); this.buf?.destroy(); }
}
