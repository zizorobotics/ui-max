// The frame graph. A piece declares the frame as passes over named textures; the graph allocates
// transient textures from the pool for exactly the span they're used, skips passes nobody reads,
// records everything into one command encoder, times each pass with timestamp queries, and submits.

import { makeBindGroup, TextureUsage as T } from './resources.js';

export class Handle {
  constructor(graph, name, desc, external = null) { this.graph = graph; this.name = name; this.desc = desc; this.external = external; this.tex = external; this.firstUse = Infinity; this.lastUse = -1; this.written = false; }
  get width() { return this.tex?.width ?? this.desc.width; }
  get height() { return this.tex?.height ?? this.desc.height; }
  get format() { return this.desc.format; }
  get view() { return this.tex.view; }
}

class Pass {
  constructor(graph, index, name, kind, io, fn) {
    this.graph = graph; this.index = index; this.name = name; this.kind = kind; this.fn = fn;
    this.color = io.color ?? []; this.depth = io.depth ?? null; this.reads = io.reads ?? []; this.writes = io.writes ?? [];
    this.sideEffects = !!io.sideEffects;
  }
  get allReads() { return [...this.reads, ...this.color.filter((c) => c.load === 'load').map((c) => c.handle), ...(this.depth?.load === 'load' ? [this.depth.handle] : [])]; }
  get allWrites() { return [...this.writes, ...this.color.map((c) => c.handle), ...(this.depth ? [this.depth.handle] : [])]; }
}

export class FrameGraph {
  constructor(engine, { width, height, canvasTexture, canvasFormat }) {
    this.engine = engine; this.width = width; this.height = height;
    this.handles = []; this.passes = []; this.outputs = new Set(); this.pinned = new Set();
    this.canvas = canvasTexture ? this.import('canvas', { gpu: canvasTexture, view: canvasTexture.createView(), width, height, format: canvasFormat }) : null;
    if (this.canvas) this.outputs.add(this.canvas);
  }

  // a transient texture; size by scale (of the frame) or explicit width/height
  texture(name, { format = 'rgba16float', scale = 1, width, height, mips = 1, usage, storage = false } = {}) {
    const w = width ?? Math.max(1, Math.round(this.width * scale)), h = height ?? Math.max(1, Math.round(this.height * scale));
    const u = usage ?? (T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC | T.COPY_DST | (storage ? T.STORAGE_BINDING : 0));
    const hnd = new Handle(this, name, { width: w, height: h, format, usage: u, mipLevelCount: mips, label: name });
    this.handles.push(hnd);
    return hnd;
  }
  depthTexture(name, { scale = 1, width, height } = {}) {
    // COPY_SRC: the inspect tool and readback() can read depth like any other pass
    return this.texture(name, { format: 'depth32float', scale, width, height, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC });
  }
  // a texture the graph doesn't own (history buffers, uploads, the canvas)
  import(name, tex) {
    const hnd = new Handle(this, name, { width: tex.width, height: tex.height, format: tex.format ?? tex.desc?.format, label: name }, tex);
    this.handles.push(hnd);
    return hnd;
  }

  // render pass. color: [{ handle, load: 'clear'|'load', clear: [r,g,b,a], mip }], depth: { handle, load, clear }
  pass(name, io, fn) { return this.add(name, 'render', io, fn); }
  compute(name, io, fn) { return this.add(name, 'compute', io, fn); }
  // a plain encoder-level step (copies, buffer writes)
  transfer(name, io, fn) { return this.add(name, 'transfer', io, fn); }
  add(name, kind, io, fn) {
    const p = new Pass(this, this.passes.length, name, kind, io, fn);
    this.passes.push(p);
    return p;
  }
  // mark a handle as a result that must survive culling (e.g. a history texture written for next frame)
  keep(handle) { this.outputs.add(handle); }
  // pin a transient so engine.readback(handle) can copy it after the passes (the inspect tool reads any pass by name)
  pin(handle) { this.outputs.add(handle); this.pinned.add(handle); return handle; }
  // the handle a pass wrote under this name (the last one declared wins), or null
  find(name) { for (let i = this.handles.length - 1; i >= 0; i--) if (this.handles[i].name === name) return this.handles[i]; return null; }

  // which passes run: anything that writes an output, plus transitively whatever feeds it
  cull() {
    const needed = new Set(this.outputs);
    const live = new Array(this.passes.length).fill(false);
    for (let i = this.passes.length - 1; i >= 0; i--) {
      const p = this.passes[i];
      const writesNeeded = p.sideEffects || p.allWrites.some((h) => needed.has(h) || h.external);
      if (!writesNeeded) continue;
      live[i] = true;
      for (const h of p.allReads) needed.add(h);
    }
    return live;
  }

  resolveLifetimes(live) {
    for (const p of this.passes) {
      if (!live[p.index]) continue;
      for (const h of [...p.allReads, ...p.allWrites]) { h.firstUse = Math.min(h.firstUse, p.index); h.lastUse = Math.max(h.lastUse, p.index); }
    }
  }

