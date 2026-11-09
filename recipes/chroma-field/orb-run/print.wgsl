// orb-run: orb-bleed's chemigram shader with every number a param, fitted to the reference by measure/twin.py.
// Three dyes released from one capsule (an orb and the run below it) reach out by different amounts, the reach growing
// down the run; colour = the emulsion times exp(-sum of density x absorbance) (Beer-Lambert).
fn ucap(pin: vec2f, r1: f32, r2: f32, h: f32) -> f32 {
  let p = vec2f(abs(pin.x), pin.y);
  let b = (r1 - r2) / h;
  let a = sqrt(max(1.0 - b * b, 1e-6));
  let k = dot(p, vec2f(-b, a));
  if (k < 0.0) { return length(p) - r1; }
  if (k > a * h) { return length(p - vec2f(0.0, h)) - r2; }
  return dot(p, vec2f(a, b)) - r1;
}
fn cov(d: f32, s: f32) -> f32 { return 1.0 - smoothstep(-s, s, d); }
// a brush stroke's footprint across x: 1 inside [a, b], a 3 px soft side
fn span(x: f32, a: f32, b: f32) -> f32 { return smoothstep(a - 1.5, a + 1.5, x) * (1.0 - smoothstep(b - 1.5, b + 1.5, x)); }
// the emulsion's brushed lower edge: each vertical stroke of a flat brush ends at its own height (measured, edge.py),
// later strokes over earlier ones; the bristles leave a ragged row of teeth
fn brushEdge(x: f32) -> f32 {
  var e = U.edgeOut;
  e = mix(e, U.st0.z, span(x, U.st0.x, U.st0.y));
  e = mix(e, U.st1.z, span(x, U.st1.x, U.st1.y));
  e = mix(e, U.st2.z, span(x, U.st2.x, U.st2.y));
  e = mix(e, U.st3.z, span(x, U.st3.x, U.st3.y));
  e = mix(e, U.st4.z, span(x, U.st4.x, U.st4.y));
  return e + U.teeth * fbm2(vec2f(x * U.teethF, 7.0), 2);
}
// where each stroke's pink stops (the brush ran out of dye above the emulsion's own end): y of the end, and the share
// of pink left below it, stroke by stroke (measure/brush.py)
fn pinkEnd(x: f32) -> vec2f {
  var e = vec2f(U.pinkOut, 0.0);
  e = mix(e, U.pk0.zw, span(x, U.pk0.x, U.pk0.y));
  e = mix(e, U.pk1.zw, span(x, U.pk1.x, U.pk1.y));
  e = mix(e, U.pk2.zw, span(x, U.pk2.x, U.pk2.y));
  e = mix(e, U.pk3.zw, span(x, U.pk3.x, U.pk3.y));
  e = mix(e, U.pk4.zw, span(x, U.pk4.x, U.pk4.y));
  e = mix(e, U.pk5.zw, span(x, U.pk5.x, U.pk5.y));
  e = mix(e, U.pk6.zw, span(x, U.pk6.x, U.pk6.y));
  return vec2f(e.x + U.pinkTeeth * fbm2(vec2f(x * U.teethF, 19.0), 2), e.y);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let P = i.uv * U.size;
  let y = P.y;
  let g = max(y - U.y0, 0.0);
  let gB = smoothstep(U.y0 - 20.0, U.y0 + 60.0, y);
  let wob = fbm2(P * 0.035, 4);
  let d = ucap(P - U.c, U.r1, U.r2, U.h) + wob * 0.4;
  let sK = U.sK.x + U.sK.y * g;
  let sB = U.sB.x + U.sB.y * g;
  let sM = U.sM.x + U.sM.y * g;
  let K = cov(d + min(U.kIn * g, U.kMax), sK) * (1.0 - smoothstep(U.kFade.x, U.kFade.y, y));
  let hide = 1.0 - 0.9 * K;
  let B = gB * hide * (U.bAmt * cov(d - U.offB * sB, sB) + U.bHaze * cov(d - U.bHazeD.x, U.bHazeD.y))
        * (1.0 - smoothstep(U.bFade.x, U.bFade.y, y));
  let streak = 0.5 + 0.5 * fbm2(vec2f(P.x * 0.08, P.y * 0.02), 3);
  let band = smoothstep(U.rect.x, U.rect.x + 30.0, P.x) * (1.0 - smoothstep(U.rect.z - 30.0, U.rect.z, P.x));
  let pool = U.pool * smoothstep(U.poolY.x, U.poolY.y, y) * band
           * (0.35 + 0.65 * exp(-abs(P.x - U.c.x) / U.poolW)) * (0.55 + 0.45 * streak);
  // the pink is laid by the brush: it stops at each stroke's end (a share may stay below), pools just above the end,
  // and shows the bristles' streaks along the brush's travel (down) in the last few px before the end
  let pe = pinkEnd(P.x);
  let above = 1.0 - smoothstep(pe.x - U.pinkSoft, pe.x + U.pinkSoft, y);
  let toEnd = max(pe.x - y, 0.0);
  let bristle = 1.0 + U.bristle * fbm2(vec2f(P.x * U.bristleF.x, P.y * U.bristleF.y), 3)
              * (1.0 - smoothstep(U.bristleL.y, U.bristleL.x, toEnd));
  let laid = (above * (1.0 + U.endPool * exp(-toEnd / U.endPoolW)) + (1.0 - above) * pe.y) * bristle;
  let M = (U.mAmt * smoothstep(U.mGate.x, U.mGate.y, y) * cov(d - U.offM * sM, sM)
        + U.haze * smoothstep(U.hazeY.x, U.hazeY.y, y) * cov(d - U.mHazeD.x, U.mHazeD.y) + pool) * hide * laid;
  // the fastest component of the blue: a thin cyan front just outside the run (red absorbed only), stronger on the
  // side the sheet was tipped toward
  let sC = U.sC.x + U.sC.y * g;
  let side = 1.0 - U.cSide * tanh((P.x - U.c.x) / 8.0);
  let C = gB * U.cAmt * side * cov(d - U.cOff, sC) * (1.0 - smoothstep(U.cFade.x, U.cFade.y, y));
  let edgeY = brushEdge(P.x);
  let inside = step(U.rect.x, P.x) * step(P.x, U.rect.z) * step(U.rect.y, P.y)
             * (1.0 - smoothstep(edgeY - U.edgeSoft, edgeY + U.edgeSoft, y));
  // the watercolour sheet's fibre, plain on the bare border, mostly hidden under the smooth emulsion
  let fib = 1.0 + U.fibre * fbm2(P * 0.45, 3) * (1.0 - 0.7 * inside);
  let paper = mix(U.border, U.cream, inside) * fib;
  let od = (K * U.epsK + B * U.epsB + M * U.epsM + C * U.epsC) * inside;
  let grain = (rand1(u32(P.x) * 1973u + u32(P.y) * 9277u + 17u) - 0.5) * U.grain;
  return vec4f(max(paper * exp(-od) * (1.0 + grain), vec3f(0.0)), 1.0);
}
