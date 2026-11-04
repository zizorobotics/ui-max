// Pixels: pixel art as data, drawn with exact integer scaling.
//
//   const art = pixels(engine, {
//     stage: [506, 506], ink: '#000000', paper: '#ffffff',
//     sprites: [
//       { scale: 3, origin: [0, 0], draw: [                                        // a house on a 3 px grid
//           { rect: [33, 2, 80, 67], vars: { u: 'x + 2*y' },                        // a roof as a process: a running bond
//             where: 'u >= 86 && (u % 8 >= 6 || x == 33 || x % 10 == (floor(u / 8) % 2 ? 3 : 9))' },
//           { runs: { '75': [[33, 37], [49, 59]], '76-77': [[33, 39], 49] }, mirror: 83.5 },   // and its mirror image
//           { rect: [82, 3, 85, 43], color: 'paper' } ] },
//       { scale: 4, origin: [55, 363], rows: ['..####..', '.#....#.'] },             // a prop on its own 4 px grid
//     ] });
//   art.render(graph, { target: hdr });
//   art.set({ sprites: [...] })        // origins, frames, flips, opacity, colours: every frame, nothing re-drawn
//
// Each sprite is an index grid (one byte per art pixel) on the GPU; a quad per sprite looks every document pixel up
// by integer division (never through a sampler), so a 3 px grid is exactly 3 px, at its own origin, beside a 4 px
// grid with another phase. Colours live in a palette: `ink`, `paper`, the `palette` list and the legend are slots
// whose colours can move every frame without redrawing anything.
//
// Grids are in art pixels, x right, y down, from the sprite's origin; rects and runs are inclusive. Pure parts (the
// rasterizer) run in node: tests/unit/systems.test.mjs.

import { BufferUsage } from './resources.js';
import { rgba } from './strokes.js';
import { compileExpr } from './drivers.js';
import { GuardedBuffer, SHAPE_BLENDS } from './shapes.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// ---- colours: slots in one palette (0 = transparent) -------------------------------------------------------------
export const DEFAULT_LEGEND = { '#': 'ink', X: 'ink', x: 'ink', '@': 'ink', o: 'paper', O: 'paper', '-': 'paper', '.': 'none', ' ': 'none', _: 'none' };
const SLOT_INK = 1, SLOT_PAPER = 2, FIRST_FREE = 3;
// token → { slot } | { skip: true }: 'ink' | 'paper' | 'none' (leave what is there) | 'clear' (paint transparency) |
// a palette index | '#hex' | [r, g, b(, a)] (linear)
class Slots {
  constructor(palette = []) { this.palette = palette; this.byKey = new Map(); this.colors = []; this.next = FIRST_FREE + palette.length; }
  slotOf(token, where, key = null) {
    if (token == null || token === 'none' || token === false) return { skip: true };
    if (token === 'clear' || token === 'erase') return { slot: 0 };
    if (token === 'ink') return { slot: SLOT_INK };
    if (token === 'paper') return { slot: SLOT_PAPER };
    if (isNum(token)) {
      if (!isInt(token) || token < 0 || token >= this.palette.length) throw new Error(`${where}: palette index ${token} is not in the palette (${this.palette.length} colours)`);
      return { slot: FIRST_FREE + token };
    }
    const k = key ?? JSON.stringify(token);
    if (!this.byKey.has(k)) {
      try { rgba(token); } catch (e) { throw new Error(`${where}: ${e.message.replace(/^strokes: /, '')} (or ink, paper, none, clear, a palette index)`); }
      if (this.next > 255) throw new Error(`${where}: more than 252 colours in one pixels system`);
      this.byKey.set(k, this.next); this.colors[this.next] = token; this.next++;
    }
    return { slot: this.byKey.get(k) };
  }
}

