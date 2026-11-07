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
//
// Self-shadowing (`shadow: { light, res, slices, absorb, ambient, … }`): an opacity shadow map (Kim & Neumann 2001)
// built from the particles drawn this frame, so folds of a dense cloud shadow each other. A light-space box (fitted to
// the particles every frame, or a fixed sphere) is cut into `slices` depth slabs of res × res texels; every particle
// adds its opacity (its colour alpha × its drawn area over a texel's area) to the eight nearest cells as fixed-point
// integers (atomics: order-independent, so the map is deterministic); one pass per column sums the slabs front to back
// into transmittance T = exp(−absorb · Σ) at every slab boundary (a 3D rgba16float texture); the vertex shader samples T
// at each particle and lights it with ambient + intensity · colour · T (× a Henyey–Greenstein lobe, `forward`) before the
// shade runs. Passes: shadow fit (clear + box) → shadow splat → shadow integrate; `<label>: shadow map` (four depths
// through the cloud as seen from the light) appears when the inspect tool asks for it.
//
// Streaks (`mode: 'streak'`, numbers in `streak: { shutter, min, max, blur, soft }`): fine dust drawn as fibres. Each
// particle is a capsule from where it was when the frame began (its slot in the other state buffer: the real motion,
// whatever moved it, flow rules and morphs included) to where it is, `shutter` × that motion long, held between `min`
// and `max` pixels. Coverage is exact at any width: the capsule is smoothed by a Gaussian of 0.6 px (plus `soft` × its
// half-width) and scaled so the ink it lays down is its true area, so sub-pixel dust neither aliases into dotted moiré
// nor changes brightness as it moves. The shadow splats each streak's ink at two points along it.
// The shadow also offers `grain` (each particle, by a number fixed for its life, is either lit or dimmed, the mean
// staying the transmittance: shadows turn to speckle) and `thin` (a particle keeps a share of itself from the density
// of the dust around it in the map against the cloud's typical density: thin veils fade at their edges).

