// yascuts: barber's shears hovering over a chequered board, as one distance field. World: y up, the board's top at y = 0.
// The shears are drawn as distance functions (two halves that are one shape mirrored, each a wedge blade, a bent shank
// and a finger ring, turning about a brass screw), not traced from a picture.

fn sc_rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }
fn sc_box3(p: vec3f, b: vec3f) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0); }
fn sc_seg2(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// a 2D shape (distance d2) extruded to half thickness hz, its edges rounded by r
fn sc_extrude(d2: f32, z: f32, hz: f32, r: f32) -> f32 { let w = vec2f(d2 + r, abs(z) - hz + r); return min(max(w.x, w.y), 0.0) + length(max(w, vec2f(0.0))) - r; }

// the shears' own frame: x along the closed blades toward the tips, y across, z the thickness; the screw at the origin
fn sc_local(p: vec3f) -> vec3f {
  var q = p - vec3f(U.at.x, U.lift, U.at.y);
  let a = sc_rot(-radians(U.yaw)) * q.xz; q = vec3f(a.x, q.y, a.y);
  let b = sc_rot(-radians(U.tilt)) * q.yz; q = vec3f(q.x, b.x, b.y);
  let c = sc_rot(-radians(U.roll)) * q.xy; q = vec3f(c.x, c.y, q.z);
  q = q / U.size;
  q.x += U.pivot;
  return q;
}

// one half in the plane: the blade's body above its cutting edge (y >= -lap), the spine falling to the tip; the shank
// bends to y < 0 and ends in the ring. blade = (length, width at the screw, half thickness)
fn sc_half(q2: vec2f, z: f32) -> f32 {
  let L = U.blade.x; let w0 = U.blade.y; let tb = U.blade.z; let wt = 0.02; let lap = 0.05;
  let nrm = normalize(vec2f(w0 - wt, L));
  let spine = dot(q2 - vec2f(0.0, w0), nrm);
  let blade2 = max(max(-(q2.y + lap), spine), max(q2.x - L, -q2.x - 0.14));
  let hz = tb * mix(0.35, 1.0, smoothstep(-lap, w0 * 0.6, q2.y));     // a wedge: thin at the edge
  var d = sc_extrude(blade2, z, hz, 0.004);
  let shank2 = sc_seg2(q2, vec2f(-0.08, 0.05), vec2f(-0.78, -0.23)) - 0.072;
  d = min(d, sc_extrude(shank2, z, tb * 1.2, 0.024));
  let rc = vec2f(-1.06, -0.35);
  let rp = vec2f((q2.x - rc.x) / 1.14, q2.y - rc.y);
  d = min(d, length(vec2f(length(rp) - 0.22, z)) - 0.07);
  return d;
}

// (distance, part): 2 steel, 3 the brass screw
fn sc_shears(p: vec3f) -> vec2f {
  let q = sc_local(p);
  let h = radians(U.open) * 0.5;
  let a2 = sc_rot(-h) * q.xy;
  let b2 = sc_rot(-h) * vec2f(q.x, -q.y);
  let zoff = U.blade.z * 1.06;
  let da = sc_half(a2, q.z - zoff);                                        // the half nearer the viewer
  var db = sc_half(b2, q.z + zoff);                                        // the half behind it
  let tang = sc_seg2(b2, vec2f(-1.27, -0.5), vec2f(-1.5, -0.7)) - 0.048;   // the finger rest on one ring
  db = min(db, sc_extrude(tang, q.z + zoff, U.blade.z * 1.1, 0.024));
  // only: 0 both halves; 1 the near half and the screw alone (the page lays that half over what the shears are
  // about to cut, and the other half under it); 2 the far half alone
  var d = min(da, db);
  if (U.only > 0.5) { d = da; }
  if (U.only > 1.5) { d = db; }
  var r = vec2f(d * U.size, 2.0);
  let screw = sc_extrude(length(q.xy) - 0.1, q.z, zoff * 2.0 + 0.035, 0.015) * U.size;
  if (U.only < 1.5 && screw < r.x) { r = vec2f(screw, 3.0); }
  return r;
}

// the board: a slab of tiles.x by tiles.y tiles, every tile's top edge chamfered toward the seams
fn sc_board(p: vec3f) -> f32 {
  let T = U.tile;
  let half = vec3f(0.5 * U.tiles.x * T, 0.5 * U.thick, 0.5 * U.tiles.y * T);
  let slab = sc_box3(p - vec3f(0.0, -0.5 * U.thick, 0.0), half - vec3f(U.cham)) - U.cham;
  let u = p.x / T + 0.5 * U.tiles.x; let v = p.z / T + 0.5 * U.tiles.y;
  let gx = abs(u - round(u)) * T; let gz = abs(v - round(v)) * T;
  let groove = (p.y + max(U.cham - min(gx, gz), 0.0)) * 0.7071;
  return max(slab, groove);
}

// this piece is the shears alone (the board is kept only so the shared material compiles)
fn map(p: vec3f) -> vec2f {
  var r = vec2f(1e5, 1.0);
  if (U.board > 0.5) { r = vec2f(sc_board(p), 1.0); }
  let s = sc_shears(p);
  if (s.x < r.x) { r = s; }
  return r;
}
