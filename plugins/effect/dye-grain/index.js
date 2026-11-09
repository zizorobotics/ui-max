// effect/dye-grain: each ink's density times its own clumpy grain with mean 1, lighter in the solids: a dye-transfer
// or riso pass's uneven take-up, before paper's Beer-Lambert inks. DESIGN.md has the process.
// In: rgb = the densities of up to three inks (what ["paper", { "inks": [...] }] reads), or one ink's density in every
// channel with mono: 1. Out: the same densities with the grain, alpha kept. Lay the inks with paper after it.
// post.js reads GPU enums when it loads and Node has none, so the gate's node test could not import this file with a
// plain import (bots 1-bit-stipple-1 and op-warp-1 hit that): load it only where a GPU exists, else leave the name empty.
const { screenPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/post.js') : { screenPass: null };

// The grain at one pixel for one ink, given its randoms: fine in [-0.5, 0.5] (one value per cell px cell) and coarse in
// [-1, 1] (a smooth noise at clump px). Mean 1 over the sheet; amplitude falls as the density nears a solid layer.
// The WGSL below is the same function; the test checks this twin.
export function grainAt(fine, coarse, density, { grain = 1, solid = 0.7, fineWeight = 1.4, coarseWeight = 0.45 } = {}) {
  const t = Math.min(1, Math.max(0, (density - 0.55) / 0.45));
  const s = t * t * (3 - 2 * t);
  const amp = grain * (1 - solid * s);
  return Math.max(1 + amp * (fineWeight * fine + coarseWeight * coarse), 0);
}

const FS = /* wgsl */ `
fn take_up(p: vec2f, s: f32, d: f32) -> f32 {
  let fs = select(0.0, floor(F.frame + 0.5) % 997.0, U.animate > 0.5);
  let fine = hash12(floor(p / max(U.cell, 0.5)) + vec2f(s * 17.3 + fs, s * 5.1)) - 0.5;
  let coarse = snoise2(p / max(U.clump, 0.5) + vec2f(s * 3.7 + fs * 0.37, 11.0 + s));
  let amp = U.grain * (1.0 - U.solid * smoothstep(0.55, 1.0, d));
  return max(1.0 + amp * (U.weights.x * fine + U.weights.y * coarse), 0.0);
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let c = textureLoad(src, vec2i(p), 0);
  let d = max(c.rgb, vec3f(0.0));
  let s = U.seed * 7.0;
  if (U.mono > 0.5) {
    let g = take_up(p, s + 1.0, max(d.x, max(d.y, d.z)));
    return vec4f(d * g, c.a);
  }
  return vec4f(d.x * take_up(p, s + 1.0, d.x), d.y * take_up(p, s + 2.0, d.y), d.z * take_up(p, s + 3.0, d.z), c.a);
}`;

export default {
  name: 'effect/dye-grain',
  effects: {
    // ["dyeGrain", { grain, cell, clump, solid, weights, mono, seed, animate }]
    //   grain   how unevenly a pass takes up its dye (0 even … 1 thin tints break into specks with paper between)
    //   cell    px of the single specks; clump: px of the softer clumps they gather in
    //   solid   how much a full layer evens out (0: solids grain like tints … 1: a solid is even)
    //   weights [specks, clumps]: the two scales' share of the grain
    //   mono    1: one field for every channel (one ink, or inks laid in one pass); 0: each channel its own pass
    //   seed    the passes' throw; animate 1 re-throws every frame (a flicker), 0 keeps it still
    dyeGrain(graph, src, { grain = 1, cell = 1.2, clump = 2.4, solid = 0.7, weights = [1.4, 0.45], mono = 0, seed = 1, animate = 0 } = {}) {
      if (!screenPass) throw new Error('dyeGrain: needs WebGPU (post.js did not load here)');
      const out = graph.texture('dyeGrain', src);
      screenPass(graph, { name: 'dyeGrain', out, inputs: { src },
        params: { grain, cell, clump, solid, weights, mono: mono ? 1 : 0, seed, animate: animate ? 1 : 0 },
        fs: FS });
      return out;
    },
  },
};
