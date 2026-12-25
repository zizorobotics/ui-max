// The YAS Y background: a glossy black lacquer Y built the way the reference star is built (a hollow frame of one
// square bar, cut into two layers), lit only by the reflections of a violet studio, rendered per frame.
//
// One model for every frame:
//   the skin (geometry.js)      → a vertex buffer the GPU owns: positions, normals, uvs (the layout lit pipelines draw)
//   the normal pass (here)      → normals recomputed from the positions every frame (central differences on the grid),
//                                 so a skin the simulation moves is shaded right without any CPU work
//   the studio (studio.js)      → an HDR light map baked at setup, read by the lacquer through the foundation's env
//   the lacquer (here)          → a black base under a clear coat: Fresnel (n = 1.5) mirror reflection of the studio
//   the timeline (timeline.js)  → per-frame numbers (turn, camera; later the simulation's core, pressure, slack)
// Frame 0 is the hard Y; the simulation (sim.js, next) moves the same buffer.

import { definePiece, runPiece } from '../../lib/engine/sketch.js';
import { post } from '../../lib/engine/index.js';
import { Buffer, BufferUsage as B, makeBindGroup } from '../../lib/engine/resources.js';
import { SHAPE, STAR, buildSkin, gridNormals } from './geometry.js';
import { STUDIO, bakeStudio, bakeGlossy } from './studio.js';
import { stateAt, skinAt, SKIN } from './timeline.js';
import { buildBVH } from './bvh.js';
import { tracerWGSL, RESOLVE_WGSL, LIGHT_FLOATS } from './tracer.js';
import { LIGHTS, lightsInObject, toObject } from './lights.js';
import { createSim, createRefit } from './sim.js';
import { poseMatrix } from './pose.js';

const GUARD = 256;   // bytes before every storage buffer's data: on this machine stray words land at the start of fresh buffers

// normals from the grid: around × along at every ring point, the cut faces' poles from their first ring
const NORMALS_WGSL = /* wgsl */ `
struct SkinU { M: u32, nLayers: u32, total: u32, pad: u32, l0: vec4u, l1: vec4u };   // per layer: offset, rings, poleA, poleB
@group(0) @binding(0) var<uniform> S: SkinU;
@group(0) @binding(1) var<storage, read_write> V: array<f32>;
fn pos(i: u32) -> vec3f { let b = i * 8u; return vec3f(V[b], V[b + 1u], V[b + 2u]); }
fn at(L: vec4u, r: u32, j: i32) -> u32 { let m = i32(S.M); return L.x + r * S.M + u32(((j % m) + m) % m); }
@compute @workgroup_size(64) fn normals(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= S.total) { return; }
  var L = S.l0;
  if (S.nLayers > 1u && i >= S.l1.x) { L = S.l1; }
  var n = vec3f(0.0, 0.0, 1.0);
  if (i == L.z || i == L.w) {
    let r = select(L.y - 1u, 0u, i == L.z);
    let c = pos(i);
    var acc = vec3f(0.0);
    for (var j = 0; j < i32(S.M); j++) { acc += cross(pos(at(L, r, j)) - c, pos(at(L, r, j + 1)) - c); }
    n = select(-acc, acc, i == L.z);
  } else {
    let k = i - L.x; let r = k / S.M; let j = i32(k % S.M);
    let prev = select(at(L, r - 1u, j), L.z, r == 0u);
    let next = select(at(L, r + 1u, j), L.w, r == L.y - 1u);
    n = cross(pos(at(L, r, j + 1)) - pos(at(L, r, j - 1)), pos(next) - pos(prev));
  }
  let l = length(n);
  n = select(vec3f(0.0, 0.0, 1.0), n / l, l > 1e-20);
  let b = i * 8u;
  V[b + 3u] = n.x; V[b + 4u] = n.y; V[b + 5u] = n.z;
}`;

