// Engine demo, not a recreation: ink in water. A stable-fluids solver (Fluid2D) with dye splatted along a
// Lissajous path that closes once per loop; the brush's own speed is the splat velocity, so the stroke pushes the
// water and the ink curls behind it. Dark water, bloom for the glow of fresh ink, silver grain to finish.
// This is the example a bot copies for ink / smoke / marbling pieces.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { Fluid2D } from '../../../lib/engine/fields.js';

// hue (0..1), saturation, value → linear rgb
const hsv = (h, s, v) => { const f = (n) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; };

const piece = definePiece({
  name: 'ink-fluid',
  width: 1280, height: 720, fps: 30, loop: 300, seed: 7,
  quality: {
    scale: { master: 1.5, web: 1, mobile: 0.6 },
    pressureIters: { master: 60, web: 30, mobile: 16 },
  },
  params: {
    radius: { value: 14, min: 2, max: 60, step: 1 },          // brush radius, texels at 1×
    push: { value: 0.5, min: 0, max: 3, step: 0.05 },          // how much of the brush speed the water gets
    ink: { value: 0.3, min: 0, max: 2, step: 0.01 },           // dye deposited per frame
    vorticity: { value: 14, min: 0, max: 40, step: 1 },        // confinement strength, texels
    fade: { value: 0.992, min: 0.9, max: 1, step: 0.001 },     // dye kept per step
    wind: { value: 30, min: 0, max: 300, step: 1 },            // curl-noise body force, texels/s²
    glow: { value: 0.5, min: 0, max: 2, step: 0.05 },
    exposure: { value: 1.3, min: 0.2, max: 4, step: 0.05 },
  },

  setup(ctx) {
    const fluid = new Fluid2D(ctx.engine, {
      label: 'ink', width: ctx.width, height: ctx.height, boundary: 'closed',
      dissipation: { velocity: 0.995, dye: ctx.params.fade },
      pressureIters: ctx.q.pressureIters, vorticity: ctx.params.vorticity,
    });
    return { fluid };
  },

  // the runner only swaps/clears its own histories: a fluid clears itself at the next frame
  reset(ctx, state) { state.fluid.pendingClear = true; },

  frame(graph, ctx, t, { fluid }) {
    if (fluid.pendingClear) { fluid.clear(graph); fluid.pendingClear = false; }
    const p = t.params;
    // the brush: a (3, 2) Lissajous figure in uv that closes once per loop
    const brush = (phase) => { const a = phase * Math.PI * 2; return [0.5 + 0.36 * Math.sin(3 * a + 0.4), 0.5 + 0.32 * Math.sin(2 * a)]; };
    // a few splats between the previous frame's position and this one keep the stroke continuous at any speed
    const sub = 4, splats = [];
    for (let k = 1; k <= sub; k++) {
      const ph = t.phase - (1 - k / sub) / ctx.loop;
      const [u, v] = brush(ph), q0 = brush(ph - 1e-3), q1 = brush(ph + 1e-3);
      // brush speed: uv per unit phase × phase per second → texels per second
      const speed = [(q1[0] - q0[0]) / 2e-3 * ctx.fps / ctx.loop * ctx.width, (q1[1] - q0[1]) / 2e-3 * ctx.fps / ctx.loop * ctx.height];
      const colour = hsv((t.phase * 2 + 0.6) % 1, 0.8, 1);
      splats.push({ pos: [u, v], radius: p.radius * ctx.scale, velocity: [speed[0] * p.push, speed[1] * p.push], dye: colour.map((c) => (c * p.ink) / sub) });
    }
    const { dye } = fluid.step(graph, {
      dt: t.dt, splats, vorticity: p.vorticity, dissipation: { dye: p.fade },
      forces: `curl3(vec3f(uv * 3.0, F.time * 0.15), 0.02).xy * ${(+p.wind).toFixed(2)}`,   // a slow, deterministic drift in the water
    });
    let cur = post.bloom(graph, dye, { threshold: 0.35, strength: p.glow });
    cur = post.silver(graph, cur, { amount: 0.15, size: 1.5, crystals: 8 });
    post.display(graph, cur, { tonemap: 'agx', exposure: p.exposure });
  },
});

export default piece;
runPiece(piece);
