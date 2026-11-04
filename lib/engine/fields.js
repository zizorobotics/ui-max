// 2D fields on textures: the substrates of the collection's process art.
//   Fluid2D            Stam's stable fluids (GPU Gems 38): advect → forces/splats → vorticity confinement →
//                      (viscosity) → divergence → pressure Jacobi → projection → advect dye. Ink, smoke, marbling.
//   ReactionDiffusion  Gray–Scott: two chemicals A, B diffuse at different rates, A + 2B → 3B, A is fed, B is killed.
//                      Spots, coral, worms, mazes, spirals; the look comes from (feed, kill) alone.
//   Automaton          cellular automata: Life-likes (B/S rules), cyclic (n states, rock-paper-scissors spirals),
//                      Wolfram's 1D elementary rules (rule 30, 90, 110 …) growing a row per step down the texture.
//   TrailField         the pheromone substrate of physarum / ant sims: deposit → diffuse (blur) → decay, read back by agents.
//   free ops           advect · diffuse · decay · gradient · curlOf · divergenceOf · splat · flowField, for custom processes,
//                      and readField / fieldStats (async readback, for tests and the inspect tool).
//
// Conventions (the same everywhere in this module):
//   coordinates   uv in 0..1 with the origin top-left (like i.uv), texel (x, y) with y down; `pos` of a splat is uv.
//   velocity      texels of the velocity texture per second (+x right, +y down); dt in seconds. A displacement in uv is v * dt / size.
//   radius        in texels of the target texture.
//   dissipation   a per-step multiplier (0.985 → 1.5 % lost every step); always clamped to ≤ 1.
//   boundary      'closed' (walls: velocity zero on the one-texel border, Neumann pressure, clamped reads) or 'wrap' (torus).
//   formats       rgba16float / rg16float / r16float only: filterable, blendable, no optional features needed.
//   stepping      Fluid2D / ReactionDiffusion / Automaton advance their own state in step(): what step() returns is the
//                 state for this frame and is read by the next step(); swap() exists for interface symmetry and does nothing.
//                 TrailField is a History: use(graph) → { prev, next }, write next, swap() at the end of the frame.
//   determinism   no Math.random anywhere; seeds come from hash functions of (texel, F.seed); fixed dt gives identical frames.
//   NaN safety    every read is sanitised (NaN → 0, |x| ≤ 6e4) before it can enter a ping-pong buffer; dt is clamped.
// WGSL keyword note: `self` is reserved in WGSL, so the rule contract names the cell `c`.

import { Texture, Buffer, TextureUsage as T, BufferUsage } from './resources.js';
import { History } from './feedback.js';
import { screenPass } from './post.js';
import { Blend } from './shader.js';
import { alignTo } from './math.js';

// ---------------------------------------------------------------------------------------------
// shared WGSL

// coordinate rules and the NaN guard. `san4` is what keeps a feedback buffer alive for a million frames.
const COMMON = /* wgsl */ `
fn wrapc(c: vec2i, s: vec2i) -> vec2i { return ((c % s) + s) % s; }
fn clampc(c: vec2i, s: vec2i) -> vec2i { return clamp(c, vec2i(0), s - vec2i(1)); }
fn san4(v_in: vec4f) -> vec4f { let v = select(v_in, vec4f(0.0), v_in != v_in); return clamp(v, vec4f(-6.0e4), vec4f(6.0e4)); }
fn on_border(c: vec2i, s: vec2i) -> bool { return c.x == 0 || c.y == 0 || c.x == s.x - 1 || c.y == s.y - 1; }
`;

// per-texture accessors (WGSL cannot pass textures to functions, so they are generated per binding name):
//   name_at(c: vec2i) → exact texel with the boundary rule applied
//   name_bl(uv)       → bilinear sample; clamp-to-edge through the sampler, or a 4-tap wrapped bilinear for 'wrap'
const texFns = (name, wrap) => /* wgsl */ `
fn ${name}_at(_c: vec2i) -> vec4f { let _s = vec2i(textureDimensions(${name})); return san4(textureLoad(${name}, ${wrap ? 'wrapc' : 'clampc'}(_c, _s), 0)); }
fn ${name}_bl(uv: vec2f) -> vec4f {
${wrap ? `  let _s = vec2i(textureDimensions(${name})); let _p = uv * vec2f(_s) - 0.5; let _fl = floor(_p); let _fr = _p - _fl; let _i = vec2i(_fl);
  let _a = textureLoad(${name}, wrapc(_i, _s), 0); let _b = textureLoad(${name}, wrapc(_i + vec2i(1, 0), _s), 0);
  let _c = textureLoad(${name}, wrapc(_i + vec2i(0, 1), _s), 0); let _d = textureLoad(${name}, wrapc(_i + vec2i(1, 1), _s), 0);
  return san4(mix(mix(_a, _b, _fr.x), mix(_c, _d, _fr.x), _fr.y));` : `  return san4(textureSampleLevel(${name}, linear, uv, 0.0));`}
}`;

const isWrap = (boundary) => boundary === 'wrap';
const fmt = (t) => t.format ?? t.desc?.format ?? 'rgba16float';
// a transient shaped like `src`
const like = (graph, name, src, opts = {}) => graph.texture(name, { format: fmt(src), width: src.width, height: src.height, ...opts });
// a handle for a Texture or a handle
const asHandle = (graph, x, name) => (x?.graph ? x : graph.import(name, x));
const clearTex = (graph, tex, name) => graph.pass(`${name}: clear`, { color: [{ handle: graph.import(name, tex), clear: { r: 0, g: 0, b: 0, a: 0 } }], sideEffects: true }, () => {});
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// ---------------------------------------------------------------------------------------------
// free field ops: (graph, handle, …) → handle. Each is one screenPass (advect with macCormack: three).

