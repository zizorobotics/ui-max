// GPU-resident particles, v2. Nothing about a particle crosses to the CPU during a frame.
//
//   state[2]   array<vec4f>, 6 per slot (96 bytes): pos|life, vel|age, color, misc, aux, meta(kind, seed, flags, cell)
//              double-buffered: a frame reads state[cur] and writes state[next], so neighbour reads see one
//              consistent frame and results never depend on dispatch order
//   lists      array<u32>, 5 regions of `capacity`: dead stack, alive[0], alive[1], sortedN (grid order), sortedD (draw order)
//   counters   dead, alive0, alive1, nanKilled, events
//   indirect   [0..16) simulate dispatch · [16..32) draw args · [32..48) dispatch over the next list
//   events     death/trigger records that spawn children in a later pass (children pop the dead stack)
//   bins       counting-sort scratch for the neighbour grid and the depth order: counts | starts, fill
//
// Per frame: emit (per emitter) → args → [grid: clear, count, scan, scatter] → simulate → events → draw args
//            → [order: clear, count, scan, scatter] → draw (indirect)
//
// Three shader modules with exact access rights: `sys` (emit, args: both state buffers writable), `bin` (the
// counting sorts: state read-only), and `sim` per parity (the current state read-only, the next writable).
// The GPU therefore enforces who may write a particle, and a kernel that only reads binds the state as a
// shader resource rather than a UAV.
//
// Behaviour comes from three sources that compose: emitters as data, rules as data (rules.js), and raw WGSL
// (emit / update / shade strings, extraWGSL) for anything the vocabulary lacks. Rule and emitter numbers live
// in one uniform array rewritten every frame, so changing a value never rebuilds a pipeline.
// Determinism: seeds derive from (frame, emitter, k); a particle's slot never enters its state; the grid and
// the draw order are rebuilt from scratch each frame. Within one depth bucket, draw order follows atomics, so
// alpha-blended particles at identical depth may differ at the rounding level between runs.

import { Buffer, BufferUsage as B, makeBindGroup } from './resources.js';
import { Blend, ReversedZReadOnly } from './shader.js';
import { packParams } from './params.js';
import { compileRules, RULES } from './rules.js';
import { Scan } from './scan.js';

export const CONTRACT = /* wgsl */ `
struct Particle { pos: vec3f, life: f32, vel: vec3f, age: f32, color: vec4f, misc: vec4f, aux: vec4f, kind: u32, seed: u32, flags: u32, cell: u32 };
// misc: x segment length (segment mode), y size multiplier, z free, w a random tag 0..1
// aux:  xyz free (springHome keeps the birth position), w brightness multiplier (1 = full)
// raw WGSL a piece may supply:
//   fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle        k = index within this frame's batch; r, r2 uniform in [0,1)
//   fn update(p: ptr<function, Particle>, dt: f32)          runs after the rules; age advances for you, age >= life kills
//   fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f   uv in -1..1 across the sprite; premultiplied colour out
`;

const WG = 256, STRIDE = 6, NB = 4096 /* depth buckets */;
// the state buffers start with 256 unused bytes: on this machine's driver the first word of a buffer
// occasionally picks up stray bits from somewhere outside our kernels; slot 0 lives past that
const HEAD = 16;   // vec4s
const SYS_BYTES = 96;
const EVENT_BYTES = 64;

// ready-made sprite looks; `shade: '<name>'` or a custom fn shade()
export const SHADES = {
  soft: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { let a = smoothstep(1.0, 0.6, length(uv)); return p.color * a * p.aux.w; }`,
  disc: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { let d = length(uv); let a = 1.0 - smoothstep(0.9, 1.0, d); return p.color * a * p.aux.w; }`,
  glow: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { let d2 = dot(uv, uv); let a = exp(-d2 * 4.0) * (1.0 - smoothstep(0.8, 1.0, sqrt(d2))); return p.color * a * p.aux.w; }`,
  ring: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { let d = length(uv); let a = smoothstep(0.45, 0.6, d) * (1.0 - smoothstep(0.85, 1.0, d)); return p.color * a * p.aux.w; }`,
  square: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { return p.color * p.aux.w; }`,
  point: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { return p.color * p.aux.w; }`,
};

// emitter shapes and velocity modes, as numbers for the uniform
const SHAPES = { point: 0, sphere: 1, shell: 2, disc: 3, ring: 4, box: 5, line: 6, torus: 7, texture: 8, cone: 9 };
const VEL = { none: 0, radial: 1, direction: 2, normal: 3, tangent: 4, random: 5 };
const EMITTER_PARAMS = { shape: 1, center: [0, 0, 0], radius: 1, radius2: 0, extent: [1, 1, 1], axis: [0, 0, 1], a: [-1, 0, 0], b: [1, 0, 0],
  velocity: 0, dir: [0, 1, 0], speed: [0, 0], spread: 0, life: [1, 2], kind: 0, color: [1, 1, 1, 1], color2: [1, 1, 1, 1], sizeRange: [1, 1],
  tex: '', texMin: [-1, -1, 0], texMax: [1, 1, 0], texThreshold: 0.1, texColor: 1, storeHome: 0, rate: 0 };

// the WGSL for one emitter instance (p is a fresh Particle; r, r2, r3 uniform randoms in [0,1); s the seed)
const EMITTER_WGSL = /* wgsl */ `
  let shape = u32(R.shape);
  var pos = R.center;
  let M = basis(normalize(R.axis));
  if (shape == 1u) { pos = R.center + sphere_dir(r.xy) * R.radius * pow(r.z, 1.0 / 3.0); }
  else if (shape == 2u) { pos = R.center + sphere_dir(r.xy) * R.radius; }
  else if (shape == 3u) { pos = R.center + M * vec3f(disc_pt(r.xy) * R.radius, 0.0); }
  else if (shape == 4u) { let a = TAU * r.x; pos = R.center + M * vec3f(vec2f(cos(a), sin(a)) * mix(R.radius2, R.radius, r.y), 0.0); }
  else if (shape == 5u) { pos = R.center + (r - 0.5) * R.extent; }
  else if (shape == 6u) { pos = mix(R.a, R.b, r.x); }
  else if (shape == 7u) { let u = TAU * r.x; let v = TAU * r.y; let rr = R.radius2 * sqrt(r.z); pos = R.center + M * vec3f((R.radius + rr * cos(v)) * cos(u), (R.radius + rr * cos(v)) * sin(u), rr * sin(v)); }
  else if (shape == 9u) { let h = r.z * R.radius; pos = R.center + M * vec3f(disc_pt(r.xy) * R.radius2 * h / max(R.radius, 1e-4), h); }
  {TEXTURE_EMIT}
  p.pos = pos;
  let vm = u32(R.velocity);
  let speed = mix(R.speed.x, R.speed.y, r2.z);
  var dir = vec3f(0.0);
  if (vm == 1u) { let d = pos - R.center; dir = select(sphere_dir(r2.xy), d / length(d), length(d) > 1e-6); }
  else if (vm == 2u) { dir = normalize(R.dir); }
  else if (vm == 3u) { dir = normalize(R.axis); }
  else if (vm == 4u) { let d = pos - R.center; dir = normalize(cross(normalize(R.axis), d) + vec3f(1e-6)); }
  else if (vm == 5u) { dir = sphere_dir(r2.xy); }
  if (vm != 0u && R.spread > 0.0) { dir = normalize(dir + sphere_dir(r3.xy) * R.spread); }
  p.vel = dir * speed;
  p.life = mix(R.life.x, R.life.y, r3.z);
  p.color = mix(R.color, R.color2, r2.x) * texColor;
  p.misc = vec4f(1.0, mix(R.sizeRange.x, R.sizeRange.y, r3.x), 0.0, r2.y);
  p.aux = vec4f(select(vec3f(0.0), pos, R.storeHome > 0.5), 1.0);
  p.kind = u32(R.kind);
`;
const TEXTURE_EMIT = /* wgsl */ `
  if (shape == 8u) {
    // emit where the image is bright: rejection sampling over the texture, eight tries
    var uv = r.xy; var c = textureSampleLevel({tex}, nearest, uv, 0.0); var ok = false;
    for (var t = 0u; t < 8u; t++) {
      uv = rand2(s.xy + vec2u(t * 7919u, k * 104729u + t));
      c = textureSampleLevel({tex}, nearest, uv, 0.0);
      if (luma(c.rgb) > R.texThreshold && luma(c.rgb) >= rand1(s.z + t * 31u + k * 17u)) { ok = true; break; }
    }
    if (!ok) { p.life = 0.0; }
    pos = R.texMin + vec3f(uv.x, 1.0 - uv.y, 0.0) * (R.texMax - R.texMin);
    if (R.texColor > 0.5) { texColor = vec4f(c.rgb, 1.0); }
  }
`;

