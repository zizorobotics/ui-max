// 999878 band stairs: ONE clip of soft bands rising up the frame, read by every vertical strip at its own delay.
// The clip is grey (the gradientMap after it paints it): along u = y + rise(tau) each band is a long dim tail (the olive),
// a quick ramp (the blue), a periwinkle plateau, a white core and a hard bottom edge. tau = frame - delay(x): the delay is
// a whole number of levels (Q per loop) from a strip layout of plateaus (wide strips, one delay) and ramps (a few px per
// level: staircases that climb left to right), each strip one level jump from the last and wrapping (the snap back).
// The layout re-cuts at five epochs, the cut sweeping across the frame over a few frames. Bounded loops only.

struct Strip { lev: f32, hair: f32, hairEnd: f32 };

// one band: b = [s0 tail start, sa ramp start, s1 plateau start, bottom]; the white core starts coreAt of the way down
fn band(u: f32, b: vec4f) -> f32 {
  if (u < b.x || u > b.w + 1.0) { return 0.0; }
  let s2 = mix(b.z, b.w, U.coreAt);
  let tail = U.tailL * smoothstep(b.x, b.y, u);
  let ramp = (U.plateauL - U.tailL) * smoothstep(b.y, b.z, u);
  let plateau = U.plateauRise * clamp((u - b.z) / max(s2 - b.z, 1.0), 0.0, 1.0);
  let core = (1.0 - U.plateauL - U.plateauRise) * smoothstep(s2 - U.coreSoft, s2 + U.coreSoft, u);
  let lip = U.lip * smoothstep(b.w - U.lipW, b.w, u);
  let cut = clamp(b.w - u + 0.5, 0.0, 1.0);
  return min(tail + ramp + plateau + core + lip, 1.0) * cut;
}

fn clip(u: f32) -> f32 {
  var l = band(u, U.b1);
  l = max(l, band(u, U.b2));
  l = max(l, band(u, U.b3));
  l = max(l, band(u, U.b4));
  l = max(l, band(u, U.b5));
  l = max(l, band(u, U.b6));
  return l;
}

// the strip under x in epoch ep: its delay level, and a hairline on some strips' left seams
fn strip(x: f32, ep: u32) -> Strip {
  var st = Strip(0.0, 0.0, 0.0);
  let salt = u32(U.salt);
  var x0 = -U.lead * rand1(ep * 7919u + salt);
  var lev = floor(rand1(ep * 7919u + salt + 17u) * U.Q);
  for (var k = 0u; k < 64u; k++) {
    let h = rand3(vec3u(k, ep, salt));
    let h2 = rand3(vec3u(k + 101u, ep, salt + 3u));
    let isRamp = h.y < U.rampShare;
    let w = select(mix(U.wMin, U.wMax, pow(h.x, U.wPow)), mix(U.rMin, U.rMax, h.x), isRamp);
    let m = floor(mix(U.stepsMin, U.stepsMax + 0.999, h.z));
    if (x < x0 + w) {
      if (isRamp) { lev += floor((x - x0) / w * m); }
      st.lev = lev;
      st.hair = select(0.0, 1.0, h2.x < U.hair && x - x0 < 1.0);
      st.hairEnd = mix(U.hairMin, 1.0, h2.y) * F.res.y;
      return st;
    }
    lev += select(1.0 + floor(pow(h2.z, U.jumpPow) * (U.Q - 1.0)), m, isRamp);
    x0 += w;
  }
  st.lev = lev;
  return st;
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let T = U.loopN;
  let f = F.frame - T * floor(F.frame / T);
  // the re-cut sweeps across the frame over a few frames
  let fe = f - U.sweep * (0.5 + 0.5 * snoise2(vec2f(p.x * U.sweepFreq, 3.7)));
  var ep = 4u;
  if (fe >= U.E.x) { ep = 0u; }
  if (fe >= U.E.y) { ep = 1u; }
  if (fe >= U.E.z) { ep = 2u; }
  if (fe >= U.E.w) { ep = 3u; }
  if (fe >= U.E4) { ep = 4u; }
  let st = strip(p.x, ep);
  let lev = st.lev - U.Q * floor(st.lev / U.Q);
  let delay = lev * T / U.Q;
  let s = fract((f - delay) / T + U.phase0);
  let rise = U.R * (U.ease * s + (1.0 - U.ease) * s * s);
  var l = clip(p.y + rise);
  if (st.hair > 0.5 && p.y < st.hairEnd) { l = clamp(l * U.hairGain + U.hairAdd, 0.0, 1.0); }
  // the tube's dark top and bottom edges
  l *= smoothstep(U.top.x, U.top.y, p.y) * (1.0 - smoothstep(U.bottom.x, U.bottom.y, p.y));
  return vec4f(vec3f(l), 1.0);
}