  attachments(p) {
    const color = p.color.map((c) => ({
      view: c.mip != null ? c.handle.tex.mip(c.mip) : c.handle.tex.view,
      loadOp: c.load ?? 'clear', storeOp: c.store ?? 'store', clearValue: c.clear ?? { r: 0, g: 0, b: 0, a: 1 },
    }));
    const depth = p.depth ? { view: p.depth.handle.tex.view, depthLoadOp: p.depth.load ?? 'clear', depthStoreOp: p.depth.store ?? 'store',
      depthClearValue: p.depth.clear ?? 0 /* reversed-Z: far = 0 */ } : undefined;
    return { colorAttachments: color, depthStencilAttachment: depth };
  }

  execute() {
    const eng = this.engine, dev = eng.device, prof = eng.profiler;
    const live = this.cull();
    this.resolveLifetimes(live);
    const enc = dev.createCommandEncoder({ label: 'frame' });
    const ctx = { engine: eng, graph: this, encoder: enc, frameBindGroup: eng.frameBindGroup, frameOffset: eng.frameOffset, width: this.width, height: this.height };
    const timed = [];
    try {
      for (const p of this.passes) {
        if (!live[p.index]) { eng.stats.culled++; continue; }
        // allocate transients that start here
        for (const h of [...p.allReads, ...p.allWrites]) if (!h.tex && h.firstUse === p.index) h.tex = eng.pool.acquire(h.desc);
        const ts = prof.beginPass(p.name, enc);
        if (p.kind === 'render') {
          const pass = enc.beginRenderPass({ label: p.name, ...this.attachments(p), timestampWrites: ts });
          try { p.fn(pass, ctx); } finally { pass.end(); }
        } else if (p.kind === 'compute') {
          const pass = enc.beginComputePass({ label: p.name, timestampWrites: ts });
          try { p.fn(pass, ctx); } finally { pass.end(); }
        } else {
          p.fn(enc, ctx);
        }
        if (ts) timed.push(p.name);
        eng.stats.passes++;
        // release transients that end here (pinned ones wait for the readbacks below)
        for (const h of [...p.allReads, ...p.allWrites]) if (!h.external && h.lastUse === p.index && h.tex && !this.pinned.has(h)) { eng.pool.release(h.tex); h.tex = null; }
      }
      prof.resolve(enc, timed);
      for (const rb of eng.pendingReadbacks.splice(0)) rb.record(enc);
      for (const h of this.pinned) if (!h.external && h.tex) { eng.pool.release(h.tex); h.tex = null; }
      dev.queue.submit([enc.finish()]);
    } catch (err) {
      // never leave a readback waiting on a frame that didn't happen
      for (const rb of eng.pendingReadbacks.splice(0)) rb.fail(err);
      for (const h of this.handles) if (!h.external && h.tex) { eng.pool.release(h.tex); h.tex = null; }
      throw err;
    } finally { prof.endFrame(); }
  }

  // helpers used by passes
  bindGroup(layout, resources, label) { return makeBindGroup(this.engine, layout, resources, label); }
}

// per-pass GPU timing through timestamp queries; CPU-side timing always
export class Profiler {
  constructor(engine) {
    this.engine = engine; this.enabled = engine.features.has('timestamp-query'); this.max = 256;   // a fluid with 60 pressure iterations is 70 passes
    this.last = {}; this.cpu = {}; this.history = []; this.frameStart = 0; this.count = 0;
    this.inflight = [];
    if (this.enabled) this.recreate(engine.device);
    engine.registry.track(this);
  }
  recreate(device) {
    if (!this.enabled) return;
    this.querySet = device.createQuerySet({ type: 'timestamp', count: this.max * 2 });
    this.resolveBuf = device.createBuffer({ size: this.max * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.staging = [0, 1, 2].map(() => ({ buf: device.createBuffer({ size: this.max * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false }));
  }
  beginFrame() { this.count = 0; this.frameStart = performance.now(); }
  beginPass(name) {
    if (!this.enabled || this.count >= this.max) return undefined;
    const i = this.count++;
    return { querySet: this.querySet, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
  }
  resolve(enc, names) {
    if (!this.enabled || !names.length) return;
    const st = this.staging.find((s) => !s.busy);
    if (!st) return;
    enc.resolveQuerySet(this.querySet, 0, names.length * 2, this.resolveBuf, 0);
    enc.copyBufferToBuffer(this.resolveBuf, 0, st.buf, 0, names.length * 16);
    st.busy = true;
    this.inflight.push({ st, names });
  }
  endFrame() {
    this.cpu.frame = performance.now() - this.frameStart;
    const job = this.inflight.shift();
    if (!job) return;
    job.st.buf.mapAsync(GPUMapMode.READ).then(() => {
      const t = new BigInt64Array(job.st.buf.getMappedRange());
      const out = {}; let total = 0;
      job.names.forEach((n, i) => { const ms = Number(t[i * 2 + 1] - t[i * 2]) / 1e6; out[n] = (out[n] ?? 0) + ms; total += ms; });
      out.gpuTotal = total;
      job.st.buf.unmap(); job.st.busy = false;
      this.last = out;
      this.history.push(total); if (this.history.length > 120) this.history.shift();
    }).catch(() => { job.st.busy = false; });
  }
  get gpuAvg() { return this.history.length ? this.history.reduce((a, b) => a + b, 0) / this.history.length : 0; }
}