// ---- the rasterizer: elements → pixels ---------------------------------------------------------------------------
const ELEMENT_KEYS = ['rows', 'at', 'legend', 'runs', 'rect', 'rects', 'pixels', 'lines', 'line', 'where', 'vars', 'else', 'color', 'mirror', 'mirrorY', 'copies', 'shift', 'note', 'id'];
const DRAW_KEYS = ['rows', 'runs', 'rect', 'rects', 'pixels', 'lines', 'line', 'where'];
const rangeOf = (r, where) => {
  if (isInt(r)) return [r, r];
  if (Array.isArray(r) && r.length === 2 && isInt(r[0]) && isInt(r[1])) return r[0] <= r[1] ? r : [r[1], r[0]];
  throw new Error(`${where}: a run is a column or [from, to] (inclusive, whole art pixels), got ${JSON.stringify(r)}`);
};
const rowKey = (k, where) => {
  const m = /^\s*(-?\d+)\s*(?:(?:-|\.\.|–)\s*(-?\d+))?\s*$/.exec(k);
  if (!m) throw new Error(`${where}: a runs key is a row "75" or rows "76-77", got "${k}"`);
  const a = +m[1], b = m[2] != null ? +m[2] : a;
  return a <= b ? [a, b] : [b, a];
};
const rect4 = (r, where) => { if (Array.isArray(r) && r.length === 4 && r.every(isInt)) return [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])]; throw new Error(`${where} must be [x0, y0, x1, y1] (inclusive corners, whole art pixels), got ${JSON.stringify(r)}`); };
// Bresenham: every pixel of a 1-pixel line between two pixel centres
function bresenham(x0, y0, x1, y1, put) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (let guard = 0; guard < 1e7; guard++) {
    put(x, y);
    if (x === x1 && y === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}
const exprCache = new Map();
const compiled = (src, where) => {
  if (typeof src !== 'string') throw new Error(`${where} must be an expression string, got ${JSON.stringify(src)}`);
  if (!exprCache.has(src)) { try { exprCache.set(src, compileExpr(src)); } catch (e) { throw new Error(`${where}: ${e.message}`); } }
  return exprCache.get(src);
};

// paint one element: put(x, y, slot) for every pixel it sets, its mirror images and copies. bounds: true only reports
// the extent (an expression's region instead of evaluating it)
function paintElement(el, where, slots, legend, put, { bounds = false, frame = 0 } = {}) {
  if (!el || typeof el !== 'object' || Array.isArray(el)) throw new Error(`${where} must be an element object (rows, runs, rect, rects, pixels, lines or where), got ${JSON.stringify(el)}`);
  for (const k of Object.keys(el)) if (!ELEMENT_KEYS.includes(k)) throw new Error(`${where}: unknown key "${k}" (an element takes ${ELEMENT_KEYS.join(', ')})`);
  if (!DRAW_KEYS.some((k) => k in el)) throw new Error(`${where}: draws nothing (give it rows, runs, rect, rects, pixels, lines or where)`);
  const offsets = [[0, 0], ...(el.shift ? [el.shift] : []), ...list(el.copies)].map((o, i) => { if (Array.isArray(o) && o.length === 2 && o.every(isInt)) return o; throw new Error(`${where}.${i ? 'copies' : 'shift'}: [dx, dy] in whole art pixels, got ${JSON.stringify(o)}`); });
  const mx = el.mirror, my = el.mirrorY;
  if (mx != null && !(isNum(mx) && Number.isInteger(mx * 2))) throw new Error(`${where}.mirror: the column to mirror about (a whole or half art pixel, e.g. 83.5), got ${JSON.stringify(mx)}`);
  if (my != null && !(isNum(my) && Number.isInteger(my * 2))) throw new Error(`${where}.mirrorY: the row to mirror about, got ${JSON.stringify(my)}`);
  const emit = (x, y, slot) => {
    for (const [dx, dy] of offsets) {
      const px = x + dx, py = y + dy;
      put(px, py, slot);
      if (mx != null) put(2 * mx - px, py, slot);
      if (my != null) put(px, 2 * my - py, slot);
      if (mx != null && my != null) put(2 * mx - px, 2 * my - py, slot);
    }
  };
  const color = slots.slotOf(el.color ?? 'ink', `${where}.color`);
  const legendOf = { ...legend, ...(el.legend ?? {}) };
  const charSlot = new Map();
  if (el.rows) {
    const rows = list(el.rows), at = el.at ?? [0, 0];
    if (!Array.isArray(at) || at.length !== 2 || !at.every(isInt)) throw new Error(`${where}.at: [x, y] in whole art pixels, got ${JSON.stringify(at)}`);
    // a block of rows is its whole rectangle, blank characters included (a flip or a tile works on what was drawn)
    if (bounds && rows.length) { const wmax = Math.max(1, ...rows.map((l) => (typeof l === 'string' ? [...l].length : 1))); emit(at[0], at[1], 0); emit(at[0] + wmax - 1, at[1] + rows.length - 1, 0); }
    rows.forEach((line, r) => {
      if (typeof line !== 'string') throw new Error(`${where}.rows[${r}] must be a string of legend characters, got ${JSON.stringify(line)}`);
      [...line].forEach((ch, c) => {
        if (!charSlot.has(ch)) {
          let token = legendOf[ch];
          if (token === undefined && slots.palette.length && /^[0-9a-z]$/i.test(ch) && parseInt(ch, 36) < slots.palette.length) token = parseInt(ch, 36);
          if (token === undefined) throw new Error(`${where}.rows[${r}]: "${ch}" is not in the legend (${Object.keys(legendOf).map((k) => JSON.stringify(k)).join(' ')}); add it: "legend": { "${ch}": "#rrggbb" }`);
          charSlot.set(ch, slots.slotOf(token, `${where} legend "${ch}"`, isNum(token) ? null : `legend:${ch}:${JSON.stringify(token)}`));
        }
        const s = charSlot.get(ch);
        if (!s.skip) emit(at[0] + c, at[1] + r, s.slot);
      });
    });
  }
  if (color.skip) return;
  const slot = color.slot;
  if (el.runs) {
    if (typeof el.runs !== 'object' || Array.isArray(el.runs)) throw new Error(`${where}.runs: { "row": [runs], "row0-row1": [runs] }, got ${JSON.stringify(el.runs)}`);
    for (const [k, runs] of Object.entries(el.runs)) {
      const [y0, y1] = rowKey(k, `${where}.runs`);
      for (const run of list(runs)) { const [a, b] = rangeOf(run, `${where}.runs["${k}"]`); for (let y = y0; y <= y1; y++) for (let x = a; x <= b; x++) emit(x, y, slot); }
    }
  }
  const rects = [...(el.rect && !el.where ? [el.rect] : []), ...list(el.rects)];
  rects.forEach((r, i) => { const [x0, y0, x1, y1] = rect4(r, `${where}.rect${el.rects ? `s[${i}]` : ''}`); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) emit(x, y, slot); });
  list(el.pixels).forEach((p, i) => { if (!Array.isArray(p) || p.length !== 2 || !p.every(isInt)) throw new Error(`${where}.pixels[${i}]: [x, y] whole art pixels, got ${JSON.stringify(p)}`); emit(p[0], p[1], slot); });
  [...(el.line ? [el.line] : []), ...list(el.lines)].forEach((l, i) => { const [x0, y0, x1, y1] = Array.isArray(l) && l.length === 4 && l.every(isInt) ? l : (() => { throw new Error(`${where}.line${el.lines ? `s[${i}]` : ''}: [x0, y0, x1, y1] whole art pixels, got ${JSON.stringify(l)}`); })(); bresenham(x0, y0, x1, y1, (x, y) => emit(x, y, slot)); });
  if (el.where != null) {
    if (!el.rect) throw new Error(`${where}: "where" paints inside a region: give it "rect": [x0, y0, x1, y1]`);
    const [x0, y0, x1, y1] = rect4(el.rect, `${where}.rect`);
    if (bounds) { emit(x0, y0, slot); emit(x1, y1, slot); emit(x0, y1, slot); emit(x1, y0, slot); return; }
    const test = compiled(el.where, `${where}.where`);
    const vars = Object.entries(el.vars ?? {}).map(([n, src]) => [n, compiled(src, `${where}.vars.${n}`)]);
    const other = el.else != null ? slots.slotOf(el.else, `${where}.else`) : { skip: true };
    const env = { x: 0, y: 0, w: x1 - x0 + 1, h: y1 - y0 + 1, frame };
    const scope = { get: (n) => { if (n in env) return env[n]; throw new Error(`${where}: unknown name "${n}" (x, y, w, h, frame${vars.length ? `, ${vars.map((v) => v[0]).join(', ')}` : ''})`); } };
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      env.x = x; env.y = y;
      for (const [n, f] of vars) env[n] = f(scope);
      if (test(scope)) emit(x, y, slot); else if (!other.skip) emit(x, y, other.slot);
    }
  }
}

