// 3900170 CRT swirl: a synthesizer's swirl on a filmed tube. The colour field is frame 0's, measured coarse (field.png:
// the hue as a saturation-scaled vector in r, g and the value in b, loaded as data), and every hue turns by the measured
// cycle (U.cyc: one turn a loop, a little uneven); over it a ridge raster: lines about 7 px apart in a frame twisted about
// the swirl's centre (more near it) and tilting over the loop (U.turn), warped by a slow noise and broken into elongated
// segments along the lines, which is the fingerprint the swirl's form rides on; all inside the tube's rounded outline
// (tight corners at the top, round ones at the bottom: the set filmed from a little above). TAU comes from the library.

// signed distance to a box from lo to hi with its own corner radius each: r = (top-left, top-right, bottom-right, bottom-left)
fn tubeDist(p: vec2f, lo: vec2f, hi: vec2f, r: vec4f) -> f32 {
  let c = 0.5 * (lo + hi);
  let b = 0.5 * (hi - lo);
  let q0 = p - c;
  var rr = select(r.w, r.z, q0.x > 0.0);
  if (q0.y < 0.0) { rr = select(r.x, r.y, q0.x > 0.0); }
  let q = abs(q0) - b + rr;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - rr;
}

// a hue vector turned by a (radians): its hue moves by a / TAU
fn turned(v: vec2f, a: f32) -> vec2f {
  return vec2f(cos(a) * v.x - sin(a) * v.y, sin(a) * v.x + cos(a) * v.y);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let t = fract(F.frame / U.loopN);
  // the colour field: four measured keys (frames 0, 10, 21, 30), each hue vector turned to now by the cycle since its
  // frame (U.cycK), blended by hat weights over the loop (U.wK): the field drifts off frame 0's and comes back
  let uv = p / F.res;
  let f0 = textureSample(field, linear, uv).rgb;
  let f1 = textureSample(field10, linear, uv).rgb;
  let f2 = textureSample(field21, linear, uv).rgb;
  let f3 = textureSample(field30, linear, uv).rgb;
  let hv = U.wK.x * turned(f0.xy * 2.0 - 1.0, -TAU * (U.cyc - U.cycK.x))
         + U.wK.y * turned(f1.xy * 2.0 - 1.0, -TAU * (U.cyc - U.cycK.y))
         + U.wK.z * turned(f2.xy * 2.0 - 1.0, -TAU * (U.cyc - U.cycK.z))
         + U.wK.w * turned(f3.xy * 2.0 - 1.0, -TAU * (U.cyc - U.cycK.w));
  let fl = vec3f(0.0, 0.0, dot(U.wK, vec4f(f0.z, f1.z, f2.z, f3.z)));
  let s = clamp(length(hv) * U.satK, 0.0, 1.0);
  let hue = fract(atan2(hv.y, hv.x) / TAU + 1.0);
  // the ridges: lines of constant q.y in a frame turned by turn + swirl * exp(-r / swirlR) about the centre
  let d = p - U.c;
  let r = length(d);
  let tw = U.turn + U.swirl * exp(-r / U.swirlR);
  let cs = cos(tw);
  let sn = sin(tw);
  let q = vec2f(cs * d.x - sn * d.y, sn * d.x + cs * d.y);
  let loopv = U.drift * vec2f(cos(TAU * t), sin(TAU * t));
  let w = U.warpA * fbm2(p * U.warpF + loopv, 3);
  let ridge = 0.5 + 0.5 * sin(TAU * (q.y + w) / U.period);
  let seg = 0.5 + 0.5 * sin(TAU * q.x / U.segL + U.segJ * snoise2(p * U.segF + loopv * 2.0));
  let m = pow(ridge, U.sharp) * mix(1.0 - U.segA, 1.0, seg);
  let lum = mix(U.lo, 1.0, m);
  let v = clamp(fl.z * U.gain * lum, 0.0, 1.0);
  // the crests wash toward white (the tube's highlights), the troughs keep the colour
  let rgb = hsv2rgb(vec3f(hue, s * (1.0 - U.wash * m), v));
  // the tube
  let inside = 1.0 - smoothstep(-U.edge, U.edge, tubeDist(p, U.tlo, U.thi, U.radii));
  return vec4f(srgb_to_linear(rgb) * inside, 1.0);
}
