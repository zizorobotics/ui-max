// The copy: the printed photo (its halftone screen picked up by the copier) with the lace lying on it, white thread
// over the photo and dark where an eyelet opens onto shadow; the original's edge on the glass; the bare sheet around.
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.uv * vec2f(1200.0, 1941.0);
  if (p.x < 54.0 || p.x > 1165.0 || p.y < 50.0 || p.y > 1884.0) { return vec4f(srgb_to_linear(vec3f(U.paper)), 1.0); }
  var t = linear_to_srgb(textureSampleLevel(photo, linear, i.uv, 0.0).rgb).x;
  // the photo's screen: a dot grid (2.87 px cells at 25 degrees: its energy lies on the diagonals, 2.03 px at -20 and
  // 70 degrees, as measured in the reference), strongest in the mid-tones
  let q = vec2f(cos(U.screenAngle) * p.x + sin(U.screenAngle) * p.y, -sin(U.screenAngle) * p.x + cos(U.screenAngle) * p.y) * (6.2831853 / U.screen);
  t += U.screenAmp * 4.0 * t * (1.0 - t) * cos(q.x) * cos(q.y);
  let l = textureSampleLevel(lace, linear, i.uv, 0.0);
  t = mix(t, U.white, clamp(l.r, 0.0, 1.0));
  t = mix(t, U.hole, clamp(l.a, 0.0, 1.0) * (1.0 - clamp(l.r, 0.0, 1.0)) * select(1.0, U.veilHole, p.y < 770.0 - 0.0005 * (p.x - 560.0) * (p.x - 560.0)));
  // the original's edge on the glass: a thin shadow along the top and left
  t -= 0.08 * (1.0 - smoothstep(0.0, 8.0, min(p.y - 50.0, p.x - 54.0)));
  return vec4f(srgb_to_linear(vec3f(clamp(t, 0.0, 1.0))), 1.0);
}
