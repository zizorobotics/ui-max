// The gif's edit as one composite: the poster layer and the hexagon layer over the paper. In the hexagon frames the
// hexagon turns a quarter (clockwise) per frame about its centre and lands where the reference's frames put it
// (measured: +1 px, +4/-3 px, +7 px for the 1st, 2nd and 3rd quarter). Quarter turns of a half-pixel centre map pixel
// centres onto pixel centres, so a nearest sample is exact.
// The gif was antialiased and resampled in display values: a half-covered edge pixel is grey 128 (linear light gives
// 188), and its edges are a little softer than exact coverage (sigma 0.52 px against 0.44). So each pixel's share of
// paper over block ink is read in light and laid on as a display-space mix, then softened by a 3-tap [a, 1-2a, a]
// filter in display values (a = U.soften).

fn layers(p: vec2f) -> vec3f {
  var col = srgb_to_linear(vec3f(U.paper));
  if (U.poster > 0.5) {
    let a = textureSampleLevel(poster, nearest, p * F.invRes, 0.0);
    col = a.rgb + col * (1.0 - a.a);
  }
  if (U.show > 0.5) {
    let k = i32(round(U.turn)) % 4;
    var off = vec2f(0.0, 0.0);
    if (k == 1) { off = vec2f(1.0, 0.0); }
    if (k == 2) { off = vec2f(4.0, -3.0); }
    if (k == 3) { off = vec2f(7.0, 0.0); }
    let d = p - U.centre - off;
    var s = d;                                   // the source offset: the screen offset turned back
    if (k == 1) { s = vec2f(d.y, -d.x); }
    if (k == 2) { s = -d; }
    if (k == 3) { s = vec2f(-d.y, d.x); }
    let h = textureSampleLevel(hex, nearest, (U.centre + s) * F.invRes, 0.0);
    col = h.rgb + col * (1.0 - h.a);
  }
  return col;
}

// linear composite -> display value, coverage laid on in display space
fn display_mix(col: vec3f) -> vec3f {
  let ink_d = vec3f(16.0, 17.0, 17.0) / 255.0;
  let paper_d = vec3f(U.paper);
  let ink_l = srgb_to_linear(ink_d);
  let paper_l = srgb_to_linear(paper_d);
  if (col.g >= ink_l.g) {
    let t = clamp((col.g - ink_l.g) / (paper_l.g - ink_l.g), 0.0, 1.0);
    return mix(ink_d, paper_d, t);
  }
  // darker than block ink: the near-black type; its own value
  let c = clamp(col, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let a = U.soften;
  let c = 1.0 - 2.0 * a;
  // nine taps, unrolled (no loops in this shader)
  var acc = c * c * display_mix(layers(p));
  acc += c * a * (display_mix(layers(p + vec2f(1.0, 0.0))) + display_mix(layers(p - vec2f(1.0, 0.0)))
                + display_mix(layers(p + vec2f(0.0, 1.0))) + display_mix(layers(p - vec2f(0.0, 1.0))));
  acc += a * a * (display_mix(layers(p + vec2f(1.0, 1.0))) + display_mix(layers(p + vec2f(1.0, -1.0)))
                + display_mix(layers(p + vec2f(-1.0, 1.0))) + display_mix(layers(p - vec2f(1.0, 1.0))));
  return vec4f(srgb_to_linear(acc), 1.0);
}
