// createEngine(): the one object a piece talks to.
//   const engine = await createEngine({ canvas });
//   engine.beginFrame({ frame, time, dt, seed, phase }, camera) → FrameGraph
//   engine.endFrame(graph)
//   await engine.readback() → { width, height, data: Uint8ClampedArray (RGBA) }

import { acquireDevice, configureCanvas, withErrorScopes, EngineError } from './device.js';
import { Registry } from './registry.js';
import { Buffer, Texture, TexturePool, UniformRing, Samplers, Layouts, makeBindGroup, BufferUsage, TextureUsage } from './resources.js';
import { Shaders, VertexLayouts, ReversedZ, ReversedZReadOnly, Blend } from './shader.js';
import { FrameGraph, Profiler } from './graph.js';
import { mat4, vec3, alignTo } from './math.js';

export { Buffer, Texture, BufferUsage, TextureUsage, VertexLayouts, ReversedZ, ReversedZReadOnly, Blend, EngineError, makeBindGroup, mat4, vec3 };
export { Camera, OrbitControls, CameraPath } from './camera.js';
export { Mesh, InstanceBuffer, primitives, MESH_VS, identityInstance } from './mesh.js';
export { ParticleSystem, CONTRACT as PARTICLE_CONTRACT } from './particles.js';
export { History, Accumulator } from './feedback.js';
export * as post from './post.js';
export { screenPass } from './post.js';
export { packParams } from './params.js';
export { makeRng, makeNoise } from './random.js';
export { WGSL } from './wgsl/lib.js';

const FRAME_BYTES = 4 * 64 + 16 + 16 + 16;   // Frame struct in wgsl/lib.js

export async function createEngine({ canvas, debug = false, alphaMode = 'opaque', powerPreference } = {}) {
  const engine = new Engine({ canvas, debug, alphaMode });
  await engine.init({ powerPreference });
  return engine;
}

export class Engine {
  constructor({ canvas, debug, alphaMode }) {
    this.canvas = canvas; this.debug = debug; this.alphaMode = alphaMode;
    this.registry = new Registry(); this.frameIndex = 0; this.lost = false;
    this.stats = { passes: 0, culled: 0, draws: 0 };
    this.listeners = { restore: [] };
  }

  async init({ powerPreference }) {
    const got = await acquireDevice({ powerPreference, debug: this.debug, onLost: () => this.recover() });
    this.adapter = got.adapter; this.device = got.device; this.features = got.features; this.limits = got.limits; this.info = got.info;
    if (this.canvas) ({ ctx: this.ctx, format: this.canvasFormat } = configureCanvas(this.device, this.canvas, { alphaMode: this.alphaMode }));
    // order matters: later ones use earlier ones
    this.shaders = new Shaders(this);
    this.layouts = new Layouts(this);
    this.samplers = new Samplers(this);
    this.pool = new TexturePool(this);
    this.uniforms = new UniformRing(this);
    this.profiler = new Profiler(this);
    this.frameLayout = this.layouts.get([{ buffer: 'uniform', dynamic: true, minSize: FRAME_BYTES }], 'frame');
    this._frameBG = null; this._frameBGGen = -1;
  }

  // device loss: get a new device, rebuild every registered resource, carry on
  async recover() {
    if (this.lost) return;
    this.lost = true;
    try {
      const got = await acquireDevice({ debug: this.debug, onLost: () => this.recover() });
      this.device = got.device; this.features = got.features; this.limits = got.limits;
      if (this.canvas) ({ ctx: this.ctx, format: this.canvasFormat } = configureCanvas(this.device, this.canvas, { alphaMode: this.alphaMode }));
      this.registry.recreateAll(this.device);
      this.frameLayout = this.layouts.get([{ buffer: 'uniform', dynamic: true, minSize: FRAME_BYTES }], 'frame');
      this._frameBG = null;
      for (const fn of this.listeners.restore) fn();
      console.warn('[engine] device recovered');
    } finally { this.lost = false; }
  }
  onRestore(fn) { this.listeners.restore.push(fn); }

  get width() { return this.canvas?.width ?? this._w ?? 1; }
  get height() { return this.canvas?.height ?? this._h ?? 1; }
  setSize(w, h) { if (this.canvas) { this.canvas.width = w; this.canvas.height = h; } this._w = w; this._h = h; }

  // the frame bind group covers the uniform ring with a dynamic offset; rebuilt only when the ring grows
  get frameBindGroup() {
    if (!this._frameBG || this._frameBGGen !== this.uniforms.generation) {
      this._frameBG = makeBindGroup(this, this.frameLayout, [{ buffer: this.uniforms.buf, offset: 0, size: alignTo(FRAME_BYTES, 256) }], 'frame');
      this._frameBGGen = this.uniforms.generation;
    }
    return this._frameBG;
  }