// The lacquer, as two layers (the way car paint and piano lacquer are built, and rendered: a clear coat over a base):
//   the coat  a clear film (n = 1.5): a near-mirror GGX reflection of the room, weighted by the split-sum Fresnel
//             (env_brdf_approx, Karis): the crisp lines and the sharp edges of the softboxes
//   the base  a glossy black plastic under it: the same room through a much wider GGX lobe, so every light also
//             leaves a broad, soft glow that glides across the faces; it receives only what the coat lets through
//   a whisper of diffuse black-violet, for the faces that see no light at all
// Reflections are read from the GGX-prefiltered room (studio.js bakeGlossy): level = roughness × (levels − 1).
const LACQUER = { coatRough: 0.035, baseRough: 0.22, baseF0: 0.012, albedo: 0.002, baseTint: [0.85, 0.85, 1.0] };
const LACQUER_FS = /* wgsl */ `
fn lq_uv(d: vec3f) -> vec2f { return vec2f(atan2(d.x, -d.z) / TAU + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI); }
fn lq_env(d: vec3f, rough: f32) -> vec3f { return textureSampleLevel(env_img, linear, lq_uv(normalize(d)), clamp(rough, 0.0, 1.0) * ENV.imageMips).rgb * ENV.intensity; }
@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let n = safe_nrm(i.nrm) * select(-1.0, 1.0, front);
  // calibration view (metallic set to 1 by ?p.debug=1): the faces coloured by the world direction they point
  // (x red, y green, z blue), flat and bright, to lay over the reference and fit the pose
  if (M.metallic > 0.5) { return vec4f(abs(n) * 2.0 + vec3f(0.05), 1.0); }
  let v = safe_nrm(F.camPos - i.world);
  let ndv = clamp(dot(n, v), 1e-4, 1.0);
  let r = reflect(-v, n);
  // specular anti-aliasing (Kaplanyan et al. 2016): where the normal turns faster than a pixel can hold (a rounded
  // edge seen edge-on, a far bevel), widen the coat's lobe by that turn, so a highlight thinner than a pixel becomes
  // a soft line instead of a dotted one
  let dndx = dpdx(n); let dndy = dpdy(n);
  let kernel = min(0.5 * (dot(dndx, dndx) + dot(dndy, dndy)), 0.18);
  let a0 = clamp(M.roughness, 0.0, 1.0); let a0sq = a0 * a0;
  let coatR = sqrt(sqrt(clamp(a0sq * a0sq + kernel, 0.0, 1.0)));
  let coat = lq_env(r, coatR) * env_brdf_approx(vec3f(0.04), coatR, ndv);
  let fc = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);                      // what the coat reflects is not transmitted
  let base = lq_env(r, ${LACQUER.baseRough}) * env_brdf_approx(vec3f(${LACQUER.baseF0}), ${LACQUER.baseRough}, ndv) * vec3f(${LACQUER.baseTint.join(', ')});
  let diff = lq_env(n, 1.0) * M.albedo;
  let c = coat + (1.0 - fc) * (base + diff);
  let bad = c != c; if (bad.x || bad.y || bad.z) { discard; }
  return vec4f(c, 1.0);
}`;

// the backdrop: the dark room behind the Y, violet-black at the left fading to black at the right (measured)
const BACKDROP_FS = /* wgsl */ `
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let x = i.uv.x; let y = i.uv.y;
  let warm = U.left * pow(1.0 - x, U.curve) * (0.85 + 0.15 * y);
  return vec4f(U.right + warm, 1.0);
}`;

// the box downsample: ss × ss texels per output pixel (ss up to 4), averaged after a soft compression (x / (1 + x)) and
// expanded back, so the edge of a white highlight blends like film rather than like a clipped sensor
const DOWNSAMPLE_FS = /* wgsl */ `
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let k = i32(ceil(U.ss - 1e-3));                       // a fractional ss (1.5) reads the ceil × ceil texels it overlaps
  let base = vec2i(floor(floor(i.pos.xy) * U.ss));
  let lim = vec2i(textureDimensions(src)) - 1;
  var acc = vec3f(0.0);
  for (var n = 0; n < k * k; n++) {
    let q = min(base + vec2i(n % k, n / k), lim);
    let c = max(textureLoad(src, q, 0).rgb, vec3f(0.0));
    acc += c / (1.0 + c);
  }
  let m = min(acc / f32(k * k), vec3f(0.999));
  return vec4f(m / (1.0 - m), 1.0);
}`;


