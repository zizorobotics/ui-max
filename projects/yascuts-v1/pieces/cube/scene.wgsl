// yascuts: one tile of the chequered floor, and the cube that rises out of it. World: y up, the tile's top at y = 0.
// U.rise 0 → 1 lifts the cube from inside the tile to its hover; it turns a quarter as it comes (a cube looks the same
// every quarter turn, so the idle spin loops).

fn cb_rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }
fn cb_box3(p: vec3f, b: vec3f) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0); }

fn cb_tile(p: vec3f) -> f32 {
  let half = vec3f(0.5 * U.tile, 0.5 * U.thick, 0.5 * U.tile);
  let slab = cb_box3(p - vec3f(0.0, -0.5 * U.thick, 0.0), half - vec3f(U.cham)) - U.cham;
  // the well the cube comes out of: a square hole that closes as the cube leaves (it is the tile's own middle)
  return slab;
}

fn cb_cube(p: vec3f) -> f32 {
  let s = 0.5 * U.size;
  let y = mix(-s - 0.02, s + U.hover, U.rise) + U.bob;
  var q = p - vec3f(0.0, y, 0.0);
  let a = cb_rot(-radians(U.turn)) * q.xz; q = vec3f(a.x, q.y, a.y);
  return cb_box3(q, vec3f(s - U.round)) - U.round;
}

fn map(p: vec3f) -> vec2f {
  var r = vec2f(cb_tile(p), 1.0);
  let c = cb_cube(p);
  // below the tile's top the cube is still inside the stone: only what has come out exists
  let out = max(c, -p.y);
  if (out < r.x) { r = vec2f(out, 2.0); }
  return r;
}