// semi-Lagrangian advection: each texel looks back along the velocity and takes what was there (Stam 1999).
// Unconditionally stable for any dt; bilinear sampling smears a little, macCormack (Selle 2008) wins most of it back:
// a forward and a backward trace estimate the error, the correction is clamped to the neighbourhood so it cannot ring.
export function advect(graph, src, velocity, { dt = 1 / 60, dissipation = 1, boundary = 'closed', macCormack = false, out = null, name = 'advect', zeroBorder = false } = {}) {
  const wrap = isWrap(boundary), diss = clamp01(dissipation);
  const o = out ?? like(graph, name, src);
  const extra = COMMON + texFns('src', wrap) + texFns('vel', wrap);
  const border = zeroBorder && !wrap ? 'if (on_border(vec2i(i.pos.xy), vec2i(textureDimensions(src)))) { c = vec4f(0.0); }' : '';
  const trace = (outH, from, sign, k) => screenPass(graph, { name, out: outH, inputs: { src: from, vel: velocity }, params: { dt: sign * dt, dissipation: k }, extra,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let v = vel_bl(i.uv).xy;
  let back = i.uv - v * U.dt / vec2f(textureDimensions(vel));
  var c = src_bl(back) * U.dissipation;
  ${border}
  return c;
}` });
  if (!macCormack) { trace(o, src, 1, diss); return o; }
  const hat = like(graph, `${name}-hat`, src), back = like(graph, `${name}-back`, src);
  trace(hat, src, 1, 1); trace(back, hat, -1, 1);
  screenPass(graph, { name: `${name} mc`, out: o, inputs: { src, hat, back, vel: velocity }, params: { dt, dissipation: diss }, extra: extra + texFns('hat', wrap) + texFns('back', wrap),
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let ci = vec2i(i.pos.xy);
  let v = vel_bl(i.uv).xy;
  let pos = i.uv - v * U.dt / vec2f(textureDimensions(vel));
  var c = hat_at(ci) + 0.5 * (src_at(ci) - back_at(ci));
  // limiter: stay inside the range of the four texels the back-trace landed between
  let p = pos * vec2f(textureDimensions(src)) - 0.5; let i0 = vec2i(floor(p));
  let a = src_at(i0); let b = src_at(i0 + vec2i(1, 0)); let cc = src_at(i0 + vec2i(0, 1)); let d = src_at(i0 + vec2i(1, 1));
  c = clamp(c, min(min(a, b), min(cc, d)), max(max(a, b), max(cc, d))) * U.dissipation;
  ${border}
  return c;
}` });
  return o;
}

// blur as diffusion. box3: 3×3 mean with taps `radius` texels apart; gauss5: separable 1-4-6-4-1, taps `radius` apart.
// Fractional radii work (bilinear taps). `iterations` repeats the kernel; `decay` multiplies the result; `add` is a texture summed in.
export function diffuse(graph, src, { radius = 1, iterations = 1, kernel = 'box3', boundary = 'closed', decay = 1, add = null, out = null, name = 'diffuse' } = {}) {
  const wrap = isWrap(boundary), k = clamp01(decay);
  let cur = src;
  const addDecl = add ? texFns('add', wrap) : '', addExpr = add ? ' + add_at(vec2i(i.pos.xy))' : '';
  for (let it = 0; it < Math.max(1, iterations | 0); it++) {
    const last = it === Math.max(1, iterations | 0) - 1;
    const o = last && out ? out : like(graph, name, src);
    const tail = last ? `return san4(c * U.decay${addExpr});` : 'return san4(c);';
    if (kernel === 'gauss5') {
      const h = like(graph, `${name}-h`, src);
      const line = (dir) => `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = vec2f(${dir}) * U.radius / vec2f(textureDimensions(src));
  var c = src_bl(i.uv) * 0.375;
  c += (src_bl(i.uv + px) + src_bl(i.uv - px)) * 0.25;
  c += (src_bl(i.uv + px * 2.0) + src_bl(i.uv - px * 2.0)) * 0.0625;
  ${dir === '0.0, 1.0' ? tail : 'return san4(c);'}
}`;
      screenPass(graph, { name: `${name} h`, out: h, inputs: { src: cur }, params: { radius, decay: k }, extra: COMMON + texFns('src', wrap), fs: line('1.0, 0.0') });
      screenPass(graph, { name: `${name} v`, out: o, inputs: last && add ? { src: h, add } : { src: h }, params: { radius, decay: k }, extra: COMMON + texFns('src', wrap) + (last ? addDecl : ''), fs: line('0.0, 1.0') });
    } else {
      screenPass(graph, { name, out: o, inputs: last && add ? { src: cur, add } : { src: cur }, params: { radius, decay: k }, extra: COMMON + texFns('src', wrap) + (last ? addDecl : ''),
        fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = U.radius / vec2f(textureDimensions(src));
  var c = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { c += src_bl(i.uv + vec2f(f32(x), f32(y)) * px); } }
  c *= 1.0 / 9.0;
  ${tail}
}` });
    }
    cur = o;
  }
  return cur;
}

// multiply a field by k (an exponential fade when applied every step)
export function decay(graph, src, k = 0.95, { out = null, name = 'decay' } = {}) {
  const o = out ?? like(graph, name, src);
  screenPass(graph, { name, out: o, inputs: { src }, params: { k: clamp01(k) }, extra: COMMON,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return san4(textureLoad(src, vec2i(i.pos.xy), 0)) * U.k; }` });
  return o;
}

