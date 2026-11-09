// ribbons: a band round each mouse path, coloured by (arc length, signed distance across the path). Appended by build.py
// after the generated tables (PTS: x, y, arc length; RIB: start, count, kind, session | half width, length, draw t0, t1).

fn tape_color(u: f32) -> vec3f {
  let x = fract(u);
  var c = TAPE[0].xyz;
  for (var k = 1u; k < 5u; k++) {
    let a = TAPE[k - 1u];
    let b = TAPE[k];
    if (x >= a.w && x <= b.w) { c = mix(a.xyz, b.xyz, (x - a.w) / max(b.w - a.w, 1e-4)); }
  }
  return c;
}

// the text strip set into the strips layer, read at a band position: arc (px along the path) and s (px across, + toward
// the letters' tops: the left of travel), scaled so the cap height fills 0.69 of the band
fn strip_ink(arc: f32, s: f32, half: f32, y0: f32, y1: f32, x0: f32, x1: f32, period: f32) -> f32 {
  let k = (2.0 * half * 0.69) / (y1 - y0);
  let u = fract(arc / (period * k)) * period;
  let x = x0 - 0.5 * (period - (x1 - x0)) + u;
  let y = 0.5 * (y0 + y1) - s / k;
  let inside = x >= x0 - 2.0 && x <= x1 + 2.0 && y >= y0 - 2.0 && y <= y1 + 2.0;
  let a = textureSampleLevel(strips, linear, vec2f(x, y) / F.res, 0.0).a;
  return select(0.0, a, inside);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let fr = u32(F.frame + 0.5) % 149u;
  var out = vec4f(0.0);
  for (var r = 0u; r < NRIB; r++) {
    let h0 = RIB[2u * r];
    let h1 = RIB[2u * r + 1u];
    let start = u32(h0.x);
    let n = u32(h0.y);
    let kind = h0.z;
    let half = h1.x;
    let total = h1.y;
    var t = 0.0;
    var shown = false;
    if (h0.w < 0.5) { t = f32((fr + 38u) % 149u); shown = t <= 100.0; }      // session A: frames 111..148, 0..62
    else { t = f32(fr) - 66.0; shown = t >= 0.0 && t <= 44.0; }              // session B: frames 66..110
    if (!shown) { continue; }
    var drawn = total;
    if (h1.z >= 0.0 && h1.w > h1.z) { drawn = total * clamp((t - h1.z) / (h1.w - h1.z), 0.0, 1.0); }
    if (drawn < 0.5) { continue; }
    var best = 1e9;
    var bs = 0.0;
    var barc = 0.0;
    var cut = false;
    for (var k = 0u; k + 1u < n; k++) {
      let a = PTS[start + k];
      let b = PTS[start + k + 1u];
      if (a.z >= drawn) { break; }
      var bb = b.xy;
      var bz = b.z;
      if (b.z > drawn) { let q = (drawn - a.z) / max(b.z - a.z, 1e-4); bb = mix(a.xy, b.xy, q); bz = drawn; }
      let ab = bb - a.xy;
      let ll = max(dot(ab, ab), 1e-6);
      let tt = dot(p - a.xy, ab) / ll;
      let tc = clamp(tt, 0.0, 1.0);
      let d = length(p - (a.xy + ab * tc));
      if (d < best) {
        best = d;
        let z = ab.x * (p.y - a.y) - ab.y * (p.x - a.x);
        bs = select(-d, d, z < 0.0);                                            // + on the left of travel (y down)
        barc = a.z + (bz - a.z) * tc;
        // butt ends: nearest to where the mouse went down (before it) or to where it is now (past it): no band
        cut = (k == 0u && tt < 0.0) || ((bz >= drawn - 1e-3 || k + 2u >= n) && tt > 1.0);
      }
    }
    if (best > half + 1.0 || cut) { continue; }
    let cov = clamp(half - best + 0.5, 0.0, 1.0);
    let phase = PHASE[r];
    var col = WHITE;
    if (kind < 0.5) {
      col = mix(WHITE, BLACK, strip_ink(barc + phase, bs, half, ST_Y0, ST_Y1, ST_X0, ST_X1, ST_P));
    } else if (kind < 1.5) {
      col = mix(BLACK, WHITE, strip_ink(barc + phase, bs, half, SH_Y0, SH_Y1, SH_X0, SH_X1, SH_P));
    } else if (kind < 2.5) {
      let v = bs + half;
      let w = fract(v / STRIPE_P);
      let dist = abs(w - 0.5 * STRIPE_DUTY) * STRIPE_P;
      let ink = clamp(0.5 * STRIPE_DUTY * STRIPE_P - dist + 0.5, 0.0, 1.0);
      col = mix(WHITE, BLACK, ink);
    } else {
      col = tape_color((barc + phase) / TAPE_P);
    }
    out = vec4f(col * cov, cov) + out * (1.0 - cov);
  }
  return out;
}
