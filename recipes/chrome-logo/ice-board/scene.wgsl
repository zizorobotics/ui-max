// arena-32412096: a raytraced board game in space. A 5 x 5 board of chamfered stone tiles, block letters D, A, N, E
// set on it as pieces (the D and the N knocked flat, face up), three ice cubes for full stops. Everything is one distance
// field in the board's own frame (measure/place.py solved it from the picture's two vanishing points: the engine's
// camera has no roll, so the board carries the tilt). Board units: one tile = 1 along x, U.tileZ along z, y up.

fn ib_local(p: vec3f) -> vec3f { let d = p - U.O; return vec3f(dot(d, U.ex), dot(d, U.ey), dot(d, U.ez)); }

fn ib_box3(p: vec3f, b: vec3f) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0); }
fn ib_box2(p: vec2f, b: vec2f) -> f32 { let q = abs(p) - b; return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0); }
// a box with a radius per corner: r = (top-right, bottom-right, top-left, bottom-left)
fn ib_rbox2(p: vec2f, b: vec2f, r4: vec4f) -> f32 {
  let rs = select(r4.zw, r4.xy, p.x > 0.0);
  let rr = select(rs.y, rs.x, p.y > 0.0);
  let q = abs(p) - b + vec2f(rr);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - rr;
}
// a 2D shape (distance d2) extruded to half thickness hz, its edges rounded by r
fn ib_extrude(d2: f32, z: f32, hz: f32, r: f32) -> f32 {
  let w = vec2f(d2 + r, abs(z) - hz + r);
  return min(max(w.x, w.y), 0.0) + length(max(w, vec2f(0.0))) - r;
}

// ---- the block letters, cap height 1, from x = 0 (their widths: D 1.05, A 0.86, N 0.86, E 0.66); strokes 0.2 ----
fn ib_D(p: vec2f) -> f32 {
  let outer = ib_rbox2(p - vec2f(0.525, 0.5), vec2f(0.525, 0.5), vec4f(0.45, 0.45, 0.03, 0.03));
  let hole = ib_rbox2(p - vec2f(0.5, 0.5), vec2f(0.28, 0.3), vec4f(0.22, 0.22, 0.0, 0.0));
  return max(outer, -hole);
}
fn ib_A(p: vec2f) -> f32 {
  let outer = ib_rbox2(p - vec2f(0.43, 0.5), vec2f(0.43, 0.5), vec4f(0.4, 0.0, 0.4, 0.0));
  let arch = ib_rbox2(p - vec2f(0.43, 0.63), vec2f(0.22, 0.16), vec4f(0.16, 0.0, 0.16, 0.0));
  let gap = ib_box2(p - vec2f(0.43, 0.14), vec2f(0.22, 0.2));
  return max(outer, -min(arch, gap));
}
fn ib_N(p: vec2f) -> f32 {
  let s1 = ib_box2(p - vec2f(0.1, 0.5), vec2f(0.1, 0.5));
  let s2 = ib_box2(p - vec2f(0.76, 0.5), vec2f(0.1, 0.5));
  let nrm = normalize(vec2f(1.0, 0.66));
  let diag = max(abs(dot(p - vec2f(0.43, 0.5), nrm)) - 0.1, ib_box2(p - vec2f(0.43, 0.5), vec2f(0.43, 0.5)));
  return min(min(s1, s2), diag);
}
fn ib_E(p: vec2f) -> f32 {
  let stem = ib_box2(p - vec2f(0.1, 0.5), vec2f(0.1, 0.5));
  let top = ib_box2(p - vec2f(0.33, 0.9), vec2f(0.33, 0.1));
  let mid = ib_box2(p - vec2f(0.3, 0.5), vec2f(0.3, 0.095));
  let bot = ib_box2(p - vec2f(0.33, 0.1), vec2f(0.33, 0.1));
  return min(min(stem, top), min(mid, bot));
}

