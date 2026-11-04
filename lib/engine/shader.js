// WGSL preprocessing (#include), shader-module and pipeline caches, and compile diagnostics
// that point at the offending line. Caches are keyed by content, so calling
// renderPipeline(desc) every frame is a map lookup.

import { WGSL } from './wgsl/lib.js';
import { checkLoops } from './guard.js';

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export class ShaderError extends Error {}

export class Shaders {
  constructor(engine) {
    this.engine = engine; this.modules = new Map(); this.render = new Map(); this.compute = new Map();
    this.errors = []; this.pending = [];
    engine.registry.track(this);
  }
  recreate() { this.modules.clear(); this.render.clear(); this.compute.clear(); }

  // #include <name> lines pull from WGSL; each library is included once per module
  preprocess(src) {
    const seen = new Set();
    const expand = (s) => s.replace(/^[ \t]*#include\s*<([\w-]+)>[ \t]*$/gm, (_, name) => {
      if (seen.has(name)) return '';
      seen.add(name);
      const lib = WGSL[name];
      if (lib === undefined) throw new ShaderError(`unknown #include <${name}>`);
      return expand(lib);
    });
    return expand(src);
  }

  module(src, label = 'shader') {
    const code = this.preprocess(src);
    const key = fnv1a(code) + ':' + code.length;
    let m = this.modules.get(key);
    if (m) return m;
    // a loop that can never end would hang the GPU until the driver resets it: refuse it here, with the line
    const endless = checkLoops(code);
    if (endless) throw new ShaderError(`[wgsl] ${label}: ${endless}`);
    m = this.engine.device.createShaderModule({ label, code });
    m.sourceCode = code;
    this.modules.set(key, m);
    this.pending.push(this.diagnose(m, label));
    return m;
  }

  async diagnose(m, label) {
    const info = await m.getCompilationInfo();
    const lines = m.sourceCode.split('\n');
    for (const msg of info.messages) {
      const where = msg.lineNum ? `${label}:${msg.lineNum}:${msg.linePos}` : label;
      const ctx = msg.lineNum ? `\n    ${msg.lineNum - 1} | ${lines[msg.lineNum - 2] ?? ''}\n  > ${msg.lineNum} | ${lines[msg.lineNum - 1] ?? ''}\n    ${msg.lineNum + 1} | ${lines[msg.lineNum] ?? ''}` : '';
      const text = `[wgsl ${msg.type}] ${where}: ${msg.message}${ctx}`;
      if (msg.type === 'error') { this.errors.push(text); console.error(text); }
      else if (this.engine.debug) console.warn(text);
    }
  }
  // wait for every outstanding compilation check; throws if any module failed
  async check() {
    await Promise.all(this.pending.splice(0));
    if (this.errors.length) { const e = new ShaderError(this.errors.join('\n')); this.errors = []; throw e; }
  }

  // desc: { label, vertex: { src|module, entry, buffers }, fragment: { src|module, entry, targets },
  //         primitive, depthStencil, multisample, layouts: [GPUBindGroupLayout...] }
  renderPipeline(desc) {
    const vmod = desc.vertex.module ?? this.module(desc.vertex.src, desc.label + '/vs');
    const fmod = desc.fragment ? (desc.fragment.module ?? (desc.fragment.src ? this.module(desc.fragment.src, desc.label + '/fs') : vmod)) : null;
    const key = [desc.label, vmod.label, fnv1a(vmod.sourceCode), fmod ? fnv1a(fmod.sourceCode) : '-', desc.vertex.entry ?? 'vs', desc.fragment?.entry ?? 'fs',
      JSON.stringify(desc.vertex.buffers ?? []), JSON.stringify(desc.fragment?.targets ?? []), JSON.stringify(desc.primitive ?? {}),
      JSON.stringify(desc.depthStencil ?? {}), JSON.stringify(desc.multisample ?? {}), (desc.layouts ?? []).map((l) => JSON.stringify(l.spec)).join('|')].join('\u0001');
    let p = this.render.get(key);
    if (p) return p;
    p = this.engine.device.createRenderPipeline({
      label: desc.label,
      layout: desc.layouts ? this.engine.device.createPipelineLayout({ bindGroupLayouts: desc.layouts }) : 'auto',
      vertex: { module: vmod, entryPoint: desc.vertex.entry ?? 'vs', buffers: desc.vertex.buffers ?? [] },
      fragment: fmod ? { module: fmod, entryPoint: desc.fragment.entry ?? 'fs', targets: desc.fragment.targets } : undefined,
      primitive: { topology: 'triangle-list', cullMode: 'none', ...desc.primitive },
      depthStencil: desc.depthStencil,
      multisample: desc.multisample,
    });
    this.render.set(key, p);
    return p;
  }

  // a full-screen pass: `fs` is a fragment shader body with `fn fs(i: VSOut) -> @location(0) vec4f`
  // (the VSOut.uv is 0..1, top-left origin). targets: formats; blend: a Blend preset
  fullscreen({ label, fs, targets, layouts, blend }) {
    return this.renderPipeline({
      label, layouts,
      vertex: { src: `#include <fullscreen>\n${fs}`, entry: 'vs_fullscreen' },
      fragment: { entry: 'fs', targets: targets.map((t) => (typeof t === 'string' ? { format: t, blend } : t)) },
    });
  }

  computePipeline(desc) {
    const mod = desc.module ?? this.module(desc.src, desc.label + '/cs');
    const key = [desc.label, fnv1a(mod.sourceCode), desc.entry ?? 'main', (desc.layouts ?? []).map((l) => JSON.stringify(l.spec)).join('|'), JSON.stringify(desc.constants ?? {})].join('\u0001');
    let p = this.compute.get(key);
    if (p) return p;
    p = this.engine.device.createComputePipeline({
      label: desc.label,
      layout: desc.layouts ? this.engine.device.createPipelineLayout({ bindGroupLayouts: desc.layouts }) : 'auto',
      compute: { module: mod, entryPoint: desc.entry ?? 'main', constants: desc.constants },
    });
    this.compute.set(key, p);
    return p;
  }
}

// standard vertex layouts
export const VertexLayouts = {
  // position(3) normal(3) uv(2)
  mesh: { arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }] },
  // per-instance: model matrix as 4 x vec4 + colour
  instance: { arrayStride: 80, stepMode: 'instance', attributes: [3, 4, 5, 6].map((loc, i) => ({ shaderLocation: loc, offset: i * 16, format: 'float32x4' })).concat([{ shaderLocation: 7, offset: 64, format: 'float32x4' }]) },
};

// depth-stencil state for reversed-Z
export const ReversedZ = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
export const ReversedZReadOnly = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater' };

// blend presets for colour targets
export const Blend = {
  opaque: undefined,
  alpha: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } },
  premultiplied: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } },
  additive: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } },
  max: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' } },
  // ink over what is there (a toner sheet, a riso pass, a stain): dst × src
  multiply: { color: { srcFactor: 'dst', dstFactor: 'zero', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } },
};
