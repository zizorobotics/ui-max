// The R and the dot grid joined like two liquids. The letter's signed distance comes from a shape system's field
// (the outline traced off the reference, moved by its drift); the grid's is the nearest dot's distance minus r. A
// cubic smooth minimum of strength U.k joins them, so a dot near an edge grows a neck to it and lets go as the R
// slides on; the zero line is cut with a one-pixel ramp laid on in display values (the gif's own anti-aliasing).

fn smin3(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k / 6.0;
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let dR = textureSampleLevel(letter, nearest, p * F.invRes, 0.0).x;
  let u = p - U.origin;
  let c = u - U.pitch * floor(u / U.pitch + vec2f(0.5));
  let dD = length(c) - U.r;
  let d = smin3(dR, dD, max(U.k, 0.001));
  let cov = clamp(0.5 - d, 0.0, 1.0);
  let v = mix(U.paper, U.ink, cov);
  return vec4f(srgb_to_linear(vec3f(v)), 1.0);
}
