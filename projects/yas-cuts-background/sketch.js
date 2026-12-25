// Hero 2, the YASCuts background: one straight bar of the YAS Y in glossy black lacquer, lying across the screen at 20°.
// It pushes out of the right edge as one rigid piece, a one-pixel point thickening into the Y's own bar behind it,
// runs to the top-left corner and settles while the camera pushes in, then slides back: a 20-second loop. Hero 1's
// renderer, studio and lacquer (projects/yas-y-background) unchanged; the light is brown and gold (look.js) at Hero 1's
// brightness, so the shading and the shadows are Hero 1's and only the colour is YASCuts'.
//
//   the bar (bar.js)          → rebuilt on the CPU at each animation frame's tip (bar.js buildSpike: the same topology
//                               at every tip), written to the vertex buffer, the BVH refit on the GPU (sim.js createRefit)
//   the camera (camera.js)    → Hero 1's camera with a roll, so the bar keeps Hero 1's place among the lights
//   the path tracer           → Hero 1's tracer.js: R8 first bounce, NEE with MIS, `sub` engine frames of `spp` samples
//                               per animation frame, frames below `start` skipped (see Hero 1's sketch.js)

import { definePiece, runPiece } from '../../lib/engine/sketch.js';
import { post } from '../../lib/engine/index.js';
import { Buffer, BufferUsage as B, makeBindGroup } from '../../lib/engine/resources.js';
import { gridNormals } from '../yas-y-background/geometry.js';
import { buildBVH } from '../yas-y-background/bvh.js';
import { tracerWGSL, RESOLVE_WGSL, LIGHT_FLOATS } from '../yas-y-background/tracer.js';
import { lightsInObject, toObject } from '../yas-y-background/lights.js';
import { createRefit } from '../yas-y-background/sim.js';
import { poseMatrix } from '../yas-y-background/pose.js';
import { buildSpike } from './bar.js';
import { stateAt, LOOP, TIP } from './timeline.js';
import { cameraBasis } from './camera.js';
import { lightsFor, backdropFor, tintFor, LOOKS } from './look.js';

const GUARD = 256;   // bytes before every storage buffer's data (this machine: stray words at the start of fresh buffers)
// Hero 1's lacquer (its sketch.js LACQUER); the base tint comes from the look
const LACQUER = { coatRough: 0.035, baseRough: 0.22, baseF0: 0.012, albedo: 0.002 };
const LOOK_NAMES = Object.keys(LOOKS);
const LAYOUTS = ['C', 'B'];

