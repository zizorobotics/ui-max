// createEngine(): the one object a piece talks to.
//   const engine = await createEngine({ canvas });
//   engine.beginFrame({ frame, time, dt, seed, phase }, camera) → FrameGraph
//   engine.endFrame(graph)
//   await engine.readback() → { width, height, data: Uint8ClampedArray (RGBA) }

import { acquireDevice, configureCanvas, withErrorScopes, EngineError } from './device.js';
import { Registry } from './registry.js';
import { Buffer, Texture, TexturePool, UniformRing, Samplers, Layouts, makeBindGroup, BufferUsage, TextureUsage, bytesPerPixel } from './resources.js';
import { Shaders, VertexLayouts, ReversedZ, ReversedZReadOnly, Blend } from './shader.js';
import { FrameGraph, Profiler } from './graph.js';
import { mat4, vec3, alignTo } from './math.js';
import { Guard } from './guard.js';

export { Buffer, Texture, BufferUsage, TextureUsage, VertexLayouts, ReversedZ, ReversedZReadOnly, Blend, EngineError, makeBindGroup, mat4, vec3 };
export { Camera, OrbitControls, CameraPath } from './camera.js';
export { Mesh, InstanceBuffer, primitives, MESH_VS, identityInstance } from './mesh.js';
export { ParticleSystem, CONTRACT as PARTICLE_CONTRACT, SHADES, SHAPES, VEL } from './particles.js';
export { RULES, compileRules, listRules, registerRule, validateRule } from './rules.js';
export { loadPlugins, installPlugin, validatePlugin, loadedPlugins, PLUGIN_KINDS, PLUGIN_NAME } from './plugins.js';
export { Scan } from './scan.js';
export { Fluid2D, ReactionDiffusion, Automaton, TrailField, advect, diffuse, decay, gradient, curlOf, divergenceOf, splat, flowField, fillField, readField, fieldStats, writeField } from './fields.js';
export { sdfPass, bakeSDF, SDF_WGSL, SDF_MARCH_WGSL } from './sdf.js';
export { litPipeline, LitPipeline, lights, lightsParams, materialParams, color, LIT_WGSL, LIGHTS_PACK, MATERIAL_PACK, MAX_LIGHTS, KIND, envParams, envStops, ENV_MAX_STOPS, envWGSL, envImage, ENV_PRESETS, ENV_DEFAULTS, ENV_PACK, fullscreenNow } from './shading.js';
export { textTexture, glyphAtlas, asciiPass, textOverlay, TEXT_WGSL, layoutText, layoutGlyphs, fontMeasure, fontAvailable, DISPLAY_FONTS, glyphLayer, GlyphLayer, GLYPH_DEFAULTS, GLYPH_FAR, MOTIONS } from './text.js';
export { textSDF, maskSDF, jumpFlood, jumpFloodSDF, text3d, text3dSystem, Text3D, TEXT3D_DEFAULTS, MATERIAL_PRESETS, MAX_STRIPE_COLORS, TEXTSDF_WGSL, glint, amiga, readChannel } from './textsdf.js';
export { warp, WARP_FIELDS, WARP_MAX_COPIES, WARP_MAX_COLORS } from './warp.js';
export { shapes, Shapes, shapeSystem, buildShapes, packShapes, listShapes, SHAPES_WGSL, SHAPE_BLENDS, GuardedBuffer } from './shapes.js';
export { pixels, Pixels, pixelsSystem, buildPixels, rasterSprite, pixelsCache, DEFAULT_LEGEND } from './pixels.js';
export { instances, Instances, instancesSystem, flowAt, flowParams, placementOf, lightsOf, curl3 as curl3CPU, snoise3 as snoise3CPU } from './instances.js';
export { strokes, Strokes, strokesSystem, generate as generateStrokes, listGenerators, registerGenerator, flattenSvg, flattenSubpath, svgSubpaths, placementMatrix, buildStrokeGeometry, joinInfo, strokeTransform, staffLayout, parseMeasure, computeMotion, MOTION_KEYS, STROKES_WGSL, STROKE_DEFAULTS } from './strokes.js';
export { writeText, signPaths, listLetters, LETTER_STYLES, SIGN_NAMES, MOVEMENT } from './lettering.js';
export { fitPlan, runPlan, vary, joinPlans, mapPlan, spanOf } from './pen.js';
export { PAPER_DEFAULTS, sheetFill } from './paper.js';
export { printLit, PRINT_WGSL, HATCH_WGSL, blueNoise, blueNoiseTexture, errorDiffuseCPU, DIFFUSION_KERNELS, THRESHOLD_KERNELS, kernelInfo, toneTransfer, compensationCurve, applyCurve, cssColor } from './print.js';
export { PATTERNS, PATTERN_NAMES, PATTERN_WGSL, patternId, patternBit, patternShare, bayer2, bayer4, bayer8 } from './patterns.js';
export { scatter, Scatter, scatterSystem, scatterLayout, scatterImage, throwOf, colourIn, SCATTER_KINDS, SCATTER_DEFAULTS, KIND_DEFAULTS, FILL_DEFAULTS, SCATTER_WGSL } from './scatter.js';
export { loadImage, loadImages, imagePass, imageSystem, resolveImageRefs, buildMips } from './image.js';
export { quat } from './math.js';
export { History, Accumulator } from './feedback.js';
export * as post from './post.js';
export { screenPass, registerEffect, listEffects } from './post.js';
export { packParams } from './params.js';
export { makeRng, makeNoise } from './random.js';
export { DriverSet, drive, ease, easeFn, bezier, compileDriver, compileExpr, isDriver, isLive, DRIVER_KINDS } from './drivers.js';
export { Inputs, inputUniforms, analyseAudio, analyseAudioFile } from './inputs.js';
export { Guard, BudgetError, BUDGETS, WATCHDOG, checkLoops } from './guard.js';
export { graphCurve, pathCurve, easeCurve, corners, fit as fitCurve, sample as sampleCurve, CURVE_MODES } from './curves.js';
export { WGSL } from './wgsl/lib.js';

