// The field's two washes, as coverage for paper's three inks (multiplied into the masks drawn before it):
//   r = the blue wash, even, carrying the brush's load;
//   g = a warm grey wash over it, its density D(x, y) thick at the top right and thinning to the bottom left, pooled in
//       a narrow line under the stripe, thin along the left and bottom edges (fitted on the reference's smoothed log
//       colour, measure/fit.py: a cubic in u, v plus three edge exponentials), times the same load;
//   b = the cream band's load.
// The load: horizontal strokes (along x across), broad pools, and a few vertical drags of the wide brush (columns that
// stay light or dark the whole height). 1 = the wash as measured.

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = i.pos.xy;
  let p = px + vec2f(U.seed * 37.0, U.seed * 11.0);
  let strokes = fbm2(p / vec2f(U.along, U.across), 3);
  let pools = fbm2(p / U.pool + vec2f(17.0, 3.0), 3);
  // a few drags, not a corrugation: the noise's peaks only (signed power), fading in and out along the drag
  let dn = fbm2(vec2f(p.x / U.dragWide, p.y / U.dragLong) + vec2f(5.0, 9.0), 3);
  let drags = sign(dn) * pow(abs(dn) * U.dragGain, U.dragPow);
  let fine = fbm2(p / U.fineScale + vec2f(41.0, 23.0), 2);
  // the brush started at the left edge: both washes thin out over the last few px, the gesso shows
  let rim = 1.0 - U.rim * exp(-(px.x - U.x0) / U.wRim);
  let m = max((1.0 + U.load * strokes + U.blot * pools + U.drag * drags + U.fine * fine) * rim, 0.0);
  let u = px.x * F.invRes.x;
  let v = px.y * F.invRes.y;
  var d = U.d0 + U.du * u + U.dv * v + U.duu * u * u + U.duv * u * v + U.dvv * v * v + U.duuu * u * u * u + U.dvvv * v * v * v;
  d += U.dLeft * exp(-(px.x - U.x0) / U.wLeft);
  d += U.dTop * exp(-max(px.y - U.y0, 0.0) / U.wTop);
  d += U.dBottom * exp(-(U.y1 - px.y) / U.wBottom);
  // the brush's last load ran out in the top right corner: the grey pooled thicker there
  d += U.dCorner * exp(-(U.x1 - px.x) / U.wCornerX) * exp(-max(px.y - U.y0, 0.0) / U.wCornerY);
  d = max(d * U.grey, U.dMin);
  return vec4f(m, d * (1.0 + U.greyLoad * (m - 1.0)), 1.0 + U.cream * (m - 1.0), 1.0);
}
