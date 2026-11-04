// Signed distance fields in WGSL. Two strings:
//   SDF_WGSL        primitives, operators, transforms, the baked-texture sampler. Needs <math> and <noise>
//                   (snoise3 / fbm3 for op_displace). No dependency on the scene: registered as #include <sdf>.
//   SDF_MARCH_WGSL  raymarch, normal, ambient occlusion, soft shadow. These call the scene function
//                   `fn map(p: vec3f) -> vec2f` (distance, material id) that the piece defines, so inject
//                   this string into the same module as the piece's map (WGSL does not care about order).
//
// Conventions (Inigo Quilez): every sd_* is exact unless marked (bound); shapes are centred at the origin
// and stand along +Y (cylinder, cone, torus hole, capped torus) or along +Z (hex prism, extrusion). Re-orient
// by swizzling the point: sd_cylinder(p.xzy, h, r) points it along Z. Transforms act on the sample point, so
// sd_box(rot_y(p, a), b) draws the box turned by -a; to turn a shape by +a sample it at rot_y(p, -a).
// Ids: scenes return vec2f(distance, id); op_u2 / op_s2 / op_i2 and the smooth variants keep the nearer id.

export const SDF_WGSL = /* wgsl */ `
#include <math>
#include <noise>
// ---- 3D primitives ----------------------------------------------------------------------------------
fn sd_sphere(p: vec3f, r: f32) -> f32 { return length(p) - r; }
fn sd_box(p: vec3f, b: vec3f) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0); }
fn sd_round_box(p: vec3f, b: vec3f, r: f32) -> f32 { return sd_box(p, b) - r; }
// a box as a wire frame of thickness e
fn sd_box_frame(p_in: vec3f, b: vec3f, e: f32) -> f32 {
  let p = abs(p_in) - b; let q = abs(p + e) - e;
  return min(min(
    length(max(vec3f(p.x, q.y, q.z), vec3f(0.0))) + min(max(p.x, max(q.y, q.z)), 0.0),
    length(max(vec3f(q.x, p.y, q.z), vec3f(0.0))) + min(max(q.x, max(p.y, q.z)), 0.0)),
    length(max(vec3f(q.x, q.y, p.z), vec3f(0.0))) + min(max(q.x, max(q.y, p.z)), 0.0));
}
// ring radius R, tube radius r, hole along Y
fn sd_torus(p: vec3f, R: f32, r: f32) -> f32 { let q = vec2f(length(p.xz) - R, p.y); return length(q) - r; }
// an arc of torus: the tube spans -angle..angle about +Y (angle = PI gives the full ring), hole along Z
fn sd_capped_torus(p_in: vec3f, R: f32, r: f32, angle: f32) -> f32 {
  let sc = vec2f(sin(angle), cos(angle));
  let p = vec3f(abs(p_in.x), p_in.yz);
  let k = select(length(p.xy), dot(p.xy, sc), sc.y * p.x > sc.x * p.y);
  return sqrt(max(dot(p, p) + R * R - 2.0 * R * k, 0.0)) - r;
}
fn sd_capsule(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let pa = p - a; let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
// capped cylinder along Y: half height h, radius r
fn sd_cylinder(p: vec3f, h: f32, r: f32) -> f32 { let d = abs(vec2f(length(p.xz), p.y)) - vec2f(r, h); return min(max(d.x, d.y), 0.0) + length(max(d, vec2f(0.0))); }
// capped cone along Y: half height h, radius r1 at the bottom, r2 at the top
fn sd_capped_cone(p: vec3f, h: f32, r1: f32, r2: f32) -> f32 {
  let q = vec2f(length(p.xz), p.y);
  let k1 = vec2f(r2, h); let k2 = vec2f(r2 - r1, 2.0 * h);
  let ca = vec2f(q.x - min(q.x, select(r2, r1, q.y < 0.0)), abs(q.y) - h);
  let cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / max(dot(k2, k2), 1e-12), 0.0, 1.0);
  let s = select(1.0, -1.0, cb.x < 0.0 && ca.y < 0.0);
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
// a cone with its tip at the origin opening downward (-Y): half angle in radians, height h
fn sd_cone(p: vec3f, angle: f32, h: f32) -> f32 {
  let c = vec2f(sin(angle), cos(angle));
  let q = h * vec2f(c.x / max(c.y, 1e-6), -1.0);
  let w = vec2f(length(p.xz), p.y);
  let a = w - q * clamp(dot(w, q) / max(dot(q, q), 1e-12), 0.0, 1.0);
  let b = w - q * vec2f(clamp(w.x / max(q.x, 1e-6), 0.0, 1.0), 1.0);
  let k = sign(q.y);
  let d = min(dot(a, a), dot(b, b));
  let s = max(k * (w.x * q.y - w.y * q.x), k * (w.y - q.y));
  return sqrt(d) * sign(s);
}
// a sphere of radius r cut by the plane y = h (keeps y < h)
fn sd_cut_sphere(p: vec3f, r: f32, h: f32) -> f32 {
  let w = sqrt(max(r * r - h * h, 0.0));
  let q = vec2f(length(p.xz), p.y);
  let s = max((h - r) * q.x * q.x + w * w * (h + r - 2.0 * q.y), h * q.x - w * q.y);
  if (s < 0.0) { return length(q) - r; }
  if (q.x < w) { return h - q.y; }
  return length(q - vec2f(w, h));
}
// infinite plane with unit normal n at signed offset h (points on the side n faces are outside)
fn sd_plane(p: vec3f, n: vec3f, h: f32) -> f32 { return dot(p, n) + h; }
// (bound) ellipsoid with radii r
fn sd_ellipsoid(p: vec3f, r: vec3f) -> f32 { let k0 = length(p / r); let k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-9); }
fn sd_octahedron(p_in: vec3f, s: f32) -> f32 {
  let p = abs(p_in); let m = p.x + p.y + p.z - s;
  var q: vec3f;
  if (3.0 * p.x < m) { q = p; } else if (3.0 * p.y < m) { q = p.yzx; } else if (3.0 * p.z < m) { q = p.zxy; } else { return m * 0.57735027; }
  let k = clamp(0.5 * (q.z - q.y + s), 0.0, s);
  return length(vec3f(q.x, q.y - s + k, q.z - k));
}
// hexagonal prism along Z: h.x = apothem (flat-to-flat / 2), h.y = half length
fn sd_hex_prism(p_in: vec3f, h: vec2f) -> f32 {
  let k = vec3f(-0.8660254, 0.5, 0.57735);
  var p = abs(p_in);
  let t = 2.0 * min(dot(k.xy, p.xy), 0.0);
  p = vec3f(p.xy - t * k.xy, p.z);
  let d = vec2f(length(p.xy - vec2f(clamp(p.x, -k.z * h.x, k.z * h.x), h.x)) * sign(p.y - h.x), p.z - h.y);
  return min(max(d.x, d.y), 0.0) + length(max(d, vec2f(0.0)));
}
// a chain link: straight length le along Y, ring radius r1, tube radius r2, hole along Z
fn sd_link(p: vec3f, le: f32, r1: f32, r2: f32) -> f32 { let q = vec3f(p.x, max(abs(p.y) - le, 0.0), p.z); return length(vec2f(length(q.xy) - r1, q.z)) - r2; }

// ---- 2D primitives (lift them with op_extrude / op_revolve) ----------------------------------------
fn sd2_circle(p: vec2f, r: f32) -> f32 { return length(p) - r; }
fn sd2_box(p: vec2f, b: vec2f) -> f32 { let d = abs(p) - b; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }
fn sd2_segment(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0); return length(pa - ba * h); }
// regular n-gon with apothem r (centre to edge), one vertex pointing up +Y
fn sd2_ngon(p_in: vec2f, r: f32, n: f32) -> f32 {
  let an = TAU / max(n, 3.0); let he = r * tan(0.5 * an);
  let p = -p_in.yx;
  let bn = an * floor((atan2(p.y, p.x) + 0.5 * an) / an);
  let q = rot2(p, -bn);
  return length(q - vec2f(r, clamp(q.y, -he, he))) * sign(q.x - r);
}
// a 2D distance d2 (of p.xy) extruded along Z to half length h
fn op_extrude(d2: f32, z: f32, h: f32) -> f32 { let w = vec2f(d2, abs(z) - h); return min(max(w.x, w.y), 0.0) + length(max(w, vec2f(0.0))); }
// revolve a 2D shape around Y at radius o: sample the 2D shape at op_revolve(p, o)
fn op_revolve(p: vec3f, o: f32) -> vec2f { return vec2f(length(p.xz) - o, p.y); }

// ---- operators (distances) ------------------------------------------------------------------------
fn op_union(a: f32, b: f32) -> f32 { return min(a, b); }
fn op_intersect(a: f32, b: f32) -> f32 { return max(a, b); }
// carves \`cut\` out of \`base\` (IQ's opSubtraction order)
fn op_subtract(cut: f32, base: f32) -> f32 { return max(-cut, base); }
// polynomial smooth min / max; k is the blend radius in world units
fn op_smooth_union(a: f32, b: f32, k_in: f32) -> f32 { let k = max(k_in, 1e-6); let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
fn op_smooth_subtract(cut: f32, base: f32, k_in: f32) -> f32 { let k = max(k_in, 1e-6); let h = clamp(0.5 - 0.5 * (base + cut) / k, 0.0, 1.0); return mix(base, -cut, h) + k * h * (1.0 - h); }
fn op_smooth_intersect(a: f32, b: f32, k_in: f32) -> f32 { let k = max(k_in, 1e-6); let h = clamp(0.5 - 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
fn op_round(d: f32, r: f32) -> f32 { return d - r; }
// a hollow shell of the given thickness around the surface
fn op_onion(d: f32, thickness: f32) -> f32 { return abs(d) - thickness; }
// noise displacement of a surface: amp in world units, freq in cycles per unit (snoise3 / fbm3 from <noise>)
fn op_displace(d: f32, p: vec3f, amp: f32, freq: f32) -> f32 { return d + amp * snoise3(p * freq); }
fn op_displace_fbm(d: f32, p: vec3f, amp: f32, freq: f32, octaves: i32) -> f32 { return d + amp * fbm3(p * freq, octaves); }

// ---- operators (on the sample point: feed the result to a primitive) --------------------------------
fn op_elongate(p: vec3f, h: vec3f) -> vec3f { return p - clamp(p, -h, h); }
// infinite repetition with period c per axis
fn op_repeat(p: vec3f, c: vec3f) -> vec3f { return p - c * round(p / c); }
// repetition limited to -l..l copies per axis
fn op_repeat_limited(p: vec3f, c: vec3f, l: vec3f) -> vec3f { return p - c * clamp(round(p / c), -l, l); }
// twist about Y (k radians per unit of height) and bend about Z (k radians per unit of x)
fn op_twist(p: vec3f, k: f32) -> vec3f { let c = cos(k * p.y); let s = sin(k * p.y); return vec3f(c * p.x - s * p.z, p.y, s * p.x + c * p.z); }
fn op_bend(p: vec3f, k: f32) -> vec3f { let c = cos(k * p.x); let s = sin(k * p.x); return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
// mirror across the plane through the origin with unit normal n (keeps the side n points to)
fn op_mirror(p: vec3f, n: vec3f) -> vec3f { return p - 2.0 * min(dot(p, n), 0.0) * n; }
// symmetry about the axes flagged in \`axes\` (1 = mirror): op_sym(p, vec3f(1, 0, 0)) mirrors left-right
fn op_sym(p: vec3f, axes: vec3f) -> vec3f { return select(p, abs(p), axes > vec3f(0.5)); }
fn rot_x(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
fn rot_y(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
fn rot_z(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }

// ---- operators carrying a material id: vec2f(distance, id) ------------------------------------------
fn op_u2(a: vec2f, b: vec2f) -> vec2f { return select(b, a, a.x < b.x); }
fn op_i2(a: vec2f, b: vec2f) -> vec2f { return select(b, a, a.x > b.x); }
// the carved surface takes the cutter's id
fn op_s2(cut: vec2f, base: vec2f) -> vec2f { return select(base, vec2f(-cut.x, cut.y), -cut.x > base.x); }
fn op_smooth_u2(a: vec2f, b: vec2f, k: f32) -> vec2f { return vec2f(op_smooth_union(a.x, b.x, k), select(b.y, a.y, a.x < b.x)); }
fn op_smooth_i2(a: vec2f, b: vec2f, k: f32) -> vec2f { return vec2f(op_smooth_intersect(a.x, b.x, k), select(b.y, a.y, a.x > b.x)); }
fn op_smooth_s2(cut: vec2f, base: vec2f, k: f32) -> vec2f { return vec2f(op_smooth_subtract(cut.x, base.x, k), select(base.y, cut.y, -cut.x > base.x)); }

// ---- a baked distance texture (bakeSDF) -------------------------------------------------------------
// trilinear sample of a 3D distance texture covering the box bmin..bmax (voxel centres at
// bmin + (i + 0.5) * voxel). Outside the box it returns a safe lower bound on the distance that stays
// continuous at the boundary: the larger of the distance to the box and the nearest edge sample minus
// that distance (triangle inequality), so a march steps up to the box and never "hits" the box itself.
// Samples with textureSampleLevel: this runs inside loops, where derivatives are unavailable.
fn sdf_tex(t: texture_3d<f32>, s: sampler, p: vec3f, bmin: vec3f, bmax: vec3f) -> f32 {
  let ext = max(bmax - bmin, vec3f(1e-6));
  let outside = sd_box(p - 0.5 * (bmin + bmax), 0.5 * ext);
  let uvw = clamp((p - bmin) / ext, vec3f(0.0), vec3f(1.0));
  let d = textureSampleLevel(t, s, uvw, 0.0).r;
  let vox = ext / vec3f(textureDimensions(t, 0));
  let halfVoxel = 0.5 * max(vox.x, max(vox.y, vox.z));
  return select(d, max(outside, d - outside - halfVoxel), outside > 0.0);
}
`;

