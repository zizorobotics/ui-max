// The space behind the board (arena-32412096): black, a blue nebula of wound fbm bands that run down to the right, a
// field of one-art-pixel stars in four greys, a four-point glint, and three planets as lit balls (a mottled brown one lit
// from the right, two glossy slate ones lit from the left with a dark rim). Art pixels are 2 x 2.

fn sk_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn sk_hash(p: vec2f) -> f32 { let h = dot(p, vec2f(127.1, 311.7)); return fract(sin(h) * 43758.5453); }
fn sk_noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sk_hash(i), sk_hash(i + vec2f(1.0, 0.0)), u.x), mix(sk_hash(i + vec2f(0.0, 1.0)), sk_hash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn sk_fbm(p_in: vec2f) -> f32 {
  var p = p_in; var a = 0.5; var s = 0.0;
  for (var k = 0; k < 6; k++) { s += a * sk_noise(p); p = p * 2.02 + vec2f(5.3, 1.7); a *= 0.5; }
  return s;
}
// a ball of radius r at c, lit from l (x right, y up, z out): its shade 0..1, or -1 off the ball
fn sk_ball(px: vec2f, c: vec2f, r: f32, l: vec3f) -> vec4f {
  let d = (px - c) / r;
  let rr = dot(d, d);
  if (rr > 1.0) { return vec4f(-1.0); }
  let n = vec3f(d.x, -d.y, sqrt(1.0 - rr));
  let ln = normalize(l);
  let dif = max(dot(n, ln), 0.0);
  let spec = pow(max(dot(reflect(-ln, n), vec3f(0.0, 0.0, 1.0)), 0.0), 18.0);
  return vec4f(dif, spec, sqrt(rr), n.z);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let cell = floor(i.pos.xy / 2.0);
  let px = cell * 2.0 + 1.0;
  var c = vec3f(0.0);
  // the nebula: bands wound along the diagonal
  let a = radians(U.nebula.x);
  let dir = vec2f(cos(a), sin(a));
  let uv = vec2f(dot(px, dir), dot(px, vec2f(-dir.y, dir.x))) / U.nebula.y;
  let warp = sk_fbm(uv * vec2f(0.5, 1.2) + vec2f(U.seedSky, 0.0));
  let neb = sk_fbm(uv * vec2f(0.35, 1.8) + vec2f(warp * 0.9, warp * 0.5) + vec2f(3.0, U.seedSky));
  if (neb > U.levels.x) { c = sk_rgb(vec3f(0.0, 0.0, 48.0)); }
  if (neb > U.levels.y) { c = sk_rgb(vec3f(0.0, 0.0, 64.0)); }
  if (neb > U.levels.z) { c = sk_rgb(vec3f(32.0, 32.0, 80.0)); }
  if (neb > U.levels.w) { c = sk_rgb(vec3f(32.0, 48.0, 96.0)); }
  // stars: one art pixel each
  let h = sk_hash(cell + vec2f(0.37, 0.71));
  if (h > U.stars) {
    let b = sk_hash(cell * 1.31 + vec2f(9.1, 2.2));
    var s = sk_rgb(vec3f(48.0));
    if (b > 0.35) { s = sk_rgb(vec3f(64.0)); }
    if (b > 0.62) { s = sk_rgb(vec3f(96.0, 128.0, 160.0)); }
    if (b > 0.82) { s = sk_rgb(vec3f(176.0)); }
    if (b > 0.95) { s = sk_rgb(vec3f(240.0)); }
    c = s;
  }
  // the glint: a four-point star
  let g = abs(px - U.glint.xy);
  if ((g.x < 1.5 && g.y < U.glint.z) || (g.y < 1.5 && g.x < U.glint.z)) {
    let fall = 1.0 - max(g.x, g.y) / U.glint.z;
    c = mix(c, sk_rgb(vec3f(240.0)), clamp(fall * 1.6, 0.0, 1.0));
  }
  // the brown planet, lit from the right, mottled
  let b1 = sk_ball(px, U.p1.xy, U.p1.z, vec3f(0.6, 0.5, 0.65));
  if (b1.x >= 0.0) {
    let mot = sk_fbm(px * 0.22 + vec2f(7.0, 3.0));
    let t = clamp(b1.x * 0.85 + (mot - 0.5) * 0.55, 0.0, 1.0);
    c = mix(mix(sk_rgb(vec3f(48.0, 32.0, 16.0)), sk_rgb(vec3f(144.0, 96.0, 64.0)), smoothstep(0.0, 0.5, t)), sk_rgb(vec3f(192.0, 160.0, 144.0)), smoothstep(0.5, 1.0, t));
  }
  // the two slate planets, glossy, lit from the left, with a dark rim
  for (var k = 0; k < 2; k++) {
    let pl = select(U.p3, U.p2, k == 0);
    let b = sk_ball(px, pl.xy, pl.z, vec3f(-0.45, 0.35, 0.82));
    if (b.x >= 0.0) {
      var s = mix(sk_rgb(vec3f(64.0, 80.0, 96.0)), sk_rgb(vec3f(144.0, 176.0, 208.0)), smoothstep(0.1, 0.95, b.x));
      s = mix(s, sk_rgb(vec3f(240.0)), clamp(b.y * 1.4, 0.0, 1.0));
      s = mix(s, sk_rgb(vec3f(64.0)), smoothstep(0.8, 0.97, b.z));
      c = s;
    }
  }
  return vec4f(c, 1.0);
}