export class ParticleSystem {
  constructor(engine, {
    label = 'particles', capacity = 1 << 20, emitterId = 0,
    emit = null, update = null, shade = 'soft', params = {}, extraWGSL = '',
    emitters = null, rules = [], kinds = [], resources = {}, grid = null, dims = 3, maxNeighbors = 64,
    sort = 'none', zrange = [0.05, 100], integrate = null, events = 16384,
    mode = 'sprite', size = 0.02, screenSpace = false, blend = 'additive', depthTest = false,
  }) {
    this.engine = engine; this.label = label; this.capacity = capacity; this.emitterId = emitterId;
    this.guardParticles = engine.guard ? engine.guard.admitParticles(capacity, label) : 0;   // refused before allocating when over budget
    this.spec = { label, capacity, emitters, rules, kinds, grid, dims, maxNeighbors, sort, zrange, mode, size, screenSpace, blend, depthTest, params, shade: typeof shade === 'string' && SHADES[shade] ? shade : 'custom' };
    this.kinds = kinds; this.dims = dims; this.maxNeighbors = maxNeighbors; this.sort = sort; this.zrange = zrange; this.eventCap = events;
    this.mode = mode; this.size = size; this.screenSpace = screenSpace; this.blend = blend; this.depthTest = depthTest;
    this.userEmit = emit; this.userUpdate = update; this.userShade = SHADES[shade] ?? shade ?? SHADES.soft; this.extraWGSL = extraWGSL;
    this.integrate = integrate ?? (rules.length > 0 || emitters != null);
    this.params = { ...params }; this.packer = packParams(params);
    if (!emitters && !emit) emitters = [{ shape: 'sphere', radius: 1 }];
    // emitters are pseudo-rules so their numbers share the rules uniform
    this.emitterSpecs = (emitters ?? []).map((e, i) => ({ ...e, id: e.id ?? `emitter${i}` }));
    const emitterRules = this.emitterSpecs.map((e) => ({
      rule: { phase: 'emitter', params: EMITTER_PARAMS, wgsl: EMITTER_WGSL.replace('{TEXTURE_EMIT}', e.shape === 'texture' ? TEXTURE_EMIT : '') },
      id: e.id, ...e, shape: SHAPES[e.shape ?? 'sphere'] ?? e.shape, velocity: VEL[e.velocity ?? 'none'] ?? e.velocity,
      kind: typeof e.kind === 'string' ? Math.max(0, kinds.indexOf(e.kind)) : (e.kind ?? 0),
      speed: Array.isArray(e.speed) ? e.speed : [e.speed ?? 0, e.speed ?? 0], life: Array.isArray(e.life) ? e.life : [e.life ?? 1, e.life ?? 1],
      sizeRange: (() => { const s = e.sizeRange ?? e.size ?? 1; return Array.isArray(s) ? s : [s, s]; })(),
      color2: e.color2 ?? e.color ?? [1, 1, 1, 1], color: e.color ?? [1, 1, 1, 1],
      storeHome: e.storeHome ? 1 : 0,
    }));
    this.compiled = compileRules([...emitterRules, ...rules], { kinds, resources });
    this.emitAccum = this.emitterSpecs.map(() => 0);
    this.emitRequested = this.emitterSpecs.map(() => 0);
    this.rawEmitRequested = 0;
    // the grid: present when any neighbour rule is, or when asked for
    this.neighbor = this.compiled.neighbor;
    this.grid = this.neighbor || grid ? this.makeGridDesc(grid, rules) : null;
    this.resources = resources;
    this.cur = 0; this.frameSeed = 0;
    this.makeBuffers();
    this.makeLayouts();
    engine.onRestore?.(() => { this.makeLayouts(); this.reset(); });
  }

  makeGridDesc(grid, rules) {
    const radius = this.neighbor?.radius ?? 0.1;
    const bounds = rules.find((r) => r.rule === 'bounds');
    const min = grid?.min ?? bounds?.min ?? [-2, -2, -2], max = grid?.max ?? bounds?.max ?? [2, 2, 2];
    const cell = grid?.cell ?? Math.max(radius, 1e-3);
    const n = [0, 1, 2].map((i) => (this.dims === 2 && i === 2) ? 1 : Math.max(1, Math.min(256, Math.ceil((max[i] - min[i]) / cell))));
    const cells = n[0] * n[1] * n[2];
    if (cells > 4_194_304) throw new Error(`${this.label}: the neighbour grid would have ${cells} cells; enlarge grid.cell or shrink grid bounds`);
    return { min, max, cell, n, cells, wrap: !!(grid?.wrap ?? (bounds && bounds.mode === 1)) };
  }

