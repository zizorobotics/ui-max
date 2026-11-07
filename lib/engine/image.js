// Images in, as textures: a scan, a photo, a collection original, a mask or a data map.
//
//   const scan = await loadImage(engine, 'scan.jpg');                       // in a piece's setup: await ctx.image('scan.jpg')
//   const page = await loadImage(engine, '/collection/arena/<dir>/original.jpg', { mips: true });
//   const bg = imagePass(graph, scan, { fit: 'cover' });                     // the image as the frame's backdrop (linear HDR)
//   imagePass(graph, logo, { out: hdr, rect: [40, 40, 300, 0] });            // or laid over a frame, alpha-blended
//   imagePass(graph, layer, { out: hdr, rotate: 90, origin: [440.5, 395.5], alpha: 'premultiplied' });   // a layer turned, exactly
//
// Where an URL points: relative URLs resolve against the page, which for a piece is its index.html, so
// 'scan.jpg' is the file next to it. The dev server, capture, inspect and the tests serve the repo root, so
// '/collection/<dir>/<file>' (an item's `dir` and `file` in collection/manifest.json) reaches any original of
// the collection from any piece. A recipe run from another page should use root-absolute paths.
// Colour: srgb: true (default) puts the bytes in an rgba8unorm-srgb texture, so sampling returns linear light,
// the engine's working space; srgb: false keeps the numbers (normal maps, masks, heightfields, data), marked
// texture.colorSpace = 'linear'. Bytes are taken as they are in the file: no colour-profile conversion, no
// premultiplied alpha. jpg, png, webp, gif (its first frame), anything createImageBitmap decodes.

import { Texture, TextureUsage as T } from './resources.js';
import { screenPass } from './post.js';
import { color } from './shading.js';

const MIP_WGSL = /* wgsl */ `#include <fullscreen>
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`;