import { Buffer, BufferUsage as B, Texture, TextureUsage as T, makeBindGroup } from './resources.js';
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
  // dust that occludes: brightness (aux.w) darkens the colour but never thins the alpha, so shadowed or dimmed dust
  // still hides what is behind it. Premultiplied out; use with blend 'premultiplied' and sort 'depth'.
  smoke: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { let a = smoothstep(1.0, 0.4, length(uv)) * p.color.a; return vec4f(p.color.rgb * p.aux.w * a, a); }`,
};

// emitter shapes and velocity modes, as numbers for the uniform
const SHAPES = { point: 0, sphere: 1, shell: 2, disc: 3, ring: 4, box: 5, line: 6, torus: 7, texture: 8, cone: 9 };
const VEL = { none: 0, radial: 1, direction: 2, normal: 3, tangent: 4, random: 5 };
// what each shape and velocity mode does, in a line (the library reads these next to the numbers above)
export const SHAPE_DOCS = {
  point: 'every particle is born at center',
  sphere: 'a filled ball of radius about center, uniform in volume',
  shell: 'the surface of a sphere of radius: a hollow ball',
  disc: 'a filled disc of radius in the plane normal to axis',
  ring: 'a flat ring between radius2 and radius in the plane normal to axis (radius2 0: a filled disc, radius2 = radius: a circle)',
  box: 'a filled box of extent about center',
  line: 'along the segment from a to b',
  torus: 'a tube of radius2 round a ring of radius, normal to axis',
  texture: 'where an image is bright: rejection-sampled over tex and mapped onto texMin..texMax; texColor tints each particle by its pixel',
  cone: 'a cone along axis: radius long, widening to radius2 at its far end',
};
export const VEL_DOCS = { none: 'born still', radial: 'away from center (a burst)', direction: 'along dir', normal: 'along axis', tangent: 'round axis (a swirl)', random: 'any direction; spread adds a cone of scatter to every mode' };
const PALETTE_MAX = 16;
const EMITTER_PARAMS = { shape: 1, center: [0, 0, 0], radius: 1, radius2: 0, extent: [1, 1, 1], axis: [0, 0, 1], a: [-1, 0, 0], b: [1, 0, 0],
  velocity: 0, dir: [0, 1, 0], speed: [0, 0], spread: 0, life: [1, 2], kind: 0, color: [1, 1, 1, 1], color2: [1, 1, 1, 1], sizeRange: [1, 1],
  tex: '', texMin: [-1, -1, 0], texMax: [1, 1, 0], texThreshold: 0.1, texColor: 1, storeHome: 0, rate: 0,
  // a birth palette: up to 16 colours picked at random (weighted) or laid over space by noise (a gradient map when blended)
  palette: new Array(PALETTE_MAX * 4).fill(0), paletteCount: 0, paletteBy: 0, paletteScale: [1, 1, 1], paletteOffset: [0, 0, 0],
  paletteCum: new Array(PALETTE_MAX).fill(1), paletteBlend: 0 };
// snoise3 is near-normal (σ 0.359, range ±0.96, measured on 300k GPU samples); 0.5 + 0.5·tanh(2.32·n) is its CDF to
// within 0.3 % at every share boundary of a 2..16 colour palette, so noise-picked colours take their shares like random ones
const PALETTE_NOISE_K = 2.32;
// emitter values as a piece writes them → the numbers the emitter's uniform slots hold
function prepareEmitter(s, { kinds, initial, original }) {
  const where = `emitter ${original.id ?? ''}`.trim();
  if (initial) {
    if (s.life == null) s.life = 1;
    if (s.color2 == null) s.color2 = s.color ?? [1, 1, 1, 1];
  } else if (s.color != null && s.color2 == null && original.color2 == null) s.color2 = s.color;   // colour2 follows colour when the piece never set it
  if (s.size != null) { if (s.sizeRange == null) s.sizeRange = s.size; delete s.size; }
  if (typeof s.kind === 'string') s.kind = Math.max(0, kinds.indexOf(s.kind));
  if (s.storeHome != null) s.storeHome = s.storeHome ? 1 : 0;
  const list = s.palette ?? (s.paletteWeights != null ? original.palette : null);
  if (s.palette != null && (!Array.isArray(s.palette) || s.palette.length < 1 || s.palette.length > PALETTE_MAX)) {
    throw new Error(`${where}: palette takes 1 to ${PALETTE_MAX} colours ('#hex' or [r, g, b(, a)]), got ${JSON.stringify(s.palette)}`);
  }
  if (list != null) {
    if (s.palette != null) s.paletteCount = list.length;
    const w = s.paletteWeights ?? original.paletteWeights ?? null;
    if (w != null && (!Array.isArray(w) || w.length !== list.length || w.some((x) => !(x >= 0)) || !(w.reduce((a, b) => a + b, 0) > 0))) {
      throw new Error(`${where}: paletteWeights needs one non-negative number per colour (${list.length}), got ${JSON.stringify(w)}`);
    }
    const total = w ? w.reduce((a, b) => a + b, 0) : list.length;
    const cum = new Array(PALETTE_MAX).fill(1); let acc = 0;
    for (let i = 0; i < list.length; i++) { acc += w ? w[i] : 1; cum[i] = i === list.length - 1 ? 1 : acc / total; }
    s.paletteCum = cum;
  }
  delete s.paletteWeights;
  return s;
}
const emitterDef = (wgsl) => ({ phase: 'emitter', params: EMITTER_PARAMS, wgsl, vec4s: ['palette'],
  enums: { shape: SHAPES, velocity: VEL, paletteBy: { random: 0, noise: 1 } }, prepare: prepareEmitter });

// self-shadowing: the numbers live in the rules uniform as a pseudo-rule 'shadow' (so ps.rule('shadow', …) and
// drivers change them without a rebuild); res and slices size the map and are set once
const SHADOW_PARAMS = { light: [0.6, 0.8, -0.2], absorb: 1, ambient: [0.15, 0.15, 0.15], intensity: 1, color: [1, 1, 1], forward: 0,
  bias: 0.5, soften: 1, fit: 1, center: [0, 0, 0], radius: 1, margin: 0.02, grain: 0, thin: 0 };
const SHADOW_STAT = 16;   // fixed-point units of the cloud's density sum Σρ over every cell (Σρ² is kept in whole units)
const SHADOW_SCALE = 4096;   // fixed-point opacity units per unit of coverage
function prepareShadow(s, { initial }) {
  if (!initial && (s.res != null || s.slices != null)) throw new Error('shadow: res and slices are set when the system is built; change the others live');
  delete s.res; delete s.slices;
  if (s.bounds != null) {
    const b = s.bounds;
    if (b === 'auto') s.fit = 1;
    else if (Array.isArray(b) && b.length === 4) { s.fit = 0; s.center = b.slice(0, 3); s.radius = b[3]; }
    else if (b && typeof b === 'object' && Array.isArray(b.center)) { s.fit = 0; s.center = b.center; s.radius = b.radius ?? 1; }
    else throw new Error(`shadow: bounds must be "auto", [x, y, z, radius] or { center, radius }, got ${JSON.stringify(b)}`);
    delete s.bounds;
  }
  return s;
}
const SHADOW_DEF = { phase: 'shadow', params: SHADOW_PARAMS, prepare: prepareShadow };

// streaks: their numbers live in the rules uniform as the pseudo-rule 'streak' (live through ps.rule('streak', …))
//   shutter  the share of this frame's motion a streak spans (1 all of it, 0 none: then min sets every length)
//   min, max the shortest and longest streak, in pixels (min > 0: fibres even where the dust barely moves)
//   blur     0 a fibre (its ink grows with its length: a strand of matter), 1 motion blur (a dot's ink spread out)
//   soft     edge softness as a share of the half-width (0 crisp: only the 0.6 px pixel filter)
const STREAK_PARAMS = { shutter: 1, min: 0, max: 24, blur: 0, soft: 0.25 };
function prepareStreak(s) {
  for (const [k, v] of Object.entries(s)) {
    if (k === 'rule' || k === 'id' || k === 'enabled') continue;
    if (!(k in STREAK_PARAMS)) throw new Error(`streak: unknown number "${k}" (have ${Object.keys(STREAK_PARAMS).join(', ')})`);
    if (!(typeof v === 'number' && v >= 0 && Number.isFinite(v))) throw new Error(`streak: ${k} must be a number ≥ 0, got ${JSON.stringify(v)}`);
  }
  return s;
}
const STREAK_DEF = { phase: 'streak', params: STREAK_PARAMS, prepare: prepareStreak };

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
  let $pn = u32(R.paletteCount);
  if ($pn > 0u) {
    // where this particle falls in 0..1: a fresh random number, or the noise at its birth place (CDF-flattened)
    var $u = r3.y;
    if (R.paletteBy > 0.5) { $u = saturate(0.5 + 0.5 * tanh(${PALETTE_NOISE_K} * snoise3(pos * R.paletteScale + R.paletteOffset))); }
    // the colour whose cumulative share holds u: count the thresholds at or below it
    var $i = 0u;
    for (var $k = 0u; $k + 1u < $pn; $k++) { $i += select(0u, 1u, $u >= R.paletteCum[$k]); }
    var $c = R.palette[$i];
    if (R.paletteBlend > 0.0) {
      let $x = $u * f32($pn - 1u); let $i0 = min(u32($x), $pn - 1u); let $i1 = min($i0 + 1u, $pn - 1u);
      $c = mix($c, mix(R.palette[$i0], R.palette[$i1], $x - f32($i0)), saturate(R.paletteBlend));
    }
    p.color = vec4f($c.rgb, $c.a * mix(R.color.a, R.color2.a, r2.x)) * texColor;
  }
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
    mode = 'sprite', size = 0.02, screenSpace = false, blend = 'additive', depthTest = false, shadow = null, streak = null,
  }) {
    this.engine = engine; this.label = label; this.capacity = capacity; this.emitterId = emitterId;
    if (typeof shade === 'string' && !SHADES[shade] && !/\bfn\s+shade\s*\(/.test(shade)) throw new Error(`${label}: shade "${shade}" is neither a preset (${Object.keys(SHADES).join(', ')}) nor WGSL with fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f`);
    if (streak != null && mode !== 'streak') throw new Error(`${label}: streak numbers draw only with mode: 'streak' (this system's mode is "${mode}")`);
    if (streak != null && (typeof streak !== 'object' || Array.isArray(streak))) throw new Error(`${label}: streak takes an object like { "shutter": 1, "min": 2, "max": 12 }, got ${JSON.stringify(streak)}`);
    if (mode === 'streak' && rules.some((r) => r.id === 'streak')) throw new Error(`${label}: a rule has the id "streak", which the streak's own numbers use; rename it`);
    this.guardParticles = engine.guard ? engine.guard.admitParticles(capacity, label) : 0;   // refused before allocating when over budget
    this.spec = { label, capacity, emitters, rules, kinds, grid, dims, maxNeighbors, sort, zrange, mode, size, screenSpace, blend, depthTest, params, shade: typeof shade === 'string' && SHADES[shade] ? shade : 'custom', shadow, streak };
    this.kinds = kinds; this.dims = dims; this.maxNeighbors = maxNeighbors; this.sort = sort; this.zrange = zrange; this.eventCap = events;
    this.mode = mode; this.size = size; this.screenSpace = screenSpace; this.blend = blend; this.depthTest = depthTest;
    this.userEmit = emit; this.userUpdate = update; this.userShade = SHADES[shade] ?? shade ?? SHADES.soft; this.extraWGSL = extraWGSL;
    this.integrate = integrate ?? (rules.length > 0 || emitters != null);
    this.params = { ...params }; this.packer = packParams(params);
    if (!emitters && !emit) emitters = [{ shape: 'sphere', radius: 1 }];
    // emitters are pseudo-rules so their numbers share the rules uniform (and change live through ps.rule(id, …))
    this.emitterSpecs = (emitters ?? []).map((e, i) => ({ ...e, id: e.id ?? `emitter${i}` }));
    const emitterRules = this.emitterSpecs.map((e) => ({ ...e, rule: emitterDef(EMITTER_WGSL.replace('{TEXTURE_EMIT}', e.shape === 'texture' ? TEXTURE_EMIT : '')), id: e.id }));
    // the shadow's numbers ride last, after the piece's rules, so rule ids keep their places
    this.shadow = null;
    let shadowRule = [];
    if (shadow) {
      if (typeof shadow !== 'object' || Array.isArray(shadow)) throw new Error(`${label}: shadow takes an object like { "light": [0.6, 0.8, -0.2], "absorb": 1 }, got ${JSON.stringify(shadow)}`);
      if (rules.some((r) => r.id === 'shadow')) throw new Error(`${label}: a rule has the id "shadow", which the shadow's own numbers use; rename it`);
      const res = shadow.res ?? 256, slices = shadow.slices ?? 16;
      if (!(Number.isInteger(res) && res >= 16 && res <= 512)) throw new Error(`${label}: shadow.res must be a whole number from 16 to 512 (texels across the light), got ${res}`);
      if (!(Number.isInteger(slices) && slices >= 4 && slices <= 32)) throw new Error(`${label}: shadow.slices must be a whole number from 4 to 32 (depth slabs), got ${slices}`);
      this.shadow = { res, slices, cells: res * res * slices };
      shadowRule = [{ ...shadow, rule: SHADOW_DEF, id: 'shadow' }];
    }
    const streakRule = mode === 'streak' ? [{ ...(streak ?? {}), rule: STREAK_DEF, id: 'streak' }] : [];
    this.compiled = compileRules([...emitterRules, ...rules, ...shadowRule, ...streakRule], { kinds, resources });
    if (this.shadow) this.shadow.inst = this.compiled.instances.find((i) => i.id === 'shadow');
    this.streakInst = this.compiled.instances.find((i) => i.phase === 'streak') ?? null;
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
    if (this.shadow) {
      const sh = this.shadow;
      // the opacity grid (fixed-point, one u32 per cell) and the fitted box (6 order-preserving words), both behind the guard
      sh.grid = new Buffer(e, { label: `${this.label}/shadow grid`, size: 256 + sh.cells * 4, usage: B.STORAGE | B.COPY_SRC | B.COPY_DST });
      sh.info = new Buffer(e, { label: `${this.label}/shadow box`, size: 256 + 64, usage: B.STORAGE | B.COPY_SRC | B.COPY_DST });
      // transmittance at every slab boundary: slices + 1 layers, the front one always 1
      sh.tex = new Texture(e, { label: `${this.label}/shadow map`, width: sh.res, height: sh.res, depthOrArrayLayers: sh.slices + 1, dimension: '3d',
        format: 'rgba16float', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC });
      // the most one particle may add to a cell, so that no cell can overflow 32 bits even if every particle lands in it
      sh.wmax = Math.min(64, 2 ** 32 / (SHADOW_SCALE * this.capacity * 1.01));
    }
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
    if (this.shadow) {
      // the shadow kernels see only what they need: the drawn state read-only, the counts, the two uniforms, the grid,
      // the box and the map (a narrow layout keeps them under the storage-buffer limit)
      const RO = { buffer: 'read-only-storage' }, RW = { buffer: 'storage' };
      this.shadowLayout = e.layouts.get([RO, RO, RO, RO, { buffer: 'uniform', dynamic: true, minSize: SYS_BYTES }, { buffer: 'uniform', dynamic: true, minSize: this.compiled.bytes },
        RW, RW, { storageTexture: 'rgba16float', access: 'write-only', dim: '3d' }], `${this.label}/shadow`);
      this.shadowDrawLayout = e.layouts.get([RO, { texture: 'float', dim: '3d' }], `${this.label}/shadow-draw`);
      this.shadowViewLayout = e.layouts.get([{ texture: 'float', dim: '3d' }, { sampler: 'filtering' }], `${this.label}/shadow-view`);
    }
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
  // the shadow's bind groups: kernels (group 1), drawing (group 3), the inspect view
  shadowBindGroup(kind) {
    const e = this.engine, sh = this.shadow;
    if (this._bgGen !== e.bindGeneration) { this._bg = {}; this._bgGen = e.bindGeneration; }
    const u = (size) => ({ buffer: e.uniforms.gpu, offset: 0, size });
    if (kind === 'kernels') return (this._bg.shK ??= makeBindGroup(e, this.shadowLayout, [this.state[0], this.state[1], this.lists, this.indirect, u(SYS_BYTES), u(this.compiled.bytes), sh.grid, sh.info, sh.tex], `${this.label}/shadow kernels`));
    if (kind === 'draw') return (this._bg.shD ??= makeBindGroup(e, this.shadowDrawLayout, [sh.info, sh.tex], `${this.label}/shadow draw`));
    return (this._bg.shV ??= makeBindGroup(e, this.shadowViewLayout, [sh.tex, e.samplers.linear], `${this.label}/shadow view`));
  }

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
${C.lib}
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
${C.lib}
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
    const L = this.listOffsets, sh = this.shadow, streak = this.mode === 'streak';
    const sizeExpr = this.screenSpace ? `vec2f(U_size * F.invRes.x * 2.0, U_size * F.invRes.y * 2.0) * clip.w` : `vec2f(U_size)`;
    const X = (src) => this.compiled.expand(sh.inst, src);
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
fn pos_from(b: u32, slot: u32) -> vec3f { let i = ${HEAD}u + slot * ${STRIDE}u; if (b == 0u) { return PA[i].xyz; } return PB[i].xyz; }
const U_size: f32 = ${this.size.toFixed(6)};
${streak ? this.streakCommonWGSL('U_size') : ''}
// what the shadow found for the particle being shaded: transmittance toward the light and the light it receives
// (1 without a shadow); p.color.rgb arrives already multiplied by shadowLight
var<private> shadowT: f32 = 1.0;
var<private> shadowLight: vec3f = vec3f(1.0);
${sh ? /* wgsl */ `
struct ShInfoR { _g: array<u32, 64>, v: array<u32, 8>, box: array<vec4f, 2> };
@group(3) @binding(0) var<storage, read> SIR: ShInfoR;
@group(3) @binding(1) var SHT: texture_3d<f32>;
${this.shadowCommonWGSL()}
// the light reaching a particle: rgb, and the transmittance in a
fn sh_light(pos: vec3f, seed: u32) -> vec4f {
  let lo = SIR.box[0].xyz; let hi = SIR.box[1].xyz;
  let u = (sh_coords(pos) - lo) / (hi - lo);
  var tr = 1.0;
  if (all(u.xy >= vec2f(0.0)) && all(u.xy <= vec2f(1.0))) {
    let w = (u.z * f32(SH_SLICES) - ${X('R.bias')} + 0.5) / f32(SH_SLICES + 1u);
    tr = textureSampleLevel(SHT, linear, vec3f(u.x, u.y, w), 0.0).r;
  }
  // grain: dust is grains, not fog, so a ray to the light either finds a gap or is blocked. Each particle (by a number
  // fixed for its life) is lit fully with probability q, or dims to T·(1 − grain); over many particles the mean stays T,
  // so shadows keep their depth and turn to speckle: lit grains scattered through the dark
  let gr = saturate(${X('R.grain')});
  if (gr > 0.0) {
    let td = tr * (1.0 - gr);
    let q = (tr - td) / max(1.0 - td, 1e-6);
    tr = select(td, 1.0, rand1(seed ^ 0x2545f491u) < q);
  }
  // Henyey–Greenstein relative to isotropic, g = forward: g > 0 lights dust between the camera and the light (a silver lining)
  let g = clamp(${X('R.forward')}, -0.95, 0.95);
  let ct = dot(sh_dir(), normalize(F.camPos - pos));
  let hg = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * ct, 1e-4), 1.5);
  return vec4f(${X('R.ambient')} + ${X('R.intensity')} * ${X('R.color')} * tr * hg, tr);
}
// thin: how much of a particle's opacity it keeps, from the density of the dust around it (the slab's density in the
// map, trilinear) against the density the cloud's dust sits in (Σρ² / Σρ over every cell): thin dust fades out, so
// veils thin away at their edges instead of ending, and strays vanish
fn sh_keep(pos: vec3f) -> f32 {
  let th = ${X('R.thin')};
  if (!(th > 0.0)) { return 1.0; }
  let lo = SIR.box[0].xyz; let hi = SIR.box[1].xyz;
  let u = (sh_coords(pos) - lo) / (hi - lo);
  let typical = f32(SIR.v[7]) * ${SHADOW_STAT}.0 / max(f32(SIR.v[3]), 1.0);
  let rho = textureSampleLevel(SHT, linear, vec3f(u.x, u.y, (u.z * f32(SH_SLICES) + 1.0) / f32(SH_SLICES + 1u)), 0.0).b;
  return smoothstep(0.0, th * typical, rho);
}` : ''}
${this.extraWGSL}
${this.userShade}
struct VOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) slot: u32, @location(2) viewZ: f32${sh ? ', @location(3) @interpolate(flat) light: vec4f, @location(5) @interpolate(flat) keep: f32' : ''}${streak ? ', @location(4) @interpolate(flat) geo: vec4f' : ''} };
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
  o.viewZ = b.w;` : streak ? `
  // a fibre from where the particle was when the frame began (its slot in the other state buffer) to where it is now,
  // drawn in pixels: a quad round the capsule wide enough for its smoothed edge (3.5 σ: a dot loses under 0.1 % of its ink)
  let b = F.viewProj * vec4f(p.pos, 1.0);
  if (b.w <= 1e-4) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }
  let g = streak_shape(p.pos, pos_from(S.cur, slot), p.vel, p.misc.y, p.age <= 0.0);
  let e = g.half + 3.5 * g.sigma;
  let s = select(-e, g.len + e, c.x > 0.0);
  let across = c.y * e;
  let px = g.head + g.dir * (s - g.len) + vec2f(-g.dir.y, g.dir.x) * across;
  o.clip = vec4f(px / (0.5 * F.res), b.z / b.w, 1.0);
  o.uv = vec2f(s, across);
  o.geo = vec4f(g.len, g.half, g.sigma, g.ink);
  o.viewZ = b.w;` : `
  let clip = F.viewProj * vec4f(p.pos, 1.0);
  // behind or on the near plane a sprite's quad would explode after the perspective divide: cull it
  if (clip.w <= 1e-4) { var z: VOut; z.clip = vec4f(2.0, 2.0, 2.0, 1.0); z.uv = vec2f(0.0); z.slot = slot; z.viewZ = 1.0; return z; }
  // camera-facing: offset in clip space scaled by w keeps the sprite's world size (or pixel size when screenSpace)
  let sz = ${sizeExpr} * p.misc.y;
  ${this.screenSpace ? 'o.clip = clip + vec4f(c * sz, 0.0, 0.0);' : 'let aspect = vec2f(F.res.y / F.res.x, 1.0); o.clip = clip + vec4f(c * sz * aspect * F.proj[1][1], 0.0, 0.0);'}
  o.viewZ = clip.w;`}
  ${sh ? 'o.light = sh_light(p.pos, p.seed); o.keep = sh_keep(p.pos);' : ''}
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  var p = load_from(1u - S.cur, i.slot);
  ${sh ? 'shadowT = i.light.a; shadowLight = i.light.rgb; p.color = vec4f(p.color.rgb * i.light.rgb, p.color.a);' : ''}
  ${streak ? `
  // exact coverage: the shade's colour at the centre × the capsule's smoothed profile at this pixel's distance from
  // the fibre's axis (s runs from the tail, 0, to the head, len), scaled so the fibre lays down its true ink
  let ds = i.uv.x - clamp(i.uv.x, 0.0, i.geo.x);
  let cov = ps_band(length(vec2f(ds, i.uv.y)), i.geo.y, i.geo.z) * i.geo.w;
  var c = shade(p, vec2f(0.0), 1.0) * cov;
  if (!(cov > 1e-6)) { discard; }` : `
  var c = shade(p, i.uv, 1.0);`}
  ${sh ? `// thin dust keeps only part of itself (all of the premultiplied colour; with alpha blending the blender applies a)
  ${this.blend === 'alpha' ? 'c.a *= i.keep;' : 'c *= i.keep;'}` : ''}
  if (!finite4(c)) { discard; }
  return c;
}
`;
  }

  // the streak's shape (render and shadow modules): where the fibre lies on screen, how wide, how much ink. Pixels
  // here run from the image's centre, y up. size is the name of the module's size constant.
  streakCommonWGSL(size) {
    const XS = (src) => this.compiled.expand(this.streakInst, src);
    const halfPx = this.screenSpace ? `${size} * k` : `${size} * k / g.wpp`;
    return /* wgsl */ `
// erf, Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7)
fn ps_erf(x: f32) -> f32 {
  let ax = abs(x); let t = 1.0 / (1.0 + 0.3275911 * ax);
  let y = 1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-ax * ax);
  return select(-y, y, x >= 0.0);
}
// a strip of half-width h smoothed by a Gaussian (σ = s), at distance d from its middle: across, it integrates to 2h at any s
fn ps_band(d: f32, h: f32, s: f32) -> f32 { let k = 0.70710678 / s; return 0.5 * (ps_erf((d + h) * k) - ps_erf((d - h) * k)); }
// the same profile turned round a point, over the whole plane: π((h² + σ²) erf(h / √2σ) + √(2/π) σ h e^(−h² / 2σ²))
fn ps_disc(h: f32, s: f32) -> f32 { return PI * ((h * h + s * s) * ps_erf(h * 0.70710678 / s) + 0.79788456 * s * h * exp(-0.5 * h * h / (s * s))); }
// head: where the particle is (pixels); dir: toward the head; len: the streak's length; half: its half-width; sigma: the
// smoothing; area: its true ink in pixels²; ink: the factor that makes the smoothed capsule lay down exactly that;
// wpp: world units per pixel at its depth; frac: the streak's share of the world motion (to place it in world space)
struct Streak { head: vec2f, dir: vec2f, len: f32, half: f32, sigma: f32, area: f32, ink: f32, wpp: f32, frac: f32 };
fn streak_shape(pos: vec3f, prev: vec3f, vel: vec3f, k: f32, fresh: bool) -> Streak {
  var g: Streak;
  let hres = 0.5 * F.res;
  let b = F.viewProj * vec4f(pos, 1.0);
  let w = max(b.w, 1e-4);
  g.head = b.xy / w * hres;
  g.wpp = 2.0 * F.invRes.y * w / F.proj[1][1];
  // the motion on screen since the frame began (none for a particle born of an event this frame: it has no past)
  let a = F.viewProj * vec4f(prev, 1.0);
  var d = vec2f(0.0);
  if (!fresh && a.w > 1e-4) { d = g.head - a.xy / a.w * hres; }
  var l0 = length(d);
  let lmin = max(${XS('R.min')}, 0.0);
  let lmax = max(${XS('R.max')}, lmin);
  if (!(l0 < 64.0 * max(lmax, 1.0))) { l0 = 0.0; }   // a jump (a wrap, a respawn) is not motion; nor is NaN
  // along the motion; a particle that did not move points along its velocity (a fibre needs a direction)
  g.dir = vec2f(1.0, 0.0);
  if (l0 > 1e-3) { g.dir = d / l0; }
  else if (dot(vel, vel) > 1e-30) {
    // a step of a hundredth of the depth along the velocity, however slow: only its direction on screen counts
    let v = F.viewProj * vec4f(pos + normalize(vel) * (0.01 * w), 1.0);
    if (v.w > 1e-4) { let dv = v.xy / v.w * hres - g.head; if (dot(dv, dv) > 1e-8) { g.dir = normalize(dv); } }
  }
  g.len = min(max(l0 * max(${XS('R.shutter')}, 0.0), lmin), lmax);
  g.frac = select(0.0, g.len / l0, l0 > 1e-3);
  g.half = clamp(${halfPx}, 1e-4, 256.0);
  let h = g.half;
  // the pixel filter (σ 0.6 px: a dot's ink on the pixel grid then ripples under ±0.3 % with its sub-pixel place) and
  // the softness the piece asks for
  let soft = max(${XS('R.soft')}, 0.0);
  g.sigma = sqrt(0.36 + soft * soft * h * h);
  // a fibre's ink grows with its length; motion blur spreads a dot's ink along it
  g.area = mix(2.0 * h * g.len + PI * h * h, PI * h * h, saturate(${XS('R.blur')}));
  g.ink = g.area / (2.0 * h * g.len + ps_disc(h, g.sigma));
  return g;
}
`;
  }

  // ---- the shadow (an opacity shadow map; see the header) ---------------------------------------------
  // WGSL both the kernels and the vertex shader use: the map's size, the light's frame. The box the map covers is
  // worked out once per frame (shadow_box_main) and read back from the box buffer as two vec4s.
  shadowCommonWGSL() {
    const sh = this.shadow, X = (src) => this.compiled.expand(sh.inst, src);
    return /* wgsl */ `
const SH_RES: u32 = ${sh.res}u;
const SH_SLICES: u32 = ${sh.slices}u;
// the way the light travels (light points at the light); its frame: x, y across the beam, z along it
fn sh_dir() -> vec3f { return -normalize(${X('R.light')} + vec3f(0.0, 0.0, 1e-9)); }
fn sh_coords(pos: vec3f) -> vec3f { let M = basis(sh_dir()); return vec3f(dot(pos, M[0]), dot(pos, M[1]), dot(pos, M[2])); }
`;
  }

  // the kernels: clear + fit the box, splat every drawn particle's opacity, integrate each column into transmittance
  get shadowWGSL() {
    const sh = this.shadow, L = this.listOffsets, X = (src) => this.compiled.expand(sh.inst, src);
    // the world half-size the camera draws a particle at (see the vertex shader), from its position and size multiplier
    const half = this.mode === 'point' ? `0.5 * 2.0 * F.invRes.y * max((F.viewProj * vec4f(pos, 1.0)).w, 1e-4) / F.proj[1][1]`
      : this.mode === 'segment' ? `0.5 * U_SIZE * k * 2.0 * F.invRes.y * max((F.viewProj * vec4f(pos, 1.0)).w, 1e-4) / F.proj[1][1]`
      : this.screenSpace ? `U_SIZE * k * 2.0 * F.invRes.y * max((F.viewProj * vec4f(pos, 1.0)).w, 1e-4) / F.proj[1][1]` : `U_SIZE * k`;
    // a streak casts its true ink (the area it draws), at a quarter and three quarters of the way along it
    const splat = this.mode === 'streak' ? /* wgsl */ `
  let v = vec_at(slot, 1u); let prev = prev_at(slot);
  let g = streak_shape(pos, prev, v.xyz, k, v.w <= 0.0);
  let w = min(alpha * g.area * g.wpp * g.wpp / max(texel, 1e-20), SH_WMAX);
  let back = (pos - prev) * g.frac;
  sh_splat(pos - 0.25 * back, 0.5 * w);
  sh_splat(pos - 0.75 * back, 0.5 * w);` : /* wgsl */ `
  // coverage of one texel: alpha × the sprite's drawn area (a soft disc: half its square) over the texel's area
  let h = sprite_half(pos, k);
  sh_splat(pos, min(alpha * 2.0 * h * h / max(texel, 1e-20), SH_WMAX));`;
    return this.common + /* wgsl */ `
@group(1) @binding(0) var<storage, read> PA: array<vec4f>;
@group(1) @binding(1) var<storage, read> PB: array<vec4f>;
@group(1) @binding(2) var<storage, read> L: array<u32>;
struct Indirect { _g: array<u32, 64>, dx: u32, dy: u32, dz: u32, _i0: u32, vertexCount: u32, instanceCount: u32, firstVertex: u32, firstInstance: u32, nx: u32, ny: u32, nz: u32, _i1: u32 };
@group(1) @binding(3) var<storage, read> I: Indirect;
@group(1) @binding(4) var<uniform> S: SysParams;
${this.compiled.struct.replace('@binding(8)', '@binding(5)')}
// every buffer is bound whole; data starts past the 64-word guard
@group(1) @binding(6) var<storage, read_write> SG: array<atomic<u32>>;
// the box: v[0..3) the fitted minimum and v[4..7) the maximum (order-preserving words), box the map's lo / hi
struct ShInfo { _g: array<u32, 64>, v: array<atomic<u32>, 8>, box: array<vec4f, 2> };
@group(1) @binding(7) var<storage, read_write> SI: ShInfo;
@group(1) @binding(8) var SHW: texture_storage_3d<rgba16float, write>;
const G: u32 = 64u;
const U_SIZE: f32 = ${this.size.toFixed(6)};
const SH_SCALE: f32 = ${SHADOW_SCALE}.0;
const SH_WMAX: f32 = ${sh.wmax.toFixed(6)};
${this.shadowCommonWGSL()}
${this.mode === 'streak' ? this.streakCommonWGSL('U_SIZE') : ''}
// floats as unsigned integers that sort like the floats (for atomicMin / atomicMax)
fn sh_ord(f: f32) -> u32 { let u = bitcast<u32>(f); return select(u | 0x80000000u, ~u, (u & 0x80000000u) != 0u); }
fn sh_unord(u: u32) -> f32 { return bitcast<f32>(select(~u, u & 0x7fffffffu, (u & 0x80000000u) != 0u)); }
// the particles drawn this frame: the count the draw-args pass captured, the next list, the next state
fn draw_count() -> u32 { return min(I._i1, S.capacity); }
fn draw_slot(i: u32) -> u32 { return L[G + ${L.alive0}u + (1u - S.cur) * S.capacity + i]; }
fn vec_at(slot: u32, k: u32) -> vec4f { let i = ${HEAD}u + slot * ${STRIDE}u + k; if (S.cur == 1u) { return PA[i]; } return PB[i]; }
// where the particle was when the frame began: the same slot in the current state
fn prev_at(slot: u32) -> vec3f { let i = ${HEAD}u + slot * ${STRIDE}u; if (S.cur == 1u) { return PB[i].xyz; } return PA[i].xyz; }
fn sprite_half(pos: vec3f, k: f32) -> f32 { return ${half}; }

@compute @workgroup_size(${WG}) fn shadow_clear_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i < SH_RES * SH_RES * SH_SLICES) { atomicStore(&SG[G + i], 0u); }
  if (i < 3u) { atomicStore(&SI.v[i], 0xffffffffu); atomicStore(&SI.v[4u + i], 0u); }
  if (i == 0u) { atomicStore(&SI.v[3], 0u); atomicStore(&SI.v[7], 0u); }   // the density sums (integrate)
}

// the light-space box the map covers, once per frame: the fitted box (or the fixed sphere's), square across the
// beam, a margin, then room for the splat's footprint (1.5 texels, one slab)
@compute @workgroup_size(1) fn shadow_box_main() {
  var lo = vec3f(-1.0); var hi = vec3f(1.0);
  if (${X('R.fit')} > 0.5) {
    let a = vec3f(sh_unord(atomicLoad(&SI.v[0])), sh_unord(atomicLoad(&SI.v[1])), sh_unord(atomicLoad(&SI.v[2])));
    let b = vec3f(sh_unord(atomicLoad(&SI.v[4])), sh_unord(atomicLoad(&SI.v[5])), sh_unord(atomicLoad(&SI.v[6])));
    if (all(b >= a) && all(abs(a) < vec3f(1e30)) && all(abs(b) < vec3f(1e30))) { lo = a; hi = b; }
  } else {
    let c = sh_coords(${X('R.center')}); let r = max(${X('R.radius')}, 1e-4);
    lo = c - vec3f(r); hi = c + vec3f(r);
  }
  let m = 1.0 + 2.0 * max(${X('R.margin')}, 0.0);
  let side = max(max(hi.x - lo.x, hi.y - lo.y), 1e-3) * m;
  let depth = max(hi.z - lo.z, 1e-3) * m;
  let hs = 0.5 * side + 1.5 * side / f32(SH_RES - 3u);
  let hd = 0.5 * depth + depth / f32(SH_SLICES - 2u);
  let mid = 0.5 * (lo + hi);
  SI.box[0] = vec4f(mid.xy - vec2f(hs), mid.z - hd, 0.0);
  SI.box[1] = vec4f(mid.xy + vec2f(hs), mid.z + hd, 0.0);
}

var<workgroup> wlo: array<atomic<u32>, 3>;
var<workgroup> whi: array<atomic<u32>, 3>;
// the light-space box of every visible particle: a workgroup reduces in shared memory, then one atomic per word
@compute @workgroup_size(${WG}) fn shadow_fit_main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li < 3u) { atomicStore(&wlo[li], 0xffffffffu); atomicStore(&whi[li], 0u); }
  workgroupBarrier();
  if (id.x < draw_count()) {
    let slot = draw_slot(id.x);
    let c = sh_coords(vec_at(slot, 0u).xyz);
    if (vec_at(slot, 2u).a > 0.0 && all(abs(c) < vec3f(1e30))) {
      atomicMin(&wlo[0], sh_ord(c.x)); atomicMin(&wlo[1], sh_ord(c.y)); atomicMin(&wlo[2], sh_ord(c.z));
      atomicMax(&whi[0], sh_ord(c.x)); atomicMax(&whi[1], sh_ord(c.y)); atomicMax(&whi[2], sh_ord(c.z));
    }
  }
  workgroupBarrier();
  if (li < 3u) { atomicMin(&SI.v[li], atomicLoad(&wlo[li])); atomicMax(&SI.v[4u + li], atomicLoad(&whi[li])); }
}

// one particle's opacity into the eight cells around it (trilinear weights), in fixed point
fn sh_add(c: vec3i, w: f32) {
  if (any(c < vec3i(0)) || c.x >= i32(SH_RES) || c.y >= i32(SH_RES) || c.z >= i32(SH_SLICES)) { return; }
  let u = u32(w * SH_SCALE + 0.5);
  if (u == 0u) { return; }
  atomicAdd(&SG[G + u32(c.x) + u32(c.y) * SH_RES + u32(c.z) * SH_RES * SH_RES], u);
}
// opacity w at a world point into the eight cells around it (trilinear weights)
fn sh_splat(at: vec3f, w: f32) {
  let lo = SI.box[0].xyz; let ext = SI.box[1].xyz - lo;
  let g = (sh_coords(at) - lo) / ext * vec3f(f32(SH_RES), f32(SH_RES), f32(SH_SLICES)) - 0.5;
  if (!all(abs(g) < vec3f(1e7))) { return; }
  let g0 = floor(g); let f = g - g0; let c0 = vec3i(g0);
  sh_add(c0, w * (1.0 - f.x) * (1.0 - f.y) * (1.0 - f.z));
  sh_add(c0 + vec3i(1, 0, 0), w * f.x * (1.0 - f.y) * (1.0 - f.z));
  sh_add(c0 + vec3i(0, 1, 0), w * (1.0 - f.x) * f.y * (1.0 - f.z));
  sh_add(c0 + vec3i(1, 1, 0), w * f.x * f.y * (1.0 - f.z));
  sh_add(c0 + vec3i(0, 0, 1), w * (1.0 - f.x) * (1.0 - f.y) * f.z);
  sh_add(c0 + vec3i(1, 0, 1), w * f.x * (1.0 - f.y) * f.z);
  sh_add(c0 + vec3i(0, 1, 1), w * (1.0 - f.x) * f.y * f.z);
  sh_add(c0 + vec3i(1, 1, 1), w * f.x * f.y * f.z);
}
@compute @workgroup_size(${WG}) fn shadow_splat_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= draw_count()) { return; }
  let slot = draw_slot(id.x);
  let pos = vec_at(slot, 0u).xyz; let alpha = vec_at(slot, 2u).a; let k = vec_at(slot, 3u).y;
  if (!(alpha > 0.0)) { return; }
  let ext = SI.box[1].xyz - SI.box[0].xyz;
  let texel = (ext.x / f32(SH_RES)) * (ext.y / f32(SH_RES));
${splat}
}

// one invocation per column: sum the slabs front to back, store transmittance at every boundary
fn sh_cell(x: i32, y: i32, k: u32) -> f32 {
  let cx = u32(clamp(x, 0, i32(SH_RES) - 1)); let cy = u32(clamp(y, 0, i32(SH_RES) - 1));
  return f32(atomicLoad(&SG[G + cx + cy * SH_RES + k * SH_RES * SH_RES]));
}
@compute @workgroup_size(8, 8) fn shadow_integrate_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= SH_RES || id.y >= SH_RES) { return; }
  let kappa = max(${X('R.absorb')}, 0.0) / SH_SCALE;
  // soften: a tent [s, 1 − 2s, s] across the beam in both directions (s = 0.25 at soften 1)
  let s = clamp(${X('R.soften')}, 0.0, 1.0) * 0.25; let cw = 1.0 - 2.0 * s;
  let x = i32(id.x); let y = i32(id.y);
  textureStore(SHW, vec3u(id.x, id.y, 0u), vec4f(1.0, 0.0, 0.0, 1.0));
  var tau = 0.0; var sum = 0.0; var sum2 = 0.0;
  for (var k = 0u; k < SH_SLICES; k++) {
    let r0 = s * sh_cell(x - 1, y - 1, k) + cw * sh_cell(x, y - 1, k) + s * sh_cell(x + 1, y - 1, k);
    let r1 = s * sh_cell(x - 1, y, k) + cw * sh_cell(x, y, k) + s * sh_cell(x + 1, y, k);
    let r2 = s * sh_cell(x - 1, y + 1, k) + cw * sh_cell(x, y + 1, k) + s * sh_cell(x + 1, y + 1, k);
    // the slab's dust in texel coverages (alpha × area over a texel's area): tau's increment before absorb
    let rho = (s * r0 + cw * r1 + s * r2) / SH_SCALE;
    tau += rho * SH_SCALE * kappa;
    sum += rho; sum2 += rho * rho;
    // r: transmittance at the slab's far boundary, g: optical depth so far, b: this slab's density
    textureStore(SHW, vec3u(id.x, id.y, k + 1u), vec4f(exp(-tau), tau, rho, 1.0));
  }
  // the cloud's density sums for thin: Σρ and Σρ² over every cell (their ratio is the density the dust sits in); each
  // column's share is capped so that no total can wrap 32 bits, however dense the cloud
  let cap = ${Math.floor(4.0e9 / (sh.res * sh.res))}.0;
  if (sum > 0.0) { atomicAdd(&SI.v[3], u32(min(sum * ${SHADOW_STAT}.0, cap) + 0.5)); atomicAdd(&SI.v[7], u32(min(sum2, cap) + 0.5)); }
}
`;
  }

  // declare the shadow's passes for this frame (after the draw list is final)
  shadowPasses(graph, io) {
    const e = this.engine, sh = this.shadow;
    const src = (this._shadowSrc ??= this.shadowWGSL);
    const layouts = [e.frameLayout, this.shadowLayout];
    const pipe = (entry) => e.shaders.computePipeline({ label: `${this.label}/${entry}`, src, entry, layouts });
    const bind = (pass) => { pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]); pass.setBindGroup(1, this.shadowBindGroup('kernels'), [this.offsets.next, this.offsets.rules]); };
    const fit = sh.inst.values.fit > 0.5;
    graph.compute(`${this.label}: shadow fit`, io, (pass) => {
      bind(pass);
      pass.setPipeline(pipe('shadow_clear_main')); pass.dispatchWorkgroups(Math.ceil(sh.cells / WG));
      if (fit) { pass.setPipeline(pipe('shadow_fit_main')); pass.dispatchWorkgroupsIndirect(this.indirect.gpu, 256 + 32); }
      pass.setPipeline(pipe('shadow_box_main')); pass.dispatchWorkgroups(1);
    });
    graph.compute(`${this.label}: shadow splat`, io, (pass) => {
      bind(pass); pass.setPipeline(pipe('shadow_splat_main')); pass.dispatchWorkgroupsIndirect(this.indirect.gpu, 256 + 32);
    });
    graph.compute(`${this.label}: shadow integrate`, io, (pass) => {
      bind(pass); pass.setPipeline(pipe('shadow_integrate_main')); pass.dispatchWorkgroups(Math.ceil(sh.res / 8), Math.ceil(sh.res / 8));
    });
    // what the light sees, for the inspect tool: transmittance a quarter, half, three quarters and all the way through
    // (left to right). No side effects: the graph skips it unless something pins the texture.
    const view = graph.texture(`${this.label}: shadow map`, { width: sh.res * 4, height: sh.res });
    graph.pass(`${this.label}: shadow map`, { color: [{ handle: view, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => {
      pass.setPipeline(e.shaders.fullscreen({ label: `${this.label}/shadow view`, layouts: [this.shadowViewLayout], targets: ['rgba16float'], fs: /* wgsl */ `
@group(0) @binding(0) var SHT: texture_3d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let panel = min(floor(i.uv.x * 4.0), 3.0);
  let w = ((panel + 1.0) * 0.25 * ${sh.slices}.0 + 0.5) / ${sh.slices + 1}.0;
  let t = textureSampleLevel(SHT, smp, vec3f(fract(i.uv.x * 4.0), 1.0 - i.uv.y, w), 0.0).r;
  return vec4f(vec3f(t), 1.0);
}` }));
      pass.setBindGroup(0, this.shadowBindGroup('view')); pass.draw(3);
    });
  }

  // the transmittance map → CPU (tests and tools): { res, layers, T: Float32Array (x fastest, then y, then layer), box }
  async readShadow() {
    const sh = this.shadow; if (!sh) throw new Error(`${this.label}: no shadow (give the system a shadow option)`);
    const e = this.engine, dev = e.device, res = sh.res, layers = sh.slices + 1;
    const bpr = Math.ceil(res * 8 / 256) * 256;
    const buf = dev.createBuffer({ size: bpr * res * layers, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: sh.tex.gpu }, { buffer: buf, bytesPerRow: bpr, rowsPerImage: res }, [res, res, layers]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const u16 = new Uint16Array(buf.getMappedRange());
    const out = new Float32Array(res * res * layers);
    for (let z = 0; z < layers; z++) for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) out[x + y * res + z * res * res] = fromHalf(u16[(z * res * bpr + y * bpr) / 2 + x * 4]);
    buf.unmap(); buf.destroy();
    const box = new Float32Array(await sh.info.read(256 + 32, 32));
    return { res, layers, T: out, box: { lo: [box[0], box[1], box[2]], hi: [box[4], box[5], box[6]] } };
  }

  // ---- per-frame API ---------------------------------------------------------------------------------
  set(params) { Object.assign(this.params, params); }
  // change a rule's, an emitter's or the shadow's numbers by id: ps.rule('curl', { strength: 2 }), ps.rule('shadow',
  // { light: [1, 1, 0] }); values are shaped as at build time ('#hex', enum names, a palette, a morph's shapes)
  rule(id, values) {
    const inst = this.compiled.instances.find((i) => i.id === id);
    if (!inst) throw new Error(`${this.label}: no rule or emitter with id "${id}" (have ${this.compiled.instances.map((i) => i.id).join(', ')})`);
    if (values) {
      try { inst.set(values); } catch (err) { throw new Error(`${this.label}: ${err.message}`); }
    }
    return inst.values;
  }
  // the shadow's live numbers: light, absorb, ambient, intensity, color, forward, bias, soften, bounds, margin, grain, thin
  setShadow(values) { if (!this.shadow) throw new Error(`${this.label}: no shadow (give the system a shadow option)`); return this.rule('shadow', values); }
  // the streaks' live numbers: shutter, min, max, blur, soft
  setStreak(values) { if (!this.streakInst) throw new Error(`${this.label}: no streaks (draw with mode: 'streak')`); return this.rule('streak', values); }
  // ask for `count` new particles this frame from emitter `which` (index or id); raw emit() pieces use emit(count)
  emit(count, which = 0) {
    if (this.userEmit && !this.emitterSpecs.length) { this.rawEmitRequested += count | 0; return; }
    const i = typeof which === 'number' ? which : this.emitterSpecs.findIndex((e) => e.id === which);
    if (i < 0) throw new Error(`${this.label}: no emitter "${which}"`);
    this.emitRequested[i] += count | 0;
  }
  // the whole system as data (what a recipe stores)
  describe() {
    const all = this.compiled.describe();
    const shadow = this.shadow ? (({ id, rule, phase, ...v }) => ({ res: this.shadow.res, slices: this.shadow.slices, ...v }))(all.find((r) => r.phase === 'shadow')) : null;
    const streak = this.streakInst ? (({ id, rule, phase, enabled, ...v }) => v)(all.find((r) => r.phase === 'streak')) : null;
    return { ...this.spec, emitters: this.emitterSpecs, rules: all.filter((r) => r.phase !== 'emitter' && r.phase !== 'shadow' && r.phase !== 'streak'), shadow, streak, resources: this.resourceNames };
  }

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
    if (this.shadow) this.shadowPasses(graph, io);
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
      label: `${this.label}/draw`, layouts: [e.frameLayout, this.renderLayout, this.resLayout, ...(this.shadow ? [this.shadowDrawLayout] : [])],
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
    if (this.shadow) pass.setBindGroup(3, this.shadowBindGroup('draw'));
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
    if (this.shadow) { this.shadow.grid.destroy(); this.shadow.info.destroy(); this.shadow.tex.destroy(); }
  }
}

// an IEEE half (rgba16float texel) → number
function fromHalf(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + m / 1024);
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