  // clock: { frame, time, dt, seed, phase }; camera: Camera (optional: a 2D piece can pass none)
  beginFrame(clock, camera = null, { offscreen = false, width, height } = {}) {
    if (this.lost) return null;
    this.uniforms.reset(); this.profiler.beginFrame();
    this.stats.passes = 0; this.stats.culled = 0; this.stats.draws = 0;
    const w = width ?? this.width, h = height ?? this.height;
    // frame uniforms
    const u = this.uniforms.alloc(FRAME_BYTES);
    const f = u.f32;
    if (camera) { camera.update(w / h); f.set(camera.view, 0); f.set(camera.proj, 16); f.set(camera.viewProj, 32); f.set(camera.invViewProj, 48); f.set(camera.position, 64); }
    else { f.set(mat4.create(), 0); f.set(mat4.create(), 16); f.set(mat4.create(), 32); f.set(mat4.create(), 48); }
    f[67] = clock.time ?? 0; f[68] = w; f[69] = h; f[70] = 1 / w; f[71] = 1 / h;
    f[72] = clock.frame ?? 0; f[73] = clock.dt ?? 1 / 60; f[74] = clock.seed ?? 0; f[75] = clock.phase ?? 0;
    this.frameOffset = u.offset;
    this.clock = clock;
    let canvasTexture = null, canvasFormat = this.canvasFormat;
    if (!offscreen && this.ctx) canvasTexture = this.ctx.getCurrentTexture();
    else {
      // headless output: an engine-owned texture stands in for the canvas, so capture never touches the swapchain
      if (!this.offscreenTarget || this.offscreenTarget.width !== w || this.offscreenTarget.height !== h) {
        this.offscreenTarget?.destroy();
        this.offscreenTarget = new Texture(this, { label: 'offscreen output', width: w, height: h, format: 'rgba8unorm',
          usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_SRC });
      }
      canvasTexture = this.offscreenTarget.gpu; canvasFormat = 'rgba8unorm';
    }
    this.currentCanvasTexture = canvasTexture; this.currentCanvasFormat = canvasFormat;
    return new FrameGraph(this, { width: w, height: h, canvasTexture, canvasFormat });
  }

  endFrame(graph) {
    if (!graph) return;
    this.uniforms.flush();
    const run = () => graph.execute();
    if (this.debug) withErrorScopes(this.device, true, run); else run();
    this.pool.endFrame();
    this.frameIndex++;
  }

  // a uniform block for a pass: returns { bindGroupEntry, f32, u32, view }
  uniform(bytes) { return this.uniforms.alloc(bytes); }
  // a bind-group entry for a uniform slice (static offset)
  uniformEntry(slice) { return { buffer: this.uniforms.buf, offset: slice.offset, size: slice.size }; }

  // exact pixels of the presented canvas (or any Texture) for this frame. Call before endFrame();
  // resolves after the frame is submitted.
  // raw: true returns decoded floats (Float32Array, RGBA) instead of 8-bit pixels: signs and NaNs survive
  readback(texture = null, { raw = false } = {}) {
    const dev = this.device;
    return new Promise((resolve, reject) => {
      this.pendingReadback = {
        fail: reject,
        record: (enc) => {
          const tex = texture?.gpu ?? this.currentCanvasTexture;
          const w = texture?.width ?? this.width, h = texture?.height ?? this.height;
          const format = texture?.format ?? this.currentCanvasFormat ?? this.canvasFormat;
          const bpp = /16float/.test(format) ? 8 : 4;
          const bytesPerRow = alignTo(w * bpp, 256);
          const buf = dev.createBuffer({ size: bytesPerRow * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
          enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow }, [w, h]);
          this.pendingReadback = null;
          queueMicrotask(async () => {
            try {
              await buf.mapAsync(GPUMapMode.READ);
              const raw16 = new Uint8Array(buf.getMappedRange()); const raw = raw16;
              if (raw && bpp === 8) {
                const f16 = new Uint16Array(raw16.buffer), out = new Float32Array(w * h * 4);
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = halfToFloat(f16[(y * bytesPerRow) / 2 + x * 4 + c]);
                buf.unmap(); buf.destroy(); resolve({ width: w, height: h, data: out, raw: true }); return;
              }
              const data = new Uint8ClampedArray(w * h * 4);
              if (bpp === 4) {
                const bgra = format.startsWith('bgra');
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                  const s = y * bytesPerRow + x * 4, d = (y * w + x) * 4;
                  data[d] = raw[bgra ? s + 2 : s]; data[d + 1] = raw[s + 1]; data[d + 2] = raw[bgra ? s : s + 2]; data[d + 3] = raw[s + 3];
                }
              } else {
                const f16 = new Uint16Array(raw.buffer);
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                  const s = (y * bytesPerRow) / 2 + x * 4, d = (y * w + x) * 4;
                  for (let c = 0; c < 4; c++) data[d + c] = Math.round(Math.min(1, Math.max(0, halfToFloat(f16[s + c]))) * 255);
                }
              }
              buf.unmap(); buf.destroy();
              resolve({ width: w, height: h, data });
            } catch (e) { reject(e); }
          });
        },
      };
    });
  }

  destroy() { this.registry.destroyAll(); this.device.destroy(); }
}

export function halfToFloat(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}
