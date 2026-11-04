// The photograph under the lace: a face lying on its side under a hat brim, as a smooth tone field
// (0 dark .. 1 light, perceptual), already in the reference's tonal range (face ~0.70, brim ~0.81).
fn ell(p: vec2f, c: vec2f, r: vec2f, a: f32) -> f32 {
  let d = p - c; let cs = cos(a); let sn = sin(a);
  return length(vec2f(cs * d.x + sn * d.y, -sn * d.x + cs * d.y) / r);
}
fn blob(p: vec2f, c: vec2f, r: vec2f, a: f32, soft: f32) -> f32 { return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, ell(p, c, r, a)); }

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.uv * vec2f(1200.0, 1941.0);
  // the brim's lower edge: above it the veil catches the light, below it the face sits in its shadow
  let edge = 770.0 - 0.0005 * (p.x - 560.0) * (p.x - 560.0);
  let under = p.y - edge;
  let brim = 1.0 - smoothstep(-40.0, 25.0, under);
  var t = mix(U.face, U.veil, brim);
  // the veil's soft folds radiating from the crown
  let v = p - vec2f(620.0, -350.0);
  t += brim * 0.02 * sin(atan2(v.x, v.y) * 19.0 + 1.3 + 0.8 * fbm2(p / 300.0, 2));
  // the shadow right under the brim
  t -= 0.07 * exp(-max(under, 0.0) / 50.0) * step(0.0, under);
  // skin: slow mottling
  t += 0.025 * fbm2(p / 140.0 + 4.0, 4);
  // the face, profile to the right: brow and socket, the eye, the pale cheek patch, nose, mouth, jaw
  t -= 0.09 * blob(p, vec2f(700.0, 812.0), vec2f(100.0, 40.0), -0.25, 0.5);
  t -= 0.08 * blob(p, vec2f(706.0, 792.0), vec2f(105.0, 12.0), -0.18, 0.5);
  t -= 0.20 * blob(p, vec2f(712.0, 828.0), vec2f(50.0, 13.0), -0.30, 0.35);
  t -= 0.06 * blob(p, vec2f(850.0, 870.0), vec2f(110.0, 14.0), 0.62, 0.6);
  t += 0.10 * blob(p, vec2f(724.0, 826.0), vec2f(22.0, 7.0), -0.30, 0.4);
  t += 0.04 * blob(p, vec2f(830.0, 960.0), vec2f(130.0, 95.0), 0.4, 0.8);
  t += 0.15 * blob(p, vec2f(655.0, 965.0), vec2f(64.0, 56.0), 0.3, 0.4) * (0.7 + 0.6 * fbm2(p / 8.0, 2));
  t -= 0.07 * blob(p, vec2f(900.0, 905.0), vec2f(75.0, 18.0), 0.9, 0.6);
  t -= 0.12 * blob(p, vec2f(935.0, 948.0), vec2f(26.0, 11.0), 0.5, 0.4);
  t -= 0.15 * blob(p, vec2f(870.0, 1045.0), vec2f(55.0, 9.0), 0.35, 0.5);
  t -= 0.05 * blob(p, vec2f(860.0, 1078.0), vec2f(62.0, 22.0), 0.35, 0.6);
  t -= 0.06 * blob(p, vec2f(990.0, 1185.0), vec2f(160.0, 60.0), 1.2, 0.8);
  t -= 0.04 * blob(p, vec2f(620.0, 1150.0), vec2f(200.0, 120.0), 0.6, 0.9);
  // the shoulder's light below the chin, the grey cloth at the bottom right
  t += 0.07 * blob(p, vec2f(1050.0, 1650.0), vec2f(220.0, 330.0), 0.3, 0.9);
  return vec4f(srgb_to_linear(vec3f(clamp(t, 0.0, 1.0))), 1.0);
}
