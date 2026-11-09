// arena-29855773 (colour-bloom-1): out-of-focus masses drifting and swelling through a loop of 86 frames, in three
// phases. Heat (frames 0-28): large soft masses summed into one intensity and read through the measured
// non-monotonic ramp (ground, dark red, orange rim, lilac grey, blue band, navy core), so a strong mass turns hollow
// and merging masses share their bands. Pale (29-45): a pale green mass at the left, lilac at the right, a navy pool
// between. Red (46-85): flat red masses at the top left and right, lilac and blue below, on dark.
// Every mass rides a closed path and swells on whole cycles per loop, so the loop closes. The masses are stand-ins
// (the clip is footage): their sizes (taller than wide: the reference's edges run vertical), their cover (about 3/4
// of a frame), the phases' places and colours, the ramp and the speed are measured.
// params: heat, pale, red (the phases' weights, keyed), drift (path size), swell (size pulse), seed

// an anisotropic soft mass: sigma (sx, sy), swelling by `swell` on its own phase
fn bl(p: vec2f, c: vec2f, s: vec2f, k: f32) -> f32 {
  let h = hash12(vec2f(k * 5.13 + U.seed, 2.7));
  let g = 1.0 + U.swell * sin(TAU * (F.phase * (1.0 + floor(h * 1.99)) + h));
  let d = (p - c) / (s * g);
  return exp(-0.5 * dot(d, d));
}
fn pth(k: f32, base: vec2f, amp: vec2f) -> vec2f {
  let h = hash22(vec2f(k * 7.31 + U.seed * 1.7, k * 3.17 + 0.5));
  let f = floor(hash22(vec2f(k * 1.93 + 4.1, U.seed + 9.7)) * 1.99) + 1.0;
  return base + U.drift * amp * vec2f(sin(TAU * (f.x * F.phase + h.x)), cos(TAU * (f.y * F.phase + h.y)));
}
fn hexc(r: f32, g: f32, b: f32) -> vec3f { return vec3f(r, g, b) / 255.0; }
// the heat ramp in display values, read off frame 0 across a hollow form (ground to core)
fn heat_ramp(x: f32) -> vec3f {
  let t = clamp(x, 0.0, 1.0);
  var c = mix(hexc(8.0, 14.0, 22.0), hexc(77.0, 32.0, 29.0), smoothstep(0.0, 0.12, t));
  c = mix(c, hexc(139.0, 62.0, 44.0), smoothstep(0.12, 0.24, t));
  c = mix(c, hexc(208.0, 102.0, 68.0), smoothstep(0.24, 0.36, t));
  c = mix(c, hexc(171.0, 100.0, 90.0), smoothstep(0.36, 0.46, t));
  c = mix(c, hexc(125.0, 102.0, 117.0), smoothstep(0.46, 0.56, t));
  c = mix(c, hexc(74.0, 102.0, 144.0), smoothstep(0.56, 0.64, t));
  c = mix(c, hexc(49.0, 98.0, 153.0), smoothstep(0.64, 0.72, t));
  c = mix(c, hexc(36.0, 72.0, 108.0), smoothstep(0.72, 0.8, t));
  c = mix(c, hexc(25.0, 46.0, 67.0), smoothstep(0.8, 0.88, t));
  c = mix(c, hexc(16.0, 28.0, 45.0), smoothstep(0.88, 1.0, t));
  return c;
}
fn over(dst: vec3f, col: vec3f, a: f32) -> vec3f { return mix(dst, col, clamp(a, 0.0, 1.0)); }

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  // the forms are bent, not round: every mass is seen through one slow warp of the frame (low-frequency noise
  // drifting on a closed path through the loop), so masses fold, lean and pinch as they pass
  let q = i.uv * F.res;
  let wt = TAU * F.phase;
  let wo = vec2f(cos(wt), sin(wt)) * U.warpSpeed;
  let p = q + U.warp * vec2f(snoise2(q / U.warpScale + wo + vec2f(3.1, 7.7)), snoise2(q / U.warpScale + wo.yx + vec2f(11.3, 1.9)));
  let ground = hexc(8.0, 14.0, 22.0);
  // heat: one intensity, one ramp
  var I = 1.12 * bl(p, pth(0.0, vec2f(110.0, 210.0), vec2f(60.0, 40.0)), vec2f(52.0, 66.0), 0.0);
  I += 1.08 * bl(p, pth(1.0, vec2f(540.0, 230.0), vec2f(50.0, 50.0)), vec2f(46.0, 58.0), 1.0);
  I += U.minor * 0.2 * bl(p, pth(2.0, vec2f(160.0, 40.0), vec2f(70.0, 30.0)), vec2f(57.0, 45.0), 2.0);
  I += U.minor * 0.5 * bl(p, pth(3.0, vec2f(340.0, 90.0), vec2f(40.0, 50.0)), vec2f(36.0, 92.0), 3.0);
  I += U.minor * 0.62 * bl(p, pth(4.0, vec2f(330.0, 290.0), vec2f(70.0, 40.0)), vec2f(64.0, 72.0), 4.0);
  I += U.minor * 0.46 * bl(p, pth(5.0, vec2f(470.0, 60.0), vec2f(50.0, 40.0)), vec2f(48.0, 57.0), 5.0);
  I += U.minor * 0.25 * bl(p, pth(6.0, vec2f(230.0, 150.0), vec2f(60.0, 60.0)), vec2f(33.0, 82.0), 6.0);
  var c = mix(ground, heat_ramp(I), U.heat);
  // pale phase: a pale green mass at the left, lilac at the right, a navy pool between
  let pa = U.pale;
  c = over(c, hexc(155.0, 160.0, 120.0), pa * 1.4 * bl(p, pth(7.0, vec2f(120.0, 190.0), vec2f(30.0, 30.0)), vec2f(95.0, 120.0), 7.0));
  c = over(c, hexc(170.0, 90.0, 100.0), pa * 0.7 * bl(p, pth(8.0, vec2f(240.0, 140.0), vec2f(30.0, 50.0)), vec2f(36.0, 100.0), 8.0));
  c = over(c, hexc(28.0, 36.0, 80.0), pa * 1.3 * bl(p, pth(9.0, vec2f(330.0, 170.0), vec2f(30.0, 40.0)), vec2f(55.0, 130.0), 9.0));
  c = over(c, hexc(105.0, 80.0, 140.0), pa * 1.2 * bl(p, pth(10.0, vec2f(500.0, 200.0), vec2f(40.0, 50.0)), vec2f(85.0, 110.0), 10.0));
  c = over(c, hexc(200.0, 110.0, 80.0), pa * 0.7 * bl(p, pth(11.0, vec2f(250.0, 40.0), vec2f(40.0, 20.0)), vec2f(50.0, 60.0), 11.0));
  // red phase: flat red masses at the top left and right, lilac and blue below, on dark
  let rd = U.red;
  c = over(c, hexc(60.0, 70.0, 165.0), rd * 1.4 * bl(p, pth(12.0, vec2f(380.0, 270.0), vec2f(60.0, 40.0)), vec2f(90.0, 90.0), 12.0));
  c = over(c, hexc(150.0, 90.0, 160.0), rd * 1.2 * bl(p, pth(13.0, vec2f(470.0, 230.0), vec2f(50.0, 50.0)), vec2f(70.0, 110.0), 13.0));
  c = over(c, hexc(184.0, 18.0, 23.0), rd * 1.5 * bl(p, pth(14.0, vec2f(90.0, 100.0), vec2f(40.0, 40.0)), vec2f(70.0, 85.0), 14.0));
  c = over(c, hexc(173.0, 21.0, 27.0), rd * 1.3 * bl(p, pth(15.0, vec2f(440.0, 120.0), vec2f(50.0, 50.0)), vec2f(45.0, 105.0), 15.0));
  c = over(c, hexc(200.0, 100.0, 70.0), rd * 0.8 * bl(p, pth(16.0, vec2f(250.0, 60.0), vec2f(50.0, 30.0)), vec2f(40.0, 70.0), 16.0));
  c = over(c, hexc(50.0, 55.0, 140.0), rd * 1.0 * bl(p, pth(17.0, vec2f(230.0, 300.0), vec2f(60.0, 30.0)), vec2f(70.0, 70.0), 17.0));
  return vec4f(srgb_to_linear(c), 1.0);
}