// one sprite (all its frames) → { w, h, x0, y0 (the grid's top-left in art px), frames: [Uint8Array w × h] }
const SPRITE_KEYS = ['scale', 'origin', 'size', 'draw', 'frames', 'frame', 'mirror', 'mirrorY', 'flipX', 'flipY', 'tile', 'opacity', 'visible', 'legend', 'id', 'note', ...DRAW_KEYS, 'at', 'vars', 'else', 'color', 'copies', 'shift'];
export function rasterSprite(sp, where, slots, legend = DEFAULT_LEGEND) {
  for (const k of Object.keys(sp)) if (!SPRITE_KEYS.includes(k)) throw new Error(`${where}: unknown key "${k}" (a sprite takes ${SPRITE_KEYS.join(', ')})`);
  for (const k of ['mirror', 'mirrorY']) if (sp[k] != null && !(isNum(sp[k]) && Number.isInteger(sp[k] * 2))) throw new Error(`${where}.${k}: the ${k === 'mirror' ? 'column' : 'row'} to mirror about (a whole or half art pixel, e.g. 83.5), got ${JSON.stringify(sp[k])}`);
  const lg = { ...legend, ...(sp.legend ?? {}) };
  // the elements of each frame: "frames" (each a list of elements or one element), else "draw", else the sprite itself
  // (its rows, runs … as one element; a mirror written on the sprite is the sprite's own)
  const own = DRAW_KEYS.some((k) => k in sp) ? [Object.fromEntries(Object.entries(sp).filter(([k]) => ELEMENT_KEYS.includes(k) && !['legend', 'id', 'note', 'mirror', 'mirrorY'].includes(k)))] : [];
  const frames = sp.frames != null ? list(sp.frames).map((f) => list(Array.isArray(f) ? f : f?.draw ?? f)) : [[...list(sp.draw), ...own]];
  if (!frames.length || frames.every((f) => !f.length)) throw new Error(`${where}: draws nothing (rows, runs, rect(s), pixels, lines, where, or a "draw" list)`);
  // the extent: every element's bounds, its mirrors and copies, the sprite's own mirror
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
  frames.forEach((els, f) => els.forEach((el, i) => paintElement(el, `${where}${sp.frames ? `.frames[${f}]` : '.draw'}[${i}]`, slots, lg, grow, { bounds: true, frame: f })));
  if (sp.size) {
    if (!Array.isArray(sp.size) || sp.size.length !== 2 || !sp.size.every((v) => isInt(v) && v > 0)) throw new Error(`${where}.size: [w, h] whole art pixels, got ${JSON.stringify(sp.size)}`);
    x0 = 0; y0 = 0; x1 = sp.size[0] - 1; y1 = sp.size[1] - 1;
  } else {
    if (x0 === Infinity) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }
    x0 = Math.min(x0, 0); y0 = Math.min(y0, 0);
    if (sp.mirror != null) { x1 = Math.max(x1, 2 * sp.mirror - x0); x0 = Math.min(x0, 2 * sp.mirror - x1); }
    if (sp.mirrorY != null) { y1 = Math.max(y1, 2 * sp.mirrorY - y0); y0 = Math.min(y0, 2 * sp.mirrorY - y1); }
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w * h * frames.length > 64e6) throw new Error(`${where}: ${w} × ${h} art pixels × ${frames.length} frames is too big for one sprite`);
  const grids = frames.map((els, f) => {
    const g = new Uint8Array(w * h);
    const put = (x, y, slot) => { const gx = x - x0, gy = y - y0; if (gx >= 0 && gy >= 0 && gx < w && gy < h) g[gy * w + gx] = slot; };
    els.forEach((el, i) => paintElement(el, `${where}${sp.frames ? `.frames[${f}]` : '.draw'}[${i}]`, slots, lg, put, { frame: f }));
    // the sprite's own mirror: everything past the axis is the mirror image of what is before it
    if (sp.mirror != null) {
      const c = sp.mirror;
      for (let y = 0; y < h; y++) for (let gx = 0; gx < w; gx++) { const x = gx + x0, m = 2 * c - x; if (m > x) { const mg = m - x0; if (mg >= 0 && mg < w) g[y * w + mg] = g[y * w + gx]; } }
    }
    if (sp.mirrorY != null) {
      const c = sp.mirrorY;
      for (let gy = 0; gy < h; gy++) { const y = gy + y0, m = 2 * c - y; if (m > y) { const mg = m - y0; if (mg >= 0 && mg < h) g.copyWithin(mg * w, gy * w, gy * w + w); } }
    }
    return g;
  });
  return { w, h, x0, y0, frames: grids };
}