const piece = definePiece({
  name: 'yas-cuts-background',
  width: 1920, height: 1080, fps: 30, loop: LOOP * 30, seed: 1,
  seekable: false,                 // a frame is `sub` engine frames of accumulated samples: frames replay in order
  quality: { scale: { master: 1, web: 1, mobile: 0.5 } },
  params: {
    exposure: { value: 1, min: 0.2, max: 4, step: 0.01 },
    spp: { value: 4, min: 1, max: 16, step: 1 },      // samples per pixel per engine frame (one dispatch each)
    sub: { value: 16, min: 1, max: 256, step: 1 },    // engine frames per animation frame: the samples add up over them
    depth: { value: 5, min: 1, max: 8, step: 1 },     // bounces per path
    start: { value: 0, min: 0, max: 600, step: 1 },   // animation frames below it are skipped (one engine frame each)
    look: { value: 0, min: 0, max: LOOK_NAMES.length - 1, step: 1 },   // look.js LOOKS, in order
    layout: { value: 0, min: 0, max: 1, step: 1 },    // 0: C, 1: B
    at: { value: -1, min: -1, max: 20, step: 0.01 },  // ≥ 0: every frame shows this time (stills)
    tip: { value: -99, min: -99, max: 10, step: 0.01 },   // > −99: the tip here instead of the timeline's (stills)
  },

  async setup(ctx) {
    const e = ctx.engine;
    const bar = buildSpike(TIP.rest);                  // the BVH's shape: the bar at rest (refit to every other place)
    const vertBytes = bar.count * 32;
    const verts = new Buffer(e, { label: 'bar/vertices', size: GUARD + vertBytes, usage: B.STORAGE | B.VERTEX | B.COPY_DST | B.COPY_SRC });
    const data = new Float32Array(bar.count * 8);
    const bvh = buildBVH(bar.positions, bar.indices);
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
    const ptPipe = e.shaders.computePipeline({ label: 'pt/trace', src: tracerWGSL({ lights: nLights }), entry: 'pt', layouts: [ptLayout] });
    const ptBG = makeBindGroup(e, ptLayout, [ptU, { buffer: verts, offset: GUARD, size: vertBytes }, { buffer: nodes, offset: GUARD, size: bvh.nodes.byteLength },
      { buffer: tris, offset: GUARD, size: bvh.tris.byteLength }, { buffer: lightBuf, offset: GUARD, size: lightBytes }, { buffer: acc, offset: GUARD, size: accBytes }], 'pt');
    const rsLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { storageTexture: 'rgba16float', visibility: 'compute' }], 'pt/resolve');
    const rsPipe = e.shaders.computePipeline({ label: 'pt/resolve', src: RESOLVE_WGSL, entry: 'resolve', layouts: [rsLayout] });
    const refit = createRefit(e, bvh, nodes, tris, verts, vertBytes);
    return { bar, verts, data, bvh, refit, pt: { lightBuf, acc, accBytes, ptU, rsU, ptPipe, ptBG, rsLayout, rsPipe, W, H }, shown: -1 };
  },

  reset(ctx, st) { st.shown = -1; },

  frame(graph, ctx, t, st) {
    const sub = Math.max(1, Math.round(+t.params.sub));
    const start = Math.max(0, Math.round(+t.params.start));
    if (t.frame < start) { graph.pass('skip', { color: [{ handle: graph.canvas }] }, () => {}); return; }
    const k = t.frame - start, animFrame = start + Math.floor(k / sub), batch = k % sub;
    const sec = +t.params.at >= 0 ? +t.params.at : animFrame / ctx.fps;
    const layout = LAYOUTS[Math.round(+t.params.layout)] ?? 'C';
    const look = LOOK_NAMES[Math.round(+t.params.look)] ?? LOOK_NAMES[0];
    const s = stateAt(sec, layout);
    const tip = +t.params.tip > -99 ? +t.params.tip : s.tip;
    const M = poseMatrix(s.turn, s.shift);
    const P = st.pt, e = ctx.engine;

    // the bar pushed out to this frame's tip, once per animation frame, and the BVH's boxes refit round it
    if (batch === 0 && st.shown !== animFrame) {
      const bar = buildSpike(tip), N = gridNormals(bar, bar.positions);
      for (let i = 0; i < bar.count; i++) {
        st.data.set(bar.positions.subarray(i * 3, i * 3 + 3), i * 8);
        st.data.set(N.subarray(i * 3, i * 3 + 3), i * 8 + 3);
      }
      st.verts.write(st.data, GUARD);
      st.refit.run(graph);
      st.shown = animFrame;
    }

    // the camera and the lights, brought into the object's frame (the BVH stays where it was built)
    const T = toObject(M);
    const cam = cameraBasis({ eye: s.eye, target: s.target, roll: s.roll });
    const ty = Math.tan(s.fov * Math.PI / 360), tx = ty * P.W / P.H;
    const bd = backdropFor(look), tint = tintFor(look);
    const u = new Float32Array(64), uu = new Uint32Array(u.buffer);
    u.set([...T.point(s.eye), 0], 0); u.set([...T.vec(cam.forward), 0], 4);
    u.set([...T.vec(cam.right).map((x) => x * tx), 0], 8); u.set([...T.vec(cam.up).map((x) => x * ty), 0], 12);
    uu.set([P.W, P.H, animFrame, Math.round(+t.params.depth)], 16);
    u.set([LACQUER.coatRough, 0.04, 0, 40], 20);
    u.set([LACQUER.baseRough, LACQUER.baseF0, LACQUER.albedo, 0], 24);
    const lights = lightsFor(look);
    u.set([...tint, lights.length], 28);
    u.set([...bd.left, 0], 32); u.set([...bd.right, bd.curve], 36);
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
    // Hero 1's finish: a lens with a touch of colour fringe and a vignette, ACES (no film grain)
    const cur = post.lens(graph, hdr, { chroma: 0.0003, vignette: 0.25 });
    post.display(graph, cur, { tonemap: 'aces', exposure: t.params.exposure * s.exposure });
  },
});

export default piece;
runPiece(piece);