// central differences, one texel apart. gradient of .r → rg16float; curl/divergence of .xy → r16float
const stencil = (graph, src, { boundary, out, name, format, body }) => {
  const o = out ?? graph.texture(name, { format, width: src.width, height: src.height });
  screenPass(graph, { name, out: o, inputs: { f: src }, extra: COMMON + texFns('f', isWrap(boundary)),
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy);
  let L = f_at(c + vec2i(-1, 0)); let R = f_at(c + vec2i(1, 0)); let T = f_at(c + vec2i(0, -1)); let B = f_at(c + vec2i(0, 1));
  ${body}
}` });
  return o;
};
export function gradient(graph, scalar, { boundary = 'closed', out = null, name = 'gradient' } = {}) {
  return stencil(graph, scalar, { boundary, out, name, format: 'rg16float', body: 'return vec4f(0.5 * vec2f(R.r - L.r, B.r - T.r), 0.0, 1.0);' });
}
export function curlOf(graph, velocity, { boundary = 'closed', out = null, name = 'curl' } = {}) {
  return stencil(graph, velocity, { boundary, out, name, format: 'r16float', body: 'return vec4f(0.5 * ((R.y - L.y) - (B.x - T.x)), 0.0, 0.0, 1.0);' });
}
export function divergenceOf(graph, velocity, { boundary = 'closed', out = null, name = 'divergence' } = {}) {
  return stencil(graph, velocity, { boundary, out, name, format: 'r16float', body: 'return vec4f(0.5 * ((R.x - L.x) + (B.y - T.y)), 0.0, 0.0, 1.0);' });
}

// Gaussian stamps, any number per call, drawn as instanced quads with blending: no readback, no per-splat pass.
//   splats: [{ pos: [u, v], radius (texels), value: number | [r, g, b, a] }]
//   mode: 'add' (value × falloff summed in) | 'max' | 'mix' (value.rgb painted over with alpha = value.a × falloff)
// The falloff is exp(-(d/radius)²), cut at 2.5 radii; splats do not wrap across the edge of a torus.
const SPLAT_CUT = 2.5;
export function splat(graph, target, splats, { mode = 'add', name = 'splat' } = {}) {
  if (!splats?.length) return target;
  const e = graph.engine, n = splats.length;
  const data = e.uniform(n * 32);
  splats.forEach((s, k) => {
    const v = typeof s.value === 'number' ? [s.value, s.value, s.value, s.value] : (s.value ?? [1, 1, 1, 1]);
    const o = k * 8;
    data.f32[o] = s.pos[0]; data.f32[o + 1] = s.pos[1]; data.f32[o + 2] = Math.max(1e-3, s.radius ?? 8); data.f32[o + 3] = 0;
    for (let c = 0; c < 4; c++) data.f32[o + 4 + c] = v[c] ?? 0;
  });
  const u = e.uniform(16); u.f32[0] = target.width; u.f32[1] = target.height; u.f32[2] = n;
  const layout = e.layouts.get([{ buffer: 'read-only-storage', dynamic: true }, { buffer: 'uniform', dynamic: true, minSize: 16 }], 'splat/layout');
  const blend = Blend[mode === 'mix' ? 'alpha' : mode === 'max' ? 'max' : 'additive'];
  const src = /* wgsl */ `#include <math>
#include <frame>
@group(0) @binding(0) var<uniform> F: Frame;
struct Splat { pos: vec2f, radius: f32, pad: f32, value: vec4f };
@group(1) @binding(0) var<storage, read> S: array<Splat>;
struct SplatInfo { size: vec2f, count: f32, pad: f32 };
@group(1) @binding(1) var<uniform> I: SplatInfo;
struct VOut { @builtin(position) clip: vec4f, @location(0) d: vec2f, @location(1) @interpolate(flat) inst: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let s = S[ii];
  let corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let d = corners[vi] * s.radius * ${SPLAT_CUT.toFixed(2)};
  let px = s.pos * I.size + d;
  var o: VOut; o.d = d; o.inst = ii;
  o.clip = vec4f(px.x / I.size.x * 2.0 - 1.0, 1.0 - px.y / I.size.y * 2.0, 0.0, 1.0);
  return o;
}
const TAIL: f32 = ${Math.exp(-SPLAT_CUT * SPLAT_CUT).toFixed(6)};
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let s = S[i.inst];
  let w = max(exp(-dot(i.d, i.d) / (s.radius * s.radius)) - TAIL, 0.0) / (1.0 - TAIL);
  ${mode === 'mix' ? 'return vec4f(s.value.rgb, s.value.a * w);' : 'return s.value * w;'}
}`;
  const format = fmt(target);
  return graph.pass(name, { color: [{ handle: target, load: 'load' }] }, (pass, ctx) => {
    const pipe = e.shaders.renderPipeline({ label: `splat/${mode}/${format}`, layouts: [e.frameLayout, layout], vertex: { src, entry: 'vs' }, fragment: { entry: 'fs', targets: [{ format, blend }] } });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, ctx.frameBindGroup, [ctx.frameOffset]);
    pass.setBindGroup(1, graph.bindGroup(layout, [{ buffer: e.uniforms.buf, offset: 0, size: data.size }, { buffer: e.uniforms.buf, offset: 0, size: u.size }], name), [data.offset, u.offset]);
    pass.draw(6, n);
    e.stats.draws++;
  });
}

// a velocity texture from a WGSL expression (vec2f, texels/s), for particles or advect():
//   flowField(graph, { wgsl: 'curl3(vec3f(uv * 4.0, F.time * 0.1), 0.02).xy * 60.0' })
// in scope: uv, p (texel centre), F, U (your params), any `inputs` textures (textureSampleLevel(name, linear, uv, 0.0)).
export function flowField(graph, { wgsl, width, height, format = 'rg16float', params = {}, inputs = {}, out = null, name = 'flow' }) {
  const o = out ?? graph.texture(name, { format, width: width ?? graph.width, height: height ?? graph.height });
  screenPass(graph, { name, out: o, inputs, params, extra: COMMON,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let uv = i.uv; let p = i.pos.xy; let v: vec2f = ${wgsl}; return san4(vec4f(v, 0.0, 1.0)); }` });
  return o;
}

