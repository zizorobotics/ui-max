// Ice Board, the game (from arena-32412096's scene): one distance field in the board's own frame. y is up, one tile is 1,
// the board spans 0..U.board on x and z with its top at y = 0. On it: up to twelve ice blocks, each a cube turned about
// the vertical, and the blocky character. game.js writes every moving thing into U each frame; nothing here recompiles.

fn ib_box3(p: vec3f, b: vec3f) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0); }

// the board: a slab of square tiles, every tile's top edge chamfered at 45 degrees toward the seams
fn ib_board(q: vec3f) -> f32 {
  let h = 0.5 * U.board;
  let slab = ib_box3(q - vec3f(h, -0.5 * U.thick, h), vec3f(h, 0.5 * U.thick, h) - vec3f(U.cham)) - U.cham;
  let gx = abs(q.x - round(q.x));
  let gz = abs(q.z - round(q.z));
  let groove = (q.y + max(U.cham - min(gx, gz), 0.0)) * 0.7071;
  return max(slab, groove);
}

// a block: a = (x, y, z, half its edge), cs = the cosine and sine of its turn about the vertical. Half 0: an empty slot.
fn ib_block(q: vec3f, a: vec4f, cs: vec2f) -> f32 {
  if (a.w < 0.004) { return 1e5; }
  let d = q - a.xyz;
  let l = vec3f(cs.x * d.x + cs.y * d.z, d.y, -cs.y * d.x + cs.x * d.z);
  let r = min(U.iceRound, a.w * 0.3);
  return ib_box3(l, vec3f(a.w - r)) - r;
}
// the twelve slots, written out (this GPU's compiler wants flat code, and a uniform vector is not indexed at run time)
fn ib_blocks(q: vec3f) -> f32 {
  var d = ib_block(q, U.b0, U.r0.xy);
  d = min(d, ib_block(q, U.b1, U.r0.zw));
  d = min(d, ib_block(q, U.b2, U.r1.xy));
  d = min(d, ib_block(q, U.b3, U.r1.zw));
  d = min(d, ib_block(q, U.b4, U.r2.xy));
  d = min(d, ib_block(q, U.b5, U.r2.zw));
  d = min(d, ib_block(q, U.b6, U.r3.xy));
  d = min(d, ib_block(q, U.b7, U.r3.zw));
  d = min(d, ib_block(q, U.b8, U.r4.xy));
  d = min(d, ib_block(q, U.b9, U.r4.zw));
  d = min(d, ib_block(q, U.b10, U.r5.xy));
  d = min(d, ib_block(q, U.b11, U.r5.zw));
  return d;
}

// ---- the character: six boxes. Feet at U.P.xyz, facing (cos, sin) = U.Pr.xy, squashed along its height by U.Pr.z ----
// its own frame: x to its right, y up, z forward; 0.62 tall
fn ib_char_local(q: vec3f) -> vec3f {
  let d = q - U.P.xyz;
  return vec3f(-U.Pr.y * d.x + U.Pr.x * d.z, d.y / U.Pr.z, U.Pr.x * d.x + U.Pr.y * d.z);
}
// a limb: a box of half size b hanging from the pivot pv, swung forward about the body's x axis by the angle whose
// cosine and sine are cs
fn ib_limb(l: vec3f, pv: vec3f, b: vec3f, cs: vec2f) -> f32 {
  let d = l - pv;
  let r = vec3f(d.x, cs.x * d.y - cs.y * d.z, cs.y * d.y + cs.x * d.z);
  return ib_box3(r + vec3f(0.0, b.y, 0.0), b - vec3f(U.charRound)) - U.charRound;
}
// U.pose = (cos, sin) of the left leg's swing, then of the left arm's; U.pose2.xy = +1 when the right limb swings with
// its left twin (a jump), -1 when against it (a walk)
fn ib_char(q: vec3f) -> f32 {
  let l = ib_char_local(q);
  let k = min(U.Pr.z, 1.0);
  let bound = length(l - vec3f(0.0, 0.31, 0.0)) - 0.47;
  if (bound > 0.15) { return bound * k; }
  let legR = vec2f(U.pose.x, U.pose.y * U.pose2.x);
  let armR = vec2f(U.pose.z, U.pose.w * U.pose2.y);
  var d = ib_box3(l - vec3f(0.0, 0.335, 0.0), vec3f(0.11, 0.115, 0.062) - vec3f(U.charRound)) - U.charRound;
  d = min(d, ib_box3(l - vec3f(0.0, 0.545, 0.0), vec3f(0.078, 0.075, 0.078) - vec3f(U.charRound)) - U.charRound);
  d = min(d, ib_limb(l, vec3f(-0.057, 0.22, 0.0), vec3f(0.045, 0.11, 0.05), U.pose.xy));
  d = min(d, ib_limb(l, vec3f(0.057, 0.22, 0.0), vec3f(0.045, 0.11, 0.05), legR));
  d = min(d, ib_limb(l, vec3f(-0.15, 0.435, 0.0), vec3f(0.034, 0.1, 0.04), U.pose.zw));
  d = min(d, ib_limb(l, vec3f(0.15, 0.435, 0.0), vec3f(0.034, 0.1, 0.04), armR));
  return d * k;
}

// everything made of ice (the material marches through it)
fn ib_ice(q: vec3f) -> f32 { return min(ib_blocks(q), ib_char(q)); }

// ids: 1 the board, 2 a block, 3 the character
fn map(p: vec3f) -> vec2f {
  var r = vec2f(ib_board(p), 1.0);
  let db = ib_blocks(p);
  if (db < r.x) { r = vec2f(db, 2.0); }
  let dc = ib_char(p);
  if (dc < r.x) { r = vec2f(dc, 3.0); }
  return r;
}
