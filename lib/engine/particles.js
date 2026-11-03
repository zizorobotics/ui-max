// GPU-resident particles. Nothing about a particle ever crosses to the CPU during a frame.
//
//   state      array<vec4f>, 4 per slot   pos|life, vel|age, color, misc: 64 bytes each (SoA-friendly, no vec3 padding)
//   deadList   array<u32> + counter      free slots (a stack)
//   alive      2 × array<u32> + counters this frame's list and next frame's (ping-pong)
//   indirect   dispatch args for simulate, draw args for render — both written by the GPU
//
// Per frame:  emit (pops dead slots, appends to alive[cur])
//           → args  (dispatch size from alive[cur] count)
//           → simulate, indirect (ages, user update(), kills to dead, survivors to alive[next])
//           → args  (draw instanceCount from alive[next]; clears alive[cur] for next frame)
//           → draw, indirect (instanced billboards / segments, reading state through alive[next])
//
// The user supplies three WGSL functions (see CONTRACT) and gets F (frame) and U (their params).
// Determinism: emission seeds are (frame, emitter, k); the slot a particle lands in never enters its state.

import { Buffer, BufferUsage as B } from './resources.js';
import { Blend, ReversedZReadOnly } from './shader.js';
import { packParams } from './params.js';

export const CONTRACT = /* wgsl */ `
struct Particle { pos: vec3f, life: f32, vel: vec3f, age: f32, color: vec4f, misc: vec4f };
// the piece defines:
//   fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle        k = index within this frame's batch; r, r2 uniform in [0,1)
//   fn update(p: ptr<function, Particle>, dt: f32)          forces; age is advanced for you, life <= age kills
//   fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f   uv in -1..1 across the sprite; premultiplied colour out
`;

const WG = 256;

export class ParticleSystem {
  constructor(engine, {
    label = 'particles', capacity = 1 << 20, emitterId = 0,
    emit, update, shade = null, params = {},
    mode = 'sprite',            // 'sprite' (camera-facing quad) | 'segment' (quad along velocity) | 'point'
    size = 0.02,                // world units (or pixels if screenSpace)
    screenSpace = false, blend = 'additive', depthTest = false, softness = 0,
    extraWGSL = '',
  }) {
    this.engine = engine; this.label = label; this.capacity = capacity; this.emitterId = emitterId;
    this.userEmit = emit; this.userUpdate = update ?? 'fn update(p: ptr<function, Particle>, dt: f32) {}';
    this.userShade = shade ?? 'fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { let d = length(uv); let a = smoothstep(1.0, 0.6, d); return p.color * a; }';
    this.extraWGSL = extraWGSL;
    this.mode = mode; this.size = size; this.screenSpace = screenSpace; this.blend = blend; this.depthTest = depthTest; this.softness = softness;
    this.params = { ...params }; this.packer = packParams(params);
    this.cur = 0; this.emitRequested = 0; this.frameSeed = 0;
    this.makeBuffers();
    this.makeLayouts();
    engine.onRestore?.(() => this.reset());
  }

