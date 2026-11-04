// Engine demo, not a recreation: the same lit torus knot turning slowly, stippled two ways. Left: post.stipple
// on the lit render, dots laid out on the screen (they stay where they are and the form slides under them,
// fine for a still, a shimmer in motion). Right: printLit, dots scattered through the knot's own space and
// cut by its surface, so they ride the form as it turns. Same light, same ink, same paper, same dot size.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, mat4, quat, screenPass, lights, color } from '../../../lib/engine/index.js';
import { printLit, stipple } from '../../../lib/engine/print.js';

const INK = '#16140f', PAPER = '#efebe1';

const piece = definePiece({
  name: 'stipple-form',
  width: 960, height: 480, fps: 30, loop: 240, seed: 3,
  seekable: true,
  params: {
    spacing: { value: 4.5, min: 2, max: 12, step: 0.1 },     // screen dots: px between dots
    cell: { value: 0.032, min: 0.01, max: 0.1, step: 0.001 }, // object dots: lattice cell in the knot's units
    exposure: { value: 1.25, min: 0.3, max: 3, step: 0.01 },
  },

  setup(ctx) {
    const mesh = ctx.mesh(ctx.primitives.torusKnot(2, 3, 0.95, 0.3, 320, 28), { label: 'knot' });
    const rig = [lights.key([-3.5, 4, 4], [1, 1, 1], 34), lights.fill([4, -1, 2.5], [1, 1, 1], 2.5), lights.ambient([0.004, 0.004, 0.004])];
    const material = { albedo: [0.82, 0.82, 0.82], roughness: 0.55 };
    const lit = ctx.lit({ label: 'knot-lit', material, lights: rig });
    const dots = printLit(ctx.engine, { style: 'stipple', cell: ctx.params.cell, size: 0.62, minSize: 0.3, material, lights: rig, ink: INK, paper: PAPER, exposure: ctx.params.exposure, seed: 5 });
    ctx.camera.fov = 32;
    return { mesh, lit, dots, left: ctx.instances(1, 'left'), right: ctx.instances(1, 'right'), m: mat4.create(), q: quat.create(), q2: quat.create() };
  },

  frame(graph, ctx, t, s) {
    ctx.camera.lookAt([0, 0.35, 6.6], [0, 0, 0]);
    const a = t.phase * Math.PI * 2;
    for (const [inst, x] of [[s.left, -1.55], [s.right, 1.55]]) {
      quat.fromAxisAngle(s.q, [0, 1, 0], a); quat.fromAxisAngle(s.q2, [1, 0, 0], 0.45); quat.multiply(s.q, s.q2, s.q);
      inst.set(0, mat4.compose(s.m, [x, 0, 0], s.q, [1, 1, 1]), [1, 1, 1, 1]); inst.upload();
    }
    s.dots.setPrint({ cell: t.params.cell, exposure: t.params.exposure });
    // left: a lit render on white, then stippled in screen space
    const hdr = graph.texture('lit');
    graph.pass('lit', { color: [{ handle: hdr, clear: { r: 1, g: 1, b: 1, a: 1 } }], depth: { handle: graph.depthTexture('z') } }, (pass) => s.lit.draw(pass, s.mesh, s.left));
    const screenDots = stipple(graph, hdr, { spacing: t.params.spacing, exposure: t.params.exposure, ink: INK, paper: PAPER, seed: 5 });
    // right: printed in object space, straight onto paper (cleared to PAPER, linear)
    const obj = graph.texture('object');
    const pc = color(PAPER);
    graph.pass('object', { color: [{ handle: obj, clear: { r: pc[0], g: pc[1], b: pc[2], a: 1 } }], depth: { handle: graph.depthTexture('z2') } }, (pass) => s.dots.draw(pass, s.mesh, s.right));
    const out = graph.texture('sheet');
    screenPass(graph, { name: 'sheet', out, inputs: { a: screenDots, b: obj }, params: { paper: pc },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let left = textureSample(a, nearest, i.uv).rgb;
  let right = textureSample(b, nearest, i.uv).rgb;
  let c = select(right, left, i.uv.x < 0.5);
  let onRule = abs(i.pos.x - F.res.x * 0.5) < 0.6 && abs(i.uv.y - 0.5) < 0.42;
  return vec4f(select(c, vec3f(0.08), onRule), 1.0);
}` });
    post.display(graph, out, { tonemap: 'none' });
  },
});

export default piece;
runPiece(piece);
