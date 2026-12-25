// The can is a hand-made mirror of a dark studio with a lit, panelled ceiling (as the shears are), with one brass band
// round it; the head and trigger are dark with a thin sheen; collar and nozzle are brass.

fn sb_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn sb_sky(rd: vec3f) -> vec3f {
  let e = degrees(asin(clamp(rd.y, -1.0, 1.0)));
  var c = sb_rgb(vec3f(94.0, 68.0, 5.0));
  if (e < 0.0) { c = mix(c, sb_rgb(vec3f(28.0, 20.0, 2.0)), smoothstep(0.0, 40.0, -e)); }
  else {
    c = mix(sb_rgb(vec3f(255.0, 249.0, 235.0)), sb_rgb(vec3f(26.0, 26.0, 26.0)), smoothstep(0.0, 3.0, e));
    c = mix(c, sb_rgb(vec3f(79.0, 79.0, 79.0)), smoothstep(7.0, 14.0, e));
    c = mix(c, sb_rgb(vec3f(176.0, 176.0, 176.0)), smoothstep(14.0, 30.0, e));
    c = mix(c, sb_rgb(vec3f(245.0, 245.0, 245.0)), smoothstep(30.0, 52.0, e));
    let cp = rd.xz / max(rd.y, 0.05);
    let g = abs(fract(cp * 3.0 + vec2f(0.3, 0.15)) - 0.5);
    c = mix(c, sb_rgb(vec3f(43.0, 43.0, 43.0)), step(0.4, max(g.x, g.y)) * smoothstep(20.0, 30.0, e));
  }
  return c;
}
fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.4; m.albedo = vec3f(0.5);
  let v = normalize(p - F.camPos);
  let seen = sb_sky(reflect(v, n));
  let q = sb_local(p);
  if (id < 1.5) {
    if (q.y > -0.78 && q.y < -0.62) {                    // the brass band
      m.albedo = sb_rgb(vec3f(255.0, 192.0, 51.0)); m.metallic = 1.0; m.roughness = 0.25;
      m.emissive = seen * sb_rgb(vec3f(255.0, 192.0, 51.0)) * 0.9;
      return m;
    }
    m.albedo = vec3f(0.9); m.metallic = 1.0; m.roughness = 0.12;
    m.emissive = seen;
    return m;
  }
  if (id > 2.5) {
    m.albedo = sb_rgb(vec3f(255.0, 192.0, 51.0)); m.metallic = 1.0; m.roughness = 0.25;
    m.emissive = seen * sb_rgb(vec3f(255.0, 192.0, 51.0)) * 0.9;
    return m;
  }
  m.albedo = sb_rgb(vec3f(34.0, 34.0, 34.0)); m.roughness = 0.3;
  m.emissive = seen * (0.03 + 0.4 * pow(1.0 - max(dot(-v, n), 0.0), 3.0));
  return m;
}
