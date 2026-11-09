// A small moon's surface as a height field (luma = 0.5 + height / unit, height in px): craters of every size by a
// power law (four scales of jittered cells, each cell holding a crater with some probability: many small, few large),
// each a parabolic bowl with a raised rim and a little ejecta, often elongated at a random angle; long parallel grooves
// in bands that wander (Phobos's striations); broad swells. Every loop is a flat 3 x 3 neighbourhood (k < 9).

fn crater(q: vec2f, r: f32, elong: f32, ang: f32) -> f32 {
  let c = cos(ang);
  let s = sin(ang);
  let u = vec2f(c * q.x + s * q.y, -s * q.x + c * q.y);
  let d = length(vec2f(u.x / elong, u.y)) / max(r, 1e-3);
  if (d > 2.4) { return 0.0; }
  // a soft bowl: deepest in the middle, meeting the ground with no kink (the poster's craters have soft walls)
  let w = max(1.0 - d * d, 0.0);
  let bowl = -w * w;
  let rim = U.rim * exp(-((d - 1.0) / 0.24) * ((d - 1.0) / 0.24));
  let ejecta = select(0.0, U.ejecta * exp(-(d - 1.0) * 3.0), d > 1.0);
  return (bowl + rim + ejecta) * r * U.depth;
}

fn crater_layer(p: vec2f, cell: f32, prob: f32, rlo: f32, rhi: f32, salt: f32) -> f32 {
  let g = floor(p / cell);
  var h = 0.0;
  for (var k = 0; k < 9; k++) {
    let cid = g + vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0);
    let a = hash22(cid + vec2f(salt, salt * 1.7));
    if (a.x > prob) { continue; }
    let b = hash22(cid + vec2f(salt * 3.1 + 11.0, salt * 0.7 + 5.0));
    let c = hash22(cid + vec2f(salt * 0.3 + 29.0, salt * 2.3 + 13.0));
    let centre = (cid + 0.2 + 0.6 * b) * cell;
    let r = cell * mix(rlo, rhi, c.x * c.x);
    let elong = 1.0 + U.elong * c.y * c.y;
    h += crater(p - centre, r, elong, a.y * 6.2831853);
  }
  return h;
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy + vec2f(U.seed * 131.0, U.seed * 57.0);
  var h = 0.0;
  h += crater_layer(p, U.cell0, U.prob0, 0.22, 0.42, 1.0);
  h += crater_layer(p, U.cell1, U.prob1, 0.14, 0.40, 2.0);
  h += crater_layer(p, U.cell2, U.prob2, 0.12, 0.36, 3.0);
  h += crater_layer(p, U.cell3, U.prob3, 0.15, 0.36, 4.0);
  // grooves: parallel troughs across a wandering direction, only in bands
  let ang = U.grooveAngle + 3.0 * fbm2(p / 700.0 + vec2f(7.0, 3.0), 2);
  let dir = vec2f(cos(ang), sin(ang));
  let t = dot(p, vec2f(-dir.y, dir.x)) / U.grooveSpacing + 4.0 * fbm2(p / 260.0 + vec2f(1.0, 9.0), 3);
  let trough = 1.0 - abs(sin(t * 3.14159265));
  let band = smoothstep(0.0, 0.35, fbm2(p / 420.0 + vec2f(13.0, 2.0), 3));
  let along = 0.6 + 0.4 * fbm2(vec2f(dot(p, dir) / 90.0, t * 0.5), 2);
  h -= U.groove * band * along * pow(trough, 3.0);
  // broad swells, and the regolith's fine roughness (the relief turns it into grain)
  h += U.swell * fbm2(p / 380.0 + vec2f(3.0, 21.0), 4);
  h += U.rough * fbm2(p / U.roughScale + vec2f(31.0, 7.0), 2);
  return vec4f(vec3f(0.5 + h / U.unit), 1.0);
}