// write a field from a WGSL expression (vec4f) — initial conditions, masks, dye from a formula
export function fillField(graph, target, wgsl, { params = {}, inputs = {}, name = 'fill' } = {}) {
  screenPass(graph, { name, out: target, inputs, params, extra: COMMON,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let uv = i.uv; let p = i.pos.xy; let c = vec2i(p); let s = vec2i(${target.width | 0}, ${target.height | 0}); return san4(vec4f(${wgsl})); }` });
  return target;
}

// ---------------------------------------------------------------------------------------------
// Fluid2D — stable fluids on a collocated grid (Stam; Harris, GPU Gems ch. 38)
//
//   const fluid = new Fluid2D(engine, { width, height, dissipation: { velocity: 0.99, dye: 0.985 }, pressureIters: 30, vorticity: 8 });
//   frame:  const { velocity, dye } = fluid.step(graph, { dt, splats: [{ pos: [u, v], radius, velocity: [vx, vy], dye: [r, g, b] }], forces });
//   reset:  fluid.pendingClear = true  (or fluid.clear(graph) inside a frame)
//
// Per step: advect v → body force → velocity splats → curl + vorticity confinement → viscosity (Jacobi, if > 0) →
// divergence → pressure (Jacobi × pressureIters, warm-started from last frame × warmStart) → v -= ∇p → advect dye → dye splats.
// Textures: velocity rg16float, dye rgba16float, pressure/divergence/curl r16float; velocity, dye and pressure are
// ping-pong pairs, intermediates are frame-graph transients. `forces` is a WGSL vec2f expression (texels/s²) with
// uv, p, c, v (velocity), dye_at(c) / dye_bl(uv), F and U.dt in scope, e.g. buoyancy: 'vec2f(0.0, -300.0 * luma(dye_at(c).rgb))'.
export class Fluid2D {
  constructor(engine, { label = 'fluid', width, height, dissipation = {}, pressureIters = 30, vorticity = 8, viscosity = 0, viscosityIters = 20,
    boundary = 'closed', macCormack = false, warmStart = 0.8, maxDt = 0.1 } = {}) {
    if (!width || !height) throw new Error('Fluid2D needs width and height');
    this.engine = engine; this.label = label; this.width = width; this.height = height;
    this.dissipation = { velocity: 0.99, dye: 0.985, ...dissipation };
    this.pressureIters = pressureIters; this.vorticity = vorticity; this.viscosity = viscosity; this.viscosityIters = viscosityIters;
    this.boundary = boundary; this.macCormack = macCormack; this.warmStart = warmStart; this.maxDt = maxDt;
    this.vel = new History(engine, { label: `${label}/vel`, width, height, format: 'rg16float' });
    this.dye = new History(engine, { label: `${label}/dye`, width, height, format: 'rgba16float' });
    this.pressure = new History(engine, { label: `${label}/pressure`, width, height, format: 'r16float' });
    const usage = T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC;
    this.divergence = new Texture(engine, { label: `${label}/div`, width, height, format: 'r16float', usage });
    this.curl = new Texture(engine, { label: `${label}/curl`, width, height, format: 'r16float', usage });
    this.pendingClear = false; this.frames = 0;
  }
  // the current state as Textures (readable with readField after the frame)
  get velocityTexture() { return this.vel.prev; }
  get dyeTexture() { return this.dye.prev; }
  get pressureTexture() { return this.pressure.prev; }
  // handles for the current state, for custom passes (velocity feeds particles, dye is the picture)
  use(graph) { return { velocity: graph.import(`${this.label}/vel`, this.vel.prev), dye: graph.import(`${this.label}/dye`, this.dye.prev) }; }
  swap() { /* step() advances the state itself */ }
  clear(graph) {
    this.vel.clear(graph); this.dye.clear(graph); this.pressure.clear(graph);
    clearTex(graph, this.divergence, `${this.label}/div`); clearTex(graph, this.curl, `${this.label}/curl`);
    this.frames = 0;
  }
  destroy() { this.vel.destroy(); this.dye.destroy(); this.pressure.destroy(); this.divergence.destroy(); this.curl.destroy(); }

  // initial conditions from WGSL expressions (uv, p, c, s in scope): fill(graph, { velocity: 'vec2f(40.0, 0.0)', dye: 'vec3f(uv, 0.0)' })
  fill(graph, { velocity = null, dye = null } = {}) {
    if (velocity) fillField(graph, graph.import(`${this.label}/vel`, this.vel.prev), `${velocity}, 0.0, 1.0`, { name: `${this.label}: fill v` });
    if (dye) fillField(graph, graph.import(`${this.label}/dye`, this.dye.prev), `${dye}, 1.0`, { name: `${this.label}: fill dye` });
  }

  step(graph, { dt = 1 / 60, splats = [], forces = null, pressureIters = this.pressureIters, vorticity = this.vorticity, viscosity = this.viscosity, dissipation = null } = {}) {
    const L = this.label, W = this.width, H = this.height, wrap = isWrap(this.boundary), bnd = this.boundary;
    const h = Math.min(Math.max(0, dt), this.maxDt);
    const diss = { ...this.dissipation, ...(dissipation ?? {}) };
    const tmp = (name, format = 'rg16float') => graph.texture(`${L}/${name}`, { format, width: W, height: H });
    const border = wrap ? '' : 'if (on_border(c, vec2i(textureDimensions(vel)))) { v = vec2f(0.0); }';
    const velFns = COMMON + texFns('vel', wrap);
    const vel0 = graph.import(`${L}/vel`, this.vel.prev), dye0 = graph.import(`${L}/dye`, this.dye.prev);

    // 1. velocity carries itself
    let v = advect(graph, vel0, vel0, { dt: h, dissipation: diss.velocity, boundary: bnd, macCormack: this.macCormack, out: tmp('v-advected'), name: `${L}: advect v`, zeroBorder: true });

    // 2. body force (a WGSL expression) and velocity splats
    if (forces) {
      const o = tmp('v-forced');
      screenPass(graph, { name: `${L}: forces`, out: o, inputs: { vel: v, dye: dye0 }, params: { dt: h }, extra: velFns + texFns('dye', wrap),
        fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let uv = i.uv; let p = i.pos.xy; let c = vec2i(p);
  var v = vel_at(c).xy;
  let f: vec2f = ${forces};
  v += f * U.dt;
  ${border}
  return san4(vec4f(v, 0.0, 1.0));
}` });
      v = o;
    }
    const vs = splats.filter((s) => s.velocity);
    if (vs.length) splat(graph, v, vs.map((s) => ({ pos: s.pos, radius: s.radius, value: [s.velocity[0], s.velocity[1], 0, 0] })), { name: `${L}: splat v` });

    // 3–4. vorticity confinement: push each texel sideways from the vorticity gradient, so eddies the grid would smear survive
    const curlH = graph.import(`${L}/curl`, this.curl);
    if (vorticity > 0) {
      curlOf(graph, v, { boundary: bnd, out: curlH, name: `${L}: curl` });
      const o = tmp('v-confined');
      screenPass(graph, { name: `${L}: vorticity`, out: o, inputs: { vel: v, curl: curlH }, params: { dt: h, eps: vorticity }, extra: velFns + texFns('curl', wrap),
        fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy);
  let w = curl_at(c).r;
  let L = abs(curl_at(c + vec2i(-1, 0)).r); let R = abs(curl_at(c + vec2i(1, 0)).r); let T = abs(curl_at(c + vec2i(0, -1)).r); let B = abs(curl_at(c + vec2i(0, 1)).r);
  var n = 0.5 * vec2f(R - L, B - T);
  n = n / (length(n) + 1e-5);
  var v = vel_at(c).xy + vec2f(n.y, -n.x) * w * U.eps * U.dt;
  ${border}
  return san4(vec4f(v, 0.0, 1.0));
}` });
      v = o;
    }

    // 5. viscosity: implicit diffusion by Jacobi, (x_L + x_R + x_T + x_B + α b) / (4 + α), α = 1 / (ν dt)
    if (viscosity > 0 && h > 0) {
      const alpha = 1 / (viscosity * h), rBeta = 1 / (4 + alpha), b = v;
      let x = v;
      for (let k = 0; k < this.viscosityIters; k++) {
        const o = tmp(k % 2 ? 'visc-b' : 'visc-a');
        screenPass(graph, { name: `${L}: viscosity`, out: o, inputs: { x, b }, params: { alpha, rBeta }, extra: COMMON + texFns('x', wrap) + texFns('b', wrap),
          fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy);
  let s = x_at(c + vec2i(-1, 0)) + x_at(c + vec2i(1, 0)) + x_at(c + vec2i(0, -1)) + x_at(c + vec2i(0, 1));
  return san4(vec4f((s.xy + U.alpha * b_at(c).xy) * U.rBeta, 0.0, 1.0));
}` });
        x = o;
      }
      v = x;
    }

    // 6. divergence of the intermediate velocity
    const divH = graph.import(`${L}/div`, this.divergence);
    divergenceOf(graph, v, { boundary: bnd, out: divH, name: `${L}: divergence` });

    // 7. pressure: Jacobi on ∇²p = div, p = (p_L + p_R + p_T + p_B − div) / 4, warm-started from last frame
    const iters = Math.max(1, pressureIters | 0);
    const pNext = graph.import(`${L}/p-next`, this.pressure.next); graph.keep(pNext);
    let p = graph.import(`${L}/p`, this.pressure.prev), scale = this.warmStart;
    for (let k = 0; k < iters; k++) {
      const o = k === iters - 1 ? pNext : tmp(k % 2 ? 'p-b' : 'p-a', 'r16float');
      screenPass(graph, { name: `${L}: pressure`, out: o, inputs: { p, div: divH }, params: { scale }, extra: COMMON + texFns('p', wrap) + texFns('div', wrap),
        fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy);
  let s = (p_at(c + vec2i(-1, 0)).r + p_at(c + vec2i(1, 0)).r + p_at(c + vec2i(0, -1)).r + p_at(c + vec2i(0, 1)).r) * U.scale;
  return vec4f((s - div_at(c).r) * 0.25, 0.0, 0.0, 1.0);
}` });
      p = o; scale = 1;
    }

    // 8. projection: subtract the pressure gradient → divergence-free velocity, into the persistent `next`
    const vNext = graph.import(`${L}/vel-next`, this.vel.next); graph.keep(vNext);
    screenPass(graph, { name: `${L}: project`, out: vNext, inputs: { vel: v, p }, extra: velFns + texFns('p', wrap),
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy);
  let g = 0.5 * vec2f(p_at(c + vec2i(1, 0)).r - p_at(c + vec2i(-1, 0)).r, p_at(c + vec2i(0, 1)).r - p_at(c + vec2i(0, -1)).r);
  var v = vel_at(c).xy - g;
  ${border}
  return san4(vec4f(v, 0.0, 1.0));
}` });

    // 9. dye rides the new velocity, then fresh ink lands
    const dNext = graph.import(`${L}/dye-next`, this.dye.next); graph.keep(dNext);
    advect(graph, dye0, vNext, { dt: h, dissipation: diss.dye, boundary: bnd, macCormack: this.macCormack, out: dNext, name: `${L}: advect dye` });
    const ds = splats.filter((s) => s.dye);
    if (ds.length) splat(graph, dNext, ds.map((s) => ({ pos: s.pos, radius: s.radius, value: [s.dye[0], s.dye[1], s.dye[2], s.dye[3] ?? 0] })), { name: `${L}: splat dye` });

    this.vel.swap(); this.dye.swap(); this.pressure.swap(); this.frames++;
    return { velocity: vNext, dye: dNext, pressure: pNext, divergence: divH, curl: curlH };
  }
}

