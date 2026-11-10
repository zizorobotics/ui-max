// Space round the board (from arena-32412096's sky), drawn by view direction so it turns with the chase camera: black, a
// blue nebula of wound bands, a field of one-pixel stars in five greys, a four-point glint, and three planets as lit
// balls (a mottled brown one lit from the right, two glossy slate ones lit from the left with a dark rim). All of it is
// at infinity: it turns with the camera and never slides when the camera moves. U.flash whitens it for a frame.

fn sk_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn sk_noise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash13(i), hash13(i + vec3f(1.0, 0.0, 0.0)), u.x), mix(hash13(i + vec3f(0.0, 1.0, 0.0)), hash13(i + vec3f(1.0, 1.0, 0.0)), u.x), u.y);
  let b = mix(mix(hash13(i + vec3f(0.0, 0.0, 1.0)), hash13(i + vec3f(1.0, 0.0, 1.0)), u.x), mix(hash13(i + vec3f(0.0, 1.0, 1.0)), hash13(i + vec3f(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(a, b, u.z);
}
fn sk_fbm(p_in: vec3f) -> f32 {
  var p = p_in; var a = 0.5; var s = 0.0;
  for (var k = 0; k < 5; k++) { s += a * sk_noise3(p); p = p * 2.02 + vec3f(5.3, 1.7, 9.1); a *= 0.5; }
  return s;
}
// a direction from (azimuth, elevation) in degrees: azimuth from +x toward +z, elevation above the board's plane
fn sk_at(ae: vec2f) -> vec3f { let a = radians(ae.x); let e = radians(ae.y); return vec3f(cos(e) * cos(a), sin(e), cos(e) * sin(a)); }
// the pixel a direction lands on, or (-9, -9) behind the eye
fn sk_pixel(d: vec3f) -> vec2f {
  let c = F.viewProj * vec4f(F.camPos + d * 50.0, 1.0);
  if (c.w <= 0.0) { return vec2f(-9.0); }
  return floor((c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * F.res);
}

// one star to a cell of a grid on the faces of a cube round the eye. It lights the single pixel its direction lands on,
// so a star is always one pixel, whichever way the camera looks. Returns its colour, or -1 when this pixel is not it.
fn sk_star(d: vec3f, pix: vec2f) -> vec3f {
  let a = abs(d);
  var face = 0.0;
  var uv = vec2f(0.0);
  if (a.x >= a.y && a.x >= a.z) { face = select(1.0, 0.0, d.x > 0.0); uv = d.yz / a.x; }
  else if (a.y >= a.z) { face = select(3.0, 2.0, d.y > 0.0); uv = d.xz / a.y; }
  else { face = select(5.0, 4.0, d.z > 0.0); uv = d.xy / a.z; }
  let n = U.stars.x;
  let cell = floor((uv * 0.5 + 0.5) * n);
  let key = vec3f(cell, face * 37.0 + 3.0);
  if (hash13(key) > U.stars.y) { return vec3f(-1.0); }
  let suv = ((cell + 0.15 + 0.7 * hash33(key + 11.0).xy) / n) * 2.0 - 1.0;
  var sd = vec3f(suv.x, suv.y, select(-1.0, 1.0, face < 4.5));
  if (face < 1.5) { sd = vec3f(select(-1.0, 1.0, face < 0.5), suv.x, suv.y); }
  else if (face < 3.5) { sd = vec3f(suv.x, select(-1.0, 1.0, face < 2.5), suv.y); }
  let sp = sk_pixel(normalize(sd));
  if (sp.x != pix.x || sp.y != pix.y) { return vec3f(-1.0); }
  let b = hash13(key + 5.0);
  var s = sk_rgb(vec3f(48.0));
  if (b > 0.35) { s = sk_rgb(vec3f(64.0)); }
  if (b > 0.62) { s = sk_rgb(vec3f(96.0, 128.0, 160.0)); }
  if (b > 0.82) { s = sk_rgb(vec3f(176.0)); }
  if (b > 0.95) { s = sk_rgb(vec3f(240.0)); }
  return s;
}

// a ball in the sky at direction c, angular radius r (radians), lit from l in its own frame (x right, y up, z toward the
// eye): (its shade, its gloss, distance from its middle 0..1, how much it faces the eye), or -1 off the ball
fn sk_ball(d: vec3f, c: vec3f, r: f32, l: vec3f) -> vec4f {
  if (dot(d, c) <= 0.0) { return vec4f(-1.0); }
  let ex = normalize(cross(c, vec3f(0.0, 1.0, 0.0)));
  let ey = cross(ex, c);
  let q = vec2f(dot(d, ex), dot(d, ey)) / sin(r);
  let rr = dot(q, q);
  if (rr > 1.0) { return vec4f(-1.0); }
  let n = vec3f(q.x, q.y, sqrt(1.0 - rr));
  let ln = normalize(l);
  let dif = max(dot(n, ln), 0.0);
  let spec = pow(max(dot(reflect(-ln, n), vec3f(0.0, 0.0, 1.0)), 0.0), 18.0);
  return vec4f(dif, spec, sqrt(rr), n.z);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let pix = floor(i.pos.xy);
  let ndc = vec2f((pix.x + 0.5) / F.res.x * 2.0 - 1.0, 1.0 - (pix.y + 0.5) / F.res.y * 2.0);
  let nearPt = F.invViewProj * vec4f(ndc, 1.0, 1.0);
  let d = normalize(nearPt.xyz / nearPt.w - F.camPos);
  var c = vec3f(0.0);
  // the nebula: bands wound along a tilted axis
  let e1 = normalize(vec3f(0.80, 0.50, 0.33));
  let e2 = normalize(cross(e1, vec3f(0.0, 1.0, 0.0)));
  let e3 = cross(e1, e2);
  let u = vec3f(dot(d, e1), dot(d, e2), dot(d, e3)) * U.nebula;
  let warp = sk_fbm(u * vec3f(0.5, 1.2, 1.2) + vec3f(U.seedSky, 0.0, 0.0));
  let neb = sk_fbm(u * vec3f(0.35, 1.8, 1.8) + vec3f(warp * 0.9, warp * 0.5, 3.0 + U.seedSky));
  if (neb > U.levels.x) { c = sk_rgb(vec3f(0.0, 0.0, 48.0)); }
  if (neb > U.levels.y) { c = sk_rgb(vec3f(0.0, 0.0, 64.0)); }
  if (neb > U.levels.z) { c = sk_rgb(vec3f(32.0, 32.0, 80.0)); }
  if (neb > U.levels.w) { c = sk_rgb(vec3f(32.0, 48.0, 96.0)); }
  // stars
  let st = sk_star(d, pix);
  if (st.x >= 0.0) { c = st; }
  // the glint: a four-point star
  let g = abs(pix - sk_pixel(sk_at(U.glint.xy)));
  if ((g.x < 0.5 && g.y <= U.glint.z) || (g.y < 0.5 && g.x <= U.glint.z)) {
    c = mix(c, sk_rgb(vec3f(240.0)), clamp((1.0 - max(g.x, g.y) / (U.glint.z + 1.0)) * 1.6, 0.0, 1.0));
  }
  // the brown planet, lit from the right, mottled
  let b1 = sk_ball(d, sk_at(U.p1.xy), radians(U.p1.z), vec3f(0.6, 0.5, 0.65));
  if (b1.x >= 0.0) {
    let mot = sk_fbm(d * 46.0 + vec3f(7.0, 3.0, 1.0));
    let t = clamp(b1.x * 0.85 + (mot - 0.5) * 0.55, 0.0, 1.0);
    c = mix(mix(sk_rgb(vec3f(48.0, 32.0, 16.0)), sk_rgb(vec3f(144.0, 96.0, 64.0)), smoothstep(0.0, 0.5, t)), sk_rgb(vec3f(192.0, 160.0, 144.0)), smoothstep(0.5, 1.0, t));
  }
  // the two slate planets, glossy, lit from the left, with a dark rim
  for (var k = 0; k < 2; k++) {
    let pl = select(U.p3, U.p2, k == 0);
    let b = sk_ball(d, sk_at(pl.xy), radians(pl.z), vec3f(-0.45, 0.35, 0.82));
    if (b.x >= 0.0) {
      var s = mix(sk_rgb(vec3f(64.0, 80.0, 96.0)), sk_rgb(vec3f(144.0, 176.0, 208.0)), smoothstep(0.1, 0.95, b.x));
      s = mix(s, sk_rgb(vec3f(240.0)), clamp(b.y * 1.4, 0.0, 1.0));
      s = mix(s, sk_rgb(vec3f(64.0)), smoothstep(0.8, 0.97, b.z));
      c = s;
    }
  }
  return vec4f(c + vec3f(U.flash), 1.0);
}
