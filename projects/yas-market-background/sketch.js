// Hero 3, the YAS Marketplace background: a phone (phone.js, an iPhone Pro-style phone, screen off) in black glass and
// dark titanium, floating big in the right half of the frame and swaying slowly on its long axis, so the studio's light
// glides across its back, its camera and its frame: a 20-second loop. Hero 1's renderer and studio
// (projects/yas-y-background) with its tracer's metal material switched on; the light is deep teal (look.js) at Hero 1's
// brightness, so the shading and the shadows are Hero 1's and only the colour is Marketplace's.
//
//   the phone             → built once on the CPU, one BVH, never refit: the phone is rigid, it only turns, and the
//                           camera and the lights are brought into its frame each frame (as Hero 1 does)
//   materials             → per triangle in the BVH's triangle list (0 the glass, 1 the metal: tracer.js metal: true)
//   the path tracer       → `sub` engine frames of `spp` samples per animation frame, frames below `start` skipped

import { definePiece, runPiece } from '../../lib/engine/sketch.js';
import { post } from '../../lib/engine/index.js';
import { Buffer, BufferUsage as B, makeBindGroup } from '../../lib/engine/resources.js';
import { buildBVH } from '../yas-y-background/bvh.js';
import { tracerWGSL, RESOLVE_WGSL, LIGHT_FLOATS } from '../yas-y-background/tracer.js';
import { lightsInObject, toObject } from '../yas-y-background/lights.js';
import { poseMatrix } from '../yas-y-background/pose.js';
import { cameraBasis } from '../yas-cuts-background/camera.js';
import { buildPhone } from './phone.js';
import { stateAt, LOOP } from './timeline.js';
import { lightsFor, backdropFor, tintFor, LOOKS, METAL } from './look.js';

const GUARD = 256;   // bytes before every storage buffer's data (this machine: stray words at the start of fresh buffers)
const LACQUER = { coatRough: 0.035, baseRough: 0.22, baseF0: 0.012, albedo: 0.002 };   // Hero 1's
const LOOK_NAMES = Object.keys(LOOKS);

