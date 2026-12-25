// yascuts: a barber's pole, the site's one loading sign. A striped glass column between two chrome caps with a knob on
// top. World: y up, the pole's middle at the origin.

fn bp_caps(p: vec3f) -> f32 {
  let a = length(vec3f(p.x, (abs(p.y) - 0.74) * 1.5, p.z)) - 0.31;     // the two caps: flattened balls
  let k = length(p - vec3f(0.0, 1.02, 0.0)) - 0.12;                     // the knob
  let foot = max(length(p.xz) - 0.2, abs(p.y + 1.0) - 0.06);            // a foot under the lower cap
  return min(min(a, k), foot);
}
fn map(p: vec3f) -> vec2f {
  let col = max(length(p.xz) - 0.25, abs(p.y) - 0.7);
  var r = vec2f(col, 1.0);
  let c = bp_caps(p);
  if (c < r.x) { r = vec2f(c, 2.0); }
  return r;
}