// ---- the whole system as data → GPU-ready arrays ------------------------------------------------------------------
const DISPLAY_KEYS = ['origin', 'scale', 'frame', 'flipX', 'flipY', 'tile', 'opacity', 'visible'];
const displayless = (sp) => JSON.stringify(sp, (k, v) => (DISPLAY_KEYS.includes(k) ? undefined : v));
export const PIXELS_DEFAULTS = { stage: null, ink: '#ffffff', paper: '#000000', palette: [], legend: {}, sprites: null, blend: 'over', format: 'rgba16float' };

export function spritesOf(opts) {
  if (opts.sprites != null) return list(opts.sprites);
  // the system itself is one sprite (its mirror is the sprite's: the right half reproduces the left)
  const own = Object.fromEntries(Object.entries(opts).filter(([k]) => SPRITE_KEYS.includes(k) && k !== 'legend'));
  return [own];
}
// a raster cache that survives frames: grids keyed by the sprite's drawing (display values left out) and colour slots
// that keep their numbers, so an unchanged sprite is never rasterized again
export function pixelsCache() { return { grids: new Map(), slots: null, paletteKey: '' }; }
// rasterize what changed, resolve the palette → { sprites, colors, slots, rastered }
export function buildPixels(opts, cache = pixelsCache()) {
  const palette = list(opts.palette);
  const legend = { ...DEFAULT_LEGEND, ...(opts.legend ?? {}) };
  const paletteKey = `${palette.length}|${JSON.stringify(legend)}`;
  if (!cache.slots || cache.paletteKey !== paletteKey || cache.slots.next > 240) { cache.slots = new Slots(palette); cache.grids.clear(); cache.paletteKey = paletteKey; }
  const slots = cache.slots;
  slots.palette = palette;
  let rastered = 0;
  const used = new Set();
  const sprites = spritesOf(opts).map((sp, i) => {
    if (!sp || typeof sp !== 'object') throw new Error(`sprites[${i}] must be an object, got ${JSON.stringify(sp)}`);
    const where = `sprites[${i}]${sp.id ? ` "${sp.id}"` : ''}`;
    const key = displayless(sp);
    let r = cache.grids.get(key);
    if (!r) { r = rasterSprite(sp, where, slots, legend); cache.grids.set(key, r); rastered++; }
    used.add(key);
    return { spec: sp, where, ...r };
  });
  for (const k of [...cache.grids.keys()]) if (!used.has(k)) cache.grids.delete(k);   // a sprite edited every frame must not grow it
  const colors = new Float32Array(256 * 4);
  try {
    colors.set(rgba(opts.ink ?? PIXELS_DEFAULTS.ink), SLOT_INK * 4); colors.set(rgba(opts.paper ?? PIXELS_DEFAULTS.paper), SLOT_PAPER * 4);
    palette.forEach((c, i) => colors.set(rgba(c), (FIRST_FREE + i) * 4));
    slots.colors.forEach((c, slot) => { if (c != null) colors.set(rgba(c), slot * 4); });
  } catch (e) { throw new Error(`pixels: ${e.message.replace(/^strokes: /, '')}`); }
  return { sprites, colors, slots: slots.next, rastered };
}

