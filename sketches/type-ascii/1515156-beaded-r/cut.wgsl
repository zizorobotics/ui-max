// The gooey cut with the gif's own edge. G is the blurred coverage of the letter and the dots (a finish system's
// blur); the ink is where G passes U.level. Each pixel's coverage is a ramp U.edge px wide across that line, its
// distance found from G's gradient (central differences), so necks and dots keep one crisp edge however steep the
// blur is there; the coverage is laid on in display values, as the gif's renderer did.

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = F.invRes;
  let uv = i.pos.xy * px;
  let g = textureSampleLevel(goo, nearest, uv, 0.0).r;
  let gx = textureSampleLevel(goo, nearest, uv + vec2f(px.x, 0.0), 0.0).r - textureSampleLevel(goo, nearest, uv - vec2f(px.x, 0.0), 0.0).r;
  let gy = textureSampleLevel(goo, nearest, uv + vec2f(0.0, px.y), 0.0).r - textureSampleLevel(goo, nearest, uv - vec2f(0.0, px.y), 0.0).r;
  let grad = max(0.5 * length(vec2f(gx, gy)), 1e-4);
  let cov = clamp(0.5 + (g - U.level) / (grad * U.edge), 0.0, 1.0);
  let v = mix(U.paper, U.ink, cov);
  return vec4f(srgb_to_linear(vec3f(v)), 1.0);
}
