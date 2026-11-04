// Engine demo, not a recreation: 400 instanced tubes (brush strokes swept along noise streamlines)
// under a studio rig, depth-tested with reversed-Z, then FXAA → bloom → grade → grain → AgX. The
// shortest complete example of lighting instanced geometry and finishing the frame.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, mat4 } from '../../../lib/engine/index.js';
import { quat } from '../../../lib/engine/math.js';
import { litPipeline, lights } from '../../../lib/engine/shading.js';

const PALETTE = [[0.9, 0.85, 0.72], [0.9, 0.85, 0.72], [0.9, 0.85, 0.72], [0.75, 0.12, 0.06], [0.05, 0.12, 0.6], [0.8, 0.5, 0.1], [0.06, 0.06, 0.07], [0.1, 0.45, 0.3]];
const STROKES = 8, POINTS = 28, STEP = 0.07;

// a streamline through a seeded noise field, centred on its own middle so it spins in place
function stroke(noise, rng) {
  let p = [rng(-1, 1), rng(-1, 1), rng(-1, 1)];
  const pts = [], s = 0.7;
  for (let i = 0; i < POINTS; i++) {
    pts.push([...p]);
    const v = [noise.noise3(p[0] * s, p[1] * s, p[2] * s + 3.1), noise.noise3(p[0] * s + 7.3, p[1] * s, p[2] * s), noise.noise3(p[0] * s, p[1] * s + 11.7, p[2] * s)];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    p = [p[0] + v[0] / l * STEP, p[1] + v[1] / l * STEP, p[2] + v[2] / l * STEP];
  }
  const m = [0, 1, 2].map((k) => pts.reduce((a, q) => a + q[k], 0) / POINTS);
  return pts.map((q) => [q[0] - m[0], q[1] - m[1], q[2] - m[2]]);
}

const piece = definePiece({
  name: 'lit-tube',
  width: 1280, height: 720, fps: 30, loop: 240, seed: 7,
  seekable: true,
  quality: { scale: { master: 1.5, web: 1, mobile: 0.6 }, tubes: { master: 400, web: 400, mobile: 160 } },
  params: {
    exposure: { value: 1.0, min: 0.2, max: 4, step: 0.05 },
    glow: { value: 0.22, min: 0, max: 1, step: 0.01 },
    roughness: { value: 0.38, min: 0.05, max: 1, step: 0.01 },
    metallic: { value: 0.05, min: 0, max: 1, step: 0.01 },
    rig: { value: 0.95, min: 0, max: 3, step: 0.05 },     // whole-rig intensity
    spin: { value: 1, min: 0, max: 3, step: 1 },           // turns per loop (integer: the loop closes)
    grain: { value: 0.06, min: 0, max: 0.5, step: 0.01 },
  },

  setup(ctx) {
    const meshes = [], inst = [], items = [];
    for (let k = 0; k < STROKES; k++) {
      meshes.push(ctx.mesh(ctx.primitives.tube(stroke(ctx.noise, ctx.rng), (t) => 0.03 * (0.3 + 0.7 * Math.sin(t * Math.PI)), 10), { label: `stroke${k}` }));
      inst.push(ctx.instances(Math.ceil(ctx.q.tubes / STROKES), `strokes${k}`));
    }
    for (let i = 0; i < ctx.q.tubes; i++) {
      const r = ctx.rng(), th = ctx.rng(0, Math.PI * 2), ph = Math.acos(ctx.rng(-1, 1));   // a cloud, denser toward the middle, flattened
      const d = 2.3 * Math.cbrt(r);
      const q0 = quat.fromEuler(quat.create(), ctx.rng(0, Math.PI * 2), ctx.rng(0, Math.PI * 2), ctx.rng(0, Math.PI * 2));
      const axis = [ctx.rng(-1, 1), ctx.rng(-1, 1), ctx.rng(-1, 1)], al = Math.hypot(...axis) || 1;
      items.push({ mesh: i % STROKES, slot: Math.floor(i / STROKES),
        pos: [d * Math.sin(ph) * Math.cos(th), d * Math.cos(ph) * 0.55, d * Math.sin(ph) * Math.sin(th)],
        scale: [ctx.rng(0.6, 1.4), ctx.rng(0.7, 1.2), ctx.rng(0.6, 1.4)], q0, axis: axis.map((v) => v / al),
        turns: ctx.rng.chance(0.5) ? 1 : -1, phase0: ctx.rng(0, Math.PI * 2), color: [...ctx.rng.pick(PALETTE).map((c) => c * ctx.rng(0.8, 1.1)), 1] });
    }
    const lit = litPipeline(ctx.engine, { label: 'strokes', material: { albedo: [1, 1, 1], roughness: ctx.params.roughness, metallic: ctx.params.metallic }, lights: lights.studio({ distance: 7, intensity: ctx.params.rig }) });
    ctx.camera.fov = 35;
    return { meshes, inst, items, lit, m: mat4.create(), q: quat.create(), spin: quat.create() };
  },

  frame(graph, ctx, t, st) {
    const a = t.phase * Math.PI * 2;
    ctx.camera.lookAt([Math.sin(a) * 8, 1.8 + 1.0 * Math.sin(a * 2), Math.cos(a) * 8], [0, 0, 0]);
    st.lit.set({ material: { roughness: t.params.roughness, metallic: t.params.metallic }, lights: lights.studio({ distance: 7, intensity: t.params.rig }) });
    for (const it of st.items) {   // integer turns per loop, so frame 240 is frame 0 again
      quat.fromAxisAngle(st.spin, it.axis, a * it.turns * t.params.spin + it.phase0);
      quat.multiply(st.q, st.spin, it.q0);
      mat4.compose(st.m, it.pos, st.q, it.scale);
      st.inst[it.mesh].set(it.slot, st.m, it.color);
    }
    for (const b of st.inst) b.upload();

    const hdr = graph.texture('hdr');
    graph.pass('scene', { color: [{ handle: hdr, clear: { r: 0.012, g: 0.012, b: 0.015, a: 1 } }], depth: { handle: graph.depthTexture('z') } },
      (pass) => { for (let k = 0; k < STROKES; k++) st.lit.draw(pass, st.meshes[k], st.inst[k]); });
    const out = post.chain(graph, hdr, [
      ['fxaa'],
      ['bloom', { threshold: 1.1, strength: t.params.glow, levels: 5 }],
      ['grade', { saturation: 1.08, temperature: 0.12, contrast: 1.05 }],
      ['silver', { amount: t.params.grain, size: 1.5, crystals: 8 }],
    ]);
    post.display(graph, out, { tonemap: 'agx', exposure: t.params.exposure });
  },
});

export default piece;
runPiece(piece);
