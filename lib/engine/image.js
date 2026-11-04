// Images in, as textures: a scan, a photo, a collection original, a mask or a data map.
//
//   const scan = await loadImage(engine, 'scan.jpg');                       // in a piece's setup: await ctx.image('scan.jpg')
//   const page = await loadImage(engine, '/collection/arena/<dir>/original.jpg', { mips: true });
//   const bg = imagePass(graph, scan, { fit: 'cover' });                     // the image as the frame's backdrop (linear HDR)
//   imagePass(graph, logo, { out: hdr, rect: [40, 40, 300, 0] });            // or laid over a frame, alpha-blended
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
// or a logo over it. Shaped for document.js registerSystemType('image', imageSystem):
//   "scan": { "type": "image", "src": "@scan", "fit": "cover", "rect": [x, y, w, h], "align": [0.5, 0.5],
//             "crop": [u0, v0, u1, v1], "flip": "x", "opacity": 1, "exposure": 1, "tint": "#fff", "filter": "linear",
//             "into": "hdr" }
export function imageSystem(ctx, spec, { name = 'image' } = {}) {
  let opts = { ...spec };
  return {
    set(live) { opts = { ...opts, ...live }; },
    describe: () => ({ type: 'image', ...Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, v?.url ?? v?.name ?? v])) }),
    render(graph, { target, load, clear, ref }) {
      const src = typeof opts.src === 'string' && opts.src[0] === '@' ? ref(opts.src.slice(1)) : opts.src;
      if (!src || typeof src === 'string') throw new Error(`image "${name}": "src" must be "@name" of a loaded image or a layer, got ${JSON.stringify(opts.src)}`);
      // a fresh target is cleared first; the image is then laid over it, alpha-blended
      if (load !== 'load') graph.pass(`${name}: clear`, { color: [{ handle: target, clear: clear ?? { r: 0, g: 0, b: 0, a: 1 } }] }, () => {});
      const { src: _s, type: _t, into: _i, ...rest } = opts;
      imagePass(graph, src, { ...rest, out: target, name });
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

// imagePass(graph, image, { out, fit, align, rect, crop, flip, background, opacity, exposure, tint, filter, decode, name }) → handle
//   fit        'cover' (fill, crop the overflow; default) | 'contain' (all of it, background around) | 'stretch'
//   align      [x, y] 0..1: which part stays when cover crops / where contain sits (default centred)
//   rect       [x, y, w, h] where the image goes, px of the target or uv (all values within ±1); h 0 → from aspect;
//              a negative w or h mirrors the image (the rect spans x + w .. x)
//   crop       [u0, v0, u1, v1]: the part of the image used, 0..1, or its pixels when any value is above 1 (an
//              enlarged detail: crop the detail, rect the page). fit and align then work on the crop
//   flip       'x' (mirror left-right; true is 'x') | 'y' (upside down) | 'xy'
//   out        draw onto this handle (alpha-blended by the image's alpha × opacity) instead of a new texture
//   background the colour around a contained image when drawing into a new texture
//   exposure / tint multiply the (linear) colour; filter 'linear' | 'nearest' (pixel art)
//   decode     'auto' | 'srgb' | 'linear': 8-bit textures made by a canvas hold sRGB and are linearised (auto)
export function imagePass(graph, image, { out = null, fit = 'cover', align = [0.5, 0.5], rect = null, crop = null, flip = null, background = [0, 0, 0], opacity = 1, exposure = 1,
  tint = [1, 1, 1], filter = 'linear', decode = 'auto', name = 'image' } = {}) {
  const tex = image && !image.graph && !(image instanceof Texture) && image.texture ? image.texture : image;
  if (!tex?.width) throw new Error('imagePass: needs an image (a Texture from loadImage / ctx.image, a text texture, or a graph handle)');
  if (!['cover', 'contain', 'stretch'].includes(fit)) throw new Error(`imagePass: fit must be 'cover', 'contain' or 'stretch', got "${fit}"`);
  const fx = flipAxes(flip);
  const target = out ?? graph.texture(name, { format: 'rgba16float' });
  const W = target.width, H = target.height;
  const c = crop ? cropUV(crop, tex) : [0, 0, 1, 1];
  const cw = (c[2] - c[0]) * tex.width, ch = (c[3] - c[1]) * tex.height;
  let r = rect ? (isUV(rect) ? [rect[0] * W, rect[1] * H, rect[2] * W, (rect[3] ?? 0) * H] : [...rect]) : [0, 0, W, H];
  if (r[2] < 0) { r[0] += r[2]; r[2] = -r[2]; fx[0] = 1 - fx[0]; }
  if (!r[3]) r[3] = r[2] * ch / cw;
  if (r[3] < 0) { r[1] += r[3]; r[3] = -r[3]; fx[1] = 1 - fx[1]; }
  if (!(r[2] > 0)) throw new Error(`imagePass: rect needs a width, got ${JSON.stringify(rect)}`);
  const ia = cw / ch, ra = r[2] / r[3];
  let s = [1, 1];
  if (fit === 'cover') s = ia > ra ? [ra / ia, 1] : [1, ia / ra];
  else if (fit === 'contain') s = ia > ra ? [1, ia / ra] : [ra / ia, 1];
  const o = [(1 - s[0]) * align[0], (1 - s[1]) * align[1]];
  const fmt = tex.format ?? tex.desc?.format ?? '';
  const dec = decode === 'srgb' ? 1 : decode === 'linear' ? 0 : (/^(rgba8unorm|bgra8unorm)$/.test(fmt) && tex.colorSpace !== 'linear' ? 1 : 0);
  const smp = filter === 'nearest' ? 'nearest' : 'linear';
  screenPass(graph, { name, out: target, inputs: { img: tex }, load: out ? 'load' : 'clear', blend: out ? 'alpha' : 'opaque',
    params: { rect: r, s, o, crop: c, flip: fx, bg: lin(background), opacity, exposure, tint: lin(tint), decode: dec, over: out ? 1 : 0 },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let local = (i.pos.xy - U.rect.xy) / U.rect.zw;
  let uv = local * U.s + U.o;
  let cu = select(uv, vec2f(1.0) - uv, U.flip > vec2f(0.5));
  let c = textureSample(img, ${smp}, mix(U.crop.xy, U.crop.zw, clamp(cu, vec2f(0.0), vec2f(1.0))));
  let inside = all(local >= vec2f(0.0)) && all(local <= vec2f(1.0)) && all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  let rgb = select(c.rgb, srgb_to_linear(c.rgb), U.decode > 0.5) * U.tint * U.exposure;
  let a = select(0.0, c.a * U.opacity, inside);
  if (U.over > 0.5) { return vec4f(rgb, a); }
  return vec4f(mix(U.bg, rgb, a), 1.0);
}` });
  return target;
}