  makeBuffers() {
    const e = this.engine, n = this.capacity;
    this.state = [0, 1].map((i) => new Buffer(e, { label: `${this.label}/state${i}`, size: (HEAD + n * STRIDE) * 16, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC }));
    // the same 256-byte header guards the lists, the counters and the events (bound at an offset)
    this.lists = new Buffer(e, { label: `${this.label}/lists`, size: 256 + n * 5 * 4, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    this.counters = new Buffer(e, { label: `${this.label}/counters`, size: 256 + 64, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    this.indirect = new Buffer(e, { label: `${this.label}/indirect`, size: 256 + 48, usage: B.STORAGE | B.INDIRECT | B.COPY_DST | B.COPY_SRC });
    this.events = new Buffer(e, { label: `${this.label}/events`, size: 256 + 16 + this.eventCap * EVENT_BYTES, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC });
    // bins come as two buffers because the scan reads the counts while it writes the starts, and WebGPU
    // forbids read-only and writable bindings of one buffer in the same pass
    const binBuf = (count, label) => { const gp = Math.ceil((count + 1) / 64) * 64; return { gp, count,
      counts: new Buffer(e, { label: `${label}/counts`, size: 256 + gp * 4, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC }),
      table: new Buffer(e, { label: `${label}/table`, size: 256 + gp * 2 * 4, usage: B.STORAGE | B.COPY_DST | B.COPY_SRC }),
      scan: new Scan(e, { n: gp, label: `${label}/scan` }) }; };
    this.gridBins = this.grid ? binBuf(this.grid.cells, `${this.label}/grid`) : null;
    this.orderBins = this.sort === 'depth' ? binBuf(NB, `${this.label}/order`) : null;
    this.dummyBins = (!this.gridBins || !this.orderBins) ? { counts: new Buffer(e, { label: `${this.label}/bins0`, size: 512, usage: B.STORAGE }), table: new Buffer(e, { label: `${this.label}/bins1`, size: 512, usage: B.STORAGE }) } : null;
    this.reset();
  }

  // dead list holds every slot, alive lists empty: the start state for a deterministic run
  reset() {
    const n = this.capacity;
    const dead = new Uint32Array(n); for (let i = 0; i < n; i++) dead[i] = n - 1 - i;
    this.lists.write(dead, 256);
    this.counters.write(new Uint32Array(16), 256);
    this.counters.write(new Uint32Array([n]), 256);
    this.indirect.write(new Uint32Array([0, 1, 1, 0, this.mode === 'point' ? 1 : 6, 0, 0, 0, 0, 1, 1, 0]), 256);
    this.events.write(new Uint32Array([0, 0, 0, 0]), 256);
    this.cur = 0;
    this.emitAccum.fill(0);
  }

  // group 1, three access patterns: sys (emit/args: everything writable), bin (state read-only), sim per parity
  makeLayouts() {
    const e = this.engine;
    const RO = { buffer: 'read-only-storage' }, RW = { buffer: 'storage' };
    const spec = (pa, pb, indirect) => [
      pa, pb, RW, RW, indirect,
      { buffer: 'uniform', dynamic: true, minSize: SYS_BYTES }, { buffer: 'uniform', dynamic: true, minSize: this.packer.size },
      RW, { buffer: 'uniform', dynamic: true, minSize: this.compiled.bytes }, RW, RW,
    ];
    this.sysLayout = e.layouts.get(spec(RW, RW, RW), `${this.label}/sys`);
    this.binLayout = e.layouts.get(spec(RO, RO, RO), `${this.label}/bin`);
    this.simLayouts = [e.layouts.get(spec(RO, RW, RO), `${this.label}/sim0`), e.layouts.get(spec(RW, RO, RO), `${this.label}/sim1`)];
    this.renderLayout = e.layouts.get([
      RO, RO, RO,
      { buffer: 'uniform', dynamic: true, minSize: SYS_BYTES }, { buffer: 'uniform', dynamic: true, minSize: this.packer.size }, { buffer: 'uniform', dynamic: true, minSize: this.compiled.bytes },
    ], `${this.label}/render-layout`);
    // group 2: the piece's resources (textures, buffers) + the two samplers
    const names = Object.keys(this.resources);
    this.resourceNames = names;
    this.resourceSpec = names.map((n) => resourceLayoutEntry(this.resources[n], n)).concat([{ sampler: 'filtering' }, { sampler: 'non-filtering' }]);
    this.resLayout = e.layouts.get(this.resourceSpec, `${this.label}/resources`);
    this._bgGen = -1; this._bg = {};
  }
  layoutFor(kind) { return kind.startsWith('sim0') ? this.simLayouts[0] : kind.startsWith('sim1') ? this.simLayouts[1] : kind.startsWith('bin') ? this.binLayout : this.sysLayout; }
  // group-1 bind groups: one per (kind, bins) pair, rebuilt when the ring or the device changes
  bindGroup(kind) {
    const e = this.engine;
    if (this._bgGen !== e.bindGeneration) { this._bg = {}; this._bgGen = e.bindGeneration; }
    if (this._bg[kind]) return this._bg[kind];
    const u = (size) => ({ buffer: e.uniforms.gpu, offset: 0, size });
    const wanted = kind.endsWith('order') ? this.orderBins : kind.endsWith('grid') ? this.gridBins : null;
    const bins = wanted ?? this.gridBins ?? this.orderBins ?? this.dummyBins;
    const entries = [this.state[0], this.state[1], this.lists, this.counters, this.indirect, u(SYS_BYTES), u(this.packer.size), this.events, u(this.compiled.bytes), bins.counts, bins.table];
    return (this._bg[kind] = makeBindGroup(e, this.layoutFor(kind), entries, `${this.label}/${kind}`));
  }
  get renderBindGroup() {
    const e = this.engine;
    if (this._bgGen !== e.bindGeneration) { this._bg = {}; this._bgGen = e.bindGeneration; }
    const u = (size) => ({ buffer: e.uniforms.gpu, offset: 0, size });
    return (this._bg.render ??= makeBindGroup(e, this.renderLayout, [this.state[0], this.state[1], this.lists, u(SYS_BYTES), u(this.packer.size), u(this.compiled.bytes)], `${this.label}/render`));
  }
  // group 2: cached while every resource is persistent; rebuilt per call when a frame-graph handle is among them
  resourceBindGroup() {
    const e = this.engine;
    if (this._bgGen !== e.bindGeneration) { this._bg = {}; this._bgGen = e.bindGeneration; }
    const transient = this.resourceHandles.length > 0;
    if (!transient && this._bg.res) return this._bg.res;
    const res = this.resourceNames.map((n) => { const r = this.resources[n]; return r?.texture ?? r?.buffer ?? r; });
    const bg = makeBindGroup(e, this.resLayout, [...res, e.samplers.linear, e.samplers.nearest], `${this.label}/res`);
    if (!transient) this._bg.res = bg;
    return bg;
  }
  get resourceHandles() { return this.resourceNames.map((n) => this.resources[n]).map((r) => r?.texture ?? r).filter((r) => r?.graph); }

  // ---- WGSL --------------------------------------------------------------------------------------
  get common() {
    const resDecl = this.resourceNames.map((n, i) => `@group(2) @binding(${i}) ${resourceDecl(this.resources[n], n)}`).join('\n') +
      `\n@group(2) @binding(${this.resourceNames.length}) var linear: sampler;\n@group(2) @binding(${this.resourceNames.length + 1}) var nearest: sampler;\n`;
    return /* wgsl */ `
#include <math>
#include <hash>
#include <noise>
#include <color>
#include <frame>
${CONTRACT}
struct SysParams { dt: f32, cur: u32, list: u32, emitCount: u32, frameSeed: u32, capacity: u32, emitter: u32, binMode: u32,
  gmin: vec3f, gcell: f32, gn: vec3u, gwrap: u32, gdims: u32, sorted: u32, nbuckets: u32, eventCap: u32, zrange: vec2f, maxNeighbors: u32, _p: u32 };
${this.packer.struct('UserParams')}
@group(0) @binding(0) var<uniform> F: Frame;
${resDecl}
fn unpack(a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, m: vec4f) -> Particle {
  var p: Particle; p.pos = a.xyz; p.life = a.w; p.vel = b.xyz; p.age = b.w; p.color = c; p.misc = d; p.aux = e;
  let mu = bitcast<vec4u>(m); p.kind = mu.x; p.seed = mu.y; p.flags = mu.z; p.cell = mu.w; return p;
}
fn finite4(v: vec4f) -> bool { let n = v != v; let big = abs(v) > vec4f(1e30); return !(n.x || n.y || n.z || n.w || big.x || big.y || big.z || big.w); }
fn particle_finite(p: Particle) -> bool { return finite4(vec4f(p.pos, p.life)) && finite4(vec4f(p.vel, p.age)) && finite4(p.color) && finite4(p.misc) && finite4(p.aux); }
// a vector component by runtime index without dynamic component indexing (see rules.js)
fn comp(v: vec4f, i: u32) -> f32 { return select(select(v.x, v.y, i == 1u), select(v.z, v.w, i == 3u), i >= 2u); }
`;
  }
  get listOffsets() { const n = this.capacity; return { dead: 0, alive0: n, alive1: 2 * n, sortedN: 3 * n, sortedD: 4 * n }; }

  // the compute module for one role: 'sys' (emit + args), 'bin' (counting sorts), 'sim' with a parity
  computeWGSL(kind, parity = 0) {
    const C = this.compiled, L = this.listOffsets, g = this.grid, gp = this.gridBins?.gp ?? 64, op = this.orderBins?.gp ?? 64;
    const access = { sys: ['read_write', 'read_write', 'read_write'], bin: ['read', 'read', 'read'], sim: [parity === 0 ? 'read' : 'read_write', parity === 0 ? 'read_write' : 'read', 'read'] }[kind];
    const NEXT = parity === 0 ? 'PB' : 'PA';
    const deathRules = C.death;
    const bindings = /* wgsl */ `
@group(1) @binding(0) var<storage, ${access[0]}> PA: array<vec4f>;
@group(1) @binding(1) var<storage, ${access[1]}> PB: array<vec4f>;
// every buffer is bound whole and its data starts 64 words in: the guard header (see HEAD) is part of the binding,
// so stray writes at the start of a binding land in the guard too
@group(1) @binding(2) var<storage, read_write> L: array<u32>;
struct Counters { _g: array<u32, 64>, dead: atomic<u32>, alive0: atomic<u32>, alive1: atomic<u32>, nanKilled: atomic<u32>, events: atomic<u32> };
@group(1) @binding(3) var<storage, read_write> C: Counters;
struct Indirect { _g: array<u32, 64>, dx: u32, dy: u32, dz: u32, _i0: u32, vertexCount: u32, instanceCount: u32, firstVertex: u32, firstInstance: u32, nx: u32, ny: u32, nz: u32, _i1: u32 };
@group(1) @binding(4) var<storage, ${access[2]}> I: Indirect;
@group(1) @binding(5) var<uniform> S: SysParams;
@group(1) @binding(6) var<uniform> U: UserParams;
struct Event { a: vec4f, b: vec4f, c: vec4f, d: vec4u };
struct Events { _g: array<u32, 64>, count: atomic<u32>, _e0: u32, _e1: u32, _e2: u32, items: array<Event> };
@group(1) @binding(7) var<storage, read_write> EV: Events;
${C.struct}
@group(1) @binding(9) var<storage, read_write> BINA: array<atomic<u32>>;    // 64 + counts per bin
@group(1) @binding(10) var<storage, read_write> BINB: array<atomic<u32>>;   // 64 + starts (exclusive scan of counts) | fill cursors
const G: u32 = 64u;   // the guard, in words

fn load_from(b: u32, slot: u32) -> Particle {
  let i = ${HEAD}u + slot * ${STRIDE}u;
  if (b == 0u) { return unpack(PA[i], PA[i + 1u], PA[i + 2u], PA[i + 3u], PA[i + 4u], PA[i + 5u]); }
  return unpack(PB[i], PB[i + 1u], PB[i + 2u], PB[i + 3u], PB[i + 4u], PB[i + 5u]);
}
fn pos_of(b: u32, slot: u32) -> vec3f { let i = ${HEAD}u + slot * ${STRIDE}u; if (b == 0u) { return PA[i].xyz; } return PB[i].xyz; }
fn alive_count(list: u32) -> u32 { if (list == 0u) { return atomicLoad(&C.alive0); } return atomicLoad(&C.alive1); }
// the counts the args pass captured: kernels iterate these, never a live counter (see args_sim_main)
fn cur_count() -> u32 { return min(I._i0, S.capacity); }
fn next_count() -> u32 { return min(I._i1, S.capacity); }
fn alive_push(list: u32, slot: u32) {
  var i: u32; if (list == 0u) { i = atomicAdd(&C.alive0, 1u); } else { i = atomicAdd(&C.alive1, 1u); }
  if (i < S.capacity) { L[G + ${L.alive0}u + list * S.capacity + i] = slot; }
}
fn alive_at(list: u32, i: u32) -> u32 { return L[G + ${L.alive0}u + list * S.capacity + i]; }
// pop a free slot; returns capacity when none is free
fn dead_pop() -> u32 {
  let d = atomicSub(&C.dead, 1u);
  if (d == 0u || d > S.capacity) { atomicAdd(&C.dead, 1u); return S.capacity; }
  return L[G + ${L.dead}u + d - 1u];
}
fn dead_push(slot: u32) { let d = atomicAdd(&C.dead, 1u); L[G + ${L.dead}u + d] = slot; }

// ---- bins: the neighbour grid (binMode 0) and the depth order (binMode 1) -------------------------
fn grid_coord(pos: vec3f) -> vec3i { return vec3i(floor((pos - S.gmin) / S.gcell)); }
// cell index or 0xffffffff when outside and not wrapping
fn grid_index(c_in: vec3i) -> u32 {
  var c = c_in; let n = vec3i(S.gn);
  if (S.gwrap == 1u) { c = ((c % n) + n) % n; } else if (any(c < vec3i(0)) || any(c >= n)) { return 0xffffffffu; }
  return u32(c.x + c.y * n.x + c.z * n.x * n.y);
}
fn depth_key(pos: vec3f) -> u32 {
  let vz = -(F.view * vec4f(pos, 1.0)).z;
  let t = saturate((vz - S.zrange.x) / max(S.zrange.y - S.zrange.x, 1e-4));
  return u32((1.0 - t) * f32(S.nbuckets - 1u));
}
fn bin_key(pos: vec3f) -> u32 { if (S.binMode == 0u) { return grid_index(grid_coord(pos)); } return depth_key(pos); }
const GRID_FILL: u32 = ${gp}u; const ORDER_FILL: u32 = ${op}u;
fn bin_fill() -> u32 { if (S.binMode == 0u) { return GRID_FILL; } return ORDER_FILL; }
fn bin_cells() -> u32 { if (S.binMode == 0u) { return S.gn.x * S.gn.y * S.gn.z; } return S.nbuckets; }
`;
    // a store into a buffer this module may write
    const storeFn = (name, buf) => /* wgsl */ `
fn ${name}(slot: u32, p: Particle) {
  let i = ${HEAD}u + slot * ${STRIDE}u; let m = bitcast<vec4f>(vec4u(p.kind, p.seed, p.flags, p.cell));
  ${buf}[i] = vec4f(p.pos, p.life); ${buf}[i + 1u] = vec4f(p.vel, p.age); ${buf}[i + 2u] = p.color; ${buf}[i + 3u] = p.misc; ${buf}[i + 4u] = p.aux; ${buf}[i + 5u] = m;
}`;

    if (kind === 'bin') return this.common + bindings + /* wgsl */ `
@compute @workgroup_size(${WG}) fn bin_clear_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i > bin_cells()) { return; }
  atomicStore(&BINA[G + i], 0u); atomicStore(&BINB[G + bin_fill() + i], 0u);
}
fn list_count() -> u32 { if (S.list == S.cur) { return cur_count(); } return next_count(); }
@compute @workgroup_size(${WG}) fn bin_count_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= list_count()) { return; }
  let slot = alive_at(S.list, i);
  let key = bin_key(pos_of(S.list, slot));
  if (key == 0xffffffffu) { return; }
  atomicAdd(&BINA[G + key], 1u);
}
@compute @workgroup_size(${WG}) fn bin_scatter_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= list_count()) { return; }
  let slot = alive_at(S.list, i);
  let key = bin_key(pos_of(S.list, slot));
  if (key == 0xffffffffu) { return; }
  let at = atomicLoad(&BINB[G + key]) + atomicAdd(&BINB[G + bin_fill() + key], 1u);
  if (S.binMode == 0u) { L[G + ${L.sortedN}u + at] = slot; } else { L[G + ${L.sortedD}u + at] = slot; }
}
`;

    if (kind === 'sys') {
      const emitterFns = C.instances.filter((i) => i.phase === 'emitter').map((inst, i) => `fn emitter_${i}(k: u32, r: vec3f, r2: vec3f, r3: vec3f, s: vec3u) -> Particle { var p: Particle; var texColor = vec4f(1.0);\n${C.expand(inst, inst.def.wgsl)}\n return p; }`).join('\n');
      const emitterSwitch = C.instances.filter((i) => i.phase === 'emitter').map((inst, i) => `if (S.emitter == ${i}u) { return emitter_${i}(k, r, r2, r3, s); }`).join('\n  ');
      return this.common + bindings + storeFn('store_a', 'PA') + storeFn('store_b', 'PB') + /* wgsl */ `
fn store_to(b: u32, slot: u32, p: Particle) { if (b == 0u) { store_a(slot, p); } else { store_b(slot, p); } }
${this.extraWGSL}
${emitterFns}
${this.userEmit ?? ''}

fn emit_dispatch(k: u32, r: vec3f, r2: vec3f, r3: vec3f, s: vec3u) -> Particle {
  ${emitterSwitch}
  ${this.userEmit ? 'return emit(k, r, r2);' : 'var z: Particle; return z;'}
}

@compute @workgroup_size(${WG}) fn emit_main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x; if (k >= S.emitCount) { return; }
  let slot = dead_pop(); if (slot >= S.capacity) { return; }
  let s = vec3u(S.frameSeed, S.emitter, k);
  let r = rand3(s); let r2 = rand3(s + vec3u(7919u, 104729u, 1299709u)); let r3 = rand3(s + vec3u(15485863u, 32452843u, 49979687u));
  var p = emit_dispatch(k, r, r2, r3, s);
  p.age = 0.0; p.seed = pcg(s.x ^ (s.y * 2654435761u) ^ (s.z * 40503u)); p.flags = 0u;
  if (p.aux.w == 0.0) { p.aux.w = 1.0; }
  // an emitter may refuse (texture emission found nothing): the particle is born dead and recycled by the
  // next simulate pass, because pushing the slot back while others pop would race on the dead stack
  if (p.life <= 0.0) { p.life = 0.0; p.age = 1.0; p.flags = 0x80000000u; }
${C.emit}
  store_to(S.cur, slot, p);
  alive_push(S.cur, slot);
}

@compute @workgroup_size(1) fn args_sim_main() {
  let n = min(alive_count(S.cur), S.capacity);
  I.dx = (n + ${WG - 1}u) / ${WG}u; I.dy = 1u; I.dz = 1u; I._i0 = n;
  atomicStore(&EV.count, 0u);
}

@compute @workgroup_size(1) fn args_draw_main() {
  let n = min(alive_count(1u - S.cur), S.capacity);
  I.vertexCount = ${this.mode === 'point' ? 1 : 6}u; I.instanceCount = n; I.firstVertex = 0u; I.firstInstance = 0u;
  I.nx = (n + ${WG - 1}u) / ${WG}u; I.ny = 1u; I.nz = 1u; I._i1 = n;
  if (S.cur == 0u) { atomicStore(&C.alive0, 0u); } else { atomicStore(&C.alive1, 0u); }
}
`;
    }

    // kind === 'sim': the current state is read, the next written; S.cur equals the parity
    return this.common + bindings + storeFn('store_next', NEXT) + /* wgsl */ `
${this.extraWGSL}
${this.userUpdate ?? ''}

fn run_rules(p_in: Particle, dt: f32, slot: u32) -> Particle {
  var p = p_in;
  let life01 = saturate(p.age / max(p.life, 1e-6));
  let rnd = rand3(vec3u(p.seed, u32(F.frame), 977u));
${this.neighbor ? `
  // ---- neighbours (grid built from this frame's start state) ----
  ${this.neighbor.pre}
  let cc = grid_coord(p.pos);
  var visited = 0u;
  let rN = ${this.neighbor.radius.toFixed(6)};
  // one loop over the 27 (or 9) cells with a uniform trip count: three nested constant loops would be unrolled
  // by the D3D12 compiler and the neighbour body replicated 27 times (it ran out of memory doing so)
  let ncell = select(27u, 9u, S.gdims == 2u);
  // one flat loop walking the 27 (or 9) cells and their particles, with no nested loops, continues or
  // breaks: nested loops around a small body made this machine's driver fail pipeline creation
  // (E_OUTOFMEMORY), so the shape is deliberately plain. The stride S._p + 1 is always 1.
  let stride = S._p + 1u;
  var c = 0u; var j = 0u; var jend = 0u; var inCell = false; var done = false;
  loop {
    if (done) { break; }
    if (!inCell) {
      if (c >= ncell) { done = true; }
      else {
        let dx = i32(c % 3u) - 1; let dy = i32((c / 3u) % 3u) - 1; let dz = select(i32(c / 9u) - 1, 0, S.gdims == 2u);
        let key = grid_index(cc + vec3i(dx, dy, dz));
        c += stride;
        if (key != 0xffffffffu) { j = atomicLoad(&BINB[G + key]); jend = atomicLoad(&BINB[G + key + 1u]); inCell = true; }
      }
    } else if (j >= jend || visited >= S.maxNeighbors) {
      inCell = false;
      if (visited >= S.maxNeighbors) { done = true; }
    } else {
      let other = L[G + ${L.sortedN}u + j];
      j += stride;
      if (other != slot) {
        let o = load_from(S.cur, other);
        var d = o.pos - p.pos;
        ${g?.wrap ? `let ext = (vec3f(S.gn) * S.gcell); d = d - ext * round(d / ext);` : ''}
        let dist = length(d);
        if (dist <= rN) {
          visited++;
          let n = select(d / dist, vec3f(0.0), dist < 1e-6);
          ${this.neighbor.each}
        }
      }
    }
  }
  ${this.neighbor.post}
` : ''}
${C.update}
  ${this.userUpdate ? 'update(&p, dt);' : ''}
  ${this.integrate ? 'p.pos += p.vel * dt;' : ''}
${C.post ?? ''}
  return p;
}

@compute @workgroup_size(${WG}) fn sim_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= cur_count()) { return; }
  let slot = alive_at(S.cur, i);
  var p = load_from(S.cur, slot);
  if ((p.flags & 0x80000000u) != 0u) { dead_push(slot); return; }   // stillborn
  p.age += S.dt;
  p = run_rules(p, S.dt, slot);
  // a particle whose state went non-finite (a bad update, or a driver miscompile we have seen) must not
  // reach the frame buffer: one NaN sprite poisons every feedback buffer it touches, forever
  if (!particle_finite(p)) { atomicAdd(&C.nanKilled, 1u); dead_push(slot); return; }
  if (p.age >= p.life) {
${deathRules.map((inst, di) => `    if (RP[${inst.base}u].x > 0.5${inst.only != null ? ` && p.kind == ${inst.only}u` : ''}) { let ei = atomicAdd(&EV.count, 1u); if (ei < S.eventCap) { EV.items[ei] = Event(vec4f(p.pos, p.life), vec4f(p.vel, p.age), p.color, vec4u(p.kind, p.seed, ${di}u, 0u)); } }`).join('\n')}
    dead_push(slot);
  } else {
    store_next(slot, p);
    alive_push(1u - S.cur, slot);
  }
}

// children of this frame's events, into the next list
@compute @workgroup_size(${WG}) fn events_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= min(atomicLoad(&EV.count), S.eventCap)) { return; }
  let ev = EV.items[i];
  let rule = ev.d.z;
${deathRules.map((inst, di) => {
    const P = (name) => { const prm = inst.params.find((p) => p.name === name); return `RP[${prm.slot}u]`; };
    const kind = inst.kindIndex == null || inst.kindIndex < 0 ? 'ev.d.x' : `${inst.kindIndex}u`;
    return `  if (rule == ${di}u) {
    let count = u32(${P('count')}.x);
    for (var c = 0u; c < count; c++) {
      let slot = dead_pop(); if (slot >= S.capacity) { break; }
      let s = vec3u(ev.d.y, c, S.frameSeed);
      let r = rand3(s); let r2 = rand3(s + vec3u(7919u, 104729u, 1299709u));
      var p: Particle;
      p.pos = ev.a.xyz; p.kind = ${kind}; p.seed = pcg(ev.d.y + c * 7919u + S.frameSeed); p.flags = 0u; p.age = 0.0;
      let dir = normalize(sphere_dir(r.xy) * ${P('spread')}.x + vec3f(1e-6));
      p.vel = ev.b.xyz * ${P('inherit')}.x + dir * mix(${P('speed')}.x, ${P('speed')}.y, r.z);
      p.life = mix(${P('life')}.x, ${P('life')}.y, r2.x);
      p.color = select(ev.c, ${P('color')}, ${P('useColor')}.x > 0.5);
      p.misc = vec4f(1.0, mix(${P('size')}.x, ${P('size')}.y, r2.y), 0.0, r2.z);
      p.aux = vec4f(ev.a.xyz, 1.0);
      store_next(slot, p);
      alive_push(1u - S.cur, slot);
    }
  }`; }).join('\n')}
}
`;
  }

  get renderWGSL() {
    const L = this.listOffsets;
    const sizeExpr = this.screenSpace ? `vec2f(U_size * F.invRes.x * 2.0, U_size * F.invRes.y * 2.0) * clip.w` : `vec2f(U_size)`;
    return this.common + /* wgsl */ `
@group(1) @binding(0) var<storage, read> PA: array<vec4f>;
@group(1) @binding(1) var<storage, read> PB: array<vec4f>;
@group(1) @binding(2) var<storage, read> L: array<u32>;
@group(1) @binding(3) var<uniform> S: SysParams;
@group(1) @binding(4) var<uniform> U: UserParams;
${this.compiled.struct.replace('@binding(8)', '@binding(5)')}
const G: u32 = 64u;
fn load_from(b: u32, slot: u32) -> Particle {
  let i = ${HEAD}u + slot * ${STRIDE}u;
  if (b == 0u) { return unpack(PA[i], PA[i + 1u], PA[i + 2u], PA[i + 3u], PA[i + 4u], PA[i + 5u]); }
  return unpack(PB[i], PB[i + 1u], PB[i + 2u], PB[i + 3u], PB[i + 4u], PB[i + 5u]);
}
${this.extraWGSL}
${this.userShade}
const U_size: f32 = ${this.size.toFixed(6)};
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) slot: u32, @location(2) viewZ: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let list = 1u - S.cur;
  let slot = select(L[G + ${L.alive0}u + list * S.capacity + ii], L[G + ${L.sortedD}u + ii], S.sorted == 1u);
  let p = load_from(list, slot);
  if (!particle_finite(p)) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }   // off-screen
  let corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi % 6u];
  var o: VOut; o.uv = c; o.slot = slot;
  ${this.mode === 'segment' ? `
  // a quad along the velocity: from the previous position to this one
  let a = F.viewProj * vec4f(p.pos - p.vel * S.dt * p.misc.x, 1.0);
  let b = F.viewProj * vec4f(p.pos, 1.0);
  if (a.w <= 1e-4 || b.w <= 1e-4) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }
  let an = a.xy / a.w; let bn = b.xy / b.w;
  var dir = bn - an; let len = length(dir); dir = select(vec2f(1.0, 0.0), dir / len, len > 1e-6);
  let nrm = vec2f(-dir.y, dir.x) * vec2f(F.invRes.y / F.invRes.x, 1.0);
  let half = U_size * F.invRes.y * p.misc.y;
  let along = select(an, bn, c.x > 0.0);
  o.clip = vec4f(along + nrm * c.y * half * F.invRes.x / F.invRes.y, b.z / b.w, 1.0);
  o.viewZ = b.w;` : `
  let clip = F.viewProj * vec4f(p.pos, 1.0);
  // behind or on the near plane a sprite's quad would explode after the perspective divide: cull it
  if (clip.w <= 1e-4) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }
  // camera-facing: offset in clip space scaled by w keeps the sprite's world size (or pixel size when screenSpace)
  let sz = ${sizeExpr} * p.misc.y;
  ${this.screenSpace ? 'o.clip = clip + vec4f(c * sz, 0.0, 0.0);' : 'let aspect = vec2f(F.res.y / F.res.x, 1.0); o.clip = clip + vec4f(c * sz * aspect * F.proj[1][1], 0.0, 0.0);'}
  o.viewZ = clip.w;`}
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let p = load_from(1u - S.cur, i.slot);
  let c = shade(p, i.uv, 1.0);
  if (!finite4(c)) { discard; }
  return c;
}
`;
  }

  // ---- per-frame API ---------------------------------------------------------------------------------
  set(params) { Object.assign(this.params, params); }
  // change a rule's or an emitter's numbers by id: ps.rule('curl', { strength: 2 })
  rule(id, values) {
    const inst = this.compiled.instances.find((i) => i.id === id);
    if (!inst) throw new Error(`${this.label}: no rule or emitter with id "${id}" (have ${this.compiled.instances.map((i) => i.id).join(', ')})`);
    if (values) for (const [k, v] of Object.entries(values)) { if (k === 'enabled') inst.values.enabled = v ? 1 : 0; else if (k in inst.values) inst.values[k] = v; else throw new Error(`${this.label}: rule ${id} has no param "${k}"`); }
    return inst.values;
  }
  // ask for `count` new particles this frame from emitter `which` (index or id); raw emit() pieces use emit(count)
  emit(count, which = 0) {
    if (this.userEmit && !this.emitterSpecs.length) { this.rawEmitRequested += count | 0; return; }
    const i = typeof which === 'number' ? which : this.emitterSpecs.findIndex((e) => e.id === which);
    if (i < 0) throw new Error(`${this.label}: no emitter "${which}"`);
    this.emitRequested[i] += count | 0;
  }
  // the whole system as data (what a recipe stores)
  describe() { return { ...this.spec, emitters: this.emitterSpecs, rules: this.compiled.describe().filter((r) => r.phase !== 'emitter'), resources: this.resourceNames }; }

  // write this frame's params and queue the compute passes on the graph
  step(graph, { dt, frame }) {
    const e = this.engine, g = this.grid, parity = this.cur;
    const sys = (list, binMode) => {
      const u = e.uniform(SYS_BYTES);
      u.f32[0] = dt; u.u32[1] = this.cur; u.u32[2] = list; u.u32[3] = 0; u.u32[4] = (frame * 1315423911 + this.emitterId * 2654435761 + 1) >>> 0; u.u32[5] = this.capacity; u.u32[6] = 0; u.u32[7] = binMode;
      if (g) { u.f32[8] = g.min[0]; u.f32[9] = g.min[1]; u.f32[10] = g.min[2]; u.f32[11] = g.cell; u.u32[12] = g.n[0]; u.u32[13] = g.n[1]; u.u32[14] = g.n[2]; u.u32[15] = g.wrap ? 1 : 0; }
      else { u.f32[11] = 1; u.u32[12] = 1; u.u32[13] = 1; u.u32[14] = 1; }
      u.u32[16] = this.dims; u.u32[17] = this.sort === 'depth' ? 1 : 0; u.u32[18] = NB; u.u32[19] = this.eventCap;
      u.f32[20] = this.zrange[0]; u.f32[21] = this.zrange[1]; u.u32[22] = this.maxNeighbors;
      return u;
    };
    const sCur = sys(this.cur, 0), sNext = sys(1 - this.cur, 1);
    const up = e.uniform(this.packer.size); this.packer.write(up.f32, this.params, up.u32);
    const rp = e.uniform(this.compiled.bytes); this.compiled.write(rp.f32);
    this.offsets = { user: up.offset, rules: rp.offset, cur: sCur.offset, next: sNext.offset };
    // emission: explicit counts plus per-emitter rates (particles per second)
    const emits = [];
    this.emitterSpecs.forEach((spec, i) => {
      const inst = this.compiled.instances.find((x) => x.id === spec.id);
      const rate = inst?.values.rate ?? 0;
      if (rate > 0) { this.emitAccum[i] += rate * dt; const n = Math.floor(this.emitAccum[i]); this.emitAccum[i] -= n; this.emitRequested[i] += n; }
      const n = Math.min(this.emitRequested[i], this.capacity); this.emitRequested[i] = 0;
      if (n > 0) { const u = sys(this.cur, 0); u.u32[3] = n; u.u32[6] = i; emits.push({ count: n, offset: u.offset }); }
    });
    if (this.rawEmitRequested > 0) { const u = sys(this.cur, 0); u.u32[3] = Math.min(this.rawEmitRequested, this.capacity); u.u32[6] = 0; emits.push({ count: u.u32[3], offset: u.offset }); this.rawEmitRequested = 0; }
    const sysSrc = this.computeWGSL('sys'), binSrc = this.computeWGSL('bin'), simSrc = this.computeWGSL('sim', parity);
    const simLayout = this.simLayouts[parity], simKind = `sim${parity}-grid`;
    const layouts = (layout) => [e.frameLayout, layout, this.resLayout];
    const pipe = (entry, src, layout) => e.shaders.computePipeline({ label: `${this.label}/${entry}`, src, entry, layouts: layouts(layout) });
    const reads = this.resourceHandles;
    const bind = (pass, bg, sysOffset) => { pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]); pass.setBindGroup(1, bg, [sysOffset, this.offsets.user, this.offsets.rules]); pass.setBindGroup(2, this.resourceBindGroup()); };
    const io = { sideEffects: true, reads };
    const ctx = { binSrc, pipe, bind, io };

    graph.compute(`${this.label}: emit`, io, (pass) => {
      for (const em of emits) { bind(pass, this.bindGroup('sys'), em.offset); pass.setPipeline(pipe('emit_main', sysSrc, this.sysLayout)); pass.dispatchWorkgroups(Math.ceil(em.count / WG)); }
      bind(pass, this.bindGroup('sys'), this.offsets.cur);
      pass.setPipeline(pipe('args_sim_main', sysSrc, this.sysLayout)); pass.dispatchWorkgroups(1);
    });
    // diagnostics: a copy of the emitted state before any later pass touches it
    if (this.debugSnapshot) { const src = this.state[this.cur]; graph.transfer(`${this.label}: snapshot`, { sideEffects: true }, (enc) => enc.copyBufferToBuffer(src.gpu, 0, this.debugSnapshot.gpu, 0, this.debugSnapshot.size)); }
    if (this.debugCounters) graph.transfer(`${this.label}: counters snapshot`, { sideEffects: true }, (enc) => { enc.copyBufferToBuffer(this.counters.gpu, 0, this.debugCounters.gpu, 0, 320); enc.copyBufferToBuffer(this.indirect.gpu, 0, this.debugCounters.gpu, 320, 304); });
    if (this.gridBins) this.binPasses(graph, { ...ctx, bins: this.gridBins, kind: 'grid', sysOffset: this.offsets.cur, dispatchOffset: 0 });
    // the indirect buffer is read here (dispatch args), so this pass may not also bind it writable
    graph.compute(`${this.label}: simulate`, io, (pass) => {
      bind(pass, this.bindGroup(simKind), this.offsets.cur);
      pass.setPipeline(pipe('sim_main', simSrc, simLayout)); pass.dispatchWorkgroupsIndirect(this.indirect.gpu, 256);
      if (this.compiled.death.length) { pass.setPipeline(pipe('events_main', simSrc, simLayout)); pass.dispatchWorkgroups(Math.ceil(this.eventCap / WG)); }
    });
    if (this.debugCounters) graph.transfer(`${this.label}: counters after sim`, { sideEffects: true }, (enc) => enc.copyBufferToBuffer(this.counters.gpu, 256, this.debugCounters.gpu, 0, 64));
    graph.compute(`${this.label}: draw args`, io, (pass) => {
      bind(pass, this.bindGroup('sys'), this.offsets.cur);
      pass.setPipeline(pipe('args_draw_main', sysSrc, this.sysLayout)); pass.dispatchWorkgroups(1);
    });
    if (this.orderBins) this.binPasses(graph, { ...ctx, bins: this.orderBins, kind: 'order', sysOffset: this.offsets.next, dispatchOffset: 32 });
    if (this.debugSnapshotEnd) { const src = this.state[this.cur]; graph.transfer(`${this.label}: snapshot end`, { sideEffects: true }, (enc) => enc.copyBufferToBuffer(src.gpu, 0, this.debugSnapshotEnd.gpu, 0, this.debugSnapshotEnd.size)); }
    this.drawList = 1 - this.cur;   // what draw() reads this frame
    this.cur = 1 - this.cur;        // next frame's "current" is this frame's "next"
  }
  // clear → count → scan → scatter over one alive list (state read-only here)
  binPasses(graph, { bins, kind, sysOffset, dispatchOffset, binSrc, pipe, bind, io }) {
    const skip = this.debugSkip ?? {};
    const bg = this.bindGroup(`bin-${kind}`);
    if (!skip.count) graph.compute(`${this.label}: ${kind} count`, io, (pass) => {
      bind(pass, bg, sysOffset);
      pass.setPipeline(pipe('bin_clear_main', binSrc, this.binLayout)); pass.dispatchWorkgroups(Math.ceil((bins.count + 1) / WG));
      pass.setPipeline(pipe('bin_count_main', binSrc, this.binLayout)); pass.dispatchWorkgroupsIndirect(this.indirect.gpu, 256 + dispatchOffset);
    });
    if (!skip.scan) bins.scan.run(graph, { src: bins.counts, dst: bins.table });   // bound whole; data past the 64-word guard
    if (!skip.scatter) graph.compute(`${this.label}: ${kind} scatter`, io, (pass) => {
      bind(pass, bg, sysOffset);
      pass.setPipeline(pipe('bin_scatter_main', binSrc, this.binLayout)); pass.dispatchWorkgroupsIndirect(this.indirect.gpu, 256 + dispatchOffset);
    });
  }

