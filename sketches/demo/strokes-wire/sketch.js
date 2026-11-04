// Engine demo (noir line): hairlines in 3D. An armillary of world-space strokes, about a pixel wide whatever the
// distance, light added on black: a wire globe, a hairline halo of 0.4 px meridians (drawn at 1 px, fainter: they
// stay continuous instead of breaking up), a ticked orbit, a dashed ecliptic and a trefoil turning inside. Nothing is rebuilt per
// frame: the turn is a transform each stroke system takes as a number.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, mat4, quat } from '../../../lib/engine/index.js';
import { strokes } from '../../../lib/engine/strokes.js';

const D2R = Math.PI / 180;
// spin about the form's own axis, then lean the axis: tilt about z after spin about y
function turn(spinDeg, tiltDeg, out) {
  const qs = quat.fromAxisAngle(quat.create(), [0, 1, 0], spinDeg * D2R), qt = quat.fromAxisAngle(quat.create(), [0, 0, 1], tiltDeg * D2R);
  return mat4.compose(out, [0, 0, 0], quat.multiply(quat.create(), qt, qs), [1, 1, 1]);
}

const piece = definePiece({
  name: 'strokes-wire',
  width: 1280, height: 720, fps: 30, loop: 360, seed: 3,
  seekable: true,
  params: {
    tilt: { value: 23.5, min: 0, max: 90, step: 0.5 },
    spin: { value: 1, min: 0, max: 3, step: 1 },        // turns per loop (integer: the loop closes)
    weight: { value: 1, min: 0.25, max: 3, step: 0.05 },
    exposure: { value: 1, min: 0.3, max: 3, step: 0.05 },
  },

  setup(ctx) {
    const base = { space: 'world', blend: 'additive', stage: [ctx.baseWidth, ctx.baseHeight], color: [0.93, 0.9, 0.84] };
    const ring = (r, n = 720) => Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2; return [r * Math.cos(a), 0, r * Math.sin(a)]; });
    const ticks = Array.from({ length: 72 }, (_, k) => { const a = k / 72 * Math.PI * 2, r0 = 1.45, r1 = k % 6 ? 1.5 : 1.56; return [[r0 * Math.cos(a), 0, r0 * Math.sin(a)], [r1 * Math.cos(a), 0, r1 * Math.sin(a)]]; });
    const list = [
      strokes(ctx.engine, { ...base, label: 'halo', generate: [{ shape: 'sphere', radius: 1.85, meridians: 48, parallels: 0, segments: 240, polar: 74 }], width: 0.4, opacity: 0.9 }),
      strokes(ctx.engine, { ...base, label: 'globe', generate: [{ shape: 'sphere', radius: 1, meridians: 18, parallels: 11, segments: 200 }], width: 1, opacity: 0.55 }),
      strokes(ctx.engine, { ...base, label: 'orbit', paths: [{ points: ring(1.45), closed: true }, ...ticks], width: 1, opacity: 0.9, dash: null }),
      strokes(ctx.engine, { ...base, label: 'ecliptic', paths: [{ points: ring(1.25), closed: true }], width: 0.8, opacity: 0.8, dash: [0.045, 0.03], cap: 'butt' }),
      strokes(ctx.engine, { ...base, label: 'knot', generate: [{ shape: 'knot', p: 2, q: 3, radius: 0.6, samples: 1200 }], width: 1.3, opacity: 0.95 }),
    ];
    ctx.camera.fov = 30;
    return { list, m: mat4.create(), e: mat4.create(), k: mat4.create() };
  },

  frame(graph, ctx, t, st) {
    ctx.camera.lookAt([0, 1.15, 6.2], [0, -0.05, 0]);
    const yaw = t.phase * 360 * t.params.spin;
    turn(yaw, t.params.tilt, st.m);
    turn(-yaw * 0.5, t.params.tilt + 9, st.e);            // the ecliptic leans further and turns back slowly
    turn(-yaw, t.params.tilt, st.k);
    const [halo, globe, orbit, ecliptic, knot] = st.list;
    for (const s of [halo, globe, orbit]) s.set({ transform: st.m, weight: t.params.weight });
    ecliptic.set({ transform: st.e, weight: t.params.weight, dashOffset: -t.phase * 0.3 });
    knot.set({ transform: st.k, weight: t.params.weight });
    const hdr = graph.texture('hdr');
    st.list.forEach((s, k) => s.render(graph, { target: hdr, load: k ? 'load' : 'clear', clear: [0, 0, 0, 1] }));
    post.display(graph, hdr, { tonemap: 'none', exposure: t.params.exposure });
  },
});

export default piece;
runPiece(piece);
