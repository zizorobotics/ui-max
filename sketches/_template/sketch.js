// Reference: <manifest id> — <title>
// Process: <what physical / natural process makes this look, in a sentence>
import { sketch } from '../../lib/core.js';   // from sketches/<family>/<piece>/ use '../../../lib/core.js'

sketch({
  name: 'template',
  width: 500, height: 500, fps: 30, loop: 90, seed: 1,

  setup({ rng, noise, w, h }) {
    return { things: [] };
  },

  step(state, { rng, noise, t, phase }) {
    // advance the process one frame
  },

  draw(ctx, state, { w, h, t, phase }) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(w / 2 - 1, h / 2 - 1, 2, 2);
  },

  // finishing, on the GPU, in order. See lib/fx.js
  fx: [['silver', { amount: 0.3 }]],
});
