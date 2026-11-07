// The piece contract and runner.
//
//   export default definePiece({
//     name, width, height, fps, loop, seed,
//     seekable: false,           // true when frame(f) depends only on f (no histories / particles)
//     quality: { ... },          // per-tier budgets, see quality.js
//     params: { drag: { value: 0.016, min: 0, max: 0.05, step: 0.001 }, tint: [1, 0.5, 0.2] },
//     async setup(ctx)  → state  // make resources: ctx.particles(), ctx.history(), ctx.source2d(), ctx.mesh()...
//     frame(graph, ctx, t, state)  // declare this frame's passes
//     reset(ctx, state)          // optional extra reset work
//   });
//
// URL: ?frame=N (render one frame)  ?tier=master|web|mobile  ?seed=K  ?p.name=value  ?capture=1 (no loop; exposes window.__piece)
// Keys: space pause · ←/→ step · r reset · s save PNG · f fit/1:1

import { createEngine, Camera, Mesh, InstanceBuffer, primitives, Texture, TextureUsage, ParticleSystem, History, Accumulator,
  Fluid2D, ReactionDiffusion, Automaton, TrailField, sdfPass, bakeSDF, litPipeline, lights, textTexture, glyphAtlas,
  glyphLayer, layoutText, textSDF, maskSDF, text3d, strokes, loadImage, printLit, shapes, pixels, instances, scatter } from './index.js';
import { makeRng, makeNoise } from './random.js';
import { resolveQuality, autoTier } from './quality.js';
import { DriverSet } from './drivers.js';
import { Inputs, inputUniforms } from './inputs.js';

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function definePiece(def) {
  if (!def.name) throw new Error('a piece needs a name');
  return { width: 512, height: 512, fps: 30, loop: 0, seed: 1, seekable: false, quality: {}, params: {}, ...def };
}

const paramValue = (p) => (p && typeof p === 'object' && !Array.isArray(p) && 'value' in p ? p.value : p);

// float texels → 8-bit, clamped
function toBytes(f) { const b = new Uint8ClampedArray(f.length); for (let i = 0; i < f.length; i++) b[i] = Math.round(Math.min(1, Math.max(0, f[i])) * 255); return b; }
// what a bot wants to know about a texture without looking at it
function texStats(rb) {
  const d = rb.data, n = rb.width * rb.height; let sum = 0, max = -Infinity, min = Infinity, nonZero = 0, nan = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    if (v !== v) { nan++; continue; }
    sum += v; if (v > max) max = v; if (v < min) min = v; if (v > 1e-6) nonZero++;
  }
  return { mean: +(sum / n).toFixed(5), max: +max.toFixed(4), min: +min.toFixed(4), nonZero: +(nonZero / n).toFixed(4), nan };
}
// map a raw texture to a viewable range: HDR by its 99th percentile, depth over min..max
function normalise(rb, st) {
  const d = rb.data, n = rb.width * rb.height, out = new Float32Array(d.length);
  if (/depth/.test(rb.format)) { const r = (st.max - st.min) || 1; for (let i = 0; i < n; i++) { const v = (d[i * 4] - st.min) / r; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 1; } return out; }
  const sample = []; for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 20000))) { const v = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); if (v === v) sample.push(v); }
  sample.sort((a, b) => a - b);
  const p99 = sample[Math.floor(sample.length * 0.99)] || 1, scale = p99 > 1.0001 ? 1 / p99 : 1;
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) { const v = d[i * 4 + c]; out[i * 4 + c] = v === v ? v * scale : 1; } out[i * 4 + 3] = 1; }
  return out;
}

