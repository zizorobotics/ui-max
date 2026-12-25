// The gloss layer's finish: the last step from the path tracer's light to the screen, kept clean. No grain, no lens
// tricks. The tone curve works on LUMINANCE only: it is a straight line up to 0.72 and a soft shoulder above, and what
// the screen cannot hold is drawn towards white instead of being clipped channel by channel. So a saturated enamel
// keeps its hue all the way up, a deep shadow stays as dark as it was rendered, and only a lamp's picture goes white.
// (The engine's own curves were tried first: AgX lifts the darks until a black wall is mid brown, and ACES bends a
// bright gold towards orange and washes its highlight. Neither is wrong for film; both are wrong for lacquer.)
//
//
// `encode` is for a render that is not a picture but a PASS of light, to be put together again somewhere else (the
// page turns the pole live from such passes: bake.mjs, site/pole.js). A pass must keep the light as it is, lamps and
// all, in eight bits: no tone curve; x / (1 + x) brings any brightness under 1 (it leaves the darks alone, where the
// eye is keenest, and squeezes only what the tone curve will turn white anyway), then the screen's transfer curve.
// The reader undoes both: u = from_srgb(v), x = u / (1 − u).
//
//   glossFinish(graph, src, { exposure, dither, encode, out }) → the pass, into the canvas

import { screenPass } from '../../lib/engine/post.js';

export const GLOSS_TONE_WGSL = /* wgsl */ `
fn gloss_tone(cin: vec3f) -> vec3f {
  var c = max(cin, vec3f(0.0));
  let Y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let knee = 0.72;
  var Yt = Y;
  if (Y > knee) { Yt = knee + (1.0 - knee) * (1.0 - exp(-(Y - knee) / (1.0 - knee))); }
  c *= Yt / max(Y, 1e-6);
  let m = max(c.r, max(c.g, c.b));
  if (m > 1.0) { c = vec3f(Yt) + (c - vec3f(Yt)) * ((1.0 - Yt) / max(m - Yt, 1e-6)); }
  return clamp(c, vec3f(0.0), vec3f(1.0));
}`;

export function glossFinish(graph, src, { exposure = 1, dither = 1, encode = false, out = graph.canvas } = {}) {
  return screenPass(graph, { name: 'gloss finish', out, inputs: { src }, params: { exposure, dither, encode: encode ? 1 : 0 }, extra: GLOSS_TONE_WGSL,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let lit = max(textureSample(src, nearest, i.uv).rgb * U.exposure, vec3f(0.0));
  var o = linear_to_srgb(gloss_tone(lit));
  if (U.encode > 0.5) { o = linear_to_srgb(lit / (vec3f(1.0) + lit)); }
  // the engine's triangular dither: 8-bit gradients without bands; exact black and white stay exact
  let n = (ign(i.pos.xy + F.frame * 7.0) + ign(i.pos.xy * 1.7 + 3.0 + F.frame * 11.0)) - 1.0;
  let inside = select(vec3f(0.0), vec3f(1.0), (o > vec3f(0.5 / 255.0)) & (o < vec3f(1.0 - 0.5 / 255.0)));
  o += n * U.dither / 255.0 * inside;
  return vec4f(o, 1.0);
}` });
}