  // draw inside a render pass. target: the colour format; depth: whether the pass has a depth attachment
  draw(pass, { target = 'rgba16float', depth = false } = {}) {
    const e = this.engine;
    const p = e.shaders.renderPipeline({
      label: `${this.label}/draw`, layouts: [e.frameLayout, this.renderLayout, this.resLayout],
      vertex: { src: this.renderWGSL, entry: 'vs' },
      fragment: { entry: 'fs', targets: [{ format: target, blend: Blend[this.blend] }] },
      primitive: { topology: this.mode === 'point' ? 'point-list' : 'triangle-list' },
      depthStencil: depth ? (this.depthTest ? ReversedZReadOnly : { ...ReversedZReadOnly, depthCompare: 'always' }) : undefined,
    });
    pass.setPipeline(p);
    pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]);
    // S.cur must be the value step() used: it is, because step() wrote this frame's params before flipping
    pass.setBindGroup(1, this.renderBindGroup, [this.offsets.next, this.offsets.user, this.offsets.rules]);
    pass.setBindGroup(2, this.resourceBindGroup());
    pass.drawIndirect(this.indirect.gpu, 256 + 16);
    e.stats.draws++;
  }

  // GPU counters → CPU (tests and tools only)
  async counts() {
    const c = new Uint32Array(await this.counters.read(256, 32));
    const ev = new Uint32Array(await this.events.read(256, 16));
    return { dead: c[0], alive: c[1] + c[2], lists: [c[1], c[2]], nanKilled: c[3], events: Math.min(ev[0], this.eventCap) };
  }
  // the raw state of the list drawn this frame (tests and tools): Float32Array, 24 floats per alive particle
  async readAlive(max = 4096) {
    const list = this.drawList ?? 0;
    const c = await this.counts(); const n = Math.min(c.lists[list], max);
    const idx = new Uint32Array(await this.lists.read(256 + (this.capacity + list * this.capacity) * 4, Math.max(4, n * 4)));
    const raw = new Float32Array(await this.state[list].read(HEAD * 16, this.capacity * STRIDE * 16));
    const out = new Float32Array(n * STRIDE * 4);
    for (let i = 0; i < n; i++) out.set(raw.subarray(idx[i] * STRIDE * 4, (idx[i] + 1) * STRIDE * 4), i * STRIDE * 4);
    return { count: n, data: out, stride: STRIDE * 4 };
  }
  destroy() {
    this.engine.guard?.releaseParticles(this.guardParticles); this.guardParticles = 0;
    for (const b of [...this.state, this.lists, this.counters, this.indirect, this.events]) b.destroy();
    for (const bins of [this.gridBins, this.orderBins, this.dummyBins]) if (bins) { bins.counts.destroy(); bins.table.destroy(); bins.scan?.destroy(); }
  }
}

// piece resources: how a resource is declared in WGSL and in the layout
function resourceKind(r) {
  const t = r?.texture ?? r;
  if (t?.buffer || t?.gpu instanceof GPUBuffer) return 'buffer';
  const dim = t?.desc?.dimension ?? t?.tex?.desc?.dimension ?? '2d';
  return dim === '3d' ? 'texture3d' : 'texture2d';
}
function resourceLayoutEntry(r, name) {
  const k = resourceKind(r);
  if (k === 'buffer') return { buffer: 'read-only-storage' };
  return { texture: 'float', dim: k === 'texture3d' ? '3d' : '2d' };
}
function resourceDecl(r, name) {
  const k = resourceKind(r);
  if (k === 'buffer') return `var<storage, read> ${name}: array<vec4f>;`;
  return `var ${name}: texture_${k === 'texture3d' ? '3d' : '2d'}<f32>;`;
}

export { RULES, SHAPES, VEL };