const FRAME_BYTES = 4 * 64 + 16 + 16 + 16 + 4 * 16;   // Frame struct in wgsl/lib.js (camera, clock, then four input vec4s)
const NEUTRAL_INPUTS = new Float32Array([0.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);

// every engine alive in this page (the GPU test page destroys them after each test: a page holding dozens of devices
// runs the D3D12 driver out of descriptor heaps)
export const liveEngines = new Set();

export async function createEngine({ canvas, debug = false, alphaMode = 'opaque', powerPreference } = {}) {
  const engine = new Engine({ canvas, debug, alphaMode });
  await engine.init({ powerPreference });
  liveEngines.add(engine);
  return engine;
}

export class Engine {
  constructor({ canvas, debug, alphaMode }) {
    this.canvas = canvas; this.debug = debug; this.alphaMode = alphaMode;
    this.registry = new Registry(); this.frameIndex = 0; this.lost = false; this.dead = false; this.deviceGeneration = 0;
    this.guard = new Guard(this);   // budgets (master until a runner sets the tier), watchdog, device-loss limit
    this.stats = { passes: 0, culled: 0, draws: 0 };
    this.listeners = { restore: [] };
    this.pendingReadbacks = [];
  }
  // changes whenever a bind group built on the uniform ring or on recreated resources must be rebuilt
  get bindGeneration() { return this.deviceGeneration * 1e6 + this.uniforms.generation; }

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
    if (this.lost || this.dead) return;
    // a piece that keeps resetting the GPU stops instead of taking it down again (three losses within a minute)
    if (!this.guard.lost()) { this.dead = true; console.error(`[engine] not recovering: ${this.guard.messages.at(-1)}`); return; }
    this.lost = true;
    try {
      const got = await acquireDevice({ debug: this.debug, onLost: () => this.recover() });
      this.device = got.device; this.features = got.features; this.limits = got.limits;
      if (this.canvas) ({ ctx: this.ctx, format: this.canvasFormat } = configureCanvas(this.device, this.canvas, { alphaMode: this.alphaMode }));
      this.registry.recreateAll(this.device);
      this.deviceGeneration++;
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
    if (!this._frameBG || this._frameBGGen !== this.bindGeneration) {
      this._frameBG = makeBindGroup(this, this.frameLayout, [{ buffer: this.uniforms.buf, offset: 0, size: alignTo(FRAME_BYTES, 256) }], 'frame');
      this._frameBGGen = this.bindGeneration;
    }
    return this._frameBG;
  }

  // clock: { frame, time, dt, seed, phase }; camera: Camera (optional: a 2D piece can pass none)
  beginFrame(clock, camera = null, { offscreen = false, width, height } = {}) {
    if (this.lost || this.dead) return null;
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
    f.set(clock.inputUniforms ?? NEUTRAL_INPUTS, 76);   // F.pointer, F.motion, F.scroll, F.audio
    this.frameOffset = u.offset; this._frameSlice = u; this._frameAspect = w / h;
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

  // write the camera into this frame's uniforms again: a piece that moves the camera inside frame() gets
  // this frame's matrices, not last frame's (the runner calls this after frame())
  syncCamera(camera) {
    if (!camera || !this._frameSlice) return;
    camera.update(this._frameAspect);
    const f = this._frameSlice.f32;
    f.set(camera.view, 0); f.set(camera.proj, 16); f.set(camera.viewProj, 32); f.set(camera.invViewProj, 48); f.set(camera.position, 64);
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

  // exact pixels of the presented canvas, any Texture, or any frame-graph handle (pin it first with
  // graph.pin(handle); the runner does that for you in renderPasses). Call before endFrame(); resolves
  // after the frame is submitted. Several readbacks per frame are fine.
  //   raw: true → decoded floats (Float32Array, 4 channels per pixel; missing channels are 0, alpha 1):
  //               signs, HDR values and NaNs survive. Depth textures come back as a single float in .x.
  //   default   → 8-bit RGBA (Uint8ClampedArray), clamped
  readback(texture = null, { raw = false } = {}) {
    const dev = this.device;
    return new Promise((resolve, reject) => {
      this.pendingReadbacks.push({
        fail: reject,
        record: (enc) => {
          const src = texture?.tex ?? texture;                      // a Handle carries its Texture in .tex
          if (texture && !src?.gpu) { reject(new Error(`readback: "${texture.name ?? '?'}" has no texture (pin a transient with graph.pin(handle) before reading it)`)); return; }
          const gpu = src?.gpu ?? this.currentCanvasTexture;
          const w = src?.width ?? this.width, h = src?.height ?? this.height;
          const format = src?.format ?? src?.desc?.format ?? this.currentCanvasFormat ?? this.canvasFormat;
          const { channels, kind, bytes } = describeFormat(format);
          const bytesPerRow = alignTo(w * bytes, 256);
          const buf = dev.createBuffer({ label: 'readback', size: bytesPerRow * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
          enc.copyTextureToBuffer({ texture: gpu, aspect: kind === 'depth' ? 'depth-only' : 'all' }, { buffer: buf, bytesPerRow }, [w, h]);
          queueMicrotask(async () => {
            try {
              await buf.mapAsync(GPUMapMode.READ);
              const bytesIn = new Uint8Array(buf.getMappedRange());
              const out = decodeTexels(bytesIn, { w, h, bytesPerRow, channels, kind, bytes, bgra: format.startsWith('bgra') });
              buf.unmap(); buf.destroy();
              if (raw) resolve({ width: w, height: h, data: out, raw: true, format });
              else {
                const data = new Uint8ClampedArray(w * h * 4);
                for (let i = 0; i < data.length; i++) data[i] = Math.round(Math.min(1, Math.max(0, out[i])) * 255);
                resolve({ width: w, height: h, data, format });
              }
            } catch (e) { reject(e); }
          });
        },
      });
    });
  }

  destroy() { this.dead = true; liveEngines.delete(this); this.registry.destroyAll(); this.ctx?.unconfigure?.(); this.device.destroy(); }
}

export function halfToFloat(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}

// how a texture format lays out one texel: channel count, number kind, bytes per texel
export function describeFormat(format) {
  if (/^depth32float/.test(format)) return { channels: 1, kind: 'depth', bytes: 4 };
  const m = /^(rgba|bgra|rg|r)(8|16|32)(unorm|float|uint|sint)?/.exec(format);
  if (!m) throw new Error(`readback: unsupported format ${format}`);
  const channels = m[1].length === 4 ? 4 : m[1].length;
  const bits = +m[2];
  const kind = bits === 32 ? 'f32' : bits === 16 ? 'f16' : 'u8';
  return { channels, kind, bytes: channels * bits / 8 };
}
// decode a copied texture into floats, 4 channels per pixel
function decodeTexels(bytesIn, { w, h, bytesPerRow, channels, kind, bytes, bgra }) {
  const out = new Float32Array(w * h * 4);
  const f32 = new Float32Array(bytesIn.buffer, bytesIn.byteOffset, bytesIn.byteLength >> 2);
  const u16 = new Uint16Array(bytesIn.buffer, bytesIn.byteOffset, bytesIn.byteLength >> 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = (y * w + x) * 4, s = y * bytesPerRow + x * bytes;
    out[d + 3] = 1;
    for (let c = 0; c < channels; c++) {
      let v;
      if (kind === 'f32' || kind === 'depth') v = f32[(s >> 2) + c];
      else if (kind === 'f16') v = halfToFloat(u16[(s >> 1) + c]);
      else v = bytesIn[s + c] / 255;
      out[d + (bgra && c < 3 ? 2 - c : c)] = v;
    }
  }
  return out;
}
