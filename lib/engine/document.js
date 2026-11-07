// A piece as data. Code pieces (sketch.js) stay the escape hatch; a document is what bots derive from:
// every system, rule, emitter, camera move and finishing step is a value at an addressable path, so
// "make the circular-noise piece toroidal" is one edit, not a rewrite.
//
//   {
//     "name": "ink-swirl", "width": 1280, "height": 720, "fps": 30, "loop": 300, "seed": 7,
//     "params": { "spin": { "value": 1, "min": 0, "max": 4 } },
//     "camera": { "orbit": { "radius": 4, "height": 1 } } | { "preset": "front", "distance": 4 } | { "stage2d": true } | { "keys": [...] },
//     "images": { "scan": "scan.jpg" },
//     "plugins": ["rule/sway"],                       bot-made additions from plugins/ (plugins.js), loaded before the systems
//     "systems": {
//       "ink": { "type": "particles", "capacity": 400000, "size": 0.01, "blend": "additive", "shade": "soft",
//                "emitters": [{ "shape": "ring", "radius": 1, "rate": 20000, "life": [2, 4], "velocity": "tangent", "speed": 0.4 }],
//                "rules": [{ "rule": "curl", "scale": 1.3, "strength": "$spin" }, { "rule": "drag", "k": 0.4 }, { "rule": "fadeInOut" }],
//                "draw": { "into": "hdr" }, "deposit": "trail" },
//       "trail": { "type": "trailField", "radius": 1, "decay": 0.94 },
//       "glow": { "type": "shader", "fs": "@fragment fn fs(i: VSOut) -> @location(0) vec4f { … }", "params": { "k": 1 }, "into": "hdr" }
//     },
//     "post": [["bloom", { "threshold": 0.6, "strength": 0.4 }], ["silver", { "amount": 0.1 }]],
//     "display": { "tonemap": "agx", "exposure": 1.2 }
//   }
// A string value "$name" reads the piece parameter `name` every frame (sliders in the preview, URL ?p.name=).
// Any number may be a driver ({ "driver": "lfo" | "keys" | "noise" | "envelope" | "follow" | "expr", … }) or a
// stack ({ "value": …, "drivers": [...] }), evaluated every frame (drivers.js); '#hex' colours become linear RGB.
// Systems draw in document order. `"into": "name"` (or `"draw": { "into": "name" }` for particles) draws into a
// layer instead of the image; "@name" anywhere in post params or a system's options reads that layer, or an image
// declared under "images" (a scan for a collage, a mask, a texture for a shader).
//
//   runDocument(doc)                      → runs it like runPiece
//   pieceFromDocument(doc)                → a definePiece() object (for tools that want the contract)
//   registerSystemType(type, factory)     → a new kind of system that draws (strokes, glyph layers, extruded type …)
//   getPath / setPath / derive(doc, edits) → pure helpers over the data (unit-tested, no GPU)

import { definePiece, runPiece } from './sketch.js';
import { post, screenPass, glyphLayer, text3dSystem, strokesSystem, imageSystem } from './index.js';
import { shapeSystem } from './shapes.js';
import { pixelsSystem } from './pixels.js';
import { instancesSystem } from './instances.js';
import { scatterSystem } from './scatter.js';
import { hexToLinear } from './drivers.js';
import { loadPlugins } from './plugins.js';

// ---- systems that draw: type → factory(ctx, spec, { name, t0, ref, raw }) → { render(graph, io), set?(live), depth? } --
// render io: { target (a handle), depth (a depth attachment when the drawable asked with `depth: true`), load, clear, t,
// ref(name) → a layer handle or an image texture }. set(live) gets the spec's live values (drivers, "$params") each frame.
// raw is the spec as written (drivers unresolved): a system that repeats an element evaluates a driver once per element
// with ctx.drivers.value(rawSpec, t, { ...t.params, i, n }), so one expression can lag, offset or vary every path.
//   shader   a full-screen WGSL layer (below)
//   strokes  drawn lines: paths, SVG path data, generators, smoothing, the hand, draw-on (strokes.js)
//   glyphs   per-glyph type: layout, box fit, per-glyph transforms and motions, outlines and glows (text.js)
//   text3d   extruded, bevelled letters from a font, a mask image or a layer ("@ink", every frame); grow, deform, side
//            stripes, chrome and other materials, env with stops, floor (textsdf.js)
//   image    a loaded image ("src": "@scan") or a layer drawn into the frame or a layer: cover / contain / stretch (image.js)
//   finish   a finishing chain run on one layer or image, drawn into another (below)
//   shape    2D shapes as data: exact edges, gradients, feather, scallops / fringes / dashes along any edge (shapes.js)
//   pixels   pixel art as data: rows + legend, runs, rects, rules; integer scaling per sprite (pixels.js)
//   instances  lit meshes placed by lattice / scatter / points / image, turned by a flow on the GPU (instances.js)
//   scatter  many shapes thrown into a heap (shreds of pattern sheets, confetti, rags, splinters, strips) with bitmap fills or cut
//            from an image ("fill": { "image": "@sheet" }); a new throw every frame with "reseed": "frame" (scatter.js)
export const DRAWABLES = {
  shader: shaderLayer,
  strokes: strokesSystem,
  image: imageSystem,
  glyphs: (ctx, spec, { name }) => glyphLayer(ctx.engine, { label: name, ...spec }),
  text3d: text3dSystem,
  finish: finishLayer,
  shape: shapeSystem,
  pixels: pixelsSystem,
  instances: instancesSystem,
  scatter: scatterSystem,
};
export function registerSystemType(type, factory) { DRAWABLES[type] = factory; return factory; }
const FIELDS = ['trailField', 'fluid', 'reaction', 'automaton'];

