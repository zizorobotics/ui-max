// arena-205264: a vertical line screen pushed sideways by a drifting noise field, cut to one bit and saved as a gif.
// The lines are the level sets of phase = (x + push(x, y, t) + slide) / period, black where fract(phase) < duty
// (measured: base period 3.03 px, ~165 lines across, black 0.57 of it). Where the push changes faster than 1 px per px
// sideways, the phase folds back: lines pinch, merge, split and close into eyes, like wood grain. The push is two fbm
// fields, a broad bend and a fine kinking one; it wanders on a closed path in noise space over the loop, and the whole
// screen slides a whole number of periods a loop. Coverage from the distance to the band edge over the phase gradient,
// in display values, then snapped to the gif's palette (5, 51, 88 ... 236, 255: steps of 37).

fn push(p_in: vec2f, t: f32) -> f32 {
  // the field drifts down the frame (`vy` px a loop: ~3 px a frame in the gif) while it changes a little in place
  let p = p_in - vec2f(U.vx, U.vy) * t;
  let ang = TAU * t;
  let w = U.wander * vec2f(cos(ang), sin(ang));
  let a = vec3f(p.x * U.fx1 + w.x, p.y * U.fy1, w.y);
  let b = vec3f(p.x * U.fx2 + 7.3 + w.y * 1.3, p.y * U.fy2 - 3.1, w.x * 1.3 + 5.0);
  // the kinks come in patches: a slow mask field opens the fine push where it rises above `gate`
  let m = snoise3(vec3f(p * U.fmask + vec2f(31.0, -17.0), 3.0 + 0.5 * w.x));
  let mask = smoothstep(U.gate, U.gate + 0.35, m);
  return U.amp1 * fbm3(a, 3) + U.amp2 * mask * fbm3(b, 3);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let t = F.phase;
  let ph = (p.x + push(p, t) + U.slide * U.period * t) / U.period;
  let g = max(length(vec2f(dpdx(ph), dpdy(ph))), 1e-4);
  let f = fract(ph);
  // signed distance to the black band [0, duty) in phase units, positive inside
  let din = min(f, U.duty - f);
  let dout = -min(f - U.duty, 1.0 - f);
  let d = select(dout, din, f < U.duty) / g;
  // `sharp` narrows the coverage ramp: the gif's edges are 0.8 px wide (it was resampled, then cut to its palette)
  let cover = clamp(0.5 + d * U.sharp, 0.0, 1.0);
  let v = (1.0 - cover) * 255.0;
  var pal = array<f32, 8>(5.0, 51.0, 88.0, 125.0, 162.0, 199.0, 236.0, 255.0);
  var best = 255.0;
  var bd = 1e9;
  for (var k = 0u; k < 8u; k = k + 1u) {
    let e = abs(pal[k] - v);
    if (e < bd) { bd = e; best = pal[k]; }
  }
  let o = mix(v, best, U.snap) / 255.0;
  return vec4f(srgb_to_linear(vec3f(o)), 1.0);
}
