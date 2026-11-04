// Engine demo (noir line / paper & ink): every path moving on its own inside one strokes system, from code.
// A fan of 96 rays sways about its origin with a lag that runs across it and draws itself on ray by ray (each.rotate and
// each.trim as functions of the ray's index i of n); a ring of 48 tilted dots breathes in a wave (each.width); a line of
// engraved notation sits under them, its notes lighting up in turn (an item's own opacity over its i of n). The pen is
// gamma 'srgb': coverage laid on as display-space alpha, the way a Processing sketch draws it. Nothing is rebuilt per
// frame: set() and animate() move numbers only.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { strokes } from '../../../lib/engine/strokes.js';

const TAU = Math.PI * 2;
const piece = definePiece({
  name: 'strokes-motion',
  width: 960, height: 540, fps: 30, loop: 180, seed: 5,
  seekable: true,
  params: {
    sway: { value: 9, min: 0, max: 30, step: 0.5 },       // degrees each ray swings
    lag: { value: 0.6, min: 0, max: 2, step: 0.05 },       // cycles of lag across the fan
    pen: { value: 1.1, min: 0.3, max: 3, step: 0.05 },
  },

  setup(ctx) {
    const stage = [ctx.baseWidth, ctx.baseHeight];
    const fan = strokes(ctx.engine, {
      label: 'fan', stage, gamma: 'srgb', blend: 'max', color: '#f2efe8', cap: 'round',
      generate: [{ shape: 'rays', origin: [480, 430], count: 96, span: [-168, -12], reach: [200, 400], start: 24, seed: 9 }],
    });
    const ring = strokes(ctx.engine, {
      label: 'dots', stage, gamma: 'srgb', blend: 'max', color: '#f2efe8',
      dots: [{ points: Array.from({ length: 48 }, (_, k) => [480 + 140 * Math.cos(TAU * k / 48), 230 + 140 * Math.sin(TAU * k / 48)]), size: [7, 3.5], angle: 0 }],
      each: { rotate: (i, n) => 360 * i / n + 90 },              // each dot tilted along the ring (about its own centre)
    });
    const score = strokes(ctx.engine, {
      label: 'score', stage, gamma: 'srgb', blend: 'max', color: '#f2efe8', cap: 'round',
      generate: [{ shape: 'notes', staff: true, rect: [120, 486, 720, 24], measures: 4, seed: 3, range: [1, 9],
        music: 'q q [e e] q | [e e e e] h | q. e [s s s s] q | h hr' }],
    });
    return { fan, ring, score };
  },

  frame(graph, ctx, t, st) {
    const { sway, lag, pen } = t.params;
    // the fan: ray i swings about the fan's origin (the generator's pivot) a little after the one before it, and is
    // drawn on from the origin in the first third of the loop, ray by ray
    st.fan.set({ width: pen, each: {
      rotate: (i, n, c) => sway * Math.sin(TAU * (c.phase - lag * i / n)),
      trim: (i, n, c) => [0, Math.min(1, Math.max(0, c.phase * 3 * 1.5 - 0.5 * i / n))],
    } }).animate(t);
    // the dots breathe in a wave round the ring (a dot's width is its size)
    st.ring.set({ each: { rotate: (i, n) => 360 * i / n + 90, width: (i, n, c) => 4 + 4 * (0.5 + 0.5 * Math.cos(TAU * (2 * i / n - c.phase))) } }).animate(t);
    // the notation: every element at rest, the heads and stems lit one after another
    st.score.set({ each: { opacity: (i, n, c) => 0.35 + 0.65 * Math.max(0, 1 - Math.abs(((c.phase * n * 1.2) % (n * 1.2)) - i) / 12) } }).animate(t);
    const hdr = graph.texture('hdr');
    st.fan.render(graph, { target: hdr, load: 'clear', clear: [0.004, 0.004, 0.005, 1] });
    st.ring.render(graph, { target: hdr });
    st.score.render(graph, { target: hdr });
    post.display(graph, hdr, { flat: true });
  },
});

export default piece;
runPiece(piece);