// a full-screen WGSL layer as data: { "type": "shader", "fs": "@fragment fn fs(i: VSOut) -> @location(0) vec4f { … }",
//   "params": { "k": 1 } (U.k, live), "inputs": { "src": "@layer" }, "blend": "alpha" | "additive" | "opaque" | "max", "extra": "…" }
function shaderLayer(ctx, spec, { name }) {
  if (typeof spec.fs !== 'string') throw new Error(`document: shader "${name}" needs "fs": WGSL with @fragment fn fs(i: VSOut) -> @location(0) vec4f`);
  let params = { ...(spec.params ?? {}) };
  return {
    set(live) { if (live.params) params = { ...params, ...live.params }; },
    render(graph, { target, load, clear, ref }) {
      const inputs = {};
      for (const [k, v] of Object.entries(spec.inputs ?? {})) inputs[k] = typeof v === 'string' && v[0] === '@' ? ref(v.slice(1)) : v;
      screenPass(graph, { name, out: target, inputs, params, fs: spec.fs, extra: spec.extra ?? '', blend: spec.blend ?? (load === 'load' ? 'alpha' : 'opaque'), load, clear });
    },
  };
}

// finishing on one layer, in document order: { "type": "finish", "src": "@photo", "post": [["errorDiffuse", {…}], …],
//   "into": "sheet", "blend": "opaque" | "alpha" | "additive" | "max" | "multiply" }. The steps are the finishing kit's, their
//   params take drivers and "@name" like the document's own post; the result draws where "into" says (a layer, or the
//   image). So a photo can be dithered, tonered or blurred on its own and then cut, pasted or read by later systems.
function finishLayer(ctx, spec, { name, raw }) {
  if (typeof spec.src !== 'string' || spec.src[0] !== '@') throw new Error(`document: finish "${name}" needs "src": "@layer" or "@image"`);
  if (!Array.isArray(raw.post) || !raw.post.length) throw new Error(`document: finish "${name}" needs "post": [["effect", {…}], …]`);
  return {
    render(graph, { target, load, clear, t, ref }) {
      const src = ref(spec.src.slice(1));
      const steps = raw.post.map((step) => (Array.isArray(step) ? [step[0], refs(topLevelHex(ctx.drivers.resolve(step[1] ?? {}, t)), ref)] : step));
      const out = post.chain(graph, src, steps);
      screenPass(graph, { name, out: target, inputs: { src: out }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(src, linear, i.uv); }',
        blend: spec.blend ?? (load === 'load' ? 'alpha' : 'opaque'), load, clear });
    },
  };
}

// '#hex' (sRGB) → linear RGB for the values the older finishing passes and the background take as arrays; nested options
// (a collage layer's text colour, a glyph's colour) stay strings for the system that reads them
const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
const linearHex = (v) => (typeof v === 'string' && HEX.test(v) ? hexToLinear(v) : v);
const topLevelHex = (o) => { if (!o || typeof o !== 'object' || Array.isArray(o)) return o; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = linearHex(v); return r; };

// "@name" → a layer drawn earlier this frame or a loaded image; strict: an unknown name is an error that lists the known ones
function refs(v, lookup) {
  if (typeof v === 'string') return v[0] === '@' ? lookup(v.slice(1)) : v;
  if (Array.isArray(v)) return v.map((x) => refs(x, lookup));
  if (v && typeof v === 'object' && !v.graph && !v.gpu && !v.desc) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = refs(x, lookup); return o; }
  return v;
}