// display records for the sprites (16 floats each) and the packed index data (4 indices per word)
export const SPRITE_FLOATS = 16;
export function packPixels(built) {
  let words = 0;
  const layout = built.sprites.map((s) => { const n = s.w * s.h * s.frames.length, at = words * 4; words += Math.ceil(n / 4); return at; });
  const data = new Uint32Array(Math.max(1, words));
  const bytes = new Uint8Array(data.buffer);
  built.sprites.forEach((s, i) => { let o = layout[i]; for (const f of s.frames) { bytes.set(f, o); o += f.length; } });
  const rec = new Float32Array(Math.max(1, built.sprites.length) * SPRITE_FLOATS), recU = new Uint32Array(rec.buffer);
  let n = 0;
  built.sprites.forEach((s, i) => {
    const sp = s.spec;
    if (sp.visible === false || sp.visible === 0) return;
    const scale = sp.scale ?? 1, origin = sp.origin ?? [0, 0];
    if (!(isNum(scale) && scale > 0)) throw new Error(`${s.where}.scale: document px per art pixel (> 0), got ${JSON.stringify(scale)}`);
    if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(isNum)) throw new Error(`${s.where}.origin: [x, y] document px, got ${JSON.stringify(origin)}`);
    const tile = sp.tile == null ? [1, 1] : Array.isArray(sp.tile) ? sp.tile : [sp.tile, sp.tile];
    if (!tile.every((v) => isInt(v) && v >= 1)) throw new Error(`${s.where}.tile: [nx, ny] whole copies ≥ 1, got ${JSON.stringify(sp.tile)}`);
    const frames = s.frames.length, frame = (((Math.floor(sp.frame ?? 0) % frames) + frames) % frames);
    const o = n * SPRITE_FLOATS;
    rec.set([origin[0] + s.x0 * scale, origin[1] + s.y0 * scale, scale, sp.opacity ?? 1], o);
    recU.set([s.w, s.h, layout[i] + frame * s.w * s.h, (sp.flipX ? 1 : 0) | (sp.flipY ? 2 : 0)], o + 4);
    recU.set([tile[0], tile[1], 0, 0], o + 8);
    n++;
  });
  return { records: rec.subarray(0, Math.max(1, n) * SPRITE_FLOATS), count: n, data };
}

