// drag, every mode on one source, a quarter each: a field of coloured discs and a white bar.
//   top left      random   (one upstream pixel at an exponential distance: saturated speckle, the palette kept exactly)
//   top right     mean     (the exponentially weighted mean: smooth smudges)
//   bottom left   strands  (comb streaks: segments repeating one pickup), horizontal
//   bottom right  mean along a swirling flow layer, torn by two seams (barriers with a crack and a fresh lip)
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import { drag } from '../../../lib/engine/looks.js';   // post.drag once it is registered in post.js

const piece = definePiece({
  name: 'finish-drag', width: 960, height: 640, fps: 30, loop: 90, seed: 3,
  params: {
    length: { value: 60, min: 0, max: 300, step: 1 },
    angle: { value: -100, min: -180, max: 180, step: 1 },
  },
  setup() { return {}; },
  frame(graph, ctx, t) {
    const P = t.params;
    // the source: discs on a hashed lattice, hue by position, a white bar across
    const src = graph.texture('discs');
    screenPass(graph, { name: 'discs', out: src, params: { phase: t.phase },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let cell = floor(p / 46.0);
  let h = hash22(cell * 1.31 + 0.7);
  let c = (cell + 0.2 + 0.6 * h) * 46.0;
  let r = 7.0 + 12.0 * hash12(cell + 4.2);
  let d = length(p - c) - r;
  let hue = fract(0.12 * cell.x + 0.07 * cell.y + 0.3 * hash12(cell * 2.1));
  var col = hsv2rgb(vec3f(hue, 0.8, 0.95)) * (1.0 - smoothstep(-1.0, 1.0, d));
  let bar = 1.0 - smoothstep(-1.0, 1.0, abs(p.y - 330.0) - 7.0);
  col = mix(col, vec3f(1.0), bar * step(120.0, p.x) * step(p.x, 840.0));
  return vec4f(col, 1.0);
}` });
    // a swirl: rg = a direction field in pixels (the curl of a noise potential)
    const swirl = graph.texture('swirl', { format: 'rg16float' });
    screenPass(graph, { name: 'swirl', out: swirl, params: { phase: t.phase },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let q = i.pos.xy * 0.004 + vec2f(0.0, U.phase * 0.3);
  let e = 0.01;
  let dx = snoise2(q + vec2f(e, 0.0)) - snoise2(q - vec2f(e, 0.0));
  let dy = snoise2(q + vec2f(0.0, e)) - snoise2(q - vec2f(0.0, e));
  return vec4f(dy, -dx, 0.0, 1.0);
}` });
    const quads = [
      drag(graph, src, { mode: 'random', angle: P.angle, length: P.length, jitter: 2 }),
      drag(graph, src, { mode: 'mean', angle: P.angle, length: P.length }),
      drag(graph, src, { mode: 'strands', angle: 0, length: P.length * 0.7, width: 3, jitter: 1 }),
      drag(graph, src, { mode: 'mean', flow: swirl, length: P.length * 0.6, tears: { at: [[620, 470], [800, 520]], wobble: 22, wavelength: 180, lip: 0.6 } }),
    ];
    const out = graph.texture('quads');
    screenPass(graph, { name: 'quads', out, inputs: { a: quads[0], b: quads[1], c: quads[2], d: quads[3] },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let right = i.uv.x >= 0.5; let low = i.uv.y >= 0.5;
  let ca = textureSampleLevel(a, nearest, i.uv, 0.0); let cb = textureSampleLevel(b, nearest, i.uv, 0.0);
  let cc = textureSampleLevel(c, nearest, i.uv, 0.0); let cd = textureSampleLevel(d, nearest, i.uv, 0.0);
  var col = select(select(ca, cb, right), select(cc, cd, right), low);
  let edge = min(abs(i.pos.x - 480.0), abs(i.pos.y - 320.0));
  return vec4f(col.rgb * smoothstep(0.5, 1.5, edge), 1.0);
}` });
    post.display(graph, out, { tonemap: 'none', dither: 0 });
  },
});

export default piece;
runPiece(piece);