export function pieceFromDocument(doc) {
  const params = {};
  for (const [k, v] of Object.entries(doc.params ?? {})) params[k] = v;
  return definePiece({
    name: doc.name ?? 'document', width: doc.width ?? 1280, height: doc.height ?? 720, fps: doc.fps ?? 30, loop: doc.loop ?? 0, seed: doc.seed ?? 1,
    quality: doc.quality ?? {}, params, pixelated: !!doc.pixelated, document: doc, inputs: doc.inputs ?? null,

    async setup(ctx) {
      const state = { systems: {}, order: [], drawOrder: [], images: {} };
      // every driver gets its seed from its path in the document; constructor options take their frame-0 values
      const D = ctx.drivers.prepare(doc), t0 = ctx.clock(0);
      if (doc.camera?.stage2d) ctx.camera.stage2d(ctx.baseWidth, ctx.baseHeight);
      if (doc.camera?.fov) ctx.camera.fov = D.resolve(doc.camera.fov, t0);
      // images: { name: url } loaded once, read as "@name"
      for (const [name, url] of Object.entries(doc.images ?? {})) {
        if (typeof ctx.image !== 'function') throw new Error('document: "images" needs the image loader (ctx.image)');
        state.images[name] = await ctx.image(url);
      }
      const imageRef = (n) => { if (state.images[n]) return state.images[n]; throw new Error(`document: "@${n}" is not an image (images: ${Object.keys(state.images).join(', ') || 'none'}); layers are only available while a frame draws`); };
      // "plugins": ["rule/sway", …]: bot-made rules, shades, finishing steps, generators and system types the document uses,
      // loaded from plugins/<kind>/<name>/ and registered before the systems are checked (plugins.js)
      if (doc.plugins?.length) await loadPlugins(doc.plugins);
      const entries = Object.entries(doc.systems ?? {});
      for (const [name, spec] of entries) {
        const t = spec?.type;
        if (!FIELDS.includes(t) && t !== 'particles' && !DRAWABLES[t]) throw new Error(`document: unknown system type "${t}" for "${name}" (known: ${[...FIELDS, 'particles', ...Object.keys(DRAWABLES)].join(', ')})`);
      }
      // fields first: particle systems may name them as resources (a physarum agent senses its trail)
      for (const [name, spec] of entries) {
        const { type, draw, deposit, resources, ...opts } = spec;
        if (!FIELDS.includes(type)) continue;
        const resolved = D.resolve(opts, t0);
        let sys;
        if (type === 'trailField') sys = ctx.trailField(resolved);
        else if (type === 'fluid') sys = ctx.fluid(resolved);
        else if (type === 'reaction') sys = ctx.reaction(resolved);
        else sys = ctx.automaton(resolved);
        state.systems[name] = { sys, spec, type };
        state.order.push(name);
      }
      for (const [name, spec] of entries) {
        // document-level keys (emit = initial population, draw, deposit, resources, visible) are not constructor options
        const { type, draw, deposit, resources, emit, visible, ...opts } = spec;
        if (type !== 'particles') continue;
        const resolved = D.resolve(opts, t0);
        // resources: { trail: 'trail' } binds another system's current texture under that name
        const res = {}, fieldRefs = {};
        for (const [rn, target] of Object.entries(resources ?? {})) {
          const src = state.systems[target];
          if (!src) throw new Error(`document: particles "${name}" names resource "${target}", which is not a system`);
          res[rn] = fieldTexture(src); fieldRefs[rn] = target;
        }
        const sys = ctx.particles({ label: name, capacity: ctx.q[name] ?? resolved.capacity ?? 200000, ...resolved, resources: res });
        sys._docRefs = fieldRefs;
        state.systems[name] = { sys, spec, type };
        state.order.push(name);
      }
      for (const [name, spec] of entries) {
        const { type, into, visible, ...opts } = spec;   // visible is the runner's, not the system's
        if (!DRAWABLES[type]) continue;
        // "@image" options resolve now; "@layer" options stay names until a frame draws (the drawable gets ref())
        const resolved = refs(D.resolve(opts, t0), (n) => state.images[n] ?? `@${n}`);
        const sys = await DRAWABLES[type](ctx, resolved, { name, t0, ref: imageRef, raw: opts });
        state.systems[name] = { sys, spec, type, drawable: true };
        state.order.push(name);
      }
      // draw order is document order (later systems draw over earlier ones)
      for (const [name, spec] of entries) if (spec.type === 'particles' || DRAWABLES[spec.type]) state.drawOrder.push(name);
      return state;
    },

    frame(graph, ctx, t, state) {
      const D = ctx.drivers;
      const cam = D.resolve(doc.camera ?? {}, t);
      if (cam.fov != null) ctx.camera.fov = cam.fov;
      if (cam.orbit) ctx.camera.orbit({ ...cam.orbit, turns: t.phase * (cam.orbit.turns ?? 1) + (cam.orbit.offset ?? 0) });
      else if (cam.preset) ctx.camera.preset(cam.preset, cam.distance ?? 4, cam.target ?? [0, 0, 0]);
      else if (cam.keys) ctx.camera.keys(cam.keys, t.phase);
      else if (cam.dolly) ctx.camera.dolly(cam.dolly.from, cam.dolly.to, t.phase, cam.dolly);
      const hdr = graph.texture('hdr');
      const bg = linearHex(D.resolve(doc.background ?? [0, 0, 0], t));
      const bgClear = { r: bg[0], g: bg[1], b: bg[2], a: 1 }, transparent = { r: 0, g: 0, b: 0, a: 0 };
      // layers: drawn into by systems with `into`, read as "@name"; the image itself is the layer "hdr"
      const layers = {}, used = {};
      const layer = (n) => (n === 'hdr' ? hdr : (layers[n] ??= graph.texture(`layer: ${n}`)));
      const target = (n) => { const first = !used[n]; used[n] = true; return { handle: layer(n), load: first ? 'clear' : 'load', clear: n === 'hdr' ? bgClear : transparent }; };
      const ref = (n) => {
        if (layers[n]) return layers[n];
        if (n === 'hdr') return hdr;
        if (n === 'z') return depth;   // "@z": the depth systems drew this frame (null when none did: ssao then passes the image through)
        if (state.images[n]) return state.images[n];
        throw new Error(`document: "@${n}" names no layer drawn before this point and no image (layers so far: ${Object.keys(layers).join(', ') || 'none'}; images: ${Object.keys(state.images).join(', ') || 'none'})`);
      };
      let depth = null, depthUsed = false;
      const depthIO = () => { depth ??= graph.depthTexture('z'); const io = { handle: depth, load: depthUsed ? 'load' : 'clear', clear: 0 }; depthUsed = true; return io; };

      // fields first (their textures are inputs to particles)
      for (const name of state.order) {
        const { sys, spec, type } = state.systems[name];
        if (type === 'fluid') { sys.step(graph, { dt: t.dt, ...D.resolve(spec.step ?? {}, t) }); }
        else if (type === 'reaction' || type === 'automaton') sys.step(graph, D.resolve(spec.step ?? {}, t));
      }
      // then everything that draws, in document order
      const deposits = {};
      for (const name of state.drawOrder) {
        const { sys, spec, type, drawable } = state.systems[name];
        // "visible": a number or a driver on any system (0 / false hides it this frame: a held poster, a cut, a blink);
        // a hidden system still steps and keeps its state
        const shown = spec.visible === undefined || !!D.resolve(spec.visible, t);
        if (drawable) {
          const live = D.live(spec, t);
          if (live) delete live.visible;
          if (live && Object.keys(live).length && sys.set) sys.set(refs(live, ref));
          const into = spec.into ?? 'hdr';
          if (into === 'none' || !shown) continue;
          const tg = target(into);
          sys.render(graph, { target: tg.handle, load: tg.load, clear: tg.clear, depth: sys.depth ? depthIO() : null, t, ref });
          continue;
        }
        // particles. Live values: rule and emitter numbers that read a "$param" or carry a driver, written without a
        // recompile. Rule ids come from the composer (a second "curl" is "curl2", an inline rule "inline"), emitters first.
        const ruleIds = sys.compiled.instances.slice(sys.emitterSpecs.length).map((inst) => inst.id);
        (spec.rules ?? []).forEach((r, k) => { const live = D.live(r, t); if (live) sys.rule(ruleIds[k], live); });
        (spec.emitters ?? []).forEach((em, i) => { const live = D.live(em, t); if (live) sys.rule(em.id ?? `emitter${i}`, live); });
        if (spec.shadow) { const live = D.live(spec.shadow, t); if (live) sys.rule('shadow', live); }   // a moving light, drivers
        if (spec.streak) { const live = D.live(spec.streak, t); if (live) sys.rule('streak', live); }   // fibre lengths that change
        if (spec.params) sys.set(D.resolve(spec.params, t));
        // one-time populations: "emit" on the system fills the first emitter, "emit" on an emitter fills that one;
        // continuous flow is an emitter's `rate`
        if (t.frame === 0) {
          if (spec.emit) sys.emit(spec.emit);
          (spec.emitters ?? []).forEach((em, i) => { if (em.emit) sys.emit(em.emit, i); });
        }
        // this frame's texture of every referenced field (ping-pong fields change every frame)
        for (const [rn, field] of Object.entries(sys._docRefs ?? {})) sys.resources[rn] = fieldHandle(state.systems[field], graph);
        sys.step(graph, { dt: t.dt, frame: t.frame });
        const into = spec.draw?.into ?? 'hdr';
        if (into !== 'none' && shown) {
          const tg = target(into);
          graph.pass(`${name}: draw`, { color: [{ handle: tg.handle, load: tg.load, clear: tg.clear }] }, (pass) => sys.draw(pass));
        }
        if (spec.deposit) {
          const dep = (deposits[spec.deposit] ??= graph.texture(`${spec.deposit}: deposit`));
          graph.pass(`${name}: deposit`, { color: [{ handle: dep, load: deposits[spec.deposit + ':used'] ? 'load' : 'clear', clear: transparent }] }, (pass) => sys.draw(pass));
          deposits[spec.deposit + ':used'] = true;
        }
      }
      if (!used.hdr) graph.pass('clear', { color: [{ handle: hdr, clear: bgClear }] }, () => {});
      let cur = hdr;
      for (const name of state.order) {
        const { sys, spec, type } = state.systems[name];
        if (type === 'trailField') { const out = sys.diffuse(graph, { ...D.resolve(spec, t), deposit: deposits[name] }); if (spec.show !== false) cur = out; }
      }
      if (doc.post?.length) cur = post.chain(graph, cur, doc.post.map((step) => (Array.isArray(step) ? [step[0], refs(topLevelHex(D.resolve(step[1] ?? {}, t)), ref)] : step)));
      post.display(graph, cur, { tonemap: 'agx', exposure: 1, ...D.resolve(doc.display ?? {}, t) });
    },
  });
}

