// Version 1 of the board's materials (from arena-32412096's material; the stones are in stones.wgsl). Ice: a pale blue
// skin over whatever lies behind it: the view ray, bent at the face, is marched on through the solid and out to the
// board, and the stone it meets shows through, darkened and tinted. The character is the same ice, brighter and less
// see-through, with two dark eyes. U.flash whitens everything for a frame (feel.js).

fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(U.flash); m.metallic = 0.0; m.roughness = 0.4; m.albedo = vec3f(0.5);
  if (id < 1.5) {
    m.albedo = ib_stone(p);
    // the tile's chamfered rim and the slab's sides are polished: a pale glaze where the top turns away
    m.albedo = mix(ib_rgb(vec3f(128.0, 160.0, 192.0)), m.albedo, smoothstep(0.80, 0.97, n.y));
    m.roughness = mix(0.18, 0.45, smoothstep(0.8, 0.97, n.y));
    return m;
  }
  // ice: march the bent view ray through the solid, then on to the board
  let rd0 = normalize(p - F.camPos);
  let rd = refract(rd0, n, U.eta);
  var t = 0.006;
  var pp = p + rd * t;
  for (var k = 0; k < 40; k++) {
    pp = p + rd * t;
    let d = ib_ice(pp);
    if (d > 0.001) { break; }
    t += max(-d, 0.006);
  }
  var t2 = 0.0;
  var hit = false;
  var pb = pp;
  for (var k = 0; k < 64; k++) {
    pb = pp + rd0 * t2;
    let db = ib_board(pb);
    if (db < 0.002) { hit = true; break; }
    t2 += db;
    if (t2 > 12.0) { break; }
  }
  var behind = U.spaceSeen;
  if (hit) { behind = ib_stone(pb) * U.seeLight; }
  // the streaks: a 1D noise across slanted lines, fixed to the ice (the world for a block, the body for the character)
  var sp = p;
  var trans = U.trans;
  var tint = U.iceAlbedo;
  if (id > 2.5) { sp = ib_char_local(p); trans = U.charTrans; tint = U.charAlbedo; }
  let s = ib_noise(vec2f(dot(sp, vec3f(0.55, 0.75, 0.36)) * U.streak.x, 0.5));
  let skin = tint * (1.0 + U.streak.y * (s - 0.5));
  m.albedo = skin * (1.0 - trans);
  m.emissive = behind * trans * U.iceTint + vec3f(U.flash);
  m.roughness = 0.12;
  if (id > 2.5 && sp.z > 0.06 && abs(abs(sp.x) - 0.036) < 0.017 && abs(sp.y - 0.56) < 0.02) {
    // the eyes, on the front of the head
    m.albedo = ib_rgb(vec3f(16.0, 24.0, 48.0)); m.emissive = vec3f(U.flash); m.roughness = 0.5;
  }
  return m;
}
