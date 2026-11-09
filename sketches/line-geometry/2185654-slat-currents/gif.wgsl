// The gif's own palette (after half-ring-turns' gif.wgsl): the slats were antialiased in display space, then saved with
// five values only (measured over all 100 frames: 0, 137, 188, 225, 255). The layer `ink` holds the black pen as
// premultiplied alpha; each pixel's display value over white paper is snapped to the nearest of the five.

fn shown(p: vec2f) -> f32 {
  let a = textureSampleLevel(ink, nearest, p * F.invRes, 0.0).a;
  let l = clamp(1.0 - a, 0.0, 1.0);
  return select(1.055 * pow(l, 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let v = shown(i.pos.xy) * 255.0;
  var pal = array<f32, 5>(0.0, 137.0, 188.0, 225.0, 255.0);
  var best = 255.0;
  var bd = 1e9;
  for (var k = 0u; k < 5u; k = k + 1u) {
    let d = abs(pal[k] - v);
    if (d < bd) { bd = d; best = pal[k]; }
  }
  let g = mix(v, best, U.snap) / 255.0;
  return vec4f(srgb_to_linear(vec3f(g)), 1.0);
}
