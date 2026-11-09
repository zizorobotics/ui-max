// The board's two stones and the ice. Granite: a warm fbm stretched along the tile's grain into blotches of the picture's
// browns with grey and near-black specks. Marble: a slate fbm with veins wound through it. Ice: a pale blue skin over
// whatever lies behind it: the view ray, bent at the face, is marched on through the solid and out to the board, and
// the stone it meets shows through, darkened and tinted (the picture's letters show the tile seams through them).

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
// slate marble: dark, with pale wisps wound along a vein field (the picture's marble is mostly #405060 / #406080)
fn ib_marble(q: vec3f, cell: vec2f) -> vec3f {
  let m = q.xz * U.marbleScale + cell * 7.9;
  let w = ib_fbm(m);
  let wisp = pow(1.0 - abs(sin((m.x * 0.8 + m.y * 0.5) * 2.2 + w * 6.0)), 2.5) * smoothstep(0.35, 0.65, ib_fbm(m * 0.7 + vec2f(4.0, 1.0)));
  let base = ib_fbm(m * 2.1 + vec2f(w * 1.5));
  var c = ib_ramp5(smoothstep(0.25, 0.85, base * 0.75 + wisp * 0.55), ib_rgb(vec3f(48.0, 48.0, 48.0)), ib_rgb(vec3f(64.0, 80.0, 96.0)),
                   ib_rgb(vec3f(64.0, 96.0, 128.0)), ib_rgb(vec3f(96.0, 128.0, 160.0)), ib_rgb(vec3f(176.0, 208.0, 240.0)));
  return c;
}
fn ib_stone(q: vec3f) -> vec3f {
  let cell = floor(vec2f(q.x, q.z / U.tileZ));
  let odd = (i32(cell.x) + i32(cell.y)) % 2;
  return select(ib_marble(q, cell), ib_granite(q, cell), abs(odd) == 1);
}

fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.4; m.albedo = vec3f(0.5);
  let q = ib_local(p);
  if (id < 1.5) {
    m.albedo = ib_stone(q);
    // the tile's chamfered rim is polished: a pale glaze where the top turns into the seam
    let up = dot(n, U.ey);
    m.albedo = mix(ib_rgb(vec3f(128.0, 160.0, 192.0)), m.albedo, smoothstep(0.80, 0.97, up));
    m.roughness = mix(0.18, 0.45, smoothstep(0.8, 0.97, up));
    return m;
  }
  // ice: march the bent view ray through the solid, then on to the board
  let rd0 = normalize(p - F.camPos);
  let rd = refract(rd0, n, U.eta);
  var t = 0.006;
  var pp = p + rd * t;
  for (var k = 0; k < 40; k++) {
    pp = p + rd * t;
    let d = ib_ice(ib_local(pp));
    if (d > 0.001) { break; }
    t += max(-d, 0.006);
  }
  var t2 = 0.0;
  var hit = false;
  var pb = pp;
  for (var k = 0; k < 64; k++) {
    pb = pp + rd0 * t2;
    let db = ib_board(ib_local(pb));
    if (db < 0.002) { hit = true; break; }
    t2 += db;
    if (t2 > 12.0) { break; }
  }
  var behind = U.spaceSeen;
  if (hit) { behind = ib_stone(ib_local(pb)) * U.seeLight; }
  // the streaks: a 1D noise across lines that rise to the right at U.streak.x degrees, in picture pixels
  let clip = F.viewProj * vec4f(p, 1.0);
  let px = (clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5) * F.res;
  let a = radians(U.streak.x);
  let s = ib_noise(vec2f(dot(px, vec2f(sin(a), cos(a))) * U.streak.y, 0.5));
  let skin = U.iceAlbedo * (1.0 + U.streak.z * (s - 0.5));
  m.albedo = skin * (1.0 - U.trans);
  m.emissive = behind * U.trans * U.iceTint;
  m.roughness = 0.12;
  return m;
}