// ---------------------------------------------------------------------------------------------
// ReactionDiffusion — Gray–Scott (Pearson 1993; Karl Sims' tutorial numbers)
//
//   const rd = new ReactionDiffusion(engine, { width, height, preset: 'coral', seed: 'center' });
//   frame:  const state = rd.step(graph, { steps: 8 });     // rg16float: r = A, g = B; show B (or 1 - A) to see the pattern
//
// A' = A + (dA ∇²A − A B² + f (1 − A)) dt,  B' = B + (dB ∇²B + A B² − (k + f) B) dt, 3×3 Laplacian (centre −1, edges 0.2, corners 0.05).
// With dA = 1, dB = 0.5, dt = 1 the pattern is set by (feed, kill) alone; `presets` are the classic pairs. `vary` is a WGSL
// vec2f(feed, kill) expression (uv, p, c, s in scope) for the Pearson map look: 'vec2f(0.01 + 0.09 * uv.y, 0.045 + 0.025 * uv.x)'.
export class ReactionDiffusion {
  static presets = {
    spots: { feed: 0.037, kill: 0.060 },        // solitary spots that divide (the default)
    mitosis: { feed: 0.0367, kill: 0.0649 },    // cells splitting in two
    coral: { feed: 0.0545, kill: 0.062 },       // branching growth, fingerprint ridges
    worms: { feed: 0.078, kill: 0.061 },        // wriggling worms
    mazes: { feed: 0.029, kill: 0.057 },        // labyrinths
    holes: { feed: 0.039, kill: 0.058 },        // negative spots
    chaos: { feed: 0.026, kill: 0.051 },        // never settles
    solitons: { feed: 0.030, kill: 0.062 },     // stable spots
    pulsing: { feed: 0.025, kill: 0.060 },      // breathing spots
    movingSpots: { feed: 0.014, kill: 0.054 },  // spots that travel
    waves: { feed: 0.014, kill: 0.045 },        // travelling waves
    spirals: { feed: 0.018, kill: 0.051 },      // spots and loops, spiral tips
    uskate: { feed: 0.062, kill: 0.06093 },     // U-skate world: gliders
  };
  constructor(engine, { label = 'rd', width, height, preset = null, feed, kill, dA = 1, dB = 0.5, dt = 1, stepsPerFrame = 8, boundary = 'wrap', seed = 'center', vary = null, format = 'rg16float' } = {}) {
    if (!width || !height) throw new Error('ReactionDiffusion needs width and height');
    const p = preset ? ReactionDiffusion.presets[preset] : null;
    if (preset && !p) throw new Error(`ReactionDiffusion: unknown preset "${preset}" (${Object.keys(ReactionDiffusion.presets).join(', ')})`);
    this.engine = engine; this.label = label; this.width = width; this.height = height; this.format = format;
    this.feed = feed ?? p?.feed ?? 0.037; this.kill = kill ?? p?.kill ?? 0.06; this.dA = dA; this.dB = dB; this.dt = dt;
    this.stepsPerFrame = stepsPerFrame; this.boundary = boundary; this.vary = vary;
    this.state = new History(engine, { label, width, height, format });
    this.seedSpec = seed; this.seeded = false; this.frames = 0; this.pendingClear = false; this._stagings = [];
  }
  get texture() { return this.state.prev; }
  use(graph) { return graph.import(this.label, this.state.prev); }
  swap() { /* step() advances the state itself */ }
  clear(graph) { this.state.clear(graph); this.seeded = false; this.frames = 0; }
  destroy() { this.state.destroy(); for (const s of this._stagings) s.buf.destroy(); }

