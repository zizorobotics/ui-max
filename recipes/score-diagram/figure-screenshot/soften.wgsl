// The figure is a bitmap placed in a PDF: the viewer resampled it in display values before the screenshot, so its edges
// (and above all its tiny labels) are softer than the live caption's. The figure layer holds black ink as premultiplied
// alpha, already laid on in display space (gamma srgb); here each pixel's display value over white paper is read at
// nine taps and mixed by a separable 3-tap [a, 1 - 2a, a] filter in display values (a = U.soften), as the resampler did.
// (After kunst-tunnels' cut.wgsl, which softens a gif export the same way.)

fn shown(p: vec2f) -> f32 {
  let a = textureSampleLevel(fig, nearest, p * F.invRes, 0.0).a;
  let l = clamp(1.0 - a, 0.0, 1.0);
  return select(1.055 * pow(l, 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let a = U.soften;
  let c = 1.0 - 2.0 * a;
  // nine taps, unrolled (no loops)
  var d = c * c * shown(p);
  d += c * a * (shown(p + vec2f(1.0, 0.0)) + shown(p - vec2f(1.0, 0.0)) + shown(p + vec2f(0.0, 1.0)) + shown(p - vec2f(0.0, 1.0)));
  d += a * a * (shown(p + vec2f(1.0, 1.0)) + shown(p + vec2f(1.0, -1.0)) + shown(p + vec2f(-1.0, 1.0)) + shown(p - vec2f(1.0, 1.0)));
  let v = srgb_to_linear(vec3f(d));
  return vec4f(v, 1.0);
}
