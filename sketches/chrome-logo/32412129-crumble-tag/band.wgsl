// The backing band (arena-32412129): a dark teal band on black whose top and bottom edges crumble into the screen's own
// 32 px squares, a lighter strip under the word. The blocks are the band as data: one 24-bit row mask per block row
// (bit j = the block from x = -4 + 32 j), rows from y = -2 + 32 m for m = 2 … 14, read off the picture by
// measure/blocks.py. The band is full from row 6 to row 10; rows above and below lose blocks as they leave it.

fn bd_rgb(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn bd_pick(v: vec4f, k: i32) -> f32 { return select(select(select(v.x, v.y, k == 1), v.z, k == 2), v.w, k == 3); }
fn bd_row(m: i32) -> f32 {
  if (m < 2 || m > 14) { return 0.0; }
  let k = m - 2;
  if (k < 4) { return bd_pick(U.rA, k); }
  if (k < 8) { return bd_pick(U.rB, k - 4); }
  if (k < 12) { return bd_pick(U.rC, k - 8); }
  return bd_pick(U.rD, k - 12);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = floor(i.pos.xy);
  var c = vec3f(0.0);
  let j = i32(floor((p.x - U.grid.x) / U.grid.z));
  let m = i32(floor((p.y - U.grid.y) / U.grid.z));
  let bits = u32(bd_row(m));
  if (j >= 0 && j < 24 && ((bits >> u32(j)) & 1u) == 1u) { c = bd_rgb(vec3f(12.0, 34.0, 51.0)); }
  if (p.y >= U.strip.x && p.y < U.strip.y) { c = bd_rgb(vec3f(24.0, 56.0, 76.0)); }
  return vec4f(c, 1.0);
}