// ---- WGSL ----------------------------------------------------------------------------------------------------------
const PIX_U = 16;
export const PIXELS_WGSL = /* wgsl */ `
struct PixU { tsize: vec2f, scale: f32, pad: f32 };
@group(0) @binding(0) var<uniform> U: PixU;
struct Sprite { at: vec4f, grid: vec4u, tile: vec4u, pad: vec4f };   // at: origin (doc px), scale, opacity; grid: w, h, first index, flags
@group(0) @binding(1) var<storage, read> SP: array<Sprite>;
@group(0) @binding(2) var<storage, read> DATA: array<u32>;
@group(0) @binding(3) var<storage, read> PAL: array<vec4f>;
struct VOut { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) idx: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let s = SP[ii];
  let size = vec2f(f32(s.grid.x * s.tile.x), f32(s.grid.y * s.tile.y)) * s.at.z;
  let corner = vec2f(select(0.0, 1.0, (vi & 1u) == 1u), select(0.0, 1.0, (vi & 2u) == 2u));
  let p = (s.at.xy + corner * size) * U.scale;
  var o: VOut;
  o.pos = vec4f(p.x / U.tsize.x * 2.0 - 1.0, 1.0 - p.y / U.tsize.y * 2.0, 0.0, 1.0);
  o.idx = ii;
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let s = SP[i.idx];
  // the document pixel under this fragment, then the art pixel holding it: integer division, never a sampler
  let doc = floor(i.pos.xy / U.scale);
  let a = vec2i(floor((doc + 0.5 - s.at.xy) / s.at.z));
  let w = i32(s.grid.x);
  let h = i32(s.grid.y);
  if (a.x < 0 || a.y < 0 || a.x >= w * i32(s.tile.x) || a.y >= h * i32(s.tile.y)) { discard; }
  var g = vec2i(a.x % w, a.y % h);
  if ((s.grid.w & 1u) != 0u) { g.x = w - 1 - g.x; }
  if ((s.grid.w & 2u) != 0u) { g.y = h - 1 - g.y; }
  let k = s.grid.z + u32(g.y * w + g.x);
  let slot = (DATA[k >> 2u] >> ((k & 3u) * 8u)) & 255u;
  if (slot == 0u) { discard; }
  let c = PAL[slot];
  let al = c.a * s.at.w;
  return vec4f(c.rgb * al, al);
}
`;

