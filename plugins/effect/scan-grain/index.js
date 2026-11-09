// effect/scan-grain: a scan or sensor grain in display values over colour: mostly one value for all channels with a
// colour share, strongest in the midtones, softened by the scanner and partly laid on 2 x 2 blocks, re-rolled every
// frame. DESIGN.md has the process and the measurements it was built from (arena-4000934).
// post.js reads GPU enums when it loads and Node has none, so the gate's node test could not import this file with a
// plain import (bots 1-bit-stipple-1 and op-warp-1 hit that): load it only where a GPU exists, else leave the name empty.
const { screenPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/post.js') : { screenPass: null };

// ---- the CPU twins of the shader's arithmetic (the test checks the claims in the docs with them) -----------------
// the grain's weight at display luma L: strongest at mid grey, never below `dark`
export const weight = (L, dark = 0.45) => Math.max(dark, 4 * L * (1 - L));
// the weight of a display colour s = [r, g, b] (0..1): `coverage` 0 by its luma, 1 by how half-laid its channels are
// (4 v (1 - v) averaged over the channels: a print's grain lives where an ink is part-laid, not in its solids or on bare
// paper), or a mix; never below `dark`
export function weightOf(s, { dark = 0.45, coverage = 0 } = {}) {
  const L = 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
  const cov = (4 / 3) * s.reduce((a, v) => a + v * (1 - v), 0);
  return Math.max(dark, (1 - coverage) * 4 * L * (1 - L) + coverage * cov);
}
// the 3 x 3 kernel [w, 1 - 2w, w]² scales unit noise by this sigma; the shader divides it out
export const softSigma = (w) => 2 * w * w + (1 - 2 * w) * (1 - 2 * w);
// the correlation of neighbouring pixels after the kernel (lag 1, along x or y): 0 crisp, 0.39 at soft 0.15
export const neighbourCorrelation = (w) => (2 * w * (1 - 2 * w)) / (2 * w * w + (1 - 2 * w) * (1 - 2 * w));
// the kernel applied to a field of unit Gaussians g (row-major, width x height), renormalised, as the shader does
// (pixels at the border read their nearest neighbour inside)
export function smoothNoise(g, width, height, w) {
  const m = 1 - 2 * w, norm = softSigma(w), out = new Float64Array(width * height);
  const at = (x, y) => g[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1);
      const corner = at(x - 1, y - 1) + at(x + 1, y - 1) + at(x - 1, y + 1) + at(x + 1, y + 1);
      out[y * width + x] = (m * m * at(x, y) + w * m * edge + w * w * corner) / norm;
    }
  }
  return out;
}

const FS = /* wgsl */ `
fn sg_throw(q: vec2f, f: u32) -> vec4f {
  let u = vec2u(q);
  let h1 = rand3(vec3u(u, f));
  let h2 = rand3(vec3u(u, f + 7919u));
  return vec4f(gauss2(h1.xy), gauss2(vec2f(h1.z, h2.x)));
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = textureLoad(src, vec2i(i.pos.xy), 0);
  let s = linear_to_srgb(c.rgb);
  let L = dot(s, vec3f(0.2126, 0.7152, 0.0722));
  let p = floor(i.pos.xy) + vec2f(8.0);
  let fr = select(0u, u32(F.frame), U.animate > 0.5);
  let f = fr * 4u + u32(U.seed) * 104729u;
  let w = U.soft;
  let m = 1.0 - 2.0 * w;
  var n = m * m * sg_throw(p, f);
  n += w * m * (sg_throw(p + vec2f(-1.0, 0.0), f) + sg_throw(p + vec2f(1.0, 0.0), f) + sg_throw(p + vec2f(0.0, -1.0), f) + sg_throw(p + vec2f(0.0, 1.0), f));
  n += w * w * (sg_throw(p + vec2f(-1.0, -1.0), f) + sg_throw(p + vec2f(1.0, -1.0), f) + sg_throw(p + vec2f(-1.0, 1.0), f) + sg_throw(p + vec2f(1.0, 1.0), f));
  n = n / (2.0 * w * w + m * m);
  let b = clamp(U.block, 0.0, 1.0);
  n = n * sqrt(1.0 - b * b) + sg_throw(floor(p * 0.5) + vec2f(3001.0, 17.0), f + 2u) * b;
  let mono = clamp(U.mono, 0.0, 1.0);
  let cov = 4.0 * dot(s * (1.0 - s), vec3f(1.0 / 3.0));
  let wgt = max(U.dark, mix(4.0 * L * (1.0 - L), cov, clamp(U.coverage, 0.0, 1.0)));
  let grain = U.amount * wgt * (vec3f(n.x) * mono + n.yzw * sqrt(1.0 - mono * mono));
  return vec4f(srgb_to_linear(clamp(s + grain, vec3f(0.0), vec3f(1.0))), c.a);
}`;

export default {
  name: 'effect/scan-grain',
  effects: {
    // ["scanGrain", { amount, mono, soft, block, dark, seed, animate }]
    //   amount  the grain's sigma in display values (0..1) at mid grey, per channel (a scanned print: 0.03)
    //   mono    the share every channel shares (channel correlation = mono²): 1 grey speckle … 0 coloured noise
    //   soft    the scanner's 3 x 3 response, the neighbour weight 0 … 0.33 (0.15: neighbours correlate 0.39)
    //   block   the share laid on 2 x 2 blocks (a scan made at twice the size and halved), 0 … 1
    //   coverage where the grain lives: 0 by display luma (4 L (1 - L): a sensor), 1 by how half-laid each channel is
    //           (4 v (1 - v) averaged: a print, grainy in part-laid inks, smooth in solids and on bare paper), or a mix
    //   dark    the least weight, anywhere (the weight is max(dark, the luma or coverage weight))
    //   seed    the throw; animate 1 re-throws every frame (a new scan per frame), 0 holds one throw
    scanGrain(graph, src, { amount = 0.03, mono = 0.84, soft = 0.15, block = 0.3, coverage = 0, dark = 0.45, seed = 1, animate = 1 } = {}) {
      if (!screenPass) throw new Error('scanGrain: needs WebGPU (post.js did not load here)');
      if (!(soft >= 0 && soft <= 1 / 3)) throw new Error(`scanGrain: soft must be 0 … 0.333 (the neighbour weight of a 3 x 3 kernel), got ${soft}`);
      const out = graph.texture('scanGrain', src);
      screenPass(graph, { name: 'scanGrain', out, inputs: { src },
        params: { amount, mono, soft, block, coverage, dark, seed, animate: animate ? 1 : 0 }, fs: FS });
      return out;
    },
  },
};
