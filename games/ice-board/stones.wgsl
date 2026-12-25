// The board's two stones (from arena-32412096's material), shared by both versions of the look. Granite: a warm fbm
// stretched along the tile's grain into blotches of the picture's browns with grey and near-black specks. Marble: a
// slate fbm with veins wound through it. ib_stone lays them out as a checker.

fn ib_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn ib_hash(p: vec2f) -> f32 { let h = dot(p, vec2f(127.1, 311.7)); return fract(sin(h) * 43758.5453); }
fn ib_noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(ib_hash(i), ib_hash(i + vec2f(1.0, 0.0)), u.x), mix(ib_hash(i + vec2f(0.0, 1.0)), ib_hash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn ib_fbm(p_in: vec2f) -> f32 {
  var p = p_in; var a = 0.5; var s = 0.0;
  for (var k = 0; k < 5; k++) { s += a * ib_noise(p); p = p * 2.03 + vec2f(17.1, 9.3); a *= 0.5; }
  return s;
}
// five stops, t in 0..1
fn ib_ramp5(t: f32, c0: vec3f, c1: vec3f, c2: vec3f, c3: vec3f, c4: vec3f) -> vec3f {
  let s = clamp(t, 0.0, 1.0) * 4.0;
  if (s < 1.0) { return mix(c0, c1, s); }
  if (s < 2.0) { return mix(c1, c2, s - 1.0); }
  if (s < 3.0) { return mix(c2, c3, s - 2.0); }
  return mix(c3, c4, s - 3.0);
}

fn ib_granite(q: vec3f, cell: vec2f) -> vec3f {
  let g = q.xz * vec2f(U.graniteScale.x, U.graniteScale.y) + cell * 13.7;
  let n = ib_fbm(g);
  var c = ib_ramp5(smoothstep(0.25, 0.75, n), ib_rgb(vec3f(80.0, 48.0, 16.0)), ib_rgb(vec3f(112.0, 64.0, 32.0)), ib_rgb(vec3f(160.0, 112.0, 80.0)),
                   ib_rgb(vec3f(176.0, 144.0, 112.0)), ib_rgb(vec3f(192.0, 160.0, 144.0)));
  let sp = ib_noise(q.xz * vec2f(U.graniteScale.x * 1.7, U.graniteScale.y * 1.3) + cell * 5.3);
  if (sp > 0.9) { c = ib_rgb(vec3f(176.0, 176.0, 176.0)); }
  if (sp < 0.06) { c = ib_rgb(vec3f(48.0, 32.0, 16.0)); }
  return c;
}
// slate marble: dark, with pale wisps wound along a vein field
fn ib_marble(q: vec3f, cell: vec2f) -> vec3f {
  let m = q.xz * U.marbleScale + cell * 7.9;
  let w = ib_fbm(m);
  let wisp = pow(1.0 - abs(sin((m.x * 0.8 + m.y * 0.5) * 2.2 + w * 6.0)), 2.5) * smoothstep(0.35, 0.65, ib_fbm(m * 0.7 + vec2f(4.0, 1.0)));
  let base = ib_fbm(m * 2.1 + vec2f(w * 1.5));
  return ib_ramp5(smoothstep(0.25, 0.85, base * 0.75 + wisp * 0.55), ib_rgb(vec3f(48.0, 48.0, 48.0)), ib_rgb(vec3f(64.0, 80.0, 96.0)),
                  ib_rgb(vec3f(64.0, 96.0, 128.0)), ib_rgb(vec3f(96.0, 128.0, 160.0)), ib_rgb(vec3f(176.0, 208.0, 240.0)));
}
// the checker: granite on the odd tiles, marble on the even ones
fn ib_stone(q: vec3f) -> vec3f {
  let cell = floor(q.xz);
  let odd = (i32(cell.x) + i32(cell.y)) % 2;
  if (abs(odd) == 1) { return ib_granite(q, cell); }
  return ib_marble(q, cell);
}