export function pixels(engine, opts = {}) { return new Pixels(engine, opts); }

const SYSTEM_KEYS = [...Object.keys(PIXELS_DEFAULTS), ...SPRITE_KEYS, 'label', 'note'];
function checkSystemKeys(o, label) {
  for (const k of Object.keys(o)) if (!SYSTEM_KEYS.includes(k)) throw new Error(`${label}: unknown key "${k}" (pixels take ink, paper, palette, legend, sprites, blend, or one sprite's keys: ${SPRITE_KEYS.join(', ')})`);
}

export class Pixels {
  constructor(engine, opts = {}) {
    this.engine = engine;
    this.label = opts.label ?? 'pixels';
    checkSystemKeys(opts, this.label);
    this.opts = { ...PIXELS_DEFAULTS, ...opts };
    if (!(this.opts.blend in SHAPE_BLENDS)) throw new Error(`${this.label}: blend must be one of ${Object.keys(SHAPE_BLENDS).join(', ')}, got "${this.opts.blend}"`);
    this.layoutSpec = [{ buffer: 'uniform', dynamic: true, minSize: PIX_U }, { buffer: 'read-only-storage' }, { buffer: 'read-only-storage' }, { buffer: 'read-only-storage' }];
    this.layout = engine.layouts.get(this.layoutSpec, 'pixels/layout');
    this.spritesBuf = new GuardedBuffer(engine, `${this.label}/sprites`);
    this.dataBuf = new GuardedBuffer(engine, `${this.label}/data`);
    this.palBuf = new GuardedBuffer(engine, `${this.label}/palette`);
    this.cache = pixelsCache(); this.pipes = new Map(); this.module = null; this._bg = null; this._bgKey = '';
    this.rebuild(true);
    engine.onRestore?.(() => { this.pipes.clear(); this.module = null; this._bg = null; this.layout = engine.layouts.get(this.layoutSpec, 'pixels/layout'); this.upload(true); });
  }
  get stage() { return this.opts.stage ?? [this.engine.width, this.engine.height]; }

  // rasterize what changed (nothing, when only origins, frames, flips, opacity or colours moved), pack, upload
  rebuild(force = false) {
    this.built = buildPixels(this.opts, this.cache);
    // the index data moves when a grid was re-drawn or the sprites' order changed
    const grids = this.built.sprites.map((s) => s.frames);
    const same = !force && this._grids?.length === grids.length && grids.every((g, i) => g === this._grids[i]);
    this._grids = grids;
    this.upload(!same);
  }
  upload(data) {
    const p = packPixels(this.built);
    this.packed = p;
    this.spritesBuf.write(p.records);
    if (data) this.dataBuf.write(p.data);
    this.palBuf.write(this.built.colors);
    this.stats = { sprites: this.built.sprites.length, drawn: p.count, pixels: this.built.sprites.reduce((s, x) => s + x.w * x.h * x.frames.length, 0), colours: this.built.slots - 1 };
  }

  // every value may move every frame: origins, frames, flips, tiles and opacity are numbers on the GPU, colours re-fill
  // the palette, a changed drawing re-rasterizes only the sprites that changed
  set(partial = {}) {
    if (!partial) return this;
    checkSystemKeys(partial, this.label);
    this.opts = { ...this.opts, ...partial };
    this.rebuild();
    return this;
  }

