// Text as textures: Canvas2D draws it, the GPU samples it. textTexture() for titles, captions and
// numbers (multi-line, re-rendered in place with upload()), glyphAtlas() + asciiPass() for the
// ASCII-art family (luma per cell → a glyph), textOverlay() to composite a text texture on a frame.
//
// Colour: the textures are rgba8unorm holding exactly what the canvas drew — display-referred sRGB
// with straight alpha. TEXT_WGSL's text_sample() linearises on the way in; the alpha is coverage.
// Not here yet: textToSDF (signed-distance text for crisp scaling, outlines and glow) — a follow-up.

import { Texture, TextureUsage as T } from './resources.js';
import { screenPass } from './post.js';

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