  makeBuffers() {
    const e = this.engine, n = this.capacity;
    this.state = new Buffer(e, { label: `${this.label}/state`, size: n * 64, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    this.deadList = new Buffer(e, { label: `${this.label}/dead`, size: n * 4, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    this.alive = new Buffer(e, { label: `${this.label}/alive`, size: n * 2 * 4, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    this.counters = new Buffer(e, { label: `${this.label}/counters`, size: 64, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    this.indirect = new Buffer(e, { label: `${this.label}/indirect`, size: 32, usage: B.STORAGE | B.INDIRECT | B.COPY_DST });
    this.reset();
  }

  // dead list holds every slot, alive lists empty: the start state for a deterministic run
  reset() {
    const n = this.capacity;
    const dead = new Uint32Array(n); for (let i = 0; i < n; i++) dead[i] = n - 1 - i;
    this.deadList.write(dead);
    this.counters.write(new Uint32Array([n, 0, 0, 0, 0, 0, 0, 0]));
    this.indirect.write(new Uint32Array([0, 1, 1, 0, 6, 0, 0, 0]));
    this.cur = 0;
  }

  makeLayouts() {
    const e = this.engine;
    // group 1: the system. binding 6 is the per-frame params (dynamic offset into the uniform ring)
    const sysSpec = (indirect) => [
      { buffer: 'storage' }, { buffer: 'storage' }, { buffer: 'storage' }, { buffer: 'storage' }, { buffer: indirect },
      { buffer: 'uniform', dynamic: true, minSize: 32 }, { buffer: 'uniform', dynamic: true, minSize: this.packer.size },
    ];
    this.sysLayout = e.layouts.get(sysSpec('storage'), `${this.label}/layout`);
    this.simLayout = e.layouts.get(sysSpec('read-only-storage'), `${this.label}/sim-layout`);
    this.renderLayout = e.layouts.get([
      { buffer: 'read-only-storage' }, { buffer: 'read-only-storage' },
      { buffer: 'uniform', dynamic: true, minSize: 32 }, { buffer: 'uniform', dynamic: true, minSize: this.packer.size },
    ], `${this.label}/render-layout`);
    this._bg = null; this._sbg = null; this._rbg = null; this._bgGen = -1;
  }
  get sysBindGroup() {
    if (!this._bg || this._bgGen !== this.engine.uniforms.generation) {
      this._bg = this.engine.device.createBindGroup({ label: `${this.label}/bg`, layout: this.sysLayout, entries: [
        { binding: 0, resource: { buffer: this.state.gpu } }, { binding: 1, resource: { buffer: this.deadList.gpu } },
        { binding: 2, resource: { buffer: this.alive.gpu } }, { binding: 3, resource: { buffer: this.counters.gpu } },
        { binding: 4, resource: { buffer: this.indirect.gpu } }, { binding: 5, resource: { buffer: this.engine.uniforms.gpu, offset: 0, size: 32 } },
        { binding: 6, resource: { buffer: this.engine.uniforms.gpu, offset: 0, size: this.packer.size } }] });
      const entries = [
        { binding: 0, resource: { buffer: this.state.gpu } }, { binding: 1, resource: { buffer: this.deadList.gpu } },
        { binding: 2, resource: { buffer: this.alive.gpu } }, { binding: 3, resource: { buffer: this.counters.gpu } },
        { binding: 4, resource: { buffer: this.indirect.gpu } }, { binding: 5, resource: { buffer: this.engine.uniforms.gpu, offset: 0, size: 32 } },
        { binding: 6, resource: { buffer: this.engine.uniforms.gpu, offset: 0, size: this.packer.size } }];
      this._sbg = this.engine.device.createBindGroup({ label: `${this.label}/sbg`, layout: this.simLayout, entries });
      this._rbg = this.engine.device.createBindGroup({ label: `${this.label}/rbg`, layout: this.renderLayout, entries: [
        { binding: 0, resource: { buffer: this.state.gpu } }, { binding: 1, resource: { buffer: this.alive.gpu } },
        { binding: 2, resource: { buffer: this.engine.uniforms.gpu, offset: 0, size: 32 } },
        { binding: 3, resource: { buffer: this.engine.uniforms.gpu, offset: 0, size: this.packer.size } }] });
      this._bgGen = this.engine.uniforms.generation;
    }
    return this._bg;
  }

  // the WGSL every pass shares: contract, user params struct, bindings, user functions
  get common() {
    return /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
#include <color>
#include <frame>
${CONTRACT}
struct SysParams { dt: f32, cur: u32, emitCount: u32, frameSeed: u32, capacity: u32, emitter: u32, _p0: u32, _p1: u32 };
${this.packer.struct('UserParams')}
@group(0) @binding(0) var<uniform> F: Frame;
`;
  }
  computeWGSL(indirectAccess = 'read_write') {
    return this.common + /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> P: array<vec4f>;
fn load_particle(slot: u32) -> Particle { let a = P[slot * 4u]; let b = P[slot * 4u + 1u]; var p: Particle; p.pos = a.xyz; p.life = a.w; p.vel = b.xyz; p.age = b.w; p.color = P[slot * 4u + 2u]; p.misc = P[slot * 4u + 3u]; return p; }
fn finite4(v: vec4f) -> bool { let n = v != v; let big = abs(v) > vec4f(1e30); return !(n.x || n.y || n.z || n.w || big.x || big.y || big.z || big.w); }
fn particle_finite(p: Particle) -> bool { return finite4(vec4f(p.pos, p.life)) && finite4(vec4f(p.vel, p.age)) && finite4(p.color) && finite4(p.misc); }
fn store_particle(slot: u32, p: Particle) { P[slot * 4u] = vec4f(p.pos, p.life); P[slot * 4u + 1u] = vec4f(p.vel, p.age); P[slot * 4u + 2u] = p.color; P[slot * 4u + 3u] = p.misc; }
@group(1) @binding(1) var<storage, read_write> dead: array<u32>;
@group(1) @binding(2) var<storage, read_write> alive: array<u32>;
struct Counters { dead: atomic<u32>, alive0: atomic<u32>, alive1: atomic<u32>, nanKilled: atomic<u32> };
@group(1) @binding(3) var<storage, read_write> C: Counters;
struct Indirect { dx: u32, dy: u32, dz: u32, _i0: u32, vertexCount: u32, instanceCount: u32, firstVertex: u32, firstInstance: u32 };
@group(1) @binding(4) var<storage, ${indirectAccess}> I: Indirect;
@group(1) @binding(5) var<uniform> S: SysParams;
@group(1) @binding(6) var<uniform> U: UserParams;
${this.extraWGSL}
${this.userEmit}
${this.userUpdate}

fn alive_count(list: u32) -> u32 { if (list == 0u) { return atomicLoad(&C.alive0); } return atomicLoad(&C.alive1); }
fn alive_push(list: u32, slot: u32) {
  var i: u32; if (list == 0u) { i = atomicAdd(&C.alive0, 1u); } else { i = atomicAdd(&C.alive1, 1u); }
  alive[list * S.capacity + i] = slot;
}

@compute @workgroup_size(${WG}) fn emit_main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x; if (k >= S.emitCount) { return; }
  let d = atomicSub(&C.dead, 1u);
  if (d == 0u || d > S.capacity) { atomicAdd(&C.dead, 1u); return; }   // no free slot
  let slot = dead[d - 1u];
  let s = vec3u(S.frameSeed, S.emitter, k);
  var p = emit(k, rand3(s), rand3(s + vec3u(7919u, 104729u, 1299709u)));
  p.age = 0.0;
  store_particle(slot, p);
  alive_push(S.cur, slot);
}

${indirectAccess === 'read_write' ? `@compute @workgroup_size(1) fn args_sim_main() {
  I.dx = (alive_count(S.cur) + ${WG - 1}u) / ${WG}u; I.dy = 1u; I.dz = 1u;
}
` : ''}

@compute @workgroup_size(${WG}) fn sim_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= alive_count(S.cur)) { return; }
  let slot = alive[S.cur * S.capacity + i];
  var p = load_particle(slot);
  p.age += S.dt;
  update(&p, S.dt);
  // a particle whose state went non-finite (a bad update, or a driver miscompile we have seen) must not
  // reach the frame buffer: one NaN sprite poisons every feedback buffer it touches, forever
  if (!particle_finite(p)) {
    atomicAdd(&C.nanKilled, 1u);
    let d = atomicAdd(&C.dead, 1u); dead[d] = slot;
    return;
  }
  if (p.age >= p.life) {
    let d = atomicAdd(&C.dead, 1u); dead[d] = slot;
  } else {
    store_particle(slot, p);
    alive_push(1u - S.cur, slot);
  }
}

${indirectAccess === 'read_write' ? `@compute @workgroup_size(1) fn args_draw_main() {
  I.vertexCount = ${this.mode === 'point' ? 1 : 6}u; I.instanceCount = alive_count(1u - S.cur); I.firstVertex = 0u; I.firstInstance = 0u;
  if (S.cur == 0u) { atomicStore(&C.alive0, 0u); } else { atomicStore(&C.alive1, 0u); }
}
` : ''}
`;
  }
  get renderWGSL() {
    const sizeExpr = this.screenSpace ? `vec2f(U_size * F.invRes.x * 2.0, U_size * F.invRes.y * 2.0) * clip.w` : `vec2f(U_size)`;
    return this.common + /* wgsl */ `
@group(1) @binding(0) var<storage, read> P: array<vec4f>;
fn finite4(v: vec4f) -> bool { let n = v != v; let big = abs(v) > vec4f(1e30); return !(n.x || n.y || n.z || n.w || big.x || big.y || big.z || big.w); }
fn particle_finite(p: Particle) -> bool { return finite4(vec4f(p.pos, p.life)) && finite4(vec4f(p.vel, p.age)) && finite4(p.color) && finite4(p.misc); }
fn load_particle(slot: u32) -> Particle { let a = P[slot * 4u]; let b = P[slot * 4u + 1u]; var p: Particle; p.pos = a.xyz; p.life = a.w; p.vel = b.xyz; p.age = b.w; p.color = P[slot * 4u + 2u]; p.misc = P[slot * 4u + 3u]; return p; }
@group(1) @binding(1) var<storage, read> alive: array<u32>;
@group(1) @binding(2) var<uniform> S: SysParams;
@group(1) @binding(3) var<uniform> U: UserParams;
${this.extraWGSL}
${this.userShade}
const U_size: f32 = ${this.size.toFixed(6)};
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) slot: u32, @location(2) viewZ: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let slot = alive[(1u - S.cur) * S.capacity + ii];
  let p = load_particle(slot);
  if (!particle_finite(p)) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }   // off-screen
  let corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi % 6u];
  var o: VOut; o.uv = c; o.slot = slot;
  ${this.mode === 'segment' ? `
  // a quad along the velocity: from the previous position to this one
  let a = F.viewProj * vec4f(p.pos - p.vel * S.dt * p.misc.x, 1.0);
  let b = F.viewProj * vec4f(p.pos, 1.0);
  let an = a.xy / a.w; let bn = b.xy / b.w;
  var dir = bn - an; let len = length(dir); dir = select(vec2f(1.0, 0.0), dir / len, len > 1e-6);
  let nrm = vec2f(-dir.y, dir.x) * vec2f(F.invRes.y / F.invRes.x, 1.0);
  let half = U_size * F.invRes.y;
  let along = select(an, bn, c.x > 0.0);
  o.clip = vec4f(along + nrm * c.y * half * F.invRes.x / F.invRes.y, b.z / b.w, 1.0);
  o.viewZ = b.w;` : `
  let clip = F.viewProj * vec4f(p.pos, 1.0);
  // behind or on the near plane a sprite's quad would explode after the perspective divide: cull it
  if (clip.w <= 1e-4) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }
  // camera-facing: offset in clip space scaled by w keeps the sprite's world size (or pixel size when screenSpace)
  let sz = ${sizeExpr} * p.misc.y;
  let aspect = vec2f(F.res.y / F.res.x, 1.0);
  o.clip = clip + vec4f(c * sz * aspect * ${this.screenSpace ? '1.0' : 'F.proj[1][1]'}, 0.0, 0.0);
  o.viewZ = clip.w;`}
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let p = load_particle(i.slot);
  let c = shade(p, i.uv, 1.0);
  if (!finite4(c)) { discard; }
  return c;
}
`;
  }

  set(params) { Object.assign(this.params, params); }
  // ask for `count` new particles this frame
  emit(count) { this.emitRequested += count | 0; }

  // write this frame's params and queue the compute passes on the graph
  step(graph, { dt, frame }) {
    const e = this.engine;
    const u = e.uniform(32);
    const up = e.uniform(this.packer.size);
    u.f32[0] = dt; u.u32[1] = this.cur; u.u32[2] = Math.min(this.emitRequested, this.capacity); u.u32[3] = (frame * 1315423911 + this.emitterId * 2654435761 + 1) >>> 0;
    u.u32[4] = this.capacity; u.u32[5] = this.emitterId;
    this.packer.write(up.f32, this.params, up.u32);
    this.paramOffset = u.offset; this.userOffset = up.offset;
    const emitCount = u.u32[2];
    this.emitRequested = 0;
    const rw = this.computeWGSL('read_write'), ro = this.computeWGSL('read');
    const pipe = (entry, src, layout) => e.shaders.computePipeline({ label: `${this.label}/${entry}`, src, entry, layouts: [e.frameLayout, layout] });
    const bind = (pass, bg) => { pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]); pass.setBindGroup(1, bg, [this.paramOffset, this.userOffset]); };
    graph.compute(`${this.label}: emit`, { sideEffects: true }, (pass) => {
      bind(pass, this.sysBindGroup);
      if (emitCount > 0) { pass.setPipeline(pipe('emit_main', rw, this.sysLayout)); pass.dispatchWorkgroups(Math.ceil(emitCount / WG)); }
      pass.setPipeline(pipe('args_sim_main', rw, this.sysLayout)); pass.dispatchWorkgroups(1);
    });
    // the indirect buffer is read here (dispatch args), so this pass may not also bind it writable
    graph.compute(`${this.label}: simulate`, { sideEffects: true }, (pass) => {
      this.sysBindGroup; bind(pass, this._sbg);
      pass.setPipeline(pipe('sim_main', ro, this.simLayout)); pass.dispatchWorkgroupsIndirect(this.indirect.gpu, 0);
    });
    graph.compute(`${this.label}: draw args`, { sideEffects: true }, (pass) => {
      bind(pass, this.sysBindGroup);
      pass.setPipeline(pipe('args_draw_main', rw, this.sysLayout)); pass.dispatchWorkgroups(1);
    });
    this.drawList = 1 - this.cur;   // what draw() reads this frame
    this.cur = 1 - this.cur;        // next frame's "current" is this frame's "next"
  }

  // draw inside a render pass. target: the colour format; depth: whether the pass has a depth attachment
  draw(pass, { target = 'rgba16float', depth = false } = {}) {
    const e = this.engine;
    const p = e.shaders.renderPipeline({
      label: `${this.label}/draw`, layouts: [e.frameLayout, this.renderLayout],
      vertex: { src: this.renderWGSL, entry: 'vs' },
      fragment: { entry: 'fs', targets: [{ format: target, blend: Blend[this.blend] }] },
      primitive: { topology: this.mode === 'point' ? 'point-list' : 'triangle-list' },
      depthStencil: depth ? (this.depthTest ? ReversedZReadOnly : { ...ReversedZReadOnly, depthCompare: 'always' }) : undefined,
    });
    pass.setPipeline(p);
    pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]);
    // the render bind group needs S.cur to be the value step() used: it is, because step() wrote this frame's params
    this.sysBindGroup;
    pass.setBindGroup(1, this._rbg, [this.paramOffset, this.userOffset]);
    pass.drawIndirect(this.indirect.gpu, 16);
    e.stats.draws++;
  }

  // GPU counters → CPU (tests and tools only)
  async counts() {
    const c = new Uint32Array(await this.counters.read(0, 16));
    return { dead: c[0], alive: c[1] + c[2], lists: [c[1], c[2]], nanKilled: c[3] };
  }
  destroy() { for (const b of [this.state, this.deadList, this.alive, this.counters, this.indirect]) b.destroy(); }
}