  pipeline(format) {
    const blend = this.opts.blend, key = `${format}|${blend}`;
    let p = this.pipes.get(key);
    if (p) return p;
    const e = this.engine;
    this.module ??= e.shaders.module(PIXELS_WGSL, 'pixels');
    p = e.shaders.renderPipeline({ label: `pixels/${blend}`, layouts: [this.layout], vertex: { module: this.module, entry: 'vs', buffers: [] },
      fragment: { module: this.module, entry: 'fs', targets: [{ format, blend: SHAPE_BLENDS[blend] }] }, primitive: { topology: 'triangle-strip', cullMode: 'none' } });
    this.pipes.set(key, p);
    return p;
  }
  bindGroup() {
    const e = this.engine;
    const key = `${e.bindGeneration}|${this.spritesBuf.generation}|${this.dataBuf.generation}|${this.palBuf.generation}|${this.spritesBuf.bytes}|${this.dataBuf.bytes}`;
    if (this._bg && this._bgKey === key) return this._bg;
    this._bg = e.device.createBindGroup({ label: `${this.label}/bind`, layout: this.layout, entries: [
      { binding: 0, resource: { buffer: e.uniforms.gpu, offset: 0, size: PIX_U } },
      { binding: 1, resource: this.spritesBuf.binding() }, { binding: 2, resource: this.dataBuf.binding() }, { binding: 3, resource: this.palBuf.binding() },
    ] });
    this._bgKey = key;
    return this._bg;
  }

  draw(pass, { width, height, format = this.opts.format } = {}) {
    const e = this.engine, p = this.packed;
    if (!p.count) return;
    const W = width ?? e.width, H = height ?? e.height;
    if (e.uniforms.head + 512 > e.uniforms.size) throw new Error(`${this.label}: the uniform ring is full this frame`);
    const u = e.uniform(PIX_U);
    u.f32[0] = W; u.f32[1] = H; u.f32[2] = W / this.stage[0]; u.f32[3] = 0;
    e.device.queue.writeBuffer(e.uniforms.gpu, u.offset, e.uniforms.cpu, u.offset, u.size);
    pass.setPipeline(this.pipeline(format));
    pass.setBindGroup(0, this.bindGroup(), [u.offset]);
    pass.draw(4, p.count);
    e.stats.draws++;
  }
  render(graph, { target, load = 'load', clear = [0, 0, 0, 0], name = null } = {}) {
    if (!target) throw new Error(`${this.label}.render: needs { target } (a graph texture handle)`);
    const c = Array.isArray(clear) ? { r: clear[0] ?? 0, g: clear[1] ?? 0, b: clear[2] ?? 0, a: clear[3] ?? 1 } : clear;
    graph.pass(name ?? `pixels: ${this.label}`, { color: [{ handle: target, load, clear: c }] }, (pass) => this.draw(pass, { width: target.width, height: target.height, format: target.format }));
    return target;
  }
  describe() { return { type: 'pixels', stats: this.stats, sprites: this.built.sprites.map((s) => ({ where: s.where, size: [s.w, s.h], frames: s.frames.length, scale: s.spec.scale ?? 1, origin: s.spec.origin ?? [0, 0] })) }; }
  destroy() { this.spritesBuf.destroy(); this.dataBuf.destroy(); this.palBuf.destroy(); }
}

// The document system: registerSystemType('pixels', pixelsSystem). Pixel art is written in the document's pixels; at
// a tier scale that is a whole number it stays exact (each document pixel becomes k × k).
export function pixelsSystem(ctx, spec, { name = 'pixels' } = {}) {
  const { into, type, ...opts } = spec;
  const p = pixels(ctx.engine, { stage: [ctx.baseWidth ?? ctx.width, ctx.baseHeight ?? ctx.height], label: name, ...opts });
  return {
    pixels: p,
    set(live) { if (live) { const { into: _i, type: _t, ...rest } = live; p.set(rest); } },
    render(graph, { target, load = 'load', clear }) { p.render(graph, { target, load, clear, name: `pixels: ${name}` }); },
    describe: () => p.describe(),
    destroy: () => p.destroy(),
  };
}
