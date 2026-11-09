// The weave field (arena-5152579, Nicolas Boillot, 2012.07.01.00h36): the colour field behind the woven screen. The
// screen itself is the finishing step effect/weave-screen (plugins/effect/weave-screen: the gif's own 8 x 8 cell,
// measured); this layer only says what each pixel would print and how much light the field lets through there.
//
// The gif is a 640 x 480 picture cut down to 593 x 445 by nearest neighbour (measure.py: the screen is sharp only on
// that grid), so the field is computed on the source grid, s = floor(pixel * src / res), like the screen. Per source
// pixel and frame:
//   tone (alpha): a warm swell in the middle and fbm mottling, read through a warp of itself (the churn folds it into
//     soft veins), a step further each frame;
//   colour (rgb): one of eight inks thrown per pixel by the inks' local weights (each its own churning fbm, the warm
//     ones gathering in the swell), faded toward grey by sat, with the per-frame gains (keys from the gif's mean
//     colour: the swing to warm at frames 13-19). Each pixel re-throws its ink on a share of frames, at its own moments.

// the inks (sRGB, the strongest of each hue family in the gif's palette) and how common each is (weight bias)
const INK_N: u32 = 8u;
const INKS = array<vec3f, 8>(
  vec3f(0.776, 0.247, 0.161),   // red      #c63f29
  vec3f(0.290, 0.322, 0.678),   // blue     #4a52ad
  vec3f(0.835, 0.698, 0.176),   // ochre    #d5b22d
  vec3f(0.290, 0.604, 0.278),   // green    #4a9a47
  vec3f(0.745, 0.286, 0.592),   // pink     #be4997
  vec3f(0.298, 0.545, 0.533),   // teal     #4c8b88
  vec3f(0.835, 0.827, 0.804),   // white    #d5d3cd
  vec3f(0.533, 0.471, 0.369));  // umber    #887860
const BIAS = array<f32, 8>(0.05, 0.0, 0.05, -0.05, -0.1, -0.05, -0.15, 0.25);
// the warm inks (red, pink, a little ochre) gather in the swell in the middle
const WARM = array<f32, 8>(1.0, 0.0, 0.3, 0.0, 0.8, 0.0, 0.0, 0.0);

fn ink_weight(k: u32, q: vec2f, t: f32, swell: f32) -> f32 {
  let o = vec2f(f32(k) * 13.7, f32(k) * 5.3);
  let n = fbm3(vec3f(q * U.hueScale + o, t * U.hueChurn + f32(k) * 3.1), 3);
  return pow(max(n * U.hueContrast + 0.5 + BIAS[k] + U.warmth * WARM[k] * swell, 0.0), U.hueSharp);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let s = floor(floor(i.pos.xy) * U.src / F.res);
  let fr = floor(F.frame + 0.5);
  let t = fr * U.churn;
  // the churn folds the field: the noise is read through a warp of itself (marbled veins, not round blobs)
  let q0 = s / U.scale;
  let q = q0 + U.warp * vec2f(fbm3(vec3f(q0 * 0.7, t * 0.5 + 11.0), 3), fbm3(vec3f(q0 * 0.7 + 5.2, t * 0.5 + 23.0), 3));
  let d = (s - U.centre) / U.radius;
  let swell = exp(-dot(d, d));
  let tone = saturate(U.base + U.swell * swell + U.mottle * fbm3(vec3f(q, t), 4));
  // pick one ink by the local weights, thrown per pixel (re-thrown on a share of frames, at the pixel's own moments)
  let epoch = floor(fr * U.rethrow + hash12(s + vec2f(0.5, U.seed)));
  let pick0 = rand1((u32(s.x) * 73856093u) ^ (u32(s.y) * 19349663u) ^ (u32(epoch) * 7919u + u32(U.seed)));
  var w: array<f32, 8>;
  var sum = 0.0;
  for (var k = 0u; k < INK_N; k++) { w[k] = ink_weight(k, q, t, swell); sum += w[k]; }
  var pick = pick0 * max(sum, 1e-4);
  var ink = INKS[INK_N - 1u];
  for (var k = 0u; k < INK_N; k++) { if (pick < w[k]) { ink = INKS[k]; break; } pick -= w[k]; }
  let faded = mix(vec3f(dot(ink, vec3f(0.299, 0.587, 0.114))), ink, U.sat);
  let srgb = saturate(faded * U.tint * vec3f(U.gainR, U.gainG, U.gainB));
  return vec4f(srgb_to_linear(srgb), tone);
}
