// The YASCuts pole, path traced: the barber pole as a modelled thing (model.js: an enamel drum carrying the helix,
// between two turned metal caps) in a studio of softboxes in front of a wall (stage.js), rendered by the heroes' path
// tracer (projects/yas-y-background/tracer.js) with the gloss layer switched on (gloss.wgsl.js: a clear coat over a
// coloured body). Nothing is painted: the highlights are the lamps' pictures in the coat, the caps mirror the drum,
// the collars and the pole throw real shadows, and the colour in the shadows is the varnish's own physics.
//
// The picture is of the pole alone, in a tall frame (stage.js FILM); a page lays it where it wants it (site/). What
// the page is given is not frames but the LIGHT (bake.mjs): the pole is round and its lamps do not move, so the light
// on it never changes as it turns, only the enamel under it. This piece renders that light (flat, tone 4, matte, at
// one pose) and the page puts the helix under it live. It also still renders the pole WHOLE, frame by frame along
// the intro's timeline: those are the reference frames the live page is checked against (measure/pagecheck.mjs).
//
//   the pole        → built once on the CPU, one BVH, never refit: it is rigid, so the camera, the lamps and the wall
//                     are brought into its frame each frame (as the heroes do). It really turns: a rigid rotation.
//   materials       → per triangle (model.js MAT): 1 the caps' metal, 2 + k the gloss layer's body k
//   the wall        → a plane in the tracer (tracer.js wall: true), wearing the last body
//   motion blur     → an animation frame is `sub` engine frames, each with the pole's turn at its own moment inside
//                     the shutter. The camera's zoom is not smeared: the pole's outline stays solid at every speed,
//                     because the page cuts its letters against that outline and a blurred edge is see-through.
//   the path tracer → `sub` engine frames of `spp` samples per animation frame, frames below `start` skipped
// Look-development params: at (≥ 0: every frame shows this moment, no blur), yaw / zk (the pole's turn and the camera's
// zoom in place of the timeline's; −99: the timeline's), k0 … k6 (a lamp's intensity scaled).
// The passes the page turns the pole live from (bake.mjs): flat = k renders the pole wearing enamel k all over (the
// light never changes as it turns, only which enamel is under it); tone = 4 writes the light as it is, encoded
// (finish.js), instead of a finished picture; matte = 2 is the cut-out of the painted drum alone.

import { definePiece, runPiece } from '../../lib/engine/sketch.js';
import { post } from '../../lib/engine/index.js';
import { Buffer, BufferUsage as B, makeBindGroup } from '../../lib/engine/resources.js';
import { buildBVH } from '../yas-y-background/bvh.js';
import { tracerWGSL, ptLayout, RESOLVE_WGSL, LIGHT_FLOATS } from '../yas-y-background/tracer.js';
import { lightsInObject, toObject } from '../yas-y-background/lights.js';
import { poseMatrix } from '../yas-y-background/pose.js';
import { cameraBasis } from '../yas-cuts-background/camera.js';
import { GLOSS_WGSL } from './gloss.wgsl.js';
import { glossFinish } from './finish.js';
import { buildPole } from './model.js';
import { stateAt, LIGHTS, BODIES, ENAMELS, palette, flatPalette, COAT, METAL, CAMERA, WALL, FPS, FILM, FRAMES } from './stage.js';

const GUARD = 256;   // bytes before every storage buffer's data (this machine: stray words at the start of fresh buffers)
const OPT = { metal: true, gloss: BODIES.length, wall: true };
const LAY = ptLayout(OPT);
const SHUTTER = 0.5;   // of a frame: a 180° shutter