  // seed: 'center' | 'spots' | 'noise' | { kind, size, count, density } | { wgsl: 'vec2f(A, B) expression' } | { data: Float32Array (A,B per texel) }
  seed(graph, spec = this.seedSpec) {
    const target = graph.import(`${this.label}/seed`, this.state.prev);
    const o = typeof spec === 'string' ? { kind: spec } : spec;
    const kind = o.kind ?? (o.data ? 'data' : o.wgsl ? 'wgsl' : 'center');
    if (kind === 'data') { this._upload(graph, o.data); this.seeded = true; this.frames = 0; return; }
    const size = `max(2.0, ${o.size ?? 0.04} * f32(min(s.x, s.y)))`;
    const exprs = {
      center: `vec2f(1.0, select(0.0, 1.0, all(abs(p - vec2f(s) * 0.5) < vec2f(${size}))))`,
      spots: `seed_spots(p, vec2f(s), ${size}, ${(o.count ?? 12) | 0})`,
      noise: `vec2f(1.0, select(0.0, 1.0, snoise2(p * ${(o.scale ?? 0.05).toFixed(4)} + F.seed * 10.0) > ${(1 - 2 * (o.density ?? 0.2)).toFixed(4)}))`,
      wgsl: o.wgsl,
    };
    if (!exprs[kind]) throw new Error(`ReactionDiffusion.seed: unknown kind "${kind}"`);
    screenPass(graph, { name: `${this.label}: seed`, out: target, extra: COMMON + /* wgsl */ `
fn seed_spots(p: vec2f, s: vec2f, hs: f32, count: i32) -> vec2f {
  var b = 0.0;
  for (var k = 0; k < count; k++) { let ctr = hash22(vec2f(f32(k) * 7.13 + F.seed, 3.7 + f32(k))) * s; if (all(abs(p - ctr) < vec2f(hs))) { b = 1.0; } }
  return vec2f(1.0, b);
}`,
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let uv = i.uv; let p = i.pos.xy; let c = vec2i(p); let s = vec2i(${this.width}, ${this.height}); let ab: vec2f = ${exprs[kind]}; return vec4f(clamp(ab, vec2f(0.0), vec2f(1.0)), 0.0, 1.0); }` });
    this.seeded = true; this.frames = 0;
  }
  _upload(graph, data) {
    for (const s of this._stagings.splice(0)) if (s.frame < this.engine.frameIndex) s.buf.destroy(); else this._stagings.push(s);
    this._stagings.push({ buf: writeField(graph, this.state.prev, data, { name: `${this.label}: upload` }), frame: this.engine.frameIndex });
  }

  step(graph, { steps = this.stepsPerFrame, feed = this.feed, kill = this.kill, dt = this.dt, dA = this.dA, dB = this.dB } = {}) {
    if (!this.seeded) this.seed(graph);
    const n = Math.max(1, steps | 0), L = this.label, wrap = isWrap(this.boundary);
    const next = graph.import(`${L}/next`, this.state.next); graph.keep(next);
    let cur = graph.import(`${L}/cur`, this.state.prev);
    const fs = `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let uv = i.uv; let p = i.pos.xy; let c = vec2i(p); let s = vec2i(textureDimensions(st));
  let st0 = st_at(c);
  let lap = (st_at(c + vec2i(-1, 0)) + st_at(c + vec2i(1, 0)) + st_at(c + vec2i(0, -1)) + st_at(c + vec2i(0, 1))) * 0.2
          + (st_at(c + vec2i(-1, -1)) + st_at(c + vec2i(1, -1)) + st_at(c + vec2i(-1, 1)) + st_at(c + vec2i(1, 1))) * 0.05 - st0;
  let fk: vec2f = ${this.vary ?? 'vec2f(U.feed, U.kill)'};
  let a = st0.r; let b = st0.g; let abb = a * b * b;
  let na = a + (U.dA * lap.r - abb + fk.x * (1.0 - a)) * U.dt;
  let nb = b + (U.dB * lap.g + abb - (fk.y + fk.x) * b) * U.dt;
  return vec4f(clamp(na, 0.0, 1.0), clamp(nb, 0.0, 1.0), 0.0, 1.0);
}`;
    for (let k = 0; k < n; k++) {
      const out = k === n - 1 ? next : graph.texture(`${L}/t${k % 2}`, { format: this.format, width: this.width, height: this.height });
      screenPass(graph, { name: `${L}: step`, out, inputs: { st: cur }, params: { feed, kill, dt: Math.min(dt, 1), dA, dB }, extra: COMMON + texFns('st', wrap), fs });
      cur = out;
    }
    this.state.swap(); this.frames += n;
    return next;
  }
}

// ---------------------------------------------------------------------------------------------
// Automaton — cellular automata on a texture
//
//   const ca = new Automaton(engine, { width, height, rule: 'life' | 'highlife' | 'cyclic' | 'rule30' | { wgsl }, states: 8, boundary: 'wrap', seed: 'random' });
//   frame:  const state = ca.step(graph, { steps: 1 });     // .r is the cell state; life keeps the age in .g, cyclic puts state/(n-1) in .g
//
// Custom rule contract (WGSL; `self` is a reserved word, so the cell is `c`):
//   fn rule(c: vec4f, n: array<vec4f, 8>, coord: vec2i) -> vec4f      n = N, NE, E, SE, S, SW, W, NW (N is y - 1, up on screen)
//   helpers: count_alive(n, threshold) → i32, count_state(n, s) → i32 (cells whose round(.r) == s), is_alive(c) → bool,
//   constants STATES and THRESH (from `states` / `threshold`). Copy a parameter array into a `var` before indexing it with a loop variable.
// 1D rules ('rule30', 'rule90', 'rule110' …, Wolfram codes) write one new row per step: row k holds generation k until the
// texture is full, then everything scrolls up by one row; .g holds the generation. Seeds for 1D rules fill row 0 only.
// Seeds: 'random' (density) | 'center' (random patch) | 'single' (one live cell) | { cells: [[x, y, value?], …] } | { wgsl } | { data }
export class Automaton {
  static rules = {
    life: /* wgsl */ `fn rule(c: vec4f, n: array<vec4f, 8>, coord: vec2i) -> vec4f { let k = count_alive(n, 0.5); let live = is_alive(c); let nxt = select(k == 3, k == 2 || k == 3, live); return vec4f(select(0.0, 1.0, nxt), select(0.0, c.g + 1.0, nxt), 0.0, 1.0); }`,
    highlife: /* wgsl */ `fn rule(c: vec4f, n: array<vec4f, 8>, coord: vec2i) -> vec4f { let k = count_alive(n, 0.5); let live = is_alive(c); let nxt = select(k == 3 || k == 6, k == 2 || k == 3, live); return vec4f(select(0.0, 1.0, nxt), select(0.0, c.g + 1.0, nxt), 0.0, 1.0); }`,
    // rock-paper-scissors with n states: a cell is eaten by the next state when THRESH or more neighbours hold it → spirals
    cyclic: /* wgsl */ `fn rule(c: vec4f, n: array<vec4f, 8>, coord: vec2i) -> vec4f { let s = i32(round(c.r)); let nx = (s + 1) % STATES; let adv = count_state(n, nx) >= THRESH; let ns = select(s, nx, adv); return vec4f(f32(ns), f32(ns) / f32(max(STATES - 1, 1)), select(0.0, 1.0, adv), 1.0); }`,
  };
  constructor(engine, { label = 'ca', width, height, rule = 'life', states = 8, threshold = 1, boundary = 'wrap', format = 'rgba16float', seed = 'random', density = 0.3 } = {}) {
    if (!width || !height) throw new Error('Automaton needs width and height');
    this.engine = engine; this.label = label; this.width = width; this.height = height; this.format = format;
    this.states = Math.max(2, states | 0); this.threshold = Math.max(1, threshold | 0); this.boundary = boundary; this.density = density;
    const m = typeof rule === 'string' ? rule.match(/^rule(\d+)$/i) : null;
    this.oneD = !!m; this.ruleNumber = m ? (+m[1]) & 255 : 0; this.ruleName = typeof rule === 'string' ? rule : 'custom';
    this.ruleWGSL = typeof rule === 'object' ? rule.wgsl : (this.oneD ? '' : Automaton.rules[rule]);
    if (!this.oneD && !this.ruleWGSL) throw new Error(`Automaton: unknown rule "${rule}" (${Object.keys(Automaton.rules).join(', ')}, ruleN, { wgsl })`);
    this.state = new History(engine, { label, width, height, format });
    this.seedSpec = seed; this.seeded = false; this.frames = 0; this.pendingClear = false; this._stagings = [];
  }
  get texture() { return this.state.prev; }
  use(graph) { return graph.import(this.label, this.state.prev); }
  swap() { /* step() advances the state itself */ }
  clear(graph) { this.state.clear(graph); this.seeded = false; this.frames = 0; }
  destroy() { this.state.destroy(); for (const s of this._stagings) s.buf.destroy(); }

  seed(graph, spec = this.seedSpec) {
    const o = typeof spec === 'string' ? { kind: spec } : spec;
    const kind = o.kind ?? (o.cells || o.data ? 'data' : o.wgsl ? 'wgsl' : 'random');
    if (kind === 'data') {
      let data = o.data;
      if (!data) {
        const ch = channelsOf(this.format); data = new Float32Array(this.width * this.height * ch);
        for (const [x, y, v = 1] of o.cells) if (x >= 0 && y >= 0 && x < this.width && y < this.height) data[(y * this.width + x) * ch] = v;
      }
      for (const s of this._stagings.splice(0)) if (s.frame < this.engine.frameIndex) s.buf.destroy(); else this._stagings.push(s);
      this._stagings.push({ buf: writeField(graph, this.state.prev, data, { name: `${this.label}: upload` }), frame: this.engine.frameIndex });
      this.seeded = true; this.frames = 0; return;
    }
    const cyclic = this.ruleName === 'cyclic';
    const rnd = cyclic ? `floor(hash12(p + F.seed * 17.0) * ${this.states}.0)` : `select(0.0, 1.0, hash12(p + F.seed * 17.0) < U.density)`;
    const gate = this.oneD ? ' * select(0.0, 1.0, c.y == 0)' : '';
    const centre = this.oneD ? 'select(0.0, 1.0, c.x == s.x / 2 && c.y == 0)' : `select(0.0, ${rnd}, all(abs(p - vec2f(s) * 0.5) < vec2f(max(3.0, ${o.size ?? 0.08} * f32(min(s.x, s.y))))))`;
    const exprs = {
      random: `${rnd}${gate}, 0.0, 0.0, 1.0`,
      center: `${centre}, 0.0, 0.0, 1.0`,
      single: `select(0.0, 1.0, c.x == s.x / 2 && c.y == ${this.oneD ? '0' : 's.y / 2'}), 0.0, 0.0, 1.0`,
      wgsl: o.wgsl,
    };
    if (!exprs[kind]) throw new Error(`Automaton.seed: unknown kind "${kind}"`);
    const target = graph.import(`${this.label}/seed`, this.state.prev);
    fillField(graph, target, exprs[kind], { params: { density: o.density ?? this.density }, name: `${this.label}: seed` });
    this.seeded = true; this.frames = 0;
  }

  step(graph, { steps = 1 } = {}) {
    if (!this.seeded) this.seed(graph);
    const n = Math.max(1, steps | 0), L = this.label, wrap = isWrap(this.boundary);
    const next = graph.import(`${L}/next`, this.state.next); graph.keep(next);
    let cur = graph.import(`${L}/cur`, this.state.prev);
    const extra = COMMON + texFns('st', wrap) + /* wgsl */ `
const STATES: i32 = ${this.states};
const THRESH: i32 = ${this.threshold};
const RULE: u32 = ${this.ruleNumber}u;
fn is_alive(c: vec4f) -> bool { return c.r > 0.5; }
fn count_alive(n: array<vec4f, 8>, threshold: f32) -> i32 { var m = n; var k = 0; for (var i = 0; i < 8; i++) { if (m[i].r > threshold) { k++; } } return k; }
fn count_state(n: array<vec4f, 8>, s: i32) -> i32 { var m = n; var k = 0; for (var i = 0; i < 8; i++) { if (i32(round(m[i].r)) == s) { k++; } } return k; }
fn rule1d(l: f32, m: f32, r: f32) -> f32 { let idx = select(0u, 4u, l > 0.5) | select(0u, 2u, m > 0.5) | select(0u, 1u, r > 0.5); return f32((RULE >> idx) & 1u); }
${this.ruleWGSL}`;
    const fs = this.oneD ? `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let s = vec2i(textureDimensions(st)); let c = vec2i(i.pos.xy);
  let k = i32(U.gen) + 1;                                   // the generation this step writes
  let full = k >= s.y;
  let compute = select(c.y == k, c.y == s.y - 1, full);      // the row being written; every other row is kept (or scrolled up)
  if (compute) {
    let y = select(k - 1, s.y - 1, full);                    // the row holding the previous generation
    let v = rule1d(st_at(vec2i(c.x - 1, y)).r, st_at(vec2i(c.x, y)).r, st_at(vec2i(c.x + 1, y)).r);
    return vec4f(v, f32(k), 0.0, 1.0);
  }
  return st_at(c + vec2i(0, select(0, 1, full)));
}` : `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let coord = vec2i(i.pos.xy);
  let c = st_at(coord);
  let n = array<vec4f, 8>(st_at(coord + vec2i(0, -1)), st_at(coord + vec2i(1, -1)), st_at(coord + vec2i(1, 0)), st_at(coord + vec2i(1, 1)),
                          st_at(coord + vec2i(0, 1)), st_at(coord + vec2i(-1, 1)), st_at(coord + vec2i(-1, 0)), st_at(coord + vec2i(-1, -1)));
  return san4(rule(c, n, coord));
}`;
    for (let k = 0; k < n; k++) {
      const out = k === n - 1 ? next : graph.texture(`${L}/t${k % 2}`, { format: this.format, width: this.width, height: this.height });
      screenPass(graph, { name: `${L}: step`, out, inputs: { st: cur }, params: { gen: this.frames + k }, extra, fs });
      cur = out;
    }
    this.state.swap(); this.frames += n;
    return next;
  }
}

// ---------------------------------------------------------------------------------------------
// TrailField — the pheromone map of a physarum / ant simulation (Jones 2010): agents sense it, deposit into it,
// and every step it is diffused (blurred) and decays. A History with a diffuse() step.
//
//   const field = new TrailField(engine, { width, height, kernel: 'box3' | 'gauss5', radius: 1, decay: 0.95, boundary: 'closed' });
//   per frame, in this order:
//     const sense = field.read(graph);                                   // prev: what agents sample this frame
//     … agent passes that read `sense` and draw deposits additively into a transient `dep` (cleared to 0) …
//     const trail = field.diffuse(graph, { deposit: dep });              // next = blur(prev) * decay + dep
//     post.display(graph, trail);  field.swap();                         // the runner swaps it for you if it tracks it
//   or deposit straight into `next` after diffuse(): graph.pass('deposit', { color: [{ handle: field.next-handle, load: 'load' }] }, …)
// Order of operations: deposits land on the already blurred-and-decayed map, so fresh trails are crisp this frame and
// spread next frame (deposit → [next frame] diffuse → decay). Deposits must be finite and ≥ 0: additive sprites are.
export class TrailField extends History {
  constructor(engine, { label = 'trail', width, height, format = 'rgba16float', kernel = 'box3', radius = 1, decay = 0.95, boundary = 'closed' } = {}) {
    super(engine, { label, width, height, format });
    this.kernel = kernel; this.radius = radius; this.decay = decay; this.boundary = boundary;
    this._graph = null; this._handles = null;
  }
  // one pair of handles per frame, shared by read() and diffuse()
  use(graph) { if (this._graph !== graph) { this._graph = graph; this._handles = super.use(graph); } return this._handles; }
  read(graph) { return this.use(graph).prev; }
  diffuse(graph, { radius = this.radius, decay = this.decay, kernel = this.kernel, deposit = null } = {}) {
    const { prev, next } = this.use(graph);
    diffuse(graph, prev, { radius, iterations: 1, kernel, boundary: this.boundary, decay, add: deposit, out: next, name: `${this.label}: diffuse` });
    return next;
  }
}

// ---------------------------------------------------------------------------------------------
// readback and upload (tests, the inspect tool, seeding from data). Never per frame in a piece.

export const channelsOf = (format) => (/^(rgba|bgra)/.test(format) ? 4 : /^rg/.test(format) ? 2 : 1);
const bytesPerChannel = (format) => (/32/.test(format) ? 4 : /16/.test(format) ? 2 : 1);

function halfToFloat(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}
const _f32 = new Float32Array(1), _u32 = new Uint32Array(_f32.buffer);
function floatToHalf(v) {
  _f32[0] = v; const x = _u32[0];
  const sign = (x >>> 16) & 0x8000, exp = (x >>> 23) & 0xff; let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
  const e = exp - 127 + 15;
  if (e >= 31) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    mant |= 0x800000; const shift = 14 - e; let half = mant >> shift;
    const rem = mant & ((1 << shift) - 1), mid = 1 << (shift - 1);
    if (rem > mid || (rem === mid && (half & 1))) half++;
    return sign | half;
  }
  let half = sign | (e << 10) | (mant >> 13); const rem = mant & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && (half & 1))) half++;
  return half;
}

// the exact texels of a persistent Texture (or a handle imported from one) as floats:
//   { width, height, channels, format, data: Float32Array (channel-interleaved, row-major, top row first), at(x, y, c) }
export async function readField(engine, texture) {
  const tex = texture?.tex ?? texture;
  if (!tex?.gpu) throw new Error('readField: needs a persistent Texture (frame-graph transients cannot be read back)');
  const w = tex.width, h = tex.height, format = fmt(tex), ch = channelsOf(format), bpc = bytesPerChannel(format);
  const bytesPerRow = alignTo(w * ch * bpc, 256), dev = engine.device;
  const buf = dev.createBuffer({ label: 'readField', size: bytesPerRow * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = dev.createCommandEncoder({ label: 'readField' });
  enc.copyTextureToBuffer({ texture: tex.gpu }, { buffer: buf, bytesPerRow, rowsPerImage: h }, [w, h, 1]);
  dev.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const raw = buf.getMappedRange(), data = new Float32Array(w * h * ch);
  if (bpc === 2) { const u16 = new Uint16Array(raw); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) data[(y * w + x) * ch + c] = halfToFloat(u16[(y * bytesPerRow) / 2 + x * ch + c]); }
  else if (bpc === 4) { const f32 = new Float32Array(raw); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) data[(y * w + x) * ch + c] = f32[(y * bytesPerRow) / 4 + x * ch + c]; }
  else { const u8 = new Uint8Array(raw); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) data[(y * w + x) * ch + c] = u8[y * bytesPerRow + x * ch + c] / 255; }
  buf.unmap(); buf.destroy();
  return { width: w, height: h, channels: ch, format, data, at(x, y, c = 0) { return data[(y * w + x) * ch + c]; } };
}

// summary numbers of one channel (plus every channel in perChannel): mean, min, max, nonZero (texel count), sum, nan
export async function fieldStats(engine, texture, { channel = 0 } = {}) {
  const f = await readField(engine, texture), n = f.width * f.height, per = [];
  for (let c = 0; c < f.channels; c++) {
    let sum = 0, min = Infinity, max = -Infinity, nonZero = 0, nan = 0;
    for (let i = 0; i < n; i++) { const v = f.data[i * f.channels + c]; if (v !== v) { nan++; continue; } sum += v; if (v < min) min = v; if (v > max) max = v; if (v !== 0) nonZero++; }
    per.push({ mean: sum / n, min, max, nonZero, sum, nan });
  }
  return { width: f.width, height: f.height, channels: f.channels, ...per[Math.min(channel, f.channels - 1)], perChannel: per };
}

// upload floats into a 16-bit float texture through the frame graph (ordered with the frame's passes). Returns the
// staging Buffer: destroy it once the frame is submitted (the classes above keep it one frame, then free it).
export function writeField(graph, texture, data, { name = 'writeField' } = {}) {
  const e = graph.engine, tex = texture?.tex ?? texture, w = tex.width, h = tex.height, format = fmt(tex), ch = channelsOf(format);
  if (bytesPerChannel(format) !== 2) throw new Error('writeField: 16-bit float formats only');
  if (data.length < w * h * ch) throw new Error(`writeField: need ${w * h * ch} floats, got ${data.length}`);
  const bytesPerRow = alignTo(w * ch * 2, 256), bytes = new Uint8Array(bytesPerRow * h), u16 = new Uint16Array(bytes.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) u16[(y * bytesPerRow) / 2 + x * ch + c] = floatToHalf(data[(y * w + x) * ch + c]);
  const staging = new Buffer(e, { label: name, usage: BufferUsage.COPY_SRC, data: bytes });
  const handle = asHandle(graph, texture, name);
  graph.transfer(name, { writes: [handle], sideEffects: true }, (enc) => enc.copyBufferToTexture({ buffer: staging.gpu, bytesPerRow, rowsPerImage: h }, { texture: tex.gpu }, [w, h, 1]));
  return staging;
}
