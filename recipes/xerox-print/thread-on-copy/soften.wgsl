// The photograph, softened the way its JPEG was resampled: in display values, not in light. Each pixel of the photo
// layer is read at nine taps, turned to its display value and mixed by a separable 3-tap [a, 1 - 2a, a] filter
// (a = U.soften), then turned back to light. A linear blur would lift the frame's two-pixel dark gap to grey
// (a dark line averaged in light is mostly its bright neighbours); in display values it stays dark, as in the photo.
// (After kunst-tunnels' cut.wgsl and figure-screenshot's soften.wgsl.)

fn shown(p: vec2f) -> vec3f {
  let c = clamp(textureSampleLevel(photo, nearest, p * F.invRes, 0.0).rgb, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let a = U.soften;
  let c = 1.0 - 2.0 * a;
  // nine taps, unrolled (no loops)
  var d = c * c * shown(p);
  d += c * a * (shown(p + vec2f(1.0, 0.0)) + shown(p - vec2f(1.0, 0.0)) + shown(p + vec2f(0.0, 1.0)) + shown(p - vec2f(0.0, 1.0)));
  d += a * a * (shown(p + vec2f(1.0, 1.0)) + shown(p + vec2f(1.0, -1.0)) + shown(p + vec2f(-1.0, 1.0)) + shown(p - vec2f(1.0, 1.0)));
  return vec4f(srgb_to_linear(d), 1.0);
}