// Raymarching over the piece's `fn map(p: vec3f) -> vec2f`.
export const SDF_MARCH_WGSL = /* wgsl */ `
// sphere tracing. Returns vec4f(t, id, steps used, last distance); t < 0 means the ray left maxDist or ran
// out of steps. A NaN from map() counts as a miss. stepScale 1 is exact for true distance fields; a field that
// over-estimates distance (noise displacement, some bounds) needs 0.5..0.9 or the march lands inside the surface.
fn sdf_march_ex(ro: vec3f, rd: vec3f, maxDist: f32, steps: i32, eps: f32, stepScale: f32) -> vec4f {
  var t = 0.0; var i = 0;
  for (; i < steps; i++) {
    let h = map(ro + rd * t);
    if (h.x < eps) { return vec4f(t, h.y, f32(i), h.x); }
    t += h.x * stepScale;
    if (t > maxDist) { break; }
  }
  return vec4f(-1.0, 0.0, f32(i), 1e9);
}
// vec2f(t, id); t < 0 on a miss
fn sdf_march(ro: vec3f, rd: vec3f, maxDist: f32, steps: i32, eps: f32) -> vec2f { return sdf_march_ex(ro, rd, maxDist, steps, eps, 1.0).xy; }
// surface normal by the tetrahedron technique (4 taps of map), step h
fn sdf_normal_h(p: vec3f, h: f32) -> vec3f {
  let k = vec2f(1.0, -1.0);
  let n = k.xyy * map(p + k.xyy * h).x + k.yyx * map(p + k.yyx * h).x + k.yxy * map(p + k.yxy * h).x + k.xxx * map(p + k.xxx * h).x;
  let l = length(n);
  return select(vec3f(0.0, 1.0, 0.0), n / l, l > 1e-12);
}
fn sdf_normal(p: vec3f) -> vec3f { return sdf_normal_h(p, 1e-3); }
// ambient occlusion: probes along the normal up to \`dist\`; 1 = open, 0 = buried. Scale-free.
fn sdf_ao(p: vec3f, n: vec3f, steps: i32, dist: f32) -> f32 {
  var occ = 0.0; var sca = 1.0; var wsum = 0.0;
  for (var i = 0; i < steps; i++) {
    let h = dist * (f32(i) + 1.0) / f32(max(steps, 1));
    let d = map(p + n * h).x;
    occ += clamp((h - d) / h, 0.0, 1.0) * sca; wsum += sca; sca *= 0.8;
  }
  return clamp(1.0 - occ / max(wsum, 1e-6), 0.0, 1.0);
}
// soft shadow toward a light (IQ's improved penumbra estimate): k = sharpness (8 soft .. 128 hard)
fn sdf_soft_shadow(ro: vec3f, rd: vec3f, mint: f32, maxt: f32, k: f32) -> f32 {
  var res = 1.0; var t = mint; var ph = 1e20;
  for (var i = 0; i < 96; i++) {
    if (t >= maxt) { break; }
    let h = map(ro + rd * t).x;
    if (h < 1e-4) { return 0.0; }
    // the improved estimate is only meaningful when the last two samples bracket a closest approach
    // (y < h and ahead of the start); a ray leaving a surface it faces fails that, so fall back to k*h/t
    let y = h * h / (2.0 * ph);
    let dd = h * h - y * y;
    if (dd > 0.0 && t > y) { res = min(res, k * sqrt(dd) / (t - y)); } else { res = min(res, k * h / t); }
    ph = h; t += h;
  }
  return clamp(res, 0.0, 1.0);
}
`;
