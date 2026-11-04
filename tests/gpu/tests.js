// In-browser GPU tests. Each test makes its own engine on its own canvas so failures don't leak.
import { createEngine, Buffer, BufferUsage, mat4, vec3, WGSL } from '../../lib/engine/index.js';

const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const near = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;

function canvas(w = 64, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; document.body.appendChild(c); return c;
}
async function engine(w, h, opts = {}) { return createEngine({ canvas: canvas(w, h), debug: true, ...opts }); }

function pixel(rb, x, y) { const i = (y * rb.width + x) * 4; return [rb.data[i], rb.data[i + 1], rb.data[i + 2], rb.data[i + 3]]; }

export const tests = {
  async 'device: adapter, features, limits'() {
    const e = await engine();
    assert(e.device, 'no device');
    assert(e.limits.maxBufferSize >= 256 << 20, 'maxBufferSize too small: ' + e.limits.maxBufferSize);
    console.log('adapter', JSON.stringify(e.info), 'features', [...e.features].join(','));
  },

  async 'shaders: every WGSL library compiles'() {
    const e = await engine();
    for (const name of Object.keys(WGSL)) {
      const src = `#include <${name}>\n@compute @workgroup_size(1) fn main() {}`;
      e.shaders.module(src, 'lib-' + name);
    }
    await e.shaders.check();
  },

  async 'shaders: a compile error is reported with its line'() {
    const e = await engine();
    e.shaders.module('#include <math>\nfn broken() -> f32 { return undefined_thing; }\n@compute @workgroup_size(1) fn main() { let x = broken(); }', 'broken');
    let threw = null;
    try { await e.shaders.check(); } catch (err) { threw = err; }
    assert(threw && /undefined_thing|unresolved|broken/.test(threw.message), 'expected a diagnostic naming the symbol, got: ' + threw?.message);
  },

  async 'graph: clear a transient, blit to canvas, readback matches'() {
    const e = await engine(32, 32);
    const g = e.beginFrame({ frame: 0, time: 0 });
    const a = g.texture('a', { format: 'rgba8unorm' });
    g.pass('clear', { color: [{ handle: a, clear: { r: 0.25, g: 0.5, b: 1, a: 1 } }] }, () => {});
    // copy a → canvas through a trivial fullscreen pass
    const layout = e.layouts.get([{ texture: 'float' }, { sampler: 'filtering' }]);
    g.pass('blit', { color: [{ handle: g.canvas }], reads: [a] }, (pass) => {
      const p = e.shaders.fullscreen({ label: 'blit', layouts: [layout], targets: [e.canvasFormat],
        fs: `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;\n@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(t, s, i.uv); }` });
      pass.setPipeline(p); pass.setBindGroup(0, g.bindGroup(layout, [a, e.samplers.linear])); pass.draw(3);
    });
    const rb = e.readback();
    e.endFrame(g);
    const px = pixel(await rb, 16, 16);
    assert(near(px[0], 64, 2) && near(px[1], 128, 2) && px[2] === 255, 'pixel ' + px);
    await e.shaders.check();
  },

  async 'graph: unused passes are culled, lifetimes release to the pool'() {
    const e = await engine(16, 16);
    const g = e.beginFrame({ frame: 0, time: 0 });
    const a = g.texture('a'), b = g.texture('b'), c = g.texture('c');
    let ranB = false;
    g.pass('a', { color: [{ handle: a }] }, () => {});
    g.pass('b-unused', { color: [{ handle: b }] }, () => { ranB = true; });
    g.pass('c', { color: [{ handle: c }], reads: [a] }, () => {});
    g.pass('out', { color: [{ handle: g.canvas }], reads: [c] }, () => {});
    e.endFrame(g);
    assert(!ranB, 'culled pass ran');
    assert(e.stats.culled === 1 && e.stats.passes === 3, `passes ${e.stats.passes} culled ${e.stats.culled}`);
    assert(e.pool.stats.live === 2, 'pool should hold 2 textures (a and c), has ' + e.pool.stats.live);
    // second frame reuses, no growth
    const g2 = e.beginFrame({ frame: 1, time: 0 });
    const a2 = g2.texture('a'), c2 = g2.texture('c');
    g2.pass('a', { color: [{ handle: a2 }] }, () => {});
    g2.pass('c', { color: [{ handle: c2 }], reads: [a2] }, () => {});
    g2.pass('out', { color: [{ handle: g2.canvas }], reads: [c2] }, () => {});
    e.endFrame(g2);
    assert(e.pool.stats.live === 2, 'pool grew to ' + e.pool.stats.live);
  },

  async 'uniform ring: 256-byte alignment, grows when a frame needs more'() {
    const e = await engine(8, 8);
    e.uniforms.reset();
    const a = e.uniforms.alloc(20), b = e.uniforms.alloc(300);
    assert(a.offset === 0 && a.size === 256 && b.offset === 256 && b.size === 512, `offsets ${a.offset} ${b.offset} sizes ${a.size} ${b.size}`);
    const gen = e.uniforms.generation;
    e.uniforms.alloc(8 << 20);
    assert(e.uniforms.generation === gen + 1 && e.uniforms.size >= 8 << 20, 'ring did not grow');
    const bg = e.frameBindGroup; assert(bg, 'frame bind group');
  },

  async 'compute: storage buffer written by a shader reads back'() {
    const e = await engine(8, 8);
    const N = 1024;
    const buf = new Buffer(e, { label: 'nums', size: N * 4, usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC });
    const layout = e.layouts.get([{ buffer: 'storage' }]);
    const g = e.beginFrame({ frame: 0, time: 0 });
    g.compute('fill', { sideEffects: true }, (pass) => {
      const p = e.shaders.computePipeline({ label: 'fill', layouts: [layout], src: `#include <hash>
@group(0) @binding(0) var<storage, read_write> out: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x < ${N}u) { out[id.x] = pcg(id.x) % 7u + id.x; } }` });
      pass.setPipeline(p); pass.setBindGroup(0, g.bindGroup(layout, [buf])); pass.dispatchWorkgroups(N / 64);
    });
    e.endFrame(g);
    const data = new Uint32Array(await buf.read());
    assert(data.length === N && data[100] >= 100 && data[100] < 107 && data[1023] >= 1023, 'bad values ' + data[100]);
  },

  async 'frame uniforms: camera matrices reach the shader'() {
    const e = await engine(32, 32);
    const { Camera } = await import('../../lib/engine/camera.js');
    const cam = new Camera({ fov: 60, near: 0.1 });
    cam.lookAt([0, 0, 5], [0, 0, 0]);
    const out = new Buffer(e, { label: 'probe', size: 64, usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC });
    const layout = e.layouts.get([{ buffer: 'storage' }]);
    const g = e.beginFrame({ frame: 3, time: 1.5, seed: 9 }, cam);
    g.compute('probe', { sideEffects: true }, (pass) => {
      const p = e.shaders.computePipeline({ label: 'probe', layouts: [e.frameLayout, layout], src: `#include <frame>
@group(0) @binding(0) var<uniform> F: Frame;
@group(1) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main() {
  let p = F.viewProj * vec4f(0.0, 0.0, 0.0, 1.0);   // the origin, 5 units in front of the camera
  out[0] = p.z / p.w; out[1] = F.time; out[2] = F.frame; out[3] = F.res.x; out[4] = F.camPos.z; out[5] = F.seed;
}` });
      pass.setPipeline(p); pass.setBindGroup(0, e.frameBindGroup, [e.frameOffset]); pass.setBindGroup(1, g.bindGroup(layout, [out])); pass.dispatchWorkgroups(1);
    });
    e.endFrame(g);
    const v = new Float32Array(await out.read());
    // reversed-Z infinite: depth = near / dist = 0.1 / 5
    assert(near(v[0], 0.02, 1e-3), 'reversed-Z depth of origin should be 0.02, got ' + v[0]);
    assert(v[1] === 1.5 && v[2] === 3 && v[3] === 32 && v[4] === 5 && v[5] === 9, 'frame block values ' + Array.from(v.slice(0, 6)));
  },

  async 'particles: dead/alive bookkeeping over frames'() {
    const e = await engine(64, 64);
    const { ParticleSystem } = await import('../../lib/engine/particles.js');
    const ps = new ParticleSystem(e, { label: 'p', capacity: 1 << 16, params: { speed: 1 },
      emit: `fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle { var p: Particle; p.pos = r * 2.0 - 1.0; p.vel = vec3f(0.0); p.life = 3.5; p.color = vec4f(1.0); p.misc = vec4f(1.0, 1.0, 0.0, r2.x); return p; }`,
      update: `fn update(p: ptr<function, Particle>, dt: f32) { (*p).pos += (*p).vel * dt * U.speed; }` });
    for (let f = 0; f < 6; f++) {
      const g = e.beginFrame({ frame: f, time: f, dt: 1 });
      ps.emit(1000);
      ps.step(g, { dt: 1, frame: f });
      const hdr = g.texture('hdr');
      g.pass('draw', { color: [{ handle: hdr }] }, (pass) => ps.draw(pass, { target: 'rgba16float' }));
      g.pass('out', { color: [{ handle: g.canvas }], reads: [hdr] }, () => {});
      e.endFrame(g);
    }
    await e.shaders.check();
    const c = await ps.counts();
    // life 3.5 with dt 1: particles from the last 3 frames survive → 3000 alive, the rest free
    assert(c.alive === 3000, `alive ${c.alive} (lists ${c.lists})`);
    assert(c.dead === (1 << 16) - 3000, `dead ${c.dead}`);
  },

  async 'particles: 1M particles emit + simulate + draw in one frame'() {
    const e = await engine(256, 256);
    const { ParticleSystem } = await import('../../lib/engine/particles.js');
    const N = 1 << 20;
    const ps = new ParticleSystem(e, { label: 'big', capacity: N, size: 0.01,
      emit: `fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle { var p: Particle; p.pos = vec3f(disc_pt(r.xy) * 0.9, 0.0); p.vel = vec3f(0.0); p.life = 100.0; p.color = vec4f(0.02, 0.02, 0.03, 1.0); p.misc = vec4f(1.0, 1.0, 0.0, r2.x); return p; }`,
      update: `fn update(p: ptr<function, Particle>, dt: f32) { (*p).vel += curl3((*p).pos * 3.0 + vec3f(0.0, 0.0, F.time), 0.01) * dt * 0.5; (*p).pos += (*p).vel * dt; }` });
    let rb;
    for (let f = 0; f < 3; f++) {
      const g = e.beginFrame({ frame: f, time: f / 30, dt: 1 / 30 });
      if (f === 0) ps.emit(N);
      ps.step(g, { dt: 1 / 30, frame: f });
      g.pass('draw', { color: [{ handle: g.canvas, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => ps.draw(pass, { target: e.canvasFormat }));
      if (f === 2) rb = e.readback();
      e.endFrame(g);
    }
    await e.shaders.check();
    const c = await ps.counts();
    assert(c.alive === N, `alive ${c.alive}`);
    const px = await rb;
    let lit = 0; for (let i = 0; i < px.data.length; i += 4) if (px.data[i] > 0) lit++;
    assert(lit > 256 * 256 * 0.3, 'expected the disc to be drawn, lit pixels: ' + lit);
    await new Promise((r) => setTimeout(r, 50));
    console.log('1M particles gpu ms per pass:', JSON.stringify(e.profiler.last));
  },

  async 'particles: master-scale run leaves no NaN in state (regression)'() {
    // 2M slots, 12k emits per frame, curl-noise update: a driver miscompile once put 0x7fffffff into one slot's pos/vel
    const e = await engine(64, 64);
    const { ParticleSystem } = await import('../../lib/engine/particles.js');
    const ps = new ParticleSystem(e, { label: 'big', capacity: 2_000_000, params: { swirl: 1.2, pull: 0.35, speed: 0.6 },
      emit: `fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle { var p: Particle; p.pos = sphere_dir(r.xy) * (0.4 + 0.6 * pow(r.z, 0.5)); p.vel = vec3f(0.0); p.life = 2.0 + 4.0 * r2.x; p.color = vec4f(1.0); p.misc = vec4f(1.0, 0.6 + 0.8 * r2.z, 0.0, r2.x); return p; }`,
      update: `fn update(p: ptr<function, Particle>, dt: f32) { let q = (*p).pos; let flow = curl3(q * 1.3 + vec3f(0.0, 0.0, F.time * 0.15), 0.02) * U.swirl; (*p).vel = mix((*p).vel, flow - q * U.pull, 0.08); (*p).pos += (*p).vel * dt * U.speed;
        let fade = smoothstep(0.0, 0.3, (*p).age) * smoothstep((*p).life, (*p).life - 1.0, (*p).age); (*p).misc.y = (0.6 + 0.8 * (*p).misc.w) * fade; }` });
    const trace = [];
    ps.debugCounters = new Buffer(e, { label: 'cnt-snap', size: 640, usage: BufferUsage.COPY_DST | BufferUsage.COPY_SRC });
    for (let f = 0; f < 12; f++) {
      const g = e.beginFrame({ frame: f, time: f / 30, dt: 1 / 30 }, null, { offscreen: true });
      ps.emit(12000); ps.step(g, { dt: 1 / 30, frame: f });
      g.pass('draw', { color: [{ handle: g.canvas }] }, (pass) => ps.draw(pass, { target: 'rgba8unorm' }));
      e.endFrame(g);
      const cf = await ps.counts();
      const snap = new Uint32Array(await ps.debugCounters.read());
      trace.push(`f${f}: after emit: dead ${snap[64]} alive (${snap[65]}, ${snap[66]}) dispatch ${snap[80 + 64]} | after sim: alive (${snap[1]}, ${snap[2]}) | end: alive ${cf.alive} (${cf.lists}) dead ${cf.dead}`);
      assert(cf.alive === 12000 * (f + 1) && cf.dead + cf.alive === 2_000_000, trace.join('\n'));
    }
    await e.shaders.check();
    const sf = new Float32Array(await ps.state[ps.drawList].read(256, 262144 * 96));
    // the last vec4 of a slot holds integers (kind, seed, flags, cell) whose bit patterns may read as NaN: skip it
    let nan = 0; for (let i = 0; i < sf.length; i++) if ((i % 24) < 20 && sf[i] !== sf[i]) nan++;
    const c = await ps.counts();
    assert(nan === 0, `${nan} NaN words in the first 262144 slots`);
    assert(c.alive === 144000 && c.dead + c.alive === 2_000_000, `counts ${JSON.stringify(c)}`);
  },

  async 'post: every effect compiles and runs'() {
    const e = await engine(64, 64);
    const post = await import('../../lib/engine/post.js');
    const g = e.beginFrame({ frame: 2, time: 0.1, seed: 3 });
    const hdr = g.texture('hdr');
    g.pass('scene', { color: [{ handle: hdr, clear: { r: 0.2, g: 0.3, b: 0.4, a: 1 } }] }, () => {});
    let cur = hdr;
    cur = post.tone(g, cur, { exposure: 1.2 });
    cur = post.silver(g, cur, { amount: 0.4 });
    cur = post.bloom(g, cur, { threshold: 0.1, strength: 0.5 });
    cur = post.blur(g, cur, { radius: 1.5 });
    cur = post.dither(g, cur, { levels: 4 });
    cur = post.halftone(g, cur, { cell: 4 });
    cur = post.xerox(g, cur);
    cur = post.crt(g, cur, { lines: 32 });
    cur = post.lens(g, cur);
    cur = post.onebit(g, cur);
    post.display(g, cur, { tonemap: 'agx' });
    const rb = e.readback();
    e.endFrame(g);
    await e.shaders.check();
    const px = await rb;
    assert(px.data.length === 64 * 64 * 4, 'readback size');
  },

  async 'post: silver grain is deterministic per frame and changes across frames'() {
    const e = await engine(64, 64);
    const post = await import('../../lib/engine/post.js');
    const render = async (frame) => {
      const g = e.beginFrame({ frame, time: frame / 30, seed: 5 });
      const hdr = g.texture('hdr');
      g.pass('scene', { color: [{ handle: hdr, clear: { r: 0.5, g: 0.5, b: 0.5, a: 1 } }] }, () => {});
      post.display(g, post.silver(g, hdr, { amount: 1, size: 1, crystals: 4 }), { tonemap: 'none', dither: 0 });
      const rb = e.readback(); e.endFrame(g); return (await rb).data;
    };
    const a = await render(7), b = await render(7), c = await render(8);
    let same = 0, diff = 0, varied = 0;
    for (let i = 0; i < a.length; i += 4) { if (a[i] === b[i]) same++; else diff++; if (a[i] !== c[i]) varied++; }
    assert(diff === 0, `frame 7 rendered twice differs in ${diff} pixels`);
    assert(varied > 500, `grain should differ between frames, only ${varied} pixels changed`);
    const vals = new Set(); for (let i = 0; i < a.length; i += 4) vals.add(a[i]);
    assert(vals.size >= 3, 'grain should quantise a 50% grey into several levels, got ' + [...vals]);
  },

  async 'post: bloom spreads light beyond a bright square'() {
    const e = await engine(128, 128);
    const post = await import('../../lib/engine/post.js');
    const g = e.beginFrame({ frame: 0, time: 0 });
    const hdr = g.texture('hdr');
    const sq = g.texture('sq', { format: 'rgba16float' });
    g.pass('scene', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => {
      pass.setViewport(56, 56, 16, 16, 0, 1); pass.setScissorRect(56, 56, 16, 16);
      const p = e.shaders.fullscreen({ label: 'white', targets: ['rgba16float'], layouts: [], fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(8.0, 8.0, 8.0, 1.0); }` });
      pass.setPipeline(p); pass.draw(3);
    });
    post.display(g, post.bloom(g, hdr, { threshold: 1, strength: 1 }), { tonemap: 'none', dither: 0 });
    const rb = e.readback(); e.endFrame(g);
    await e.shaders.check();
    const px = await rb;
    const far = pixel(px, 40, 64)[0], edge = pixel(px, 54, 64)[0], centre = pixel(px, 64, 64)[0];
    assert(centre === 255, 'centre ' + centre);
    assert(edge > 20 && far > 0 && edge > far, `bloom should fall off outward: edge ${edge}, far ${far}`);
  },

  async 'feedback: a trail decays by the expected factor'() {
    const e = await engine(32, 32);
    const { History } = await import('../../lib/engine/feedback.js');
    const post = await import('../../lib/engine/post.js');
    const hist = new History(e, { label: 'h', width: 32, height: 32 });
    let last;
    for (let f = 0; f < 11; f++) {
      const g = e.beginFrame({ frame: f, time: f });
      const src = g.texture('src');
      g.pass('src', { color: [{ handle: src, clear: f === 0 ? { r: 1, g: 1, b: 1, a: 1 } : { r: 0, g: 0, b: 0, a: 1 } }] }, () => {});
      const t = hist.trail(g, src, { decay: 0.9 });
      post.display(g, t, { tonemap: 'none', dither: 0 });
      if (f === 10) last = e.readback();
      e.endFrame(g); hist.swap();
    }
    await e.shaders.check();
    // display() applies the sRGB OETF, so decode before comparing in linear
    const s = pixel(await last, 16, 16)[0] / 255, v = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    assert(near(v, Math.pow(0.9, 10), 0.02), `expected ${Math.pow(0.9, 10).toFixed(3)}, got ${v.toFixed(3)}`);
  },

  async 'mesh: instanced tori with reversed-Z depth, nearer instance wins'() {
    const e = await engine(96, 96);
    const { Mesh, InstanceBuffer, primitives, MESH_VS, Camera, VertexLayouts, ReversedZ, mat4 } = await import('../../lib/engine/index.js');
    const mesh = new Mesh(e, { label: 'torus', ...primitives.torus(0.6, 0.25, 48, 16) });
    const inst = new InstanceBuffer(e, 2);
    const red = mat4.translation(mat4.create(), [0, 0, 0]), blue = mat4.translation(mat4.create(), [0, 0, 1.5]);   // blue is nearer the camera
    inst.set(0, red, [1, 0, 0, 1]); inst.set(1, blue, [0, 0, 1, 1]); inst.upload();
    const cam = new Camera({ fov: 45 }); cam.lookAt([0, 0, 5], [0, 0, 0]);
    const g = e.beginFrame({ frame: 0, time: 0 }, cam);
    const depth = g.depthTexture('depth');
    g.pass('scene', { color: [{ handle: g.canvas, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: depth } }, (pass, ctx) => {
      const p = e.shaders.renderPipeline({ label: 'flat', layouts: [e.frameLayout],
        vertex: { src: MESH_VS + '@vertex fn vs(v: VIn) -> VOut { return mesh_vertex(v); }\n@fragment fn fs(i: VOut) -> @location(0) vec4f { return i.color; }', entry: 'vs', buffers: [VertexLayouts.mesh, VertexLayouts.instance] },
        fragment: { entry: 'fs', targets: [{ format: e.canvasFormat }] }, depthStencil: ReversedZ, primitive: { cullMode: 'back' } });
      pass.setPipeline(p); pass.setBindGroup(0, ctx.frameBindGroup, [ctx.frameOffset]); mesh.draw(pass, inst);
    });
    const rb = e.readback(); e.endFrame(g);
    await e.shaders.check();
    const px = await rb;
    // on the ring (x offset ~0.6 world units) the nearer blue torus must cover the red one
    const ring = pixel(px, 48 + 15, 48);
    assert(ring[2] > 200 && ring[0] < 50, 'expected blue (nearer) on the ring, got ' + ring);
    assert(e.stats.draws === 1, 'one instanced draw, got ' + e.stats.draws);
  },

  async 'math: mat4 invert, lookAt, perspective agree'() {
    const m = mat4.create(); mat4.lookAt(m, [1, 2, 3], [0, 0, 0], [0, 1, 0]);
    const inv = mat4.invert(mat4.create(), m);
    const p = vec3.transformMat4(vec3.create(), [1, 2, 3], m);   // the eye maps to the origin
    assert(near(p[0], 0) && near(p[1], 0) && near(p[2], 0), 'eye → origin: ' + Array.from(p));
    const back = vec3.transformMat4(vec3.create(), p, inv);
    assert(near(back[0], 1) && near(back[1], 2) && near(back[2], 3), 'inverse: ' + Array.from(back));
    const pr = mat4.perspectiveReversedInfinite(mat4.create(), Math.PI / 2, 1, 0.5);
    const q = vec3.transformMat4(vec3.create(), [0, 0, -0.5], pr);
    assert(near(q[2], 1), 'near plane → depth 1, got ' + q[2]);
    const far = vec3.transformMat4(vec3.create(), [0, 0, -1e6], pr);
    assert(far[2] < 1e-5, 'far → ~0, got ' + far[2]);
  },
};
