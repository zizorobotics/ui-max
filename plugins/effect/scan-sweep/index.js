// effect/scan-sweep: a scanning copier's exposure while the original is slid on the glass. Each strip of the copy sees
// the original where it lay as the light bar passed: held steps joined by slides, averaged over the bar's width; the
// copier's lid wherever the original is not. DESIGN.md has the process (built for arena-25926722, Munari's xerografia
// originale). The output is the exposure (linear light); the toner comes after it in the chain.
// post.js reads GPU enums when it loads and Node has none, so the gate's node test could not import this file with a
// plain import (bots 1-bit-stipple-1 and op-warp-1 hit that): load it only where a GPU exists, else leave the name empty.
const { screenPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/post.js') : { screenPass: null };

export const MAX_STEPS = 8;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the CPU twin of the shader's offset: the original's top-left corner while the bar is at `at` (px along the axis)
export function offsetAt(steps, at, slide = 40) {
  let o = [steps[0][1], steps[0][2]];
  for (let k = 1; k < steps.length; k++) {
    const t = slide > 0 ? smooth(steps[k][0] - slide / 2, steps[k][0] + slide / 2, at) : (at >= steps[k][0] ? 1 : 0);
    o = [o[0] + (steps[k][1] - o[0]) * t, o[1] + (steps[k][2] - o[1]) * t];
  }
  return o;
}
// steps as the shader reads them: eight vec4 [at, ox, oy, used], unused ones far past the end
export function packSteps(steps) {
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > MAX_STEPS) throw new Error(`scanSweep: steps must be 1 … ${MAX_STEPS} entries [at, ox, oy], got ${JSON.stringify(steps)}`);
  const sorted = steps.map((s, i) => {
    if (!Array.isArray(s) || s.length !== 3 || !s.every(Number.isFinite)) throw new Error(`scanSweep: step ${i} must be [at, ox, oy] (px), got ${JSON.stringify(s)}`);
    return s;
  });
  for (let i = 1; i < sorted.length; i++) if (!(sorted[i][0] > sorted[i - 1][0])) throw new Error('scanSweep: steps must be in increasing order of `at`');
  return Array.from({ length: MAX_STEPS }, (_, i) => (i < sorted.length ? [sorted[i][0], sorted[i][1], sorted[i][2], 1] : [1e9, 0, 0, 0]));
}

const FS = /* wgsl */ `
fn ss_offset(at: f32) -> vec2f {
  var st = array<vec4f, 8>(U.s0, U.s1, U.s2, U.s3, U.s4, U.s5, U.s6, U.s7);
  var o = st[0].yz;
  for (var k = 1; k < 8; k++) {
    if (st[k].w < 0.5) { break; }
    let t = select(select(0.0, 1.0, at >= st[k].x), smoothstep(st[k].x - U.slide * 0.5, st[k].x + U.slide * 0.5, at), U.slide > 0.0);
    o = mix(o, st[k].yz, t);
  }
  return o;
}
fn ss_original(q: vec2f) -> vec3f {
  // the original's outline: a rounded rectangle of U.size px with its top-left at 0 (0, 0: the layer's own size);
  // outside it, the lid
  let size = select(U.size, vec2f(textureDimensions(src)), U.size.x <= 0.0);
  let half = size * 0.5;
  let d = abs(q - half) - half + vec2f(U.corner);
  let outside = length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - U.corner;
  if (outside > 0.0) { return U.lid; }
  return textureSampleLevel(src, linear, q / vec2f(textureDimensions(src)), 0.0).rgb;
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let n = max(i32(U.samples), 1);
  var acc = vec3f(0.0);
  for (var k = 0; k < 64; k++) {
    if (k >= n) { break; }
    let s = (f32(k) + 0.5) / f32(n) - 0.5;
    let at = select(p.x, p.y, U.axis > 0.5) + s * U.bar;
    acc += ss_original(p - ss_offset(at));
  }
  return vec4f(acc / f32(n), 1.0);
}`;

export default {
  name: 'effect/scan-sweep',
  effects: {
    // ["scanSweep", { steps, slide, bar, size, corner, lid, axis, samples }]
    //   steps    1 … 8 held positions [at, ox, oy]: from bar position `at` (px along the scan) the original's top-left
    //            corner lies at (ox, oy) on the sheet (the first step holds from the start)
    //   slide    px of bar travel over which the original moves from one step to the next (0: it jumps)
    //   bar      the light bar's width, px: each strip averages the original over the bar's passage (ghosts, smears)
    //   size     the original's size [w, h] in px (its top-left at the source layer's 0, 0; default the layer's size)
    //   corner   the original's corner radius, px
    //   lid      the lid's colour where the original is not (linear rgb, or one grey)
    //   axis     0: the bar runs along x (columns differ); 1: along y
    //   samples  taps across the bar (1 … 64)
    scanSweep(graph, src, { steps = [[0, 0, 0]], slide = 40, bar = 40, size = null, corner = 0, lid = 0.25, axis = 0, samples = 16 } = {}) {
      if (!screenPass) throw new Error('scanSweep: needs WebGPU (post.js did not load here)');
      const st = packSteps(steps);
      const lidRgb = Array.isArray(lid) ? lid : [lid, lid, lid];
      const sz = size ?? [0, 0];
      if (!Array.isArray(sz) || sz.length !== 2 || !sz.every(Number.isFinite)) throw new Error(`scanSweep: size must be [w, h] px, got ${JSON.stringify(size)}`);
      const out = graph.texture('scanSweep', src);
      const params = { slide, bar, size: sz, corner, lid: lidRgb, axis: axis ? 1 : 0, samples: Math.min(64, Math.max(1, Math.round(samples))) };
      st.forEach((s, i) => { params[`s${i}`] = s; });
      screenPass(graph, { name: 'scanSweep', out, inputs: { src }, params, fs: FS });
      return out;
    },
  },
};