// a mip chain by repeated 2 × 2 box filtering (bilinear taps between texel centres). An sRGB texture is
// filtered in linear light: its views decode on read and encode on write.
export function buildMips(engine, texture) {
  const e = engine, levels = texture.desc.mipLevelCount ?? 1;
  if (levels <= 1) return texture;
  const layout = e.layouts.get([{ texture: 'float', visibility: 'fragment' }, { sampler: 'filtering', visibility: 'fragment' }], 'image-mips/layout');
  const pipe = e.shaders.renderPipeline({ label: `image-mips/${texture.format}`, layouts: [layout], vertex: { src: MIP_WGSL, entry: 'vs_fullscreen' }, fragment: { entry: 'fs', targets: [{ format: texture.format }] } });
  const enc = e.device.createCommandEncoder({ label: 'image-mips' });
  for (let k = 1; k < levels; k++) {
    const bg = e.device.createBindGroup({ label: 'image-mips', layout, entries: [{ binding: 0, resource: texture.mip(k - 1) }, { binding: 1, resource: e.samplers.linear }] });
    const pass = enc.beginRenderPass({ label: `image-mips ${k}`, colorAttachments: [{ view: texture.mip(k), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
    pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
  }
  e.device.queue.submit([enc.finish()]);
  return texture;
}

const pageBase = () => (typeof document !== 'undefined' ? document.baseURI : globalThis.location?.href ?? 'http://localhost/');

async function decode(url, { maxSize }) {
  const abs = new URL(url, pageBase()).href;
  let res;
  try { res = await fetch(abs); }
  catch (err) { throw new Error(`loadImage: could not fetch "${url}" (${abs}): ${err.message}`); }
  if (!res.ok) {
    throw new Error(`loadImage: "${url}" → HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''} (${abs}). Relative URLs resolve against the page (${pageBase()}); `
      + 'a collection original is "/collection/<dir>/<file>" with dir and file from collection/manifest.json');
  }
  const blob = await res.blob();
  const opts = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  let bmp;
  try { bmp = await createImageBitmap(blob, opts); }
  catch (err) { throw new Error(`loadImage: "${url}" (${abs}) did not decode as an image (${blob.type || 'unknown type'}, ${blob.size} bytes): ${err.message}`); }
  if (maxSize && Math.max(bmp.width, bmp.height) > maxSize) {   // larger than the GPU allows: scale it down on decode
    const s = maxSize / Math.max(bmp.width, bmp.height);
    const small = await createImageBitmap(blob, { ...opts, resizeWidth: Math.max(1, Math.round(bmp.width * s)), resizeHeight: Math.max(1, Math.round(bmp.height * s)), resizeQuality: 'high' });
    bmp.close(); bmp = small;
  }
  return { bmp, abs };
}

// loadImage(engine, url, { srgb = true, flipY = false, mips = false, label, maxSize }) → Promise<Texture>
//   mips: true builds the mip chain (a big scan drawn small, rotated or scaled stays clean)
//   maxSize: the longest side allowed (default: the device's limit); bigger images are scaled down on decode
// The texture carries .url, .colorSpace ('srgb' | 'linear') and .source { width, height } (the file's size).
export async function loadImage(engine, source, opts = {}) {
  // a URL string, or { url, ...options } (a document's "images" entry with options)
  const spec = source && typeof source === 'object' ? { ...source, ...opts } : { url: source, ...opts };
  const { url, srgb = true, flipY = false, mips = false, label = null, maxSize = null } = spec;
  if (typeof url !== 'string' || !url) throw new Error(`loadImage: needs a URL string or { url, … }, got ${JSON.stringify(source)}`);
  const limit = Math.min(maxSize ?? Infinity, engine.limits?.maxTextureDimension2D ?? 8192);
  const { bmp, abs } = await decode(url, { maxSize: limit });
  const width = bmp.width, height = bmp.height;
  const mipLevelCount = mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
  const texture = new Texture(engine, { label: label ?? `image ${url.split('/').pop()}`, width, height, mipLevelCount, format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    usage: T.TEXTURE_BINDING | T.COPY_DST | T.COPY_SRC | T.RENDER_ATTACHMENT });
  const upload = (b) => {
    engine.device.queue.copyExternalImageToTexture({ source: b, flipY }, { texture: texture.gpu, premultipliedAlpha: false }, [width, height]);
    if (mips) buildMips(engine, texture);
  };
  upload(bmp);
  bmp.close();
  // after a device loss the recreated texture is empty: fetch and upload again
  engine.onRestore?.(() => { decode(url, { maxSize: limit }).then(({ bmp: b }) => { upload(b); b.close(); }).catch((err) => console.warn(`[image] could not reload ${url} after device loss: ${err.message}`)); });
  texture.url = abs; texture.colorSpace = srgb ? 'srgb' : 'linear'; texture.source = { width, height };
  return texture;
}

// documents: "images": { "scan": "scan.jpg", "nrm": { "url": "n.png", "srgb": false, "mips": true } } → { scan: Texture, nrm: Texture }
export async function loadImages(engine, spec = {}) {
  const out = {};
  await Promise.all(Object.entries(spec ?? {}).map(async ([name, v]) => { out[name] = await loadImage(engine, v); }));
  return out;
}

// the document system type "image": a loaded image (or a layer) drawn into the frame, a scan as the backdrop
// or a logo over it, or a layer turned, scaled and moved as a whole. Shaped for document.js registerSystemType('image', imageSystem):
//   "scan": { "type": "image", "src": "@scan", "fit": "cover", "rect": [x, y, w, h], "align": [0.5, 0.5],
//             "crop": [u0, v0, u1, v1], "flip": "x", "rotate": 90, "origin": [x, y], "offset": [dx, dy], "scale": 1,
//             "opacity": 1, "exposure": 1, "tint": "#fff", "filter": "linear", "into": "hdr" }
// px values are the document's (the stage), at any render size; a layer ("@hex") holds premultiplied colour and is
// composited as such, a loaded image has straight alpha. Every number takes a driver.
export function imageSystem(ctx, spec, { name = 'image' } = {}) {
  let opts = { ...spec };
  const stage = ctx?.baseWidth > 0 && ctx?.baseHeight > 0 ? [ctx.baseWidth, ctx.baseHeight] : null;
  return {
    set(live) { opts = { ...opts, ...live }; },
    describe: () => ({ type: 'image', ...Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, v?.url ?? v?.name ?? v])) }),
    render(graph, { target, load, clear, ref }) {
      const src = typeof opts.src === 'string' && opts.src[0] === '@' ? ref(opts.src.slice(1)) : opts.src;
      if (!src || typeof src === 'string') throw new Error(`image "${name}": "src" must be "@name" of a loaded image or a layer, got ${JSON.stringify(opts.src)}`);
      // a fresh target is cleared first; the image is then laid over it, alpha-blended
      if (load !== 'load') graph.pass(`${name}: clear`, { color: [{ handle: target, clear: clear ?? { r: 0, g: 0, b: 0, a: 1 } }] }, () => {});
      const { src: _s, type: _t, into: _i, ...rest } = opts;
      imagePass(graph, src, { stage, alpha: src.graph ? 'premultiplied' : 'straight', ...rest, out: target, name });
    },
  };
}

// replace every "@name" string inside a value (post params, layer lists, system options) with images[name];
// plain objects and arrays are copied, anything else (textures, handles, numbers) passes through
export function resolveImageRefs(value, images = {}) {
  if (typeof value === 'string') {
    if (!value.startsWith('@')) return value;
    const t = images[value.slice(1)];
    if (!t) throw new Error(`document: unknown image "${value}" (declared in "images": ${Object.keys(images).map((k) => `@${k}`).join(', ') || 'none'})`);
    return t;
  }
  if (Array.isArray(value)) return value.map((v) => resolveImageRefs(v, images));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const o = {};
    for (const [k, v] of Object.entries(value)) o[k] = resolveImageRefs(v, images);
    return o;
  }
  return value;
}

