// yascuts: a barber's spray bottle, held tilted so its nozzle points down and to the left. One distance field: a steel
// can with a domed shoulder, a neck, a brass collar, a dark head with a brass nozzle, and a trigger that swings in
// when pulled (U.pull 0 → 1). The bottle's own frame: y up its axis, the nozzle toward -x.

fn sb_rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }
fn sb_box(p: vec3f, b: vec3f, r: f32) -> f32 { let q = abs(p) - b + vec3f(r); return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
// a cylinder along y: radius r, half height h, its rims rounded by e
fn sb_cyl(p: vec3f, r: f32, h: f32, e: f32) -> f32 {
  let d = vec2f(length(p.xz) - r + e, abs(p.y) - h + e);
  return min(max(d.x, d.y), 0.0) + length(max(d, vec2f(0.0))) - e;
}
fn sb_local(p: vec3f) -> vec3f {
  var q = p - vec3f(U.at.x, U.at.y, 0.0);
  let a = sb_rot(-radians(U.tilt)) * q.xy; q = vec3f(a.x, a.y, q.z);
  let b = sb_rot(-radians(U.yaw)) * q.xz; q = vec3f(b.x, q.y, b.y);
  return q;
}

// (distance, part): 1 the steel can, 2 the dark head and trigger, 3 brass
fn map(p: vec3f) -> vec2f {
  let q = sb_local(p);
  let can = sb_cyl(q - vec3f(0.0, -0.55, 0.0), 0.42, 0.55, 0.08);
  let dome = (length(q / vec3f(0.42, 0.3, 0.42)) - 1.0) * 0.3;
  let neck = sb_cyl(q - vec3f(0.0, 0.36, 0.0), 0.15, 0.13, 0.02);
  var r = vec2f(min(min(can, max(dome, -q.y)), neck), 1.0);

  let head = sb_box(q - vec3f(-0.1, 0.77, 0.0), vec3f(0.36, 0.15, 0.17), 0.05);
  let pv = q - vec3f(-0.27, 0.62, 0.0);
  let swing = radians(mix(-22.0, 7.0, U.pull));       // the trigger's lower end is forward at rest, in at the pull
  let t2 = sb_rot(-swing) * pv.xy;
  let trigger = sb_box(vec3f(t2.x, t2.y + 0.27, pv.z), vec3f(0.05, 0.27, 0.075), 0.03);
  let dark = min(head, trigger);
  if (dark < r.x) { r = vec2f(dark, 2.0); }

  let collar = sb_cyl(q - vec3f(0.0, 0.54, 0.0), 0.2, 0.065, 0.02);
  let nozzle = sb_cyl(vec3f(q.y - 0.79, q.x + 0.53, q.z), 0.078, 0.085, 0.015);     // along x, out of the head's front
  let brass = min(collar, nozzle);
  if (brass < r.x) { r = vec2f(brass, 3.0); }
  return r;
}
