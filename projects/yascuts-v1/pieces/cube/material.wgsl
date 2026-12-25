// The tile's stone and the cube's three makes (U.kind: 0 gold stone, 1 mirror steel, 2 charcoal stone). Mirrors are made
// by hand, as in the shears piece: the turned view ray is marched on to the tile and out to a studio sky.

fn cb_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn cb_hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }

fn cb_sky(rd: vec3f) -> vec3f {
  let e = degrees(asin(clamp(rd.y, -1.0, 1.0)));
  var c = cb_rgb(vec3f(13.0, 13.0, 13.0));
  if (e < 0.0) {
    c = mix(cb_rgb(vec3f(94.0, 68.0, 5.0)), cb_rgb(vec3f(28.0, 20.0, 2.0)), smoothstep(0.0, 40.0, -e));
  } else {
    c = mix(cb_rgb(vec3f(255.0, 249.0, 235.0)), cb_rgb(vec3f(26.0, 26.0, 26.0)), smoothstep(0.0, 2.5, e));
    c = mix(c, cb_rgb(vec3f(79.0, 79.0, 79.0)), smoothstep(7.0, 14.0, e));
    c = mix(c, cb_rgb(vec3f(176.0, 176.0, 176.0)), smoothstep(14.0, 30.0, e));
    c = mix(c, cb_rgb(vec3f(245.0, 245.0, 245.0)), smoothstep(30.0, 52.0, e));
    let cp = rd.xz / max(rd.y, 0.05);
    let g = abs(fract(cp * 2.6 + vec2f(0.3, 0.15)) - 0.5);
    let gap = step(0.4, max(g.x, g.y)) * smoothstep(20.0, 30.0, e);
    c = mix(c, cb_rgb(vec3f(43.0, 43.0, 43.0)), gap);
  }
  return c;
}

fn cb_tileColour(p: vec3f) -> vec3f {
  let mott = cb_hash(floor(p.xz * 24.0)) - 0.5;
  let gold = cb_rgb(vec3f(212.0, 160.0, 18.0)) * (1.0 + 0.16 * mott);
  let coal = cb_rgb(vec3f(26.0, 26.0, 26.0)) * (1.0 + 0.5 * mott);
  return select(gold, coal, U.kind < 0.5);     // a gold cube stands on a charcoal tile, the others on gold
}

fn cb_seen(o: vec3f, rd: vec3f) -> vec3f {
  var t = 0.02;
  for (var k = 0; k < 40; k++) {
    let hp = o + rd * t;
    let h = map(hp);
    if (h.x < 0.003) {
      if (h.y < 1.5) { return cb_tileColour(hp) * 0.8; }
      return cb_sky(vec3f(rd.x, abs(rd.y) * 0.5 + 0.1, rd.z)) * 0.6;
    }
    t += h.x * 0.9;
    if (t > 10.0) { break; }
  }
  return cb_sky(rd);
}

fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.5; m.albedo = vec3f(0.5);
  let v = normalize(p - F.camPos);
  let r = reflect(v, n);
  let fres = 0.06 + 0.6 * pow(1.0 - max(dot(-v, n), 0.0), 3.0);
  if (id < 1.5) {
    m.albedo = cb_tileColour(p); m.roughness = 0.35;
    if (n.y > 0.9) { m.emissive = cb_seen(p + n * 0.01, r) * fres; }
    else { m.albedo = mix(m.albedo, cb_rgb(vec3f(255.0, 208.0, 102.0)), 0.45); }
    return m;
  }
  if (U.kind > 0.5 && U.kind < 1.5) {
    m.albedo = vec3f(0.9); m.metallic = 1.0; m.roughness = 0.12;
    m.emissive = cb_seen(p + n * 0.012, r);
    return m;
  }
  let mott = cb_hash(floor((p.xy + p.zz) * 24.0)) - 0.5;
  if (U.kind < 0.5) { m.albedo = cb_rgb(vec3f(233.0, 176.0, 34.0)) * (1.0 + 0.14 * mott); }
  else { m.albedo = cb_rgb(vec3f(40.0, 40.0, 40.0)) * (1.0 + 0.4 * mott); }
  m.roughness = 0.3;
  m.emissive = cb_seen(p + n * 0.012, r) * fres * 0.9;
  return m;
}