const isUV = (r) => r.every((v) => Math.abs(v) <= 1);
const lin = (c) => color(c, [0, 0, 0]);
// flip: 'x' | 'y' | 'xy' | true ('x') | false / null → [mirror x, mirror y]
function flipAxes(flip) {
  if (flip == null || flip === false || flip === '' || flip === 'none') return [0, 0];
  if (flip === true) return [1, 0];
  if (!['x', 'y', 'xy', 'yx'].includes(flip)) throw new Error(`imagePass: flip must be 'x', 'y' or 'xy', got ${JSON.stringify(flip)}`);
  return [flip.includes('x') ? 1 : 0, flip.includes('y') ? 1 : 0];
}
// crop [u0, v0, u1, v1] → uv of the image (values above 1 are the image's pixels)
function cropUV(crop, tex) {
  if (!Array.isArray(crop) || crop.length !== 4 || !crop.every((v) => typeof v === 'number' && Number.isFinite(v))) throw new Error(`imagePass: crop must be [u0, v0, u1, v1], got ${JSON.stringify(crop)}`);
  const px = crop.some((v) => v > 1);
  const c = px ? [crop[0] / tex.width, crop[1] / tex.height, crop[2] / tex.width, crop[3] / tex.height] : [...crop];
  if (!(c[2] > c[0] && c[3] > c[1])) throw new Error(`imagePass: crop must have u1 > u0 and v1 > v0, got ${JSON.stringify(crop)}`);
  return c.map((v) => Math.min(1, Math.max(0, v)));
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const xy = (v, what, dflt) => {
  if (v == null) return dflt;
  if (Array.isArray(v) && v.length === 2 && v.every(isNum)) return v;
  throw new Error(`imagePass: ${what} must be [x, y] (numbers), got ${JSON.stringify(v)}`);
};
// the turn and scale about an origin, then the offset: p = origin + offset + R·S·(q − origin), q the placed image's px.
// The pass needs the inverse, S⁻¹·Rᵀ, row by row. Quarter turns take exact 0 / ±1 entries, so a pixel centre maps to a
// pixel centre with no rounding at all.
export function imageTransform({ rotate = 0, scale = 1 } = {}) {
  if (!isNum(rotate)) throw new Error(`imagePass: rotate must be a number of degrees, got ${JSON.stringify(rotate)}`);
  const sc = isNum(scale) ? [scale, scale] : scale;
  if (!Array.isArray(sc) || sc.length !== 2 || !sc.every((v) => isNum(v) && v !== 0)) throw new Error(`imagePass: scale must be a non-zero number or [sx, sy], got ${JSON.stringify(scale)}`);
  const quarters = rotate / 90, quarter = Math.abs(quarters - Math.round(quarters)) < 1e-9;
  let cs, sn;
  if (quarter) [cs, sn] = [[1, 0], [0, 1], [-1, 0], [0, -1]][((Math.round(quarters) % 4) + 4) % 4];
  else { const a = rotate * Math.PI / 180; cs = Math.cos(a); sn = Math.sin(a); }
  return { inv: [cs / sc[0], sn / sc[0], -sn / sc[1], cs / sc[1]], sabs: [Math.abs(sc[0]), Math.abs(sc[1])],
    nx: [cs, sn], ny: [-sn, cs], quarter, unit: Math.abs(sc[0]) === 1 && Math.abs(sc[1]) === 1 };
}

// imagePass(graph, image, { out, fit, align, rect, crop, flip, rotate, origin, offset, scale, stage, alpha, background, opacity,
//   exposure, tint, filter, decode, name }) → handle
//   fit        'cover' (fill, crop the overflow; default) | 'contain' (all of it, background around) | 'stretch'
//   align      [x, y] 0..1: which part stays when cover crops / where contain sits (default centred)
//   rect       [x, y, w, h] where the image goes, px of the target (or of `stage`) or uv (all values within ±1); h 0 → from
//              aspect; a negative w or h mirrors the image (the rect spans x + w .. x)
//   crop       [u0, v0, u1, v1]: the part of the image used, 0..1, or its pixels when any value is above 1 (an
//              enlarged detail: crop the detail, rect the page). fit and align then work on the crop
//   flip       'x' (mirror left-right; true is 'x') | 'y' (upside down) | 'xy'
//   rotate     degrees, clockwise on screen, about `origin`; `scale` (a number or [sx, sy]) about it too; then `offset`
//              [dx, dy] px moves the image. origin defaults to the placed rect's centre. A quarter turn of an image drawn
//              1:1 (a layer) is exact, every pixel a texel moved, when the origin sits on pixel centres (x.5) or corners (x)
//              in both axes and the offset is whole px. The placed image's edges are anti-aliased: the exact box coverage
//              while they run along the pixel grid, the trapezoid of a straight edge when they are turned
//   stage      [w, h]: rect, origin and offset are px of this frame (a document's), scaled to the target
//   alpha      'straight' (a loaded image; default) | 'premultiplied' (a document layer: its colour already carries its alpha)
//   out        draw onto this handle (over it, by the image's alpha × opacity) instead of a new texture
//   background the colour around a contained image when drawing into a new texture
//   exposure / tint multiply the (linear) colour; filter 'linear' | 'nearest' (pixel art)
//   decode     'auto' | 'srgb' | 'linear': 8-bit textures made by a canvas hold sRGB and are linearised (auto)
export function imagePass(graph, image, { out = null, fit = 'cover', align = [0.5, 0.5], rect = null, crop = null, flip = null, rotate = 0, origin = null, offset = null,
  scale = 1, stage = null, alpha = 'straight', background = [0, 0, 0], opacity = 1, exposure = 1, tint = [1, 1, 1], filter = 'linear', decode = 'auto', name = 'image' } = {}) {
  const tex = image && !image.graph && !(image instanceof Texture) && image.texture ? image.texture : image;
  if (!tex?.width) throw new Error('imagePass: needs an image (a Texture from loadImage / ctx.image, a text texture, or a graph handle)');
  if (!['cover', 'contain', 'stretch'].includes(fit)) throw new Error(`imagePass: fit must be 'cover', 'contain' or 'stretch', got "${fit}"`);
  if (alpha !== 'straight' && alpha !== 'premultiplied') throw new Error(`imagePass: alpha must be 'straight' or 'premultiplied', got ${JSON.stringify(alpha)}`);
  const fx = flipAxes(flip);
  const target = out ?? graph.texture(name, { format: 'rgba16float' });
  const W = target.width, H = target.height;
  const st = xy(stage, 'stage', null), k = st ? [W / st[0], H / st[1]] : [1, 1];   // stage px → target px
  const c = crop ? cropUV(crop, tex) : [0, 0, 1, 1];
  const cw = (c[2] - c[0]) * tex.width, ch = (c[3] - c[1]) * tex.height;
  let r = rect ? (isUV(rect) ? [rect[0] * W, rect[1] * H, rect[2] * W, (rect[3] ?? 0) * H] : [rect[0] * k[0], rect[1] * k[1], rect[2] * k[0], (rect[3] ?? 0) * k[1]]) : [0, 0, W, H];
  if (r[2] < 0) { r[0] += r[2]; r[2] = -r[2]; fx[0] = 1 - fx[0]; }
  if (!r[3]) r[3] = r[2] * ch / cw;
  if (r[3] < 0) { r[1] += r[3]; r[3] = -r[3]; fx[1] = 1 - fx[1]; }
  if (!(r[2] > 0)) throw new Error(`imagePass: rect needs a width, got ${JSON.stringify(rect)}`);
  const ia = cw / ch, ra = r[2] / r[3];
  let s = [1, 1];
  if (fit === 'cover') s = ia > ra ? [ra / ia, 1] : [1, ia / ra];
  else if (fit === 'contain') s = ia > ra ? [1, ia / ra] : [ra / ia, 1];
  const o = [(1 - s[0]) * align[0], (1 - s[1]) * align[1]];
  // where the image shows in the placed frame: the rect, narrowed to the image when contain leaves a margin
  const lo = [Math.max(0, -o[0] / s[0]), Math.max(0, -o[1] / s[1])], hi = [Math.min(1, (1 - o[0]) / s[0]), Math.min(1, (1 - o[1]) / s[1])];
  const vis = [r[0] + r[2] * lo[0], r[1] + r[3] * lo[1], r[0] + r[2] * hi[0], r[1] + r[3] * hi[1]];
  const T = imageTransform({ rotate, scale });
  const og = origin == null ? [r[0] + r[2] / 2, r[1] + r[3] / 2] : xy(origin, 'origin').map((v, i) => v * k[i]);
  const off = xy(offset, 'offset', [0, 0]).map((v, i) => v * k[i]);
  // texels per placed px along each axis: 1 when the image is drawn at its own size (a layer of the frame)
  const tpp = [s[0] * cw / r[2], s[1] * ch / r[3]];
  const snap = T.quarter && T.unit && Math.abs(tpp[0] - 1) < 1e-6 && Math.abs(tpp[1] - 1) < 1e-6;
  const fmt = tex.format ?? tex.desc?.format ?? '';
  const dec = decode === 'srgb' ? 1 : decode === 'linear' ? 0 : (/^(rgba8unorm|bgra8unorm)$/.test(fmt) && tex.colorSpace !== 'linear' ? 1 : 0);
  const smp = filter === 'nearest' ? 'nearest' : 'linear';
  screenPass(graph, { name, out: target, inputs: { img: tex }, load: out ? 'load' : 'clear', blend: out ? 'premultiplied' : 'opaque',
    params: { rect: r, s, o, crop: c, flip: fx, bg: lin(background), opacity, exposure, tint: lin(tint), decode: dec, over: out ? 1 : 0,
      inv: T.inv, origin: og, offset: off, vis, sabs: T.sabs, nx: T.nx, ny: T.ny, snap: snap ? 1 : 0, premul: alpha === 'premultiplied' ? 1 : 0 },
    fs: `#include <shapes>
// the share of a pixel between two parallel edges, d0 and d1 px inside each, n their normal on screen
fn img_slab(d0: f32, d1: f32, n: vec2f) -> f32 { return clamp(shp_edge_cov(d0, n) + shp_edge_cov(d1, n) - 1.0, 0.0, 1.0); }
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let u = i.pos.xy - U.origin - U.offset;
  let q = U.origin + vec2f(dot(U.inv.xy, u), dot(U.inv.zw, u));        // this pixel in the placed image (target px)
  let local = (q - U.rect.xy) / U.rect.zw;
  let uv = local * U.s + U.o;
  let cu = select(uv, vec2f(1.0) - uv, U.flip > vec2f(0.5));
  let tuv = mix(U.crop.xy, U.crop.zw, clamp(cu, vec2f(0.0), vec2f(1.0)));
  var c = textureSample(img, ${smp}, tuv);
  // drawn 1:1 and turned by quarters, every pixel lands on a texel centre: read that texel itself, never a filtered blend
  let dims = vec2f(textureDimensions(img));
  let tp = tuv * dims - 0.5;
  let tr = round(tp);
  if (U.snap > 0.5 && all(abs(tp - tr) < vec2f(1e-3))) { c = textureLoad(img, vec2i(clamp(tr, vec2f(0.0), dims - 1.0)), 0); }
  // the placed image's edges, in screen px (|scale| screen px per placed px)
  let cov = img_slab((q.x - U.vis.x) * U.sabs.x, (U.vis.z - q.x) * U.sabs.x, U.nx) * img_slab((q.y - U.vis.y) * U.sabs.y, (U.vis.w - q.y) * U.sabs.y, U.ny);
  let rgb = select(c.rgb, srgb_to_linear(c.rgb), U.decode > 0.5);
  let a = c.a * U.opacity * cov;
  let col = select(rgb * c.a, rgb, U.premul > 0.5) * U.tint * U.exposure * U.opacity * cov;   // premultiplied
  if (U.over > 0.5) { return vec4f(col, a); }
  return vec4f(U.bg * (1.0 - a) + col, 1.0);
}` });
  return target;
}