const piece = definePiece({
  name: 'yas-y-background',
  width: 1920, height: 1080, fps: 30, loop: 600, seed: 1,
  seekable: false,                 // the skin simulation (next) carries state from frame to frame: frames replay from 0
  quality: { scale: { master: 1, web: 1, mobile: 0.5 }, ss: { master: 3, web: 1.5, mobile: 1 } },
  params: {
    exposure: { value: 1, min: 0.2, max: 4, step: 0.01 },
    shape: { value: 0, min: 0, max: 1, step: 1 },     // 0 the Y, 1 the reference star rebuilt (calibration)
    debug: { value: 0, min: 0, max: 1, step: 1 },     // 1: faces coloured by direction, to lay over the reference
    pt: { value: 1, min: 0, max: 1, step: 1 },        // 1: the path tracer (the picture); 0: the raster preview
    spp: { value: 4, min: 1, max: 16, step: 1 },      // path-traced samples per pixel per engine frame (one dispatch each)
    sub: { value: 16, min: 1, max: 256, step: 1 },    // engine frames per animation frame: the samples add up over them
    depth: { value: 5, min: 1, max: 8, step: 1 },     // bounces per path
    sim: { value: 1, min: 0, max: 1, step: 1 },       // 1: the skin simulation moves the Y; 0: the hard Y throughout
    // path tracing: engine frames below `start` are animation frames simulated without tracing (one each), so a still
    // or a clip deep in the loop does not trace every frame before it. Engine frame of animation frame A ≥ start, last
    // batch: start + (A − start + 1) · sub − 1
    start: { value: 0, min: 0, max: 600, step: 1 },
  },

  async setup(ctx) {
    const e = ctx.engine;
    const skin = buildSkin(+ctx.params.shape === 1 ? STAR : SHAPE);
    // the vertex buffer: interleaved position, normal, uv (32 bytes), behind the guard; storage for the passes, vertex for drawing
    const data = new Float32Array(skin.count * 8);
    const N = gridNormals(skin);
    for (let i = 0; i < skin.count; i++) {
      data.set(skin.positions.subarray(i * 3, i * 3 + 3), i * 8);
      data.set(N.subarray(i * 3, i * 3 + 3), i * 8 + 3);
    }
    const bytes = GUARD + data.byteLength;
    const verts = new Buffer(e, { label: 'skin/vertices', size: bytes, usage: B.STORAGE | B.VERTEX | B.COPY_DST | B.COPY_SRC });
    verts.write(data, GUARD);
    const index = new Buffer(e, { label: 'skin/indices', data: skin.indices, usage: B.INDEX | B.COPY_DST });
    // the grid description for the normal pass
    const su = new Uint32Array(16);
    su.set([skin.M, skin.layers.length, skin.count, 0]);
    skin.layers.forEach((l, k) => su.set([l.offset, l.rings, l.poleA, l.poleB], 4 + k * 4));
    const skinU = new Buffer(e, { label: 'skin/grid', data: su, usage: B.UNIFORM | B.COPY_DST });
    const normLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'storage', visibility: 'compute' }], 'skin/normals');
    const normPipe = e.shaders.computePipeline({ label: 'skin/normals', src: NORMALS_WGSL, entry: 'normals', layouts: [normLayout] });
    const normBG = makeBindGroup(e, normLayout, [{ buffer: skinU, offset: 0, size: su.byteLength }, { buffer: verts, offset: GUARD, size: data.byteLength }], 'skin/normals');

    const room = bakeStudio(e, STUDIO, { width: 2048 });
    const studio = bakeGlossy(e, room, { samples: 384 });
    const lit = ctx.lit({ label: 'lacquer', env: { image: studio, intensity: 1 }, fs: LACQUER_FS, cull: 'back', targets: ['rgba16float'],
      material: { albedo: [0.0002, 0.00015, 0.0005], roughness: 0.04, metallic: +ctx.params.debug ? 1 : 0 } });
    const inst = ctx.instances(1, 'skin/pose');
    const mesh = { topology: 'triangle-list', draw: (pass, instances) => {
      pass.setVertexBuffer(0, verts.gpu, GUARD); pass.setVertexBuffer(1, instances.gpu ?? instances.buf.gpu);
      pass.setIndexBuffer(index.gpu, 'uint32'); pass.drawIndexed(skin.indices.length, 1);
      e.stats.draws++;
    } };
    // the path tracer: the BVH over the skin, the lights, the running sums, the pipelines
    const bvh = buildBVH(skin.positions, skin.indices);
    const nodes = new Buffer(e, { label: 'pt/nodes', size: GUARD + bvh.nodes.byteLength, usage: B.STORAGE | B.COPY_DST });
    nodes.write(bvh.nodes, GUARD);
    const tris = new Buffer(e, { label: 'pt/tris', size: GUARD + bvh.tris.byteLength, usage: B.STORAGE | B.COPY_DST });
    tris.write(bvh.tris, GUARD);
    const lightBytes = LIGHTS.length * LIGHT_FLOATS * 4;
    const lightBuf = new Buffer(e, { label: 'pt/lights', size: GUARD + lightBytes, usage: B.STORAGE | B.COPY_DST });
    const W = ctx.width, H = ctx.height, accBytes = W * H * 16;
    const acc = new Buffer(e, { label: 'pt/accum', size: GUARD + accBytes, usage: B.STORAGE | B.COPY_DST });
    const ptU = new Buffer(e, { label: 'pt/params', size: 256, usage: B.UNIFORM | B.COPY_DST });
    const rsU = new Buffer(e, { label: 'pt/resolve', size: 16, usage: B.UNIFORM | B.COPY_DST });
    rsU.write(new Uint32Array([W, H, 0, 0]));
    const ptLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'storage', visibility: 'compute' }], 'pt');
    const ptPipe = e.shaders.computePipeline({ label: 'pt/trace', src: tracerWGSL({ lights: LIGHTS.length }), entry: 'pt', layouts: [ptLayout] });
    const ptBG = makeBindGroup(e, ptLayout, [ptU, { buffer: verts, offset: GUARD, size: data.byteLength }, { buffer: nodes, offset: GUARD, size: bvh.nodes.byteLength },
      { buffer: tris, offset: GUARD, size: bvh.tris.byteLength }, { buffer: lightBuf, offset: GUARD, size: lightBytes }, { buffer: acc, offset: GUARD, size: accBytes }], 'pt');
    const rsLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { storageTexture: 'rgba16float', visibility: 'compute' }], 'pt/resolve');
    const rsPipe = e.shaders.computePipeline({ label: 'pt/resolve', src: RESOLVE_WGSL, entry: 'resolve', layouts: [rsLayout] });
    const pt = { bvh, nodes, tris, lightBuf, acc, accBytes, ptU, rsU, ptLayout, ptPipe, ptBG, rsLayout, rsPipe, W, H };
    // the skin simulation on the same vertex buffer, and the BVH refit that follows it
    const sim = createSim(e, skin, N, verts, SKIN.release, { substeps: SKIN.substeps, fps: ctx.fps });
    const refit = createRefit(e, bvh, nodes, tris, verts, data.byteLength);
    return { skin, verts, normPipe, normBG, lit, inst, mesh, studio, pt, sim, refit };
  },

  // the runner restarts a replay from frame 0: the skin goes back to rest on the next frame
  reset(ctx, st) { st.sim.frame = -1; },

  frame(graph, ctx, t, st) {
    const usePT = +t.params.pt === 1 && !+t.params.debug;
    const sub = usePT ? Math.max(1, Math.round(+t.params.sub)) : 1;
    const start = usePT ? Math.max(0, Math.round(+t.params.start)) : 0;
    let animFrame = t.frame, batch = 0, trace = true;
    if (t.frame < start) trace = false;
    else { const k = t.frame - start; animFrame = start + Math.floor(k / sub); batch = k % sub; }
    // the skin to this frame (once per animation frame; frames come in order, so this is one step, or a reset at 0)
    if (+t.params.sim && batch === 0) {
      const S = st.sim;
      if (S.frame < 0 || animFrame < S.frame) S.reset(graph);
      for (let k = 0; S.frame < animFrame && k < 8; k++) S.step(graph, skinAt);
      if (trace && usePT) st.refit.run(graph);
    }
    if (!trace) { graph.pass('skip', { color: [{ handle: graph.canvas }] }, () => {}); return; }
    const s = stateAt(animFrame / ctx.fps);
    ctx.camera.fov = s.fov;
    ctx.camera.lookAt(s.eye, s.target);
    const M = poseMatrix(s.turn, s.shift);
    st.inst.set(0, M, [1, 1, 1, 1]); st.inst.upload();

    // the skin's normals from its current positions
    graph.compute('skin: normals', { sideEffects: true }, (pass) => {
      pass.setPipeline(st.normPipe); pass.setBindGroup(0, st.normBG); pass.dispatchWorkgroups(Math.ceil(st.skin.count / 64));
    });

    if (usePT) {
      const P = st.pt, e = ctx.engine;
      // the camera and the lights, brought into the object's frame (the BVH stays where it was built)
      const T = toObject(M);
      const f = [s.target[0] - s.eye[0], s.target[1] - s.eye[1], s.target[2] - s.eye[2]], fl = Math.hypot(...f);
      const fw = f.map((x) => x / fl);
      const rt0 = [fw[1] * 0 - fw[2] * 1, fw[2] * 0 - fw[0] * 0, fw[0] * 1 - fw[1] * 0];   // forward × up
      const rl = Math.hypot(...rt0), rt = rt0.map((x) => x / rl);
      const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
      const ty = Math.tan(s.fov * Math.PI / 360), tx = ty * P.W / P.H;
      const u = new Float32Array(64), uu = new Uint32Array(u.buffer);
      u.set([...T.point(s.eye), 0], 0); u.set([...T.vec(fw), 0], 4); u.set([...T.vec(rt).map((x) => x * tx), 0], 8); u.set([...T.vec(up).map((x) => x * ty), 0], 12);
      uu.set([P.W, P.H, animFrame, Math.round(+t.params.depth)], 16);
      u.set([LACQUER.coatRough, 0.04, 0, 40], 20);
      u.set([LACQUER.baseRough, LACQUER.baseF0, LACQUER.albedo, 0], 24);
      u.set([...LACQUER.baseTint, LIGHTS.length], 28);
      u.set([...s.backdrop.left, 0], 32); u.set([...s.backdrop.right, s.backdrop.curve], 36);
      P.ptU.write(u);
      P.lightBuf.write(lightsInObject(LIGHTS, M), GUARD);
      if (batch === 0) graph.transfer('pt: clear', { sideEffects: true }, (enc) => enc.clearBuffer(P.acc.gpu, GUARD, P.accBytes));
      const spp = Math.max(1, Math.round(+t.params.spp));
      graph.compute('pt: trace', { sideEffects: true }, (pass) => {
        pass.setPipeline(P.ptPipe); pass.setBindGroup(0, P.ptBG);
        for (let k = 0; k < spp; k++) pass.dispatchWorkgroups(Math.ceil(P.W / 8), Math.ceil(P.H / 8));
      });
      const hdrPT = graph.texture('hdr', { storage: true });
      graph.compute('pt: resolve', { writes: [hdrPT] }, (pass) => {
        const bg = makeBindGroup(e, P.rsLayout, [P.rsU, { buffer: P.acc, offset: GUARD, size: P.accBytes }, hdrPT], 'pt/resolve');
        pass.setPipeline(P.rsPipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(Math.ceil(P.W / 8), Math.ceil(P.H / 8));
      });
      // no film grain (the user, 2026-12-13: "remove the little noisy specs"), and half the colour fringe: at 0.0006 the
      // thin rim lines carried a red pixel edge
      const cur = post.lens(graph, hdrPT, { chroma: 0.0003, vignette: 0.25 });
      post.display(graph, cur, { tonemap: 'aces', exposure: t.params.exposure * s.exposure });
      return;
    }

    const ss = ctx.q.ss ?? 1;
    const hdr = graph.texture('hdr', { scale: ss });
    const depth = graph.depthTexture('z', { scale: ss });
    post.screenPass(graph, { name: 'backdrop', out: hdr, params: { left: s.backdrop.left, right: s.backdrop.right, curve: s.backdrop.curve }, fs: BACKDROP_FS });
    graph.pass('lacquer Y', { color: [{ handle: hdr, load: 'load' }], depth: { handle: depth, load: 'clear', clear: 0 } }, (pass) => {
      st.lit.draw(pass, st.mesh, st.inst);
    });
    // down to the frame: every frame pixel is the mean of the ss × ss render pixels it covers (a true box filter: a
    // bilinear blit reads only 2 × 2 and lets sub-pixel highlights through as dots), with the bright ones compressed
    // first so one hot texel cannot become a hard dot (the average of tone-compressed values, then expanded back)
    const frame = graph.texture('frame');
    post.screenPass(graph, { name: 'downsample', out: frame, inputs: { src: hdr }, params: { ss }, fs: DOWNSAMPLE_FS });
    let cur = post.lens(graph, frame, { chroma: 0.0006, vignette: 0.25 });
    cur = post.silver(graph, cur, { amount: 0.035, size: 1.2, crystals: 6, mono: 1 });
    post.display(graph, cur, { tonemap: 'aces', exposure: t.params.exposure * s.exposure });
  },
});

export default piece;
runPiece(piece);
