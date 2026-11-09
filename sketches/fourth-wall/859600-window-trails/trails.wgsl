// 859600 window trails: a desktop that never repaints. One small window is dragged anticlockwise round a closed path;
// every screen refresh left a copy where it was, so the path holds K copies a lap at fixed places (dphi apart) and each
// pixel shows the most recent copy that covers it: the live window, then copy j_now, j_now - 1, ... back one lap (the
// lap before is already on the screen at frame 0). Which edge of the older copies stays visible turns with the drag's
// direction (right edges on top, title bars down the left, left edges along the bottom), so a flat box stacks into a
// twisted ribbon. Under it a stand-in editor (code lines as short grey dashes, a second small window, the dark band of
// the desk); grey levels are the gif's. Bounded loop (K <= 400) with an early exit.

// the path of the window's centre: a superellipse round pc (radii rx, ry, exponent pathN) in polar form, so the copies
// stay evenly spaced (the |cos|^(2/n) form has an infinite slope at the axes and spreads them there); phi anticlockwise
fn pathAt(phi: f32) -> vec2f {
  let c = cos(phi);
  let s = sin(phi);
  let r = pow(pow(abs(c) / U.rx, U.pathN) + pow(abs(s) / U.ry, U.pathN), -1.0 / U.pathN);
  return U.pc + r * vec2f(c, -s);
}

// the window's grey at lp (px from its top-left), or -1 outside: outline (lighter on the left and top, dark on the right
// and bottom), frame, title bar with three marks and its line, the black pane with a darker rim
fn windowShade(lp: vec2f) -> f32 {
  let w = U.win.x;
  let h = U.win.y;
  if (lp.x < 0.0 || lp.y < 0.0 || lp.x >= w || lp.y >= h) { return -1.0; }
  if (lp.x >= w - 1.0 || lp.y >= h - 1.0) { return U.dark; }
  if (lp.x < 1.0 || lp.y < 1.0) { return U.mid; }
  if (lp.x >= U.pane.x && lp.x < U.pane.z && lp.y >= U.pane.y && lp.y < U.pane.w) {
    let rim = lp.x < U.pane.x + 1.0 || lp.x >= U.pane.z - 1.0 || lp.y < U.pane.y + 1.0 || lp.y >= U.pane.w - 1.0;
    return select(U.paneL, U.paneRim, rim);
  }
  if (lp.y >= U.pane.y - 1.0 && lp.y < U.pane.y) { return U.mid; }
  if (lp.y >= 3.0 && lp.y < 6.0 && lp.x >= U.marks.x && lp.x < U.marks.x + 3.0 * U.marks.y) {
    if (fract((lp.x - U.marks.x) / U.marks.y) < 0.4) { return U.markL; }
  }
  return U.frameL;
}

// the stand-in editor behind: paper with the filmed screen's falloff, code lines at the left, the second small window,
// the dark band at the bottom
fn background(p: vec2f) -> f32 {
  let q = (p / F.res - vec2f(0.55, 0.45)) * 2.0;
  var l = U.paper * (1.0 - U.vig * dot(q, q));
  if (p.x < U.codeX && p.y > U.code.x && p.y < U.code.z) {
    let row = floor((p.y - U.code.x) / U.code.y);
    let fy = p.y - U.code.x - row * U.code.y;
    let on = hash12(vec2f(row, 1.3)) > 0.25;
    let indent = 4.0 + floor(hash12(vec2f(row, 7.1)) * 3.0) * 7.0;
    let len = (0.15 + 0.75 * hash12(vec2f(row, 3.7))) * (U.codeX - indent);
    let glyph = hash12(vec2f(floor(p.x / 3.0), row)) > 0.25;
    if (on && glyph && fy < 2.0 && p.x > indent && p.x < indent + len) { l = mix(l, U.ink, 0.75); }
  }
  let sw = U.small;
  if (p.x >= sw.x && p.x < sw.z && p.y >= sw.y && p.y < sw.w) {
    let lp = p - sw.xy;
    let ex = sw.z - sw.x;
    let ey = sw.w - sw.y;
    l = U.smallL;
    if (lp.y < 8.0) { l = U.frameL; }
    if (lp.x < 1.0 || lp.y < 1.0 || lp.x >= ex - 1.0 || lp.y >= ey - 1.0 || (lp.y >= 8.0 && lp.y < 9.0)) { l = U.mid; }
  }
  if (p.y > U.band) { l = U.bandL; }
  return l;
}

// the drag's pace round the lap: copies sit at even steps of u, at angle phi = u + pace * sin(u - paceAt), so they lie
// farther apart where the drag ran fast (around paceAt) and show their panes there, closer where it was slow
fn paced(u: f32) -> f32 { return u + U.pace * sin(u - U.paceAt); }

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  var l = background(p);
  let K = U.K;
  let du = TAU / K;
  // the live window on top, then the copies back one lap
  var hit = windowShade(p - (pathAt(U.phi) - 0.5 * U.win));
  if (hit < 0.0) {
    // u of the live window: invert paced() by Newton steps
    var u = U.phi;
    for (var n = 0; n < 5; n++) { u = u - (paced(u) - U.phi) / (1.0 + U.pace * cos(u - U.paceAt)); }
    let jNow = floor(u / du);
    for (var k = 0u; k < 400u; k++) {
      if (f32(k) >= K) { break; }
      let s = windowShade(p - (pathAt(paced((jNow - f32(k)) * du)) - 0.5 * U.win));
      if (s >= 0.0) { hit = s; break; }
    }
  }
  if (hit >= 0.0) { l = hit; }
  return vec4f(srgb_to_linear(vec3f(l)), 1.0);
}
