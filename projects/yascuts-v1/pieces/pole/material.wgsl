// The stripes wind up the column (gold, charcoal, cream, charcoal) and climb by one whole set per loop (U.spin 0 → 1);
// the caps are mirrors of a dark studio with a cream horizon.

fn bp_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn bp_sky(rd: vec3f) -> vec3f {
  let e = degrees(asin(clamp(rd.y, -1.0, 1.0)));
  var c = bp_rgb(vec3f(94.0, 68.0, 5.0));
  if (e < 0.0) { c = mix(c, bp_rgb(vec3f(28.0, 20.0, 2.0)), smoothstep(0.0, 40.0, -e)); }
  else {
    c = mix(bp_rgb(vec3f(255.0, 249.0, 235.0)), bp_rgb(vec3f(26.0, 26.0, 26.0)), smoothstep(0.0, 4.0, e));
    c = mix(c, bp_rgb(vec3f(176.0, 176.0, 176.0)), smoothstep(10.0, 30.0, e));
    c = mix(c, bp_rgb(vec3f(245.0, 245.0, 245.0)), smoothstep(30.0, 60.0, e));
  }
  return c;
}
fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.4; m.albedo = vec3f(0.5);
  let v = normalize(p - F.camPos);
  if (id > 1.5) {
    m.albedo = vec3f(0.9); m.metallic = 1.0; m.roughness = 0.12;
    m.emissive = bp_sky(reflect(v, n));
    return m;
  }
  let s = fract(atan2(p.z, p.x) / 6.2831853 + p.y * 0.9 - U.spin);
  var c = bp_rgb(vec3f(212.0, 160.0, 18.0));
  if (s > 0.25) { c = bp_rgb(vec3f(26.0, 26.0, 26.0)); }
  if (s > 0.5) { c = bp_rgb(vec3f(255.0, 240.0, 204.0)); }
  if (s > 0.75) { c = bp_rgb(vec3f(26.0, 26.0, 26.0)); }
  m.albedo = c; m.roughness = 0.2;
  m.emissive = bp_sky(reflect(v, n)) * (0.04 + 0.5 * pow(1.0 - max(dot(-v, n), 0.0), 3.0));     // the glass over the stripes
  return m;
}