const piece = definePiece({
  name: 'yas-market-background',
  width: 1920, height: 1080, fps: 30, loop: LOOP * 30, seed: 1,
  seekable: false,                 // a frame is `sub` engine frames of accumulated samples: frames replay in order
  quality: { scale: { master: 1, web: 1, mobile: 0.5 } },
  params: {
    exposure: { value: 1, min: 0.2, max: 4, step: 0.01 },
    spp: { value: 4, min: 1, max: 16, step: 1 },
    sub: { value: 16, min: 1, max: 256, step: 1 },
    depth: { value: 5, min: 1, max: 8, step: 1 },
    start: { value: 0, min: 0, max: 600, step: 1 },
    look: { value: 0, min: 0, max: LOOK_NAMES.length - 1, step: 1 },
    at: { value: -1, min: -1, max: 20, step: 0.01 },      // ≥ 0: every frame shows this time (stills)
    metalRough: { value: METAL.rough, min: 0.02, max: 0.6, step: 0.01 },
    // look development: the pose's pitch / yaw / roll instead of the timeline's (−99: the timeline's)
    pp: { value: -99, min: -99, max: 90, step: 0.5 },
    py: { value: -99, min: -99, max: 90, step: 0.5 },
    pr: { value: -99, min: -99, max: 90, step: 0.5 },
  },

  async setup(ctx) {
    const e = ctx.engine;
    const ph = buildPhone();
    const data = new Float32Array(ph.count * 8);
    for (let i = 0; i < ph.count; i++) { data.set(ph.positions.subarray(i * 3, i * 3 + 3), i * 8); data.set(ph.normals.subarray(i * 3, i * 3 + 3), i * 8 + 3); }
    const vertBytes = data.byteLength;
    const verts = new Buffer(e, { label: 'phone/vertices', size: GUARD + vertBytes, usage: B.STORAGE | B.COPY_DST });
    verts.write(data, GUARD);
    const bvh = buildBVH(ph.positions, ph.indices);
    // the material of each triangle in the slot bvh.js leaves for its original index
    for (let i = 0; i < bvh.tris.length / 4; i++) bvh.tris[i * 4 + 3] = ph.mats[bvh.tris[i * 4 + 3]];
    const nodes = new Buffer(e, { label: 'pt/nodes', size: GUARD + bvh.nodes.byteLength, usage: B.STORAGE | B.COPY_DST });
    nodes.write(bvh.nodes, GUARD);
    const tris = new Buffer(e, { label: 'pt/tris', size: GUARD + bvh.tris.byteLength, usage: B.STORAGE | B.COPY_DST });
    tris.write(bvh.tris, GUARD);
    const nLights = lightsFor(LOOK_NAMES[0]).length;
    const lightBytes = nLights * LIGHT_FLOATS * 4;
    const lightBuf = new Buffer(e, { label: 'pt/lights', size: GUARD + lightBytes, usage: B.STORAGE | B.COPY_DST });
    const W = ctx.width, H = ctx.height, accBytes = W * H * 16;
    const acc = new Buffer(e, { label: 'pt/accum', size: GUARD + accBytes, usage: B.STORAGE | B.COPY_DST });
    const ptU = new Buffer(e, { label: 'pt/params', size: 256, usage: B.UNIFORM | B.COPY_DST });
    const rsU = new Buffer(e, { label: 'pt/resolve', size: 16, usage: B.UNIFORM | B.COPY_DST });
    rsU.write(new Uint32Array([W, H, 0, 0]));
    const ptLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'storage', visibility: 'compute' }], 'pt');
    const ptPipe = e.shaders.computePipeline({ label: 'pt/trace', src: tracerWGSL({ lights: nLights, metal: true }), entry: 'pt', layouts: [ptLayout] });
    const ptBG = makeBindGroup(e, ptLayout, [ptU, { buffer: verts, offset: GUARD, size: vertBytes }, { buffer: nodes, offset: GUARD, size: bvh.nodes.byteLength },
      { buffer: tris, offset: GUARD, size: bvh.tris.byteLength }, { buffer: lightBuf, offset: GUARD, size: lightBytes }, { buffer: acc, offset: GUARD, size: accBytes }], 'pt');
    const rsLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { storageTexture: 'rgba16float', visibility: 'compute' }], 'pt/resolve');
    const rsPipe = e.shaders.computePipeline({ label: 'pt/resolve', src: RESOLVE_WGSL, entry: 'resolve', layouts: [rsLayout] });
    return { pt: { lightBuf, acc, accBytes, ptU, rsU, ptPipe, ptBG, rsLayout, rsPipe, W, H } };
  },

  frame(graph, ctx, t, st) {
    const sub = Math.max(1, Math.round(+t.params.sub));
    const start = Math.max(0, Math.round(+t.params.start));
    if (t.frame < start) { graph.pass('skip', { color: [{ handle: graph.canvas }] }, () => {}); return; }
    const k = t.frame - start, animFrame = start + Math.floor(k / sub), batch = k % sub;
    const sec = +t.params.at >= 0 ? +t.params.at : animFrame / ctx.fps;
    const look = LOOK_NAMES[Math.round(+t.params.look)] ?? LOOK_NAMES[0];
    const s = stateAt(sec);
    ['py', 'pp', 'pr'].forEach((k, i) => { if (+t.params[k] > -99) s.turn[i] = +t.params[k]; });
    const M = poseMatrix(s.turn, s.shift);
    const P = st.pt, e = ctx.engine;

    // the camera and the lights, brought into the phone's frame (the BVH stays where it was built)
    const T = toObject(M);
    const cam = cameraBasis({ eye: s.eye, target: s.target, roll: s.roll });
    const ty = Math.tan(s.fov * Math.PI / 360), tx = ty * P.W / P.H;
    const bd = backdropFor(look), tint = tintFor(look), lights = lightsFor(look);
    const u = new Float32Array(64), uu = new Uint32Array(u.buffer);
    u.set([...T.point(s.eye), 0], 0); u.set([...T.vec(cam.forward), 0], 4);
    u.set([...T.vec(cam.right).map((x) => x * tx), 0], 8); u.set([...T.vec(cam.up).map((x) => x * ty), 0], 12);
    uu.set([P.W, P.H, animFrame, Math.round(+t.params.depth)], 16);
    u.set([LACQUER.coatRough, 0.04, 0, 40], 20);
    u.set([LACQUER.baseRough, LACQUER.baseF0, LACQUER.albedo, 0], 24);
    u.set([...tint, lights.length], 28);
    u.set([...bd.left, 0], 32); u.set([...bd.right, bd.curve], 36);
    u.set([...METAL.f0, +t.params.metalRough], 40);
    P.ptU.write(u);
    P.lightBuf.write(lightsInObject(lights, M), GUARD);
    if (batch === 0) graph.transfer('pt: clear', { sideEffects: true }, (enc) => enc.clearBuffer(P.acc.gpu, GUARD, P.accBytes));
    const spp = Math.max(1, Math.round(+t.params.spp));
    graph.compute('pt: trace', { sideEffects: true }, (pass) => {
      pass.setPipeline(P.ptPipe); pass.setBindGroup(0, P.ptBG);
      for (let i = 0; i < spp; i++) pass.dispatchWorkgroups(Math.ceil(P.W / 8), Math.ceil(P.H / 8));
    });
    const hdr = graph.texture('hdr', { storage: true });
    graph.compute('pt: resolve', { writes: [hdr] }, (pass) => {
      const bg = makeBindGroup(e, P.rsLayout, [P.rsU, { buffer: P.acc, offset: GUARD, size: P.accBytes }, hdr], 'pt/resolve');
      pass.setPipeline(P.rsPipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(Math.ceil(P.W / 8), Math.ceil(P.H / 8));
    });
    const cur = post.lens(graph, hdr, { chroma: 0.0003, vignette: 0.25 });
    post.display(graph, cur, { tonemap: 'aces', exposure: t.params.exposure * s.exposure });
  },
});

export default piece;
runPiece(piece);
