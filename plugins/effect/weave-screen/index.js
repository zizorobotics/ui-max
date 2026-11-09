// effect/weave-screen: a colour field seen only through a locked woven screen. Each pixel of the source grid (the
// picture a gif was cut down from by nearest neighbour; [0, 0] = the frame's own pixels) lights where the field's tone
// beats its place in the measured 8 x 8 weave, else it is the black ground; lit pixels print their own colour at a
// strength that follows how far the tone clears the threshold. DESIGN.md has the process and the measurement.
// The contract is lib/engine/plugins.js; post.js (screenPass) says what a finishing step may do.

// post.js brings the GPU resource classes, which read the WebGPU enums as they load: import it only where WebGPU exists
// (the page, or a test that sets the enums), so the gate can read this module in plain Node
let screenPass = null;
if (typeof GPUBufferUsage !== 'undefined') ({ screenPass } = await import('../../../lib/engine/post.js'));

// Boillot's weave (arena-5152579, measured over its 25 frames): per place of the 8 x 8 cell (row = y % 8, column =
// x % 8), the local tone at which a pixel there turns from dark to lit; 1 = never (the two slots of each cell)
export const WEAVE = [
  0.475, 0.225, 0.775, 1.000, 0.675, 0.325, 0.425, 0.525,
  0.475, 0.275, 0.525, 0.675, 0.325, 0.325, 0.375, 0.325,
  0.575, 0.325, 0.325, 0.275, 0.275, 0.375, 0.675, 1.000,
  0.575, 0.425, 0.325, 0.275, 0.275, 0.425, 0.825, 1.000,
  0.425, 0.375, 0.375, 0.325, 0.275, 0.325, 0.475, 0.325,
  0.425, 0.275, 0.375, 0.575, 0.425, 0.375, 0.375, 0.375,
  0.675, 0.275, 0.825, 1.000, 0.675, 0.475, 0.625, 0.725,
  0.625, 0.225, 0.825, 1.000, 0.775, 0.375, 0.675, 1.000,
];

// '#rrggbb' (sRGB, as a picker gives it) or [r, g, b] (linear, the engine's own) → linear [r, g, b]
export function linearColour(c) {
  if (Array.isArray(c)) return c.slice(0, 3).map(Number);
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c));
  if (!m) throw new Error(`weaveScreen: a colour is '#rrggbb' or [r, g, b], got ${JSON.stringify(c)}`);
  return [0, 2, 4].map((k) => { const v = parseInt(m[1].slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
}

const FS = /* wgsl */ `
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let g = select(U.grid, F.res, U.grid.x < 1.0 || U.grid.y < 1.0);
  let s = floor(floor(i.pos.xy) * g / F.res);
  let thr = WEAVE[(u32(s.y) % 8u) * 8u + (u32(s.x) % 8u)];
  let c = textureSample(src, nearest, i.uv);
  let shown = linear_to_srgb(c.rgb);
  let tone = select(luma(shown), c.a, U.toneAlpha > 0.5);
  // each source pixel re-throws its randoms on a share of frames, at its own moments
  let fr = floor(F.frame + 0.5);
  let epoch = floor(fr * U.rethrow + hash12(s + vec2f(0.5, U.seed + 0.25)));
  let h = rand3(vec3u(u32(s.x), u32(s.y), u32(epoch) * 7919u + u32(U.seed) + 101u));
  if (thr >= 0.999 || tone + U.jitter * (h.z - 0.5) <= thr) {
    return vec4f(select(U.dark, U.faint, h.y < U.faintShare), 1.0);
  }
  // four strengths that follow how far the tone clears this place's threshold: the threads print strongest
  let lv = floor(saturate(mix(tone, tone - thr + U.weaveMid, U.weave) * U.levelTone + (h.y - 0.5) * U.levelSpread) * 3.999);
  let strength = mix(U.levels.x, U.levels.y, lv / 3.0);
  return vec4f(srgb_to_linear(saturate(shown * strength)), 1.0);
}`;

export default {
  name: 'effect/weave-screen',
  effects: {
    // ["weaveScreen", { grid, tone, jitter, dark, faint, faintShare, levels, levelTone, levelSpread, weave, weaveMid, rethrow, seed }]
    weaveScreen(graph, src, { grid = [0, 0], tone = 'alpha', jitter = 0.3, dark = '#000000', faint = '#131511', faintShare = 0.37,
      levels = [0.38, 1.25], levelTone = 0.8, levelSpread = 0.9, weave = 0.5, weaveMid = 0.4, rethrow = 0.8, seed = 1 } = {}) {
      if (!screenPass) throw new Error('weaveScreen: needs WebGPU (post.js did not load here)');
      const out = graph.texture('weaveScreen', src);
      screenPass(graph, { name: 'weaveScreen', out, inputs: { src },
        params: { grid, toneAlpha: tone === 'alpha' ? 1 : 0, jitter, dark: linearColour(dark), faint: linearColour(faint), faintShare,
          levels, levelTone, levelSpread, weave, weaveMid, rethrow, seed },
        extra: `const WEAVE = array<f32, 64>(${WEAVE.map((v) => v.toFixed(3)).join(', ')});`,
        fs: FS });
      return out;
    },
  },
};
