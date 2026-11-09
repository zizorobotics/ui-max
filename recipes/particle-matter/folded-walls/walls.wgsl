// Thin folded walls on a triangular lattice (arena-1965622), for system/raymarch. A triangular tiling's edges are
// walls; every triangle cell has a height (a clustered mound field, a little random per cell) and every wall rises to
// the taller of the two cells it parts, its top folded (tilted along the wall one way or the other), so the cells read as
// crumpled paper tubes that rise into mounds and lie flat between them. The distance is the walls of the 3 x 3
// parallelogram cells round the point (27 walls, a flat loop), never more than the block's edge, and above the tallest
// wall the march falls straight to it.
const SQ3 = 1.7320508;
// lattice vertex (i, j) -> ground position (x, z): a1 = (1, 0), a2 = (0.5, sqrt(3)/2), times the cell size
fn tri_pos(v: vec2f) -> vec2f { return vec2f(v.x + 0.5 * v.y, v.y * 0.8660254) * U.cell; }
// the reference's clusters, read by eye off the picture: [x, y, radius] in its pixels (500 x 640), where each mound's
// cells stand (a little below where its tubes show, since they rise up the picture), and how tall
fn blob(px: vec2f, c: vec3f, w: f32) -> f32 { let d = (px - c.xy) / c.z; return w * exp(-dot(d, d)); }
fn layout_at(px: vec2f) -> f32 {
  var m = blob(px, vec3f(75.0, 110.0, 75.0), 1.0);
  m += blob(px, vec3f(410.0, 90.0, 70.0), 0.9);
  m += blob(px, vec3f(270.0, 200.0, 60.0), 0.9);
  m += blob(px, vec3f(115.0, 350.0, 65.0), 1.0);
  m += blob(px, vec3f(430.0, 300.0, 70.0), 0.6);
  m += blob(px, vec3f(70.0, 600.0, 90.0), 0.7);
  m += blob(px, vec3f(420.0, 580.0, 90.0), 0.7);
  m += blob(px, vec3f(260.0, 560.0, 80.0), 0.45);
  return m;
}
// the mound field at a ground point: the clusters where the picture has them (the ground point seen through the frame
// camera, U.placed of them), roughened by a noise field, so cells grow tall in clumps and lie flat between (0..1)
fn mound(g: vec2f) -> f32 {
  let w = rot2(g, -U.turn);                      // the lattice is turned on the ground: back to world xz
  let clip = F.viewProj * vec4f(w.x, 0.0, w.y, 1.0);
  let ndc = clip.xy / max(clip.w, 1e-4);
  let px = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * U.picture;
  let n = fbm2(g * U.moundScale + vec2f(U.seed * 3.7, U.seed * 1.3), 3) * 0.5 + 0.5;
  let m = U.placed * layout_at(px) + U.noiseAmt * (n - 0.5);
  return pow(smoothstep(U.moundLo, U.moundHi, m), U.moundPow);
}
// a cell's height: triangle t (0 the lower: v, v+a1, v+a2; 1 the upper: v+a1, v+a1+a2, v+a2) of parallelogram v,
// the mound's at its centre, crumpled by the cell's own random share
fn cell_h(v: vec2f, t: f32) -> f32 {
  let g = tri_pos(v + vec2f(1.0 + t, 1.0 + t) / 3.0);
  let r = hash12(v * vec2f(1.31, 2.17) + vec2f(t * 5.7 + 0.3, U.seed * 7.0));
  return U.base * (0.4 + 1.2 * r) + U.tall * mound(g) * (1.0 - U.crumple + U.crumple * r);
}
// one wall: the vertical slab along the segment a-b (ground xz), half thickness U.thick, as tall as the taller of the
// two cells it parts, its top folded: tilted along the wall one way or the other (s = -1 or 1)
fn wall(q: vec2f, y: f32, a: vec2f, b: vec2f, h: f32, s: f32) -> f32 {
  let ba = b - a;
  let u = clamp(dot(q - a, ba) / dot(ba, ba), 0.0, 1.0);
  let d2 = length(q - a - ba * u) - U.thick;
  let dy = y - h * (1.0 + U.fold * s * (u - 0.5));
  return min(max(d2, dy), 0.0) + length(max(vec2f(d2, dy), vec2f(0.0)));
}
fn fold_sign(v: vec2f, e: f32) -> f32 { return select(-1.0, 1.0, hash12(v * vec2f(3.7, 1.9) + vec2f(e * 2.3, 11.0)) > 0.5); }
fn map(p: vec3f) -> vec2f {
  let floor_d = p.y;
  // above the tallest wall: fall straight down to it
  let top = (U.base * 1.6 + U.tall) * (1.0 + 0.5 * U.fold);
  if (p.y > top + 0.05) { return vec2f(min(floor_d, p.y - top), 1.0); }
  // lattice coordinates of the point (the lattice turned by U.turn on the ground): q = u a1 + v a2
  let q = rot2(p.xz, U.turn);
  let g = q / U.cell;
  let lv = g.y / 0.8660254;
  let lu = g.x - 0.5 * lv;
  let c = floor(vec2f(lu, lv));
  var d = 1e9;
  // the 3 x 3 parallelogram cells round the point: each owns three walls (along a1, along a2, and its diagonal), each
  // wall as tall as the taller of the two cells it parts
  for (var k = 0; k < 9; k++) {
    let v0 = c + vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0);
    let lo = cell_h(v0, 0.0);
    let up = cell_h(v0, 1.0);
    let below = cell_h(v0 - vec2f(0.0, 1.0), 1.0);
    let left = cell_h(v0 - vec2f(1.0, 0.0), 1.0);
    let P0 = tri_pos(v0); let P1 = tri_pos(v0 + vec2f(1.0, 0.0)); let P2 = tri_pos(v0 + vec2f(0.0, 1.0));
    d = min(d, wall(q, p.y, P0, P1, max(lo, below), fold_sign(v0, 0.0)));
    d = min(d, wall(q, p.y, P0, P2, max(lo, left), fold_sign(v0, 1.0)));
    d = min(d, wall(q, p.y, P1, P2, max(lo, up), fold_sign(v0, 2.0)));
  }
  // walls outside the block are at least as far as the block's edge (in the ground plane): never step past it
  let fu = lu - c.x; let fv = lv - c.y;
  let edge = (min(min(fu, 1.0 - fu), min(fv, 1.0 - fv)) + 1.0) * 0.8660254 * U.cell;
  d = min(d, edge);
  // where the walls are low, the slab above them is empty too
  d = max(d, p.y - top);
  if (floor_d < d) { return vec2f(floor_d, 1.0); }
  return vec2f(d, 2.0);
}
