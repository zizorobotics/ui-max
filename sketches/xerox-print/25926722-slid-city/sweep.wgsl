// The drum's exposure on a scanning copier while the original is slid between bar positions (Munari's xerografia
// originale): the light bar runs across the sheet in x, and each column of the copy sees the photograph where it lay
// while the bar passed. The offset o(x) is a list of steps (the photo held still, its top-left at (ox, oy)) joined by
// short slides; over the bar's own width the photo's moves average (ghosts, smears, the white streaks). Outside the
// photograph the copier sees its lid (a mid grey). Output: the exposure as a tone (0 dark .. 1 light, display values).
//
// The photograph is a stand-in (an aerial city: towers with window grids leaning to a vanishing point below,
// setbacks, shadow sides, light streets): the real one is a photograph of Manhattan.

const NSTEP = 6;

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
    // the facade: window grid, a shadow side, a dark roof edge
    let cw = mix(9.0, 13.0, fract(h.x * 7.3));
    let rh = mix(12.0, 16.0, fract(h.y * 5.1));
    let u = fract((dx + w) / cw);
    let v = fract((q.y - roof) / rh);
    // three facade styles: dark windows in a light wall; continuous window columns (pilasters); a dark wall with
    // light windows (prints as a black block with a white grid)
    let style = fract(h2.x * 13.7 + h.y * 3.1);
    let wv = select(U.winV, 0.02, style > 0.55 && style < 0.8);
    let win = select(0.0, 1.0, u > U.winU && u < 1.0 - U.winU && v > wv && v < 1.0 - wv * 0.6);
    let side = select(1.0, U.shadeSide, dx < -w * 0.35);
    var t = mix(light, U.windowTone, win * (0.75 + 0.25 * hash12(floor(vec2f((dx + w) / cw, (q.y - roof) / rh)) + ck)));
    t = select(t, mix(U.darkWall, light, win), style >= U.darkShare);
    t *= side;
    t = select(t, U.roofTone, q.y - roof < 3.0);
    tone = t;
    cov = 1.0;
  }
  return vec2f(tone, cov);
}

fn photo(q0: vec2f) -> f32 {
  // the print's own outline: a rounded rectangle; outside it, the lid
  let half = vec2f(U.PW, U.PH) * 0.5;
  let d = abs(q0 - half) - half + vec2f(U.corner);
  let outside = length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - U.corner;
  if (outside > 0.0) { return U.lid; }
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
  return t;
}

fn offset_at(x: f32) -> vec2f {
  // steps: x where each starts, and the photo's top-left there; slides of `slide` px between them
  var xs = array<f32, NSTEP>(U.x0, U.x1, U.x2, U.x3, U.x4, U.x5);
  var os = array<vec2f, NSTEP>(U.o0, U.o1, U.o2, U.o3, U.o4, U.o5);
  var o = os[0];
  for (var k = 1; k < NSTEP; k++) {
    let t = smoothstep(xs[k] - U.slide * 0.5, xs[k] + U.slide * 0.5, x);
    o = mix(o, os[k], t);
  }
  return o;
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  var e = 0.0;
  let n = 16;
  for (var k = 0; k < n; k++) {
    let s = (f32(k) + 0.5) / f32(n) - 0.5;
    let o = offset_at(p.x + s * U.bar);
    e += photo(p - o);
  }
  e /= f32(n);
  // the drum and toner: a steep, continuous tone curve (analog xerography, no screen): exposure below cutLo prints
  // solid black, above cutHi stays paper; the lid's grey lands in between
  let t = pow(smoothstep(U.cutLo, U.cutHi, e), U.gamma);
  let tone = mix(U.ink, U.paper, t);
  return vec4f(srgb_to_linear(vec3f(tone)), 1.0);
}
