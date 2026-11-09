// 1513761 dash fray: a text-mode screen of dash cells lit by bands that slide down over it.
// The lattice (measured off the gif): row k at y = row0 + k * py; the dashes of row k at x = col0 + drift * k + j * px,
// every row a quarter pitch to the right of the last, the whole lattice sliding one pitch to the right per loop.
// Bands: five slots, each slot's (top, bottom) a keys driver measured off the gif (slot s at the loop's end is where slot
// s + 1 began, so the loop closes). A band's age is s + phase: every per-band noise reads the age, never the slot, so the
// seam is invisible. Tops ragged (fine teeth and big lumps per column); below the bottom the rows come loose: wavy threads
// that spread apart, thin out and dim with depth. Output is grey: the bloom and gradient map after it make glow and cyan.
// Bounded loops only.

// one dash of a row whose centre line is cy and whose dashes start at phase: x = coverage, y = brightness jitter 0..1
fn dashAt(p: vec2f, cy: f32, phase: f32) -> vec2f {
  let j = floor((p.x - phase) / U.px + 0.5);
  let cx = phase + j * U.px;
  let d = max(abs(p.x - cx) - 0.5 * U.dw, abs(p.y - cy) - 0.5 * U.dh);
  let cov = 1.0 - smoothstep(-U.soft, U.soft, d);
  let jit = 0.5 + 0.5 * snoise2(vec2f(cx * 0.83, cy * 0.61));
  return vec2f(cov, jit);
}

// a band's top and bottom at column x: the slot's keyed edges plus teeth and lumps that change with the band's age
fn edgesOf(sv: vec2f, x: f32, age: f32) -> vec2f {
  let ta = age * U.lumpT;
  let teeth = U.ragA * snoise2(vec2f(x * U.ragF, 11.0 + ta * 2.0));
  let lump = U.lumpA * snoise2(vec2f(x * U.lumpF, 31.0 + ta));
  let bot = U.botA * snoise2(vec2f(x * U.botF, 57.0 + ta));
  return vec2f(sv.x + teeth + lump, sv.y + bot);
}

// the loose rows under a band whose bottom at this column is b: row m hangs at depth m*py + c*(m*py)^2 below it,
// waves by a noise that grows with depth, keeps fewer dashes and dims with depth
fn frayAt(p: vec2f, b: f32, age: f32, slide: f32) -> f32 {
  let d = p.y - b;
  if (d < 0.0 || d > U.frayLen * 1.5) { return 0.0; }
  let c = U.spread / U.frayLen;
  let m0 = (-1.0 + sqrt(1.0 + 4.0 * c * d)) / (2.0 * c) / U.py;
  var best = 0.0;
  for (var i = -2; i <= 2; i++) {
    let m = max(1.0, floor(m0 + 0.5) + f32(i));
    let dm = m * U.py;
    let depth = dm + c * dm * dm;
    if (depth > U.frayLen * 1.5) { continue; }
    let g = clamp(depth / U.frayLen, 0.0, 1.0);
    let wave = U.waveA * g * snoise2(vec2f(p.x * U.waveF + m * 1.7, age * U.waveT + m * 3.1));
    let cy = b + depth + wave;
    let dsh = dashAt(p, cy, U.col0 + U.drift * m + slide);
    // which dashes survive: a noise over the dash's place and the band's age (continuous, so the seam stays clean)
    let j = floor((p.x - (U.col0 + U.drift * m + slide)) / U.px + 0.5);
    let cx = U.col0 + U.drift * m + slide + j * U.px;
    let keepN = 0.5 + 0.5 * snoise2(vec2f(cx * U.keepF + m * 5.3, age * 0.9 + m * 0.71));
    let on = select(0.0, 1.0, keepN < mix(U.keep0, U.keep1, g));
    let lum = U.loose * exp(-depth / U.fall) * (1.0 - U.jit * dsh.y);
    best = max(best, dsh.x * on * lum);
  }
  return best;
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  if (p.x < U.scr.x || p.x > U.scr.z || p.y < U.scr.y || p.y > U.scr.w) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let ph = fract(F.frame / U.loopN);
  let slide = U.px * ph;
  // the nearest lattice row and its dash
  let k = floor((p.y - U.row0) / U.py + 0.5);
  let cy = U.row0 + k * U.py;
  let dsh = dashAt(p, cy, U.col0 + U.drift * k + slide);
  var lit = 0.0;
  var rim = 0.0;   // 1 on a band's top row, falling to 0 rimW px down: the bright lip of every band's top
  var fray = 0.0;
  let e0 = edgesOf(U.s0, p.x, ph);
  if (cy >= e0.x && cy <= e0.y) { lit = 1.0; rim = max(rim, 1.0 - clamp((cy - e0.x) / U.rimW, 0.0, 1.0)); }
  fray = max(fray, frayAt(p, e0.y, ph, slide));
  let e1 = edgesOf(U.s1, p.x, 1.0 + ph);
  if (cy >= e1.x && cy <= e1.y) { lit = 1.0; rim = max(rim, 1.0 - clamp((cy - e1.x) / U.rimW, 0.0, 1.0)); }
  fray = max(fray, frayAt(p, e1.y, 1.0 + ph, slide));
  let e2 = edgesOf(U.s2, p.x, 2.0 + ph);
  if (cy >= e2.x && cy <= e2.y) { lit = 1.0; rim = max(rim, 1.0 - clamp((cy - e2.x) / U.rimW, 0.0, 1.0)); }
  fray = max(fray, frayAt(p, e2.y, 2.0 + ph, slide));
  let e3 = edgesOf(U.s3, p.x, 3.0 + ph);
  if (cy >= e3.x && cy <= e3.y) { lit = 1.0; rim = max(rim, 1.0 - clamp((cy - e3.x) / U.rimW, 0.0, 1.0)); }
  fray = max(fray, frayAt(p, e3.y, 3.0 + ph, slide));
  let e4 = edgesOf(U.s4, p.x, 4.0 + ph);
  if (cy >= e4.x && cy <= e4.y) { lit = 1.0; rim = max(rim, 1.0 - clamp((cy - e4.x) / U.rimW, 0.0, 1.0)); }
  fray = max(fray, frayAt(p, e4.y, 4.0 + ph, slide));
  // a lit cell glows full (its band's top rows brighter), an unlit one faintly; the loose threads lie over the dark
  let cell = dsh.x * mix(U.off, U.on * (1.0 - U.jit * dsh.y) * (1.0 + U.rim * rim), lit);
  let l = max(cell, fray * (1.0 - lit));
  return vec4f(vec3f(l), 1.0);
}