const piece = definePiece({
  name: 'yascuts-pole',
  width: FILM.w, height: FILM.h, fps: FPS, loop: FRAMES.intro + FRAMES.loop, seed: 1,
  seekable: false,                 // a frame is `sub` engine frames of accumulated samples: frames replay in order
  quality: { scale: { master: 1, web: 1, mobile: 0.5 } },
  params: {
    exposure: { value: 1, min: 0.1, max: 6, step: 0.01 },
    spp: { value: 4, min: 1, max: 16, step: 1 },
    sub: { value: 16, min: 1, max: 256, step: 1 },
    depth: { value: 6, min: 1, max: 8, step: 1 },
    start: { value: 0, min: 0, max: 2000, step: 1 },
    at: { value: -1, min: -1, max: 60, step: 0.001 },
    yaw: { value: -99, min: -99, max: 720, step: 0.1 },
    zk: { value: -99, min: -99, max: 12, step: 0.01 },
    matte: { value: 0, min: 0, max: 2, step: 1 },           // 1: the cut-out instead of the picture; 2: of the painted drum alone
    flat: { value: -1, min: -1, max: ENAMELS.length - 1, step: 1 },   // k: the whole pole wears enamel k (a light pass)
    coatRough: { value: COAT.rough, min: 0.005, max: 0.3, step: 0.001 },
    metalRough: { value: METAL.rough, min: 0.02, max: 0.6, step: 0.01 },
    // the firefly ceiling per sample. The heroes use 40; here gold mirrors gold (a cap sees the lit ribbon and the
    // key through a rough lobe), and at 40 that left sparks in the grooves and on the wall beside the caps
    clamp: { value: 10, min: 1, max: 100, step: 0.5 },
    tone: { value: 0, min: 0, max: 4, step: 1 },           // 0 the gloss finish, 1 agx, 2 aces, 3 none, 4 a light pass, encoded
    k0: { value: 1, min: 0, max: 8, step: 0.01 }, k1: { value: 1, min: 0, max: 8, step: 0.01 }, k2: { value: 1, min: 0, max: 8, step: 0.01 },
    k3: { value: 1, min: 0, max: 8, step: 0.01 }, k4: { value: 1, min: 0, max: 8, step: 0.01 }, k5: { value: 1, min: 0, max: 8, step: 0.01 },
    k6: { value: 1, min: 0, max: 8, step: 0.01 },
  },

  async setup(ctx) {
    const e = ctx.engine;
    const pole = buildPole();
    const data = new Float32Array(pole.count * 8);
    for (let i = 0; i < pole.count; i++) { data.set(pole.positions.subarray(i * 3, i * 3 + 3), i * 8); data.set(pole.normals.subarray(i * 3, i * 3 + 3), i * 8 + 3); }
    const vertBytes = data.byteLength;
    const verts = new Buffer(e, { label: 'pole/vertices', size: GUARD + vertBytes, usage: B.STORAGE | B.COPY_DST });
    verts.write(data, GUARD);
    const bvh = buildBVH(pole.positions, pole.indices);
    // the material of each triangle in the slot bvh.js leaves for its original index
    for (let i = 0; i < bvh.tris.length / 4; i++) bvh.tris[i * 4 + 3] = pole.mats[bvh.tris[i * 4 + 3]];
    const nodes = new Buffer(e, { label: 'pt/nodes', size: GUARD + bvh.nodes.byteLength, usage: B.STORAGE | B.COPY_DST });
    nodes.write(bvh.nodes, GUARD);
    const tris = new Buffer(e, { label: 'pt/tris', size: GUARD + bvh.tris.byteLength, usage: B.STORAGE | B.COPY_DST });
    tris.write(bvh.tris, GUARD);
    const nLights = LIGHTS.length;
    const lightBytes = nLights * LIGHT_FLOATS * 4;
    const lightBuf = new Buffer(e, { label: 'pt/lights', size: GUARD + lightBytes, usage: B.STORAGE | B.COPY_DST });
    const W = ctx.width, H = ctx.height, accBytes = W * H * 16;
    const acc = new Buffer(e, { label: 'pt/accum', size: GUARD + accBytes, usage: B.STORAGE | B.COPY_DST });
    const ptU = new Buffer(e, { label: 'pt/params', size: Math.max(256, LAY.bytes), usage: B.UNIFORM | B.COPY_DST });
    const rsU = new Buffer(e, { label: 'pt/resolve', size: 16, usage: B.UNIFORM | B.COPY_DST });
    rsU.write(new Uint32Array([W, H, 0, 0]));
    const ptLayoutG = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { buffer: 'read-only-storage', visibility: 'compute' }, { buffer: 'storage', visibility: 'compute' }], 'pt');
    const ptPipe = e.shaders.computePipeline({ label: 'pt/trace', src: tracerWGSL({ lights: nLights, ...OPT, glossWGSL: GLOSS_WGSL }), entry: 'pt', layouts: [ptLayoutG] });
    const ptBG = makeBindGroup(e, ptLayoutG, [ptU, { buffer: verts, offset: GUARD, size: vertBytes }, { buffer: nodes, offset: GUARD, size: bvh.nodes.byteLength },
      { buffer: tris, offset: GUARD, size: bvh.tris.byteLength }, { buffer: lightBuf, offset: GUARD, size: lightBytes }, { buffer: acc, offset: GUARD, size: accBytes }], 'pt');
    const rsLayout = e.layouts.get([{ buffer: 'uniform', visibility: 'compute' }, { buffer: 'read-only-storage', visibility: 'compute' },
      { storageTexture: 'rgba16float', visibility: 'compute' }], 'pt/resolve');
    const rsPipe = e.shaders.computePipeline({ label: 'pt/resolve', src: RESOLVE_WGSL, entry: 'resolve', layouts: [rsLayout] });
    return { pt: { lightBuf, acc, accBytes, ptU, rsU, ptPipe, ptBG, rsLayout, rsPipe, W, H, pal: palette(), flats: ENAMELS.map((_, k) => flatPalette(k)) } };
  },

  frame(graph, ctx, t, st) {
    const sub = Math.max(1, Math.round(+t.params.sub));
    const start = Math.max(0, Math.round(+t.params.start));
    if (t.frame < start) { graph.pass('skip', { color: [{ handle: graph.canvas }] }, () => {}); return; }
    const k = t.frame - start, animFrame = start + Math.floor(k / sub), batch = k % sub;
    // the frame's moment sets the camera's zoom; each batch has its own moment inside the shutter for the pole's turn
    const still = +t.params.at >= 0, matteKind = Math.round(+t.params.matte), matte = matteKind > 0;
    const flat = Math.round(+t.params.flat);
    const sec = still ? +t.params.at : animFrame / ctx.fps;
    const secTurn = still || matte ? sec : (animFrame + SHUTTER * ((batch + 0.5) / sub - 0.5)) / ctx.fps;
    const over = (name, v) => (+t.params[name] > -99 ? +t.params[name] : v);
    const zoom = over('zk', stateAt(Math.max(0, sec)).zoom), yaw = over('yaw', stateAt(Math.max(0, secTurn)).yaw);
    const M = poseMatrix([yaw, 0, 0], [0, 0, 0]);
    const P = st.pt, e = ctx.engine;

    // the camera, the lamps and the wall, brought into the pole's frame (the BVH stays where it was built)
    const T = toObject(M);
    const cam = cameraBasis({ eye: CAMERA.eye, target: CAMERA.target, roll: 0 });
    const ty = Math.tan(CAMERA.fov * Math.PI / 360) / zoom, tx = ty * P.W / P.H;
    const u = new Float32Array(LAY.bytes / 4), uu = new Uint32Array(u.buffer);
    u.set([...T.point(CAMERA.eye), 0], 0); u.set([...T.vec(cam.forward), 0], 4);
    u.set([...T.vec(cam.right).map((v) => v * tx), 0], 8); u.set([...T.vec(cam.up).map((v) => v * ty), 0], 12);
    // One seed for the whole film: a pixel that sees the same thing in two frames (the caps, the wall: most of the
    // picture) then draws the same samples and comes out the same to the last bit. Nothing still can shimmer, and the
    // film's encoder finds those parts unchanged. Only what really moves differs from frame to frame.
    uu.set([P.W, P.H, 1, Math.round(+t.params.depth)], 16);
    u.set([+t.params.coatRough, COAT.f0, 0, +t.params.clamp], 20);
    u.set([0.22, 0.012, 0.002, 0], 24);                    // the heroes' lacquer base (no triangle here wears it)
    u.set([1, 1, 1, LIGHTS.length], 28);
    u.set([0, 0, 0, matteKind], 32); u.set([0, 0, 0, 1], 36);   // no backdrop (the wall fills the frame); w: the cut-out
    u.set([...METAL.f0, +t.params.metalRough], LAY.metal);
    u.set(flat >= 0 ? P.flats[flat] : P.pal, LAY.pal);
    const wn = T.vec(WALL.n), shift = [M[12], M[13], M[14]];
    u.set([...wn, WALL.z - (WALL.n[0] * shift[0] + WALL.n[1] * shift[1] + WALL.n[2] * shift[2])], LAY.wall);
    P.ptU.write(u);
    const lamps = LIGHTS.map((L, i) => ({ ...L, intensity: L.intensity * (t.params[`k${i}`] === undefined ? 1 : +t.params[`k${i}`]) }));
    P.lightBuf.write(lightsInObject(lamps, M), GUARD);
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
    // the cut-out goes out as it is (coverage, no curve, no dither); the picture through the gloss layer's own finish
    // (tone 0); the engine's curves are kept for comparison (1 agx, 2 aces, 3 none)
    const tone = Math.round(+t.params.tone);
    if (matte) post.display(graph, hdr, { flat: true });
    else if (tone === 0 || tone === 4) glossFinish(graph, hdr, { exposure: +t.params.exposure, encode: tone === 4 });
    else post.display(graph, hdr, { tonemap: ['agx', 'aces', 'none'][tone - 1] ?? 'none', exposure: +t.params.exposure });
  },
});

export default piece;
runPiece(piece);
