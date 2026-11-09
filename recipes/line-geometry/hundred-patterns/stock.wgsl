// The cover's stock (flat-editorial-1): an ultramarine pebble-grain board, scanned, with the white ink printed over it.
// The scan's shading of the grain is additive in display values (the same +-U.amp in red, green and blue: the reference's
// flat blue has sigma ~17 in every channel), so the stock, its grain and the ink are composed in display space and only
// the result goes back to linear light. The ink layer holds the pen's coverage (white, premultiplied): c is its alpha.

fn grain_height(p: vec2f) -> f32 {
  return snoise2(p / U.scale + vec2f(U.seed, 2.0 * U.seed)) + 0.5 * snoise2(p / (0.5 * U.scale) + vec2f(3.1 * U.seed, 1.7));
}

// the grain lit from one side: the height's slope along the light, plus the scanner's own per-pixel speckle
fn grain(p: vec2f) -> f32 {
  let d = vec2f(cos(radians(U.light)), sin(radians(U.light)));
  let lit = grain_height(p + d) - grain_height(p - d);
  let speck = hash12(floor(p) + vec2f(13.0 * U.seed, 7.0)) - 0.5;
  return lit + U.speck * speck;
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let c = clamp(textureSampleLevel(ink, linear, p * F.invRes, 0.0).a, 0.0, 1.0);
  let t = grain(p);
  // the lamp lifts the ridges more than it darkens the hollows (the board's darkest blue is close to its own colour)
  let stock = U.stock + vec3f(U.amp * select(t, U.hollow * t, t < 0.0));
  let inked = U.inkc + vec3f(U.amp * U.inkGrain * t);
  let shown = mix(stock, inked, c);
  return vec4f(srgb_to_linear(clamp(shown, vec3f(0.0), vec3f(1.0))), 1.0);
}