export async function runPiece(def, { canvas = null, tier = null, mode = null } = {}) {
  const q = new URLSearchParams(location.search);
  const capture = mode === 'capture' || q.has('capture') || q.has('frame');
  // a capture renders into an engine-owned texture, never the canvas: replaying dozens of frames in one task into the
  // canvas's texture came back with blocks of zeros (rows of black at the top) on this machine; ?offscreen=0 forces the canvas
  const offscreen = q.get('offscreen') === '0' ? false : q.has('offscreen') || capture;
  const slow = +(q.get('slow') ?? 0);   // ms to wait between replayed frames (diagnostics)
  canvas ??= Object.assign(document.createElement('canvas'), { id: 'piece' });
  if (!canvas.isConnected) {
    document.body.style.cssText += ';margin:0;background:#000;overflow:hidden;height:100vh';
    document.body.appendChild(canvas);
  }
  const engine = await createEngine({ canvas, debug: q.has('debug') });
  if (q.has('noprof')) engine.profiler.enabled = false;
  tier = q.get('tier') ?? tier ?? autoTier(engine);
  engine.guard.setTier(tier, { heavy: def.quality?.heavy ?? null });   // budgets for everything setup() makes
  if (q.get('caps')) engine.guard.cap(q.get('caps'));                   // ?caps=bot: a ceiling over the tier (captures nobody watches)
  const quality = resolveQuality(def, tier);
  const seed = +(q.get('seed') ?? def.seed);
  const W = Math.round(def.width * quality.scale), H = Math.round(def.height * quality.scale);
  engine.setSize(W, H);

  const params = {};
  for (const [k, v] of Object.entries(def.params)) params[k] = paramValue(v);
  for (const [k, v] of q) if (k.startsWith('p.')) params[k.slice(2)] = v.includes(',') ? v.split(',').map(Number) : +v;

  const tracked = { histories: [], particles: [], sources: [] };
  // drivers: every param with a `drivers` stack is re-evaluated each frame into t.params; ctx.drive(spec) → (t) => value
  const drivers = new DriverSet({ seed });
  const ctx = {
    engine, width: W, height: H, baseWidth: def.width, baseHeight: def.height, scale: quality.scale, q: quality, tier, params, seed,
    rng: makeRng(seed), noise: makeNoise(seed), camera: new Camera(), fps: def.fps, loop: def.loop,
    drivers, drive: (spec) => (t) => drivers.value(spec, t, t.params),
    clock: (frame = 0) => frameClock(frame),
    particles(opts) { const p = new ParticleSystem(engine, opts); tracked.particles.push(p); return p; },
    history(opts) { const h = new History(engine, { width: W, height: H, ...opts }); tracked.histories.push(h); return h; },
    accumulator(opts) { const a = new Accumulator(engine, { width: W, height: H, ...opts }); tracked.histories.push(a); return a; },
    mesh(geom, opts) { return new Mesh(engine, { ...geom, ...opts }); },
    instances(n, label) { return new InstanceBuffer(engine, n, label); },
    primitives,
    // fields: fluids, reaction–diffusion, automata, physarum trails (cleared on reset, swapped by the runner)
    fluid(opts) { const f = new Fluid2D(engine, { width: W, height: H, ...opts }); tracked.histories.push(f); return f; },
    reaction(opts) { const r = new ReactionDiffusion(engine, { width: W, height: H, ...opts }); tracked.histories.push(r); return r; },
    automaton(opts) { const a = new Automaton(engine, { width: W, height: H, ...opts }); tracked.histories.push(a); return a; },
    trailField(opts) { const t = new TrailField(engine, { width: W, height: H, ...opts }); tracked.histories.push(t); return t; },
    // distance fields, light, text
    sdf: (graph, opts) => sdfPass(graph, opts),
    bakeSDF: (opts) => bakeSDF(engine, opts),
    lit: (opts) => litPipeline(engine, opts),
    lights,
    text: (opts) => textTexture(engine, opts),
    glyphs: (opts) => glyphAtlas(engine, opts),
    // a scan or any image as a texture, in one line (await it in setup): sRGB decoded to linear unless srgb: false
    image: (url, opts) => loadImage(engine, url, opts),
    // marks that ride a lit surface (object-space stipple, hatching, outlines): a LitPipeline with a print style
    printLit: (opts) => printLit(engine, opts),
    // drawn lines in the piece's pixels (stage = the piece's base size, so a drawing measured off a reference lands right)
    strokes: (opts) => strokes(engine, { stage: [def.width, def.height], ...opts }),
    // type: per-glyph layout and layers, letters as distance fields, extruded chrome letters
    glyphLayer: (opts) => glyphLayer(engine, opts), layoutText,
    textSDF: (opts) => textSDF(engine, opts), maskSDF: (source, opts) => maskSDF(engine, source, opts), text3d: (opts) => text3d(engine, { stage: [def.width, def.height], ...opts }),
    // 2D shapes and pixel art as data, in the piece's pixels; lit meshes placed by a pattern and turned by a flow
    // (ctx.instances is the low-level InstanceBuffer, so the mesh field is ctx.meshField)
    shapes: (opts) => shapes(engine, { stage: [def.width, def.height], ...opts }),
    pixels: (opts) => pixels(engine, { stage: [def.width, def.height], ...opts }),
    meshField: (opts) => instances(engine, opts),
    // a heap of shapes (shreds, rags, splinters) with bitmap fills; heap.render(graph, { target, t }) reseeds by t.frame
    scatter: (opts) => scatter(engine, { stage: [def.width, def.height], ...opts }),
    // a CPU-drawn surface (canvas 2D) the frame graph can read: draw into src.ctx2d, call src.upload()
    source2d({ width = W, height = H, pixelated = false } = {}) {
      const c = document.createElement('canvas'); c.width = width; c.height = height;
      const texture = new Texture(engine, { label: 'source2d', width, height, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT });
      const s = { canvas: c, ctx2d: c.getContext('2d', { willReadFrequently: false }), texture, width, height, pixelated,
        upload() { texture.upload(c); }, use(graph) { return graph.import('source2d', texture); } };
      tracked.sources.push(s); return s;
    },
  };

  // inputs: live on a page; scripted in captures (the piece's `inputs`, every value a number or a driver) or with
  // ?inputs=script; replayed with ?inputs=<recording.json> (made live: __piece.inputs.record() … .recording())
  const inputArg = q.get('inputs');
  const recording = inputArg && !['live', 'script'].includes(inputArg) ? await (await fetch(inputArg)).json() : null;
  const inputs = new Inputs({ canvas, fps: def.fps, drivers, script: def.inputs ?? null, recording,
    source: recording ? 'replay' : inputArg === 'live' || inputArg === 'script' ? inputArg : capture ? 'script' : 'live' });
  if (def.inputs?.audio) await inputs.audio(def.inputs.audio);
  ctx.inputs = inputs;

  const clockFor = (frame) => ({ frame, time: frame / def.fps, dt: 1 / def.fps, seed, fps: def.fps, loop: def.loop, phase: def.loop ? ((frame % def.loop) + def.loop) % def.loop / def.loop : 0 });
  // the clock a frame sees: this frame's inputs (t.inputs, F.pointer …), then the driven parameters (drivers may read inputs)
  function frameClock(frame) {
    const t = clockFor(frame); t.q = quality; t.params = params;
    t.inputs = inputs.sample(frame, t); t.inputsAt = (k) => inputs.at(k, t); t.inputUniforms = inputUniforms(t.inputs);
    t.params = drivers.params(def.params, params, t);
    return t;
  }

  let state = await def.setup?.(ctx) ?? {};
  let simFrame = -1;       // last frame rendered
  let busy = false;

  function reset() {
    ctx.rng = makeRng(seed); ctx.noise = makeNoise(seed);
    drivers.reset();
    for (const p of tracked.particles) p.reset();
    for (const h of tracked.histories) h.pendingClear = true;
    def.reset?.(ctx, state);
    simFrame = -1;
  }
  // one frame. readback: the final pixels; passes: names of graph textures to read back raw as well
  // ('*' = every named texture). Returns false when the device is lost (the frame did not happen).
  function renderOne(frame, { readback = false, passes = null } = {}) {
    const t = frameClock(frame);
    const graph = engine.beginFrame(t, ctx.camera, { width: W, height: H, offscreen });
    if (!graph) return false;
    for (const h of tracked.histories) if (h.pendingClear) { h.clear(graph); h.pendingClear = false; }
    def.frame(graph, ctx, t, state);
    engine.syncCamera(ctx.camera);   // the camera as frame() left it is this frame's camera
    const rb = readback ? engine.readback() : null;
    let dumps = null;
    if (passes === '*') {
      // every texture of the frame; a name used twice (two blur steps in one chain) is dumped twice: "blur-h", "blur-h #2"
      dumps = {};
      const seen = new Map();
      for (const h of graph.handles) {
        if (h === graph.canvas) continue;
        const k = (seen.get(h.name) ?? 0) + 1;
        seen.set(h.name, k);
        graph.pin(h);
        dumps[k === 1 ? h.name : `${h.name} #${k}`] = engine.readback(h, { raw: true });
      }
    } else if (passes) {
      dumps = {};
      for (const n of passes) { const h = graph.find(n); if (h) { graph.pin(h); dumps[n] = engine.readback(h, { raw: true }); } }
    }
    engine.endFrame(graph);
    for (const h of tracked.histories) h.swap();
    simFrame = frame;
    // the watchdog sees each GPU timing once, when the profiler resolves it (a few frames late)
    if (engine.profiler.last !== lastProfile) { lastProfile = engine.profiler.last; verdict = engine.guard.frame(engine.profiler.history.at(-1), { capture }); }
    // a capture the guard stopped (frames far past the budget, again and again) fails here, so the tool reports why
    if (capture && engine.guard.state === 'stopped') throw new Error(`[guard] ${engine.guard.messages.at(-1)}`);
    return passes ? { final: rb, passes: dumps } : rb;
  }
  let lastProfile = null, verdict = 'run';
  // render frame f exactly: seekable pieces jump, others replay from the last reset
  async function renderFrame(f, opts) {
    if (def.seekable) return renderOne(f, opts);
    if (f <= simFrame) reset();
    while (simFrame < f - 1) {
      if (renderOne(simFrame + 1) === false) return false;   // device lost mid-replay: give up, never spin
      if (slow) await new Promise((r) => setTimeout(r, slow));
    }
    return renderOne(f, opts);
  }

  // PNG in pure JS (deflate via CompressionStream): capture must never touch a GPU canvas, because a
  // fresh OffscreenCanvas per frame put Chrome's GPU process under enough pressure to corrupt our textures
  async function png(rb) {
    let { width, height, data } = await rb;
    if (data instanceof Float32Array) data = toBytes(data);
    const raw = new Uint8Array((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) { raw[y * (width * 4 + 1)] = 0; raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1); }
    const deflated = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const chunk = (type, body) => {
      const out = new Uint8Array(8 + body.length + 4), dv = new DataView(out.buffer);
      dv.setUint32(0, body.length); out.set([...type].map((c) => c.charCodeAt(0)), 4); out.set(body, 8);
      dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length))); return out;
    };
    const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
    dv.setUint32(0, width); dv.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    const file = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflated), chunk('IEND', new Uint8Array(0))]);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  const api = {
    def, engine, ctx, state, tier, quality, inputs,
    get frame() { return simFrame; },
    // the guard's view: tier budgets, what is in use, slow frames, state (running | throttled | paused | stopped)
    guard: () => engine.guard.report(),
    info: () => ({ name: def.name, width: W, height: H, baseWidth: def.width, baseHeight: def.height, fps: def.fps, loop: def.loop, seed, tier, quality, params, seekable: def.seekable,
      gpu: engine.info, profiler: engine.profiler.last, stats: engine.stats }),
    // a parameter edit restarts the run: the same URL and the same slider values always give the same pixels
    setParams(p) { Object.assign(params, p); reset(); },
    schema: () => Object.fromEntries(Object.entries(def.params).map(([k, v]) => [k, (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v) ? v : { value: v }])),
    reset,
    renderFrame: async (f) => png(await renderFrame(f, { readback: true })),
    // frame f's final pixels as { width, height, data: Uint8ClampedArray RGBA } (tests and tools; no PNG)
    pixels: async (f) => { const rb = await renderFrame(f, { readback: true }); if (rb === false) throw new Error('device lost'); return rb; },
    renderFrames: async (list) => { const out = []; for (const f of list) out.push(await png(await renderFrame(f, { readback: true }))); return out; },
    // every named graph texture of frame f (or the given names) as PNGs plus statistics: what the inspect tool shows a bot.
    // HDR textures are scaled so their 99th percentile maps to white; depth is normalised over its range.
    renderPasses: async (f, names = '*') => {
      const r = await renderFrame(f, { readback: true, passes: names });
      if (r === false) throw new Error('device lost');
      const out = { final: await png(r.final), passes: {} };
      for (const [n, p] of Object.entries(r.passes)) {
        const rb = await p;
        const st = texStats(rb);
        out.passes[n] = { width: rb.width, height: rb.height, format: rb.format, stats: st, png: await png({ ...rb, data: normalise(rb, st) }) };
      }
      return out;
    },
    // statistics only, no images (cheap): per named texture { mean, max, nonZero, nan }
    passStats: async (f, names = '*') => {
      const r = await renderFrame(f, { passes: names });
      if (r === false) throw new Error('device lost');
      const out = {};
      for (const [n, p] of Object.entries(r.passes)) out[n] = texStats(await p);
      return out;
    },
    fit(mode) { fitMode = mode ?? (fitMode === 'fit' ? '1:1' : 'fit'); fit(); return fitMode; },
    // the piece as data: its definition minus functions, every particle system's spec, the document if it has one
    describe: () => ({
      ...Object.fromEntries(Object.entries(def).filter(([, v]) => typeof v !== 'function')),
      resolved: { width: W, height: H, tier, quality, seed, params },
      systems: tracked.particles.map((p) => p.describe()),
      fields: tracked.histories.map((h) => h.constructor?.name ?? 'history'),
    }),
    // diagnostics: advance to a frame (replaying with the ?slow= gap), read any Texture raw
    seekTo: async (f) => { await renderFrame(f); return simFrame; },
    readTexture: async (texture) => { const g = engine.beginFrame(clockFor(simFrame), ctx.camera, { width: W, height: H, offscreen: true }); const rb = engine.readback(texture, { raw: true }); g.pass('noop', { color: [{ handle: g.canvas }] }, () => {}); engine.endFrame(g); return rb; },
    // readback without encoding: per-frame black fraction and mean (for diagnosing a long run)
    probeFrames: async (list, delay = 0) => {
      list.delay = delay;
      const out = [];
      for (const f of list) {
        if (list.delay) await new Promise((r) => setTimeout(r, list.delay));
        const { data } = await renderFrame(f, { readback: true });
        let black = 0, sum = 0;
        for (let i = 0; i < data.length; i += 4) { const m = Math.max(data[i], data[i + 1], data[i + 2]); if (m === 0) black++; sum += data[i] + data[i + 1] + data[i + 2]; }
        out.push({ frame: f, black: +(black / (data.length / 4)).toFixed(4), mean: +(sum / (data.length / 4) / 3).toFixed(1) });
      }
      return out;
    },
    // timing without readback: average CPU and GPU ms per frame over n frames (the compressor's measure)
    bench: async (n = 60, warmup = 30) => {
      // warm up first: pipelines compile and particle populations fill during the first frames
      reset();
      for (let f = 0; f < warmup; f++) { renderOne(f); if (f % 10 === 9) await engine.device.queue.onSubmittedWorkDone(); }
      await engine.device.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r, 50));
      engine.profiler.history.length = 0;
      const t0 = performance.now();
      for (let f = warmup; f < warmup + n; f++) { renderOne(f); if (f % 10 === 9) await new Promise((r) => setTimeout(r, 0)); }
      await engine.device.queue.onSubmittedWorkDone();
      const cpu = (performance.now() - t0) / n;
      await new Promise((r) => setTimeout(r, 100));
      const h = engine.profiler.history;
      return { frames: n, cpuMs: +cpu.toFixed(3), gpuMs: +engine.profiler.gpuAvg.toFixed(3), gpuMaxMs: +(h.length ? Math.max(...h) : 0).toFixed(3), passes: engine.profiler.last };
    },
    // live playback control
    play: null, pause: null, step: null, seek: null,
  };
  window.__piece = api;

  // fit to the window (CSS only; the render size is fixed by the piece)
  let fitMode = 'fit';
  const fit = () => {
    const z = fitMode === 'fit' ? Math.min(innerWidth / W, innerHeight / H) : 1;
    canvas.style.cssText = `display:block;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:${W * z}px;height:${H * z}px;image-rendering:${def.pixelated ? 'pixelated' : 'auto'}`;
  };
  addEventListener('resize', fit); fit();

  if (capture) {
    if (q.has('frame')) await renderFrame(+q.get('frame'));
    document.title = `${def.name} ready`;
    return api;
  }

  // live loop: fixed-step frames at def.fps, never more than one render per animation frame; the guard may skip
  // frames (throttled) or pause the piece with a message (a frame far past its budget)
  let playing = true, next = 0, acc = 0, last = performance.now();
  const notice = Object.assign(document.createElement('div'), { id: 'guard-notice' });
  notice.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:70ch;font:12px/1.4 Consolas,monospace;color:#ffd27a;background:rgba(0,0,0,.75);padding:6px 9px;display:none;z-index:9';
  document.body.appendChild(notice);
  engine.guard.onNote = (msg) => { notice.textContent = `${msg}${engine.guard.state === 'paused' ? ' · space resumes' : ''}`; notice.style.display = engine.guard.state === 'running' ? 'none' : 'block'; };
  api.play = () => { playing = true; last = performance.now(); acc = 0; engine.guard.resume(); verdict = 'run'; notice.style.display = 'none'; };
  api.pause = () => { playing = false; };
  api.step = (d = 1) => { playing = false; if (d > 0) renderFrame(simFrame + d); else renderFrame(Math.max(0, simFrame + d)); };
  api.seek = (f) => renderFrame(Math.max(0, f | 0));
  addEventListener('keydown', (e) => {
    if (e.target !== document.body) return;
    if (e.key === ' ') { e.preventDefault(); playing ? api.pause() : api.play(); }
    else if (e.key === 'ArrowRight') api.step(e.shiftKey ? 10 : 1);
    else if (e.key === 'ArrowLeft') api.step(e.shiftKey ? -10 : -1);
    else if (e.key === 'r') { reset(); renderFrame(0); }
    else if (e.key === 'f') { fitMode = fitMode === 'fit' ? '1:1' : 'fit'; fit(); }
    else if (e.key === 's') { api.renderFrame(simFrame).then((b64) => { const a = document.createElement('a'); a.href = 'data:image/png;base64,' + b64; a.download = `${def.name}-${simFrame}.png`; a.click(); }); }
  });
  const tick = (now) => {
    if (playing && !busy) {
      acc += Math.min(now - last, 250); last = now;
      if (acc >= 1000 / def.fps) {
        acc -= 1000 / def.fps;
        if (verdict === 'pause') playing = false;
        else if (verdict === 'skip') verdict = 'run';             // throttled: this tick draws nothing
        else { busy = true; renderFrame(simFrame + 1); busy = false; }
      }
    } else last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return api;
}