// a standing letter: a = (x, z, dir, h) puts its base line's middle at (x, z), its right along dir (degrees from +x
// toward +z); local (s, t, d): right, up, out of its face
// lean (degrees) tips its top toward its right, in its own plane, about the base line's middle
fn ib_stand(q: vec3f, a: vec4f, lean: f32) -> vec3f {
  let ph = radians(a.z);
  let r = q - vec3f(a.x, 0.0, a.y);
  let s = dot(r, vec3f(cos(ph), 0.0, sin(ph)));
  let lk = radians(lean);
  return vec3f(s * cos(lk) - r.y * sin(lk), s * sin(lk) + r.y * cos(lk), dot(r, vec3f(-sin(ph), 0.0, cos(ph))));
}
// a letter lying face up: its centre at (x, z), its up along dir; local (s, t, d) with d up from its middle
fn ib_flat(q: vec3f, a: vec4f, dep: f32) -> vec3f {
  let ph = radians(a.z);
  let r = q - vec3f(a.x, 0.0, a.y);
  return vec3f(dot(r, vec3f(-sin(ph), 0.0, cos(ph))), dot(r, vec3f(cos(ph), 0.0, sin(ph))), r.y - 0.5 * dep);
}
// a cube c = (x, z, yaw, size) standing on the board
fn ib_cube(q: vec3f, c: vec4f) -> f32 {
  let ph = radians(c.z);
  let r = q - vec3f(c.x, 0.5 * c.w, c.y);
  let l = vec3f(cos(ph) * r.x + sin(ph) * r.z, r.y, -sin(ph) * r.x + cos(ph) * r.z);
  return ib_box3(l, vec3f(0.5 * c.w - U.iceRound)) - U.iceRound;
}

// the ice: four letters and three cubes. Lb = (depth, 0, 0, 0) per letter
fn ib_ice(q: vec3f) -> f32 {
  var d = 1e5;
  {
    let l = ib_flat(q, U.Da, U.Db.x); let h = U.Da.w;
    d = min(d, ib_extrude(ib_D(vec2f(l.x / h + 0.525, l.y / h + 0.5)) * h, l.z, 0.5 * U.Db.x, U.iceRound));
  }
  {
    let l = ib_stand(q, U.Aa, U.Ab.y); let h = U.Aa.w;
    d = min(d, ib_extrude(ib_A(vec2f(l.x / h + 0.43, l.y / h)) * h, l.z, 0.5 * U.Ab.x, U.iceRound));
  }
  {
    let l = ib_flat(q, U.Na, U.Nb.x); let h = U.Na.w;
    d = min(d, ib_extrude(ib_N(vec2f(l.x / h + 0.43, l.y / h + 0.5)) * h, l.z, 0.5 * U.Nb.x, U.iceRound));
  }
  {
    let l = ib_stand(q, U.Ea, U.Eb.y); let h = U.Ea.w;
    d = min(d, ib_extrude(ib_E(vec2f(l.x / h + 0.33, l.y / h)) * h, l.z, 0.5 * U.Eb.x, U.iceRound));
  }
  d = min(d, ib_cube(q, U.c1));
  d = min(d, ib_cube(q, U.c2));
  d = min(d, ib_cube(q, U.c3));
  return d;
}

// the board: a slab of 5 x 5 tiles, every tile's top edge chamfered at 45 degrees toward the seams
fn ib_board(q: vec3f) -> f32 {
  let hz = 2.5 * U.tileZ;
  let slab = ib_box3(q - vec3f(2.5, -0.5 * U.thick, hz), vec3f(2.5, 0.5 * U.thick, hz) - vec3f(U.cham)) - U.cham;
  let gx = abs(q.x - round(q.x));
  let gz = abs(q.z - round(q.z / U.tileZ) * U.tileZ);
  let groove = (q.y + max(U.cham - min(gx, gz), 0.0)) * 0.7071;
  return max(slab, groove);
}

fn map(p: vec3f) -> vec2f {
  let q = ib_local(p);
  var r = vec2f(ib_board(q), 1.0);
  let di = ib_ice(q);
  if (di < r.x) { r = vec2f(di, 2.0); }
  return r;
}