export async function runDocument(doc, opts) { return runPiece(pieceFromDocument(doc), opts); }

// A document from a URL, with its files: any string "file:name.wgsl" (a shader system's fs, an inline rule's wgsl, an
// SVG path) becomes that file's text, and relative "images" resolve against the document, so a long shader lives in its
// own file and a recipe stays portable.   runDocumentAt(new URL('piece.json', import.meta.url))
export async function loadDocument(url) {
  const base = new URL(url, typeof location !== 'undefined' ? location.href : undefined);
  const res = await fetch(base);
  if (!res.ok) throw new Error(`loadDocument: "${base.href}" → HTTP ${res.status}`);
  const doc = await res.json();
  const texts = new Map();
  const read = async (name) => {
    if (!texts.has(name)) texts.set(name, fetch(new URL(name, base)).then((r) => { if (!r.ok) throw new Error(`loadDocument: "file:${name}" (${new URL(name, base).href}) → HTTP ${r.status}`); return r.text(); }));
    return texts.get(name);
  };
  const walk = async (v) => {
    if (typeof v === 'string') return v.startsWith('file:') ? read(v.slice(5)) : v;
    if (Array.isArray(v)) return Promise.all(v.map(walk));
    if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await walk(x); return o; }
    return v;
  };
  const out = await walk(doc);
  for (const [k, v] of Object.entries(out.images ?? {})) {
    const u = typeof v === 'string' ? v : v?.url;
    if (typeof u === 'string' && !/^(\/|[a-z]+:)/i.test(u)) { const abs = new URL(u, base).href; out.images[k] = typeof v === 'string' ? abs : { ...v, url: abs }; }
  }
  return out;
}
export async function runDocumentAt(url, opts) { return runDocument(await loadDocument(url), opts); }

// the persistent texture of a field system (for the particle layout) and its handle this frame
function fieldTexture({ sys, type }) {
  if (type === 'trailField') return sys.prev;
  if (type === 'fluid') return sys.velocityTexture;
  if (type === 'reaction' || type === 'automaton') return sys.texture;
  throw new Error(`document: a "${type}" system cannot be a particle resource`);
}
function fieldHandle({ sys, type }, graph) {
  if (type === 'trailField') return sys.read(graph);
  if (type === 'fluid') return sys.use(graph).velocity;
  return sys.use(graph);
}

export { resolveParams, paramValue, liveValues, parsePath, getPath, setPath, derive, listPaths } from './paths.js';
