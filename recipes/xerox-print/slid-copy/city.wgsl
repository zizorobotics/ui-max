// The original on the glass: a stand-in aerial photograph of a city (the real one is a photograph of Manhattan),
// drawn in its own pixels with its top-left at 0, 0 (effect/scan-sweep slides it). Towers with window grids leaning to a
// vanishing point below (looking down), setbacks, shadow sides, light streets, traffic in the avenues, the print's own
// uneven light. Written as a display tone (0 dark .. 1 light) for the sweep to average and the drum to cut.

fn tower_layer(q: vec2f, cell: f32, salt: f32, roofLo: f32, roofHi: f32, wlo: f32, whi: f32, light: f32) -> vec2f {
  // returns (tone, coverage) of the towers in this layer at q
  let k = floor(q.x / cell);
  var tone = 1.0;
  var cov = 0.0;
  for (var j = 0; j < 3; j++) {
    let ck = k + f32(j) - 1.0;
    let h = hash22(vec2f(ck, salt));
    if (h.x < U.gap) { continue; }
    let h2 = hash22(vec2f(ck + 31.0, salt * 1.3 + 7.0));
    let cx = (ck + 0.5 + 0.3 * (h2.x - 0.5)) * cell;
    let hw = cell * mix(wlo, whi, h.y) * 0.5;
    let roof = U.PH * mix(roofLo, roofHi, h2.y);
    // a setback: above it the tower is narrower
    let setH = roof + (U.PH - roof) * 0.25;
    let w = select(hw, hw * 0.72, q.y < setH);
    let dx = q.x - cx;
    if (abs(dx) > w || q.y < roof) { continue; }
    // the facade: window grid (or continuous window columns: pilasters), a shadow side, a dark roof edge
    let cw = mix(9.0, 13.0, fract(h.x * 7.3));
    let rh = mix(12.0, 16.0, fract(h.y * 5.1));
    let u = fract((dx + w) / cw);
    let v = fract((q.y - roof) / rh);
    let style = fract(h2.x * 13.7 + h.y * 3.1);
    let wv = select(U.winV, 0.02, style > 0.55 && style < 0.8);
    let win = select(0.0, 1.0, u > U.winU && u < 1.0 - U.winU && v > wv && v < 1.0 - wv * 0.6);
    let side = select(1.0, U.shadeSide, dx < -w * 0.35);
    var t = mix(light, U.windowTone, win * (0.75 + 0.25 * hash12(floor(vec2f((dx + w) / cw, (q.y - roof) / rh)) + ck)));
    t *= side;
    t = select(t, U.roofTone, q.y - roof < 3.0);
    tone = t;
    cov = 1.0;
  }
  return vec2f(tone, cov);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let q0 = i.pos.xy;
  let half = vec2f(U.PW, U.PH) * 0.5;
  // looking down: the towers lean toward a vanishing point below the photograph
  let vpy = U.PH * U.vanish;
  let s = (vpy - q0.y) / vpy;
  let q = vec2f(half.x + (q0.x - half.x) / max(s, 0.2), q0.y);
  var t = U.street + 0.06 * fbm2(q / 40.0, 2);
  // the avenues' traffic: small dark cars in lanes running down the picture
  let lane = fract(q.x / 23.0);
  let car = hash12(floor(vec2f(q.x / 23.0, q.y / 19.0)) + vec2f(5.0, 1.0));
  let avenue = abs(fract(q.x / U.avenueEvery + 0.37) - 0.5) * U.avenueEvery < U.avenueHalf;
  t = select(t, U.carTone, avenue && lane > 0.3 && lane < 0.62 && fract(q.y / 19.0) < 0.55 && car > 1.0 - U.cars);
  let far = tower_layer(q, 70.0, 3.0, 0.0, 0.45, 0.55, 0.9, U.farLight);
  t = mix(t, far.x, far.y);
  let low = tower_layer(q + vec2f(71.0, 0.0), 120.0, 5.0, 0.3, 0.95, 0.7, 1.0, U.nearLight);
  t = mix(t, low.x, low.y);
  let near = tower_layer(q + vec2f(37.0, 0.0), 230.0, 9.0, 0.12, 0.6, 0.45, 0.8, U.nearLight);
  t = mix(t, near.x, near.y);
  // the photograph's own light: patches where the copy will burn out white and patches where the grids hold
  t += U.burn * fbm2(q / U.burnScale + vec2f(17.0, 4.0), 3);
  return vec4f(vec3f(t), 1.0);
}
