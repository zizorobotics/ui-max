// The two photographs as the journal printed them and the scan saw them: the layer `photo` holds them as opaque shapes;
// here each pixel is softened by a separable 3-tap [a, 1 - 2a, a] filter in display values (a = U.soften: the print's
// screen and the scan smear a photo more than the line art), then given grain that scales with the tone (a seeded hash
// per pixel: the photographic grain lives in the light tiles and the bricks, the blacks stay solid).

fn shown(p: vec2f) -> f32 {
  let c = textureSampleLevel(photo, nearest, p * F.invRes, 0.0);
  let l = clamp(c.r + (1.0 - c.a), 0.0, 1.0);   // over white paper
  return select(1.055 * pow(l, 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let a0 = textureSampleLevel(photo, nearest, p * F.invRes, 0.0).a;
  if (a0 < 0.01) { discard; }
  let a = U.soften;
  let c = 1.0 - 2.0 * a;
  var d = c * c * shown(p);
  d += c * a * (shown(p + vec2f(1.0, 0.0)) + shown(p - vec2f(1.0, 0.0)) + shown(p + vec2f(0.0, 1.0)) + shown(p - vec2f(0.0, 1.0)));
  d += a * a * (shown(p + vec2f(1.0, 1.0)) + shown(p + vec2f(1.0, -1.0)) + shown(p + vec2f(-1.0, 1.0)) + shown(p - vec2f(1.0, 1.0)));
  let q = floor(p) + vec2f(F.seed * 17.0, 0.0);
  let h = fract(sin(dot(q, vec2f(12.9898, 78.233))) * 43758.5453);
  let g = clamp(d * (1.0 + U.grain * (h - 0.5) * 2.0), 0.0, 1.0);
  return vec4f(srgb_to_linear(vec3f(g)), 1.0);
}
