// The board's two stones, the steel and the brass. Steel and brass are mirrors made by hand: the view ray is turned at
// the face and marched on through the scene (the board's tiles, the other blade), and where it leaves, it sees a dark
// studio with a cream horizon and one softbox. The board is polished stone: its own colour under a dim mirror.

fn sc_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn sc_hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }

fn sc_sky(rd: vec3f) -> vec3f {
  let e = degrees(asin(clamp(rd.y, -1.0, 1.0)));
  var c = sc_rgb(vec3f(13.0, 13.0, 13.0));
  if (e < 0.0) {
    c = mix(sc_rgb(vec3f(94.0, 68.0, 5.0)), sc_rgb(vec3f(28.0, 20.0, 2.0)), smoothstep(0.0, 40.0, -e));
  } else {
    // a dark band at the horizon, then the studio's lit ceiling: faces that look up are bright, edges that look
    // sideways are dark, so the steel reads as bands
    c = mix(sc_rgb(vec3f(255.0, 249.0, 235.0)), sc_rgb(vec3f(26.0, 26.0, 26.0)), smoothstep(0.0, 2.5, e));
    c = mix(c, sc_rgb(vec3f(79.0, 79.0, 79.0)), smoothstep(7.0, 14.0, e));
    c = mix(c, sc_rgb(vec3f(176.0, 176.0, 176.0)), smoothstep(14.0, 30.0, e));
    c = mix(c, sc_rgb(vec3f(245.0, 245.0, 245.0)), smoothstep(30.0, 52.0, e));
    c = mix(c, sc_rgb(vec3f(255.0, 249.0, 235.0)) * 1.25, smoothstep(60.0, 78.0, e));
    // the ceiling is a grid of light panels with dark gaps: a flat blade shows them as window panes sliding along it
    let cp = rd.xz / max(rd.y, 0.05);
    let g = abs(fract(cp * U.panes + vec2f(0.3, 0.15)) - 0.5);
    let gap = step(0.4, max(g.x, g.y)) * smoothstep(20.0, 30.0, e);
    c = mix(c, sc_rgb(vec3f(43.0, 43.0, 43.0)), gap);
  }
  return c;
}

fn sc_tile(p: vec3f) -> vec3f {
  let T = U.tile;
  let cell = floor(vec2f(p.x / T + 0.5 * U.tiles.x, p.z / T + 0.5 * U.tiles.y));
  let odd = (i32(cell.x) + i32(cell.y)) % 2;
  let mott = sc_hash(floor(p.xz * 24.0)) - 0.5;
  let gold = sc_rgb(vec3f(212.0, 160.0, 18.0)) * (1.0 + 0.16 * mott);
  let coal = sc_rgb(vec3f(26.0, 26.0, 26.0)) * (1.0 + 0.5 * mott);
  return select(coal, gold, abs(odd) == 1);
}

// a mirror's view from o along rd: the colour it meets, flat (no further bounce)
fn sc_seen(o: vec3f, rd: vec3f) -> vec3f {
  var t = 0.02;
  for (var k = 0; k < 56; k++) {
    let hp = o + rd * t;
    let h = map(hp);
    if (h.x < 0.003) {
      if (h.y < 1.5) { return sc_tile(hp) * 0.8; }
      if (h.y > 2.5) { return sc_rgb(vec3f(212.0, 160.0, 18.0)); }
      return sc_sky(vec3f(rd.x, abs(rd.y) * 0.5 + 0.1, rd.z)) * 0.7;
    }
    t += h.x * 0.9;
    if (t > 14.0) { break; }
  }
  return sc_sky(rd);
}

fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.5; m.albedo = vec3f(0.5);
  let v = normalize(p - F.camPos);
  let r = reflect(v, n);
  if (id < 1.5) {
    m.albedo = sc_tile(p);
    m.roughness = 0.35;
    if (n.y > 0.9) {
      let fres = 0.06 + 0.6 * pow(1.0 - max(dot(-v, n), 0.0), 3.0);
      m.emissive = sc_seen(p + n * 0.01, r) * fres * U.polish;
    } else {
      m.albedo = mix(m.albedo, sc_rgb(vec3f(255.0, 208.0, 102.0)), 0.45);     // the chamfers and the slab's edge catch gold
    }
    return m;
  }
  if (id > 2.5) {
    m.albedo = sc_rgb(vec3f(255.0, 192.0, 51.0)); m.metallic = 1.0; m.roughness = 0.25;
    m.emissive = sc_seen(p + n * 0.012, r) * sc_rgb(vec3f(255.0, 192.0, 51.0)) * 0.9;
    return m;
  }
  m.albedo = vec3f(0.9); m.metallic = 1.0; m.roughness = 0.12;
  m.emissive = sc_seen(p + n * 0.012, r) * U.chrome;
  return m;
}
