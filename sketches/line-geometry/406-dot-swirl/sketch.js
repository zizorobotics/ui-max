// Reference: arena-177496 "animswirl.gif" (1-bit Animations) — line-geometry trio #1
//
// Process: a spin-art drip. A nozzle rides a carriage out from the centre at a steady pace and lets
// go one drop per tick onto a turntable. The turntable is friction-driven and the drive slips more as
// the carriage's weight moves outward, so the platter slows down the further out the nozzle gets.
// That is all: the slowing platter is what makes the arms multiply towards the rim (14 near the
// centre, 32 at the edge in the reference), and the drops' tiny timing slop is what keeps the arms
// from being perfect. Wet paint creeps after it lands, dragged back by the spin, more the further out
// it sits: that gives every arm the same handedness. Then the print keeps spinning and we film it.
//
// What the reference measured: ~8 drops per pixel of radius, arms ~ 10 + 0.18·r, a rigid 13.3° turn
// per frame, every drop a single pixel on a 320×256 1-bit grid.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';

const W = 320, H = 256, CX = 159.5, CY = 128, R = 127.5;

const piece = definePiece({
  name: '406-dot-swirl',
  width: W, height: H, fps: 10, loop: 27, seed: 406,
  seekable: true, pixelated: true,
  params: {
    carriage: { value: 0.125, min: 0.05, max: 0.3, step: 0.005 },   // px of radius per tick
    omega0: { value: 0.6045, min: 0.3, max: 1.0, step: 0.0005 },     // platter turn per tick at the centre (rad)
    slip: { value: 55, min: 20, max: 150, step: 1 },                 // px: how fast the drive loses grip as the arm goes out
    drag: { value: 0.016, min: 0, max: 0.05, step: 0.001 },          // rad of paint creep per px of radius
    slop: { value: 0.02, min: 0, max: 0.2, step: 0.005 },            // timing slop of each drop, in ticks
  },

  setup(ctx) {
    const src = ctx.source2d({ width: W, height: H, pixelated: true });
    return { src, drops: null, key: '' };
  },

  // the machine runs once per parameter set; the film is just the print rotating
  drip(ctx, p) {
    const rng = ctx.rng, noise = ctx.noise, drops = [];
    const ticks = Math.ceil(R / p.carriage);
    let platter = rng(0, Math.PI * 2), r = 0.6;
    for (let n = 0; n < ticks; n++) {
      const slop = rng.gauss(0, p.slop);
      for (let s = 0; s < 4; s++) { const rr = r + p.carriage * (s / 4); platter += (p.omega0 / (1 + rr / p.slip)) / 4; }
      r += p.carriage * (1 + 0.04 * noise.noise2(n * 0.031, 7.7));
      const creep = -p.drag * r * (1 + 0.15 * noise.noise2(n * 0.2, 3.1));
      const a = platter + slop * p.omega0 / (1 + r / p.slip) + 0.012 * Math.sin(platter) + creep;
      const rd = r + slop * p.carriage;
      if (rd < R) drops.push([rd, a]);
    }
    return drops;
  },

  frame(graph, ctx, t, state) {
    const key = JSON.stringify(t.params);
    if (state.key !== key) { ctx.rng = ctx.engine.constructor ? ctx.rng : ctx.rng; state.drops = piece.drip(ctx, t.params); state.key = key; }
    const c = state.src.ctx2d;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff';
    const spin = (2 * Math.PI * t.frame) / piece.loop;
    for (const [r, a] of state.drops) c.fillRect(Math.round(CX + r * Math.cos(a + spin) - 0.5), Math.round(CY + r * Math.sin(a + spin) - 0.5), 1, 1);
    state.src.upload();
    const src = state.src.use(graph);
    // the GIF's own process: two colours, no anti-aliasing
    post.display(graph, post.onebit(graph, src, { level: 0.5 }), { tonemap: 'none', dither: 0 });
  },
});

export default piece;
runPiece(piece);
