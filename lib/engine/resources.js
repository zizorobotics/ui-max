// GPU resources: buffers, textures, a transient texture pool, the per-frame uniform ring,
// and caches for samplers and bind-group layouts. Everything registers for device-loss recreation.

import { alignTo } from './math.js';

const U = GPUBufferUsage, T = GPUTextureUsage;
export const BufferUsage = U;
export const TextureUsage = T;
// buffers up to this size are zero-filled through a mapping at creation (see Buffer.recreate)
export const EXPLICIT_INIT_LIMIT = 256 << 20;

export class Buffer {
  constructor(engine, { label = 'buffer', size, usage, data = null }) {
    this.engine = engine; this.label = label; this.usage = usage;
    this.size = data ? alignTo(data.byteLength, 4) : alignTo(size, 4);
    this.guardBytes = engine.guard ? engine.guard.admitBytes(this.size, label) : 0;   // refused before allocating when over budget
    this.initial = data; this.gpu = null;
    this.recreate(engine.device);
    engine.registry.track(this);
  }
  recreate(device) {
    // every buffer is written through a mapping at creation (its data, or zeros): the buffer is then
    // initialised by us, never by the implementation's lazy clear, which on this machine was seen to
    // leave stray words at the start of fresh buffers
    const explicit = this.initial || this.size <= EXPLICIT_INIT_LIMIT;
    this.gpu = device.createBuffer({ label: this.label, size: this.size, usage: this.usage, mappedAtCreation: !!explicit });
    if (explicit) {
      const range = new Uint8Array(this.gpu.getMappedRange());
      if (this.initial) range.set(new Uint8Array(this.initial.buffer, this.initial.byteOffset, this.initial.byteLength));
      this.gpu.unmap();
    }
  }
  write(data, offset = 0) { this.engine.device.queue.writeBuffer(this.gpu, offset, data.buffer ?? data, data.byteOffset ?? 0, data.byteLength); }
  // read the buffer back (slow path: for tests, counters and tools, never per frame in a piece)
  async read(offset = 0, size = this.size - offset) {
    const dev = this.engine.device;
    const staging = dev.createBuffer({ size: alignTo(size, 4), usage: U.COPY_DST | U.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(this.gpu, offset, staging, 0, alignTo(size, 4));
    dev.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const out = staging.getMappedRange().slice(0);
    staging.unmap(); staging.destroy();
    return out;
  }
  destroy() { this.gpu?.destroy(); this.engine.registry.untrack(this); this.engine.guard?.releaseBytes(this.guardBytes); this.guardBytes = 0; }
}

export class Texture {
  constructor(engine, desc) {
    this.engine = engine;
    this.desc = { label: 'texture', format: 'rgba16float', mipLevelCount: 1, sampleCount: 1, depthOrArrayLayers: 1,
      usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC, ...desc };
    const d = this.desc;
    if (engine.guard) {
      engine.guard.admitTexture(d.width, d.height, d.label);
      this.guardBytes = engine.guard.admitBytes(d.width * d.height * d.depthOrArrayLayers * bytesPerPixel(d.format) * (d.mipLevelCount > 1 ? 1.34 : 1) * d.sampleCount, d.label);
    } else this.guardBytes = 0;
    this.gpu = null; this.view = null; this.mipViews = null;
    this.recreate(engine.device);
    engine.registry.track(this);
  }
  get width() { return this.desc.width; }
  get height() { return this.desc.height; }
  get format() { return this.desc.format; }
  recreate(device) {
    const d = this.desc;
    this.gpu = device.createTexture({ label: d.label, size: [d.width, d.height, d.depthOrArrayLayers], format: d.format,
      usage: d.usage, mipLevelCount: d.mipLevelCount, sampleCount: d.sampleCount, dimension: d.dimension ?? '2d' });
    this.view = this.gpu.createView({ label: d.label });
    this.mipViews = null;
  }
  mip(level) {
    if (!this.mipViews) this.mipViews = [];
    return this.mipViews[level] ??= this.gpu.createView({ baseMipLevel: level, mipLevelCount: 1, label: `${this.desc.label}/mip${level}` });
  }
  // upload an ImageBitmap / canvas / video frame
  upload(source, { flipY = false } = {}) {
    this.engine.device.queue.copyExternalImageToTexture({ source, flipY }, { texture: this.gpu }, [this.desc.width, this.desc.height]);
  }
  destroy() { this.gpu?.destroy(); this.engine.registry.untrack(this); this.engine.guard?.releaseBytes(this.guardBytes); this.guardBytes = 0; }
}

// transient textures: acquired by the frame graph, returned at the end of their last use,
// destroyed after sitting idle for a few frames
export class TexturePool {
  constructor(engine, { idleFrames = 8 } = {}) { this.engine = engine; this.free = new Map(); this.idleFrames = idleFrames; this.frame = 0; this.stats = { live: 0, bytes: 0 }; }
  key(d) { return `${d.width}x${d.height}:${d.format}:${d.usage}:${d.mipLevelCount ?? 1}:${d.sampleCount ?? 1}`; }
  acquire(desc) {
    const k = this.key(desc);
    const list = this.free.get(k);
    if (list?.length) { const t = list.pop(); t.lastUsed = this.frame; return t.tex; }
    const tex = new Texture(this.engine, { ...desc, label: desc.label ?? `pool ${k}` });
    tex.poolKey = k; this.stats.live++;
    this.stats.bytes += desc.width * desc.height * bytesPerPixel(desc.format) * (desc.mipLevelCount > 1 ? 1.34 : 1);
    return tex;
  }
  release(tex) {
    if (!tex.poolKey) return;
    if (!this.free.has(tex.poolKey)) this.free.set(tex.poolKey, []);
    this.free.get(tex.poolKey).push({ tex, lastUsed: this.frame });
  }
  endFrame() {
    this.frame++;
    for (const [k, list] of this.free) {
      const keep = list.filter((e) => {
        if (this.frame - e.lastUsed <= this.idleFrames) return true;
        this.stats.live--; this.stats.bytes -= e.tex.width * e.tex.height * bytesPerPixel(e.tex.format);
        e.tex.destroy(); return false;
      });
      if (keep.length) this.free.set(k, keep); else this.free.delete(k);
    }
  }
}

export function bytesPerPixel(format) {
  if (/rgba32|depth32float-stencil8/.test(format)) return 16;
  if (/rgba16|rg32/.test(format)) return 8;
  if (/rgba8|bgra8|rg16|r32|depth32|depth24|rg11b10|rgb10a2|depth16/.test(format)) return 4;
  if (/rg8|r16/.test(format)) return 2;
  return 1;
}

// All per-frame uniform data lives in one buffer. alloc() hands out 256-byte aligned slices;
// flush() uploads what the frame used in a single writeBuffer. Grows when a frame needs more.
export class UniformRing {
  constructor(engine, size = 4 << 20) {
    this.engine = engine; this.size = size; this.head = 0; this.generation = 0;
    this.cpu = new ArrayBuffer(size);
    this.buf = new Buffer(engine, { label: 'uniform ring', size, usage: U.UNIFORM | U.STORAGE | U.COPY_DST });
  }
  get gpu() { return this.buf.gpu; }
  reset() { this.head = 0; }
  alloc(bytes) {
    const size = alignTo(bytes, 256);
    if (this.head + size > this.size) this.grow(Math.max(this.size * 2, this.head + size));
    const offset = this.head; this.head += size;
    return { offset, size, f32: new Float32Array(this.cpu, offset, size / 4), u32: new Uint32Array(this.cpu, offset, size / 4), view: new DataView(this.cpu, offset, size) };
  }
  grow(newSize) {
    const cpu = new ArrayBuffer(newSize); new Uint8Array(cpu).set(new Uint8Array(this.cpu, 0, this.head));
    this.cpu = cpu; this.size = newSize; this.generation++;
    this.buf.destroy();
    this.buf = new Buffer(this.engine, { label: 'uniform ring', size: newSize, usage: U.UNIFORM | U.STORAGE | U.COPY_DST });
  }
  flush() { if (this.head) this.engine.device.queue.writeBuffer(this.buf.gpu, 0, this.cpu, 0, this.head); }
}

export class Samplers {
  constructor(engine) { this.engine = engine; this.cache = new Map(); engine.registry.track(this); }
  get(desc = {}) {
    const d = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge', ...desc };
    const k = JSON.stringify(d);
    if (!this.cache.has(k)) this.cache.set(k, this.engine.device.createSampler(d));
    return this.cache.get(k);
  }
  get linear() { return this.get(); }
  get nearest() { return this.get({ magFilter: 'nearest', minFilter: 'nearest', mipmapFilter: 'nearest' }); }
  get repeat() { return this.get({ addressModeU: 'repeat', addressModeV: 'repeat' }); }
  recreate() { this.cache.clear(); }
}

// Bind-group layouts from a compact spec, cached so pipelines share them.
//   [{ buffer: 'uniform'|'storage'|'read-only-storage', dynamic?, visibility? },
//    { texture: 'float'|'unfilterable-float'|'depth'|'uint'|'sint', dim?, multisampled? },
//    { storageTexture: '<format>', access? }, { sampler: 'filtering'|'non-filtering'|'comparison' }]
const VIS = { vertex: GPUShaderStage.VERTEX, fragment: GPUShaderStage.FRAGMENT, compute: GPUShaderStage.COMPUTE,
  fragcomp: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
  all: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE };
export class Layouts {
  constructor(engine) { this.engine = engine; this.cache = new Map(); engine.registry.track(this); }
  get(spec, label = 'layout') {
    const k = JSON.stringify(spec);
    if (this.cache.has(k)) return this.cache.get(k);
    const entries = spec.map((e, binding) => {
      // writable storage is not allowed in the vertex stage, so it defaults to fragment + compute
      const writable = e.buffer === 'storage' || (e.storageTexture && e.access !== 'read-only');
      const vis = VIS[e.visibility ?? (writable ? 'fragcomp' : 'all')];
      if (e.buffer) return { binding, visibility: vis, buffer: { type: e.buffer, hasDynamicOffset: !!e.dynamic, minBindingSize: e.minSize ?? 0 } };
      if (e.texture) return { binding, visibility: vis, texture: { sampleType: e.texture, viewDimension: e.dim ?? '2d', multisampled: !!e.multisampled } };
      if (e.storageTexture) return { binding, visibility: vis, storageTexture: { format: e.storageTexture, access: e.access ?? 'write-only', viewDimension: e.dim ?? '2d' } };
      if (e.sampler) return { binding, visibility: vis, sampler: { type: e.sampler } };
      throw new Error(`bad layout entry ${JSON.stringify(e)}`);
    });
    const l = this.engine.device.createBindGroupLayout({ label, entries });
    l.spec = spec;
    this.cache.set(k, l);
    return l;
  }
  recreate() { this.cache.clear(); }
}

// a bind group from resources in binding order:
//   Buffer | GPUBuffer | { buffer, offset, size } | Texture | graph Handle | { handle|texture, mip } | GPUTextureView | GPUSampler
export function makeBindGroup(engine, layout, resources, label = 'bind group') {
  const entries = resources.map((r, binding) => {
    if (r == null) throw new Error(`${label}: binding ${binding} is ${r}`);
    let resource;
    if (r instanceof Buffer) resource = { buffer: r.gpu };
    else if (r instanceof GPUBuffer) resource = { buffer: r };
    else if (r.buffer) resource = { buffer: r.buffer instanceof Buffer ? r.buffer.gpu : r.buffer, offset: r.offset ?? 0, size: r.size };
    else if (r instanceof Texture) resource = r.view;
    else if (r.graph && 'tex' in r) {                       // a frame-graph Handle
      if (!r.tex) throw new Error(`${label}: handle "${r.name}" has no texture at binding ${binding} (declare it in the pass's reads)`);
      resource = r.tex.view;
    } else if (r.mip != null && (r.handle || r.texture)) resource = (r.handle?.tex ?? r.texture).mip(r.mip);
    else resource = r;   // GPUTextureView or GPUSampler
    return { binding, resource };
  });
  return engine.device.createBindGroup({ label, layout, entries });
}
