// The 2D shape library of shapes.js, binding-free: `#include <shapes>` in any shader (a screenPass's fs or extra, a
// document `shader` system) gives distances with arc length for the shapes the sd2_* library lacks (circle, box, rounded
// box, ellipse, uneven capsule, arc, pie, rays) and the exact box-filtered coverage of a pixel at a straight edge
// (shp_edge_cov, shp_cov). All coordinates y down, angles clockwise from 12 o'clock, like the documents.
// A module without imports, so wgsl/lib.js can register it: importing shapes.js there would close the cycle
// lib.js → shapes.js → strokes.js → shader.js → lib.js. Needs <math> and <sdf> (the registration includes them).
export const SHAPES_WGSL = /* wgsl */ `
// clockwise angle from 12 o'clock of a y-down vector, in [0, TAU)
fn shp_cw_angle(v: vec2f) -> f32 { let a = atan2(v.x, -v.y); return select(a, a + TAU, a < 0.0); }
// v turned so that the clockwise angle m points straight up
fn shp_unturn(v: vec2f, m: f32) -> vec2f { let c = cos(m); let s = sin(m); return vec2f(v.x * c + v.y * s, -v.x * s + v.y * c); }
// circle: (distance, arc length clockwise from 12 o'clock)
fn shp_circle(v: vec2f, r: f32) -> vec2f { return vec2f(sd2_circle(v, r), shp_cw_angle(v) * r); }
// box of half size b: (distance, arc length clockwise from the top-left corner)
fn shp_box(v: vec2f, b: vec2f) -> vec2f {
  let d = sd2_box(v, b);
  let q = abs(v) - b;
  var s = 0.0;
  if (q.y >= q.x) {
    let x = clamp(v.x, -b.x, b.x);
    s = select(x + b.x, 2.0 * b.x + 2.0 * b.y + (b.x - x), v.y > 0.0);
  } else {
    let y = clamp(v.y, -b.y, b.y);
    s = select(4.0 * b.x + 2.0 * b.y + (b.y - y), 2.0 * b.x + (y + b.y), v.x > 0.0);
  }
  return vec2f(d, s);
}
// box with a radius per corner (tl, tr, br, bl; y down)
fn shp_round_box(v: vec2f, b: vec2f, r4: vec4f) -> f32 {
  let r = select(select(r4.w, r4.z, v.x > 0.0), select(r4.x, r4.y, v.x > 0.0), v.y < 0.0);
  let q = abs(v) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - r;
}
// ellipse: the closest point's parameter by Newton from a good start (unrolled), exact distance
fn shp_ell_step(t: f32, p: vec2f, ab: vec2f) -> f32 {
  let c = cos(t); let s = sin(t); let k = ab.x * ab.x - ab.y * ab.y;
  let f = k * s * c - p.x * ab.x * s + p.y * ab.y * c;
  let df = k * (c * c - s * s) - p.x * ab.x * c - p.y * ab.y * s;
  return clamp(t - f / select(df, -1e-9, abs(df) < 1e-12), 0.0, 1.5707964);
}
fn shp_ellipse(v: vec2f, ab: vec2f) -> f32 {
  if (abs(ab.x - ab.y) <= 1e-5 * max(ab.x, ab.y)) { return length(v) - ab.x; }
  let p = abs(v);
  var t = atan2(ab.x * p.y, ab.y * p.x);
  t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab); t = shp_ell_step(t, p, ab);
  let e = p / ab;
  return length(p - ab * vec2f(cos(t), sin(t))) * select(1.0, -1.0, dot(e, e) < 1.0);
}
// capsule from a to b, radius ra at a and rb at b (Quilez's uneven capsule, any direction)
fn shp_capsule(p: vec2f, a: vec2f, b: vec2f, ra: f32, rb: f32) -> f32 {
  let ba = b - a; let h = length(ba);
  if (h <= abs(ra - rb) + 1e-5) { return min(length(p - a) - ra, length(p - b) - rb); }
  let u = ba / h;
  let w = p - a;
  let q = vec2f(abs(dot(w, vec2f(-u.y, u.x))), dot(w, u));
  let k = (ra - rb) / h; let m = sqrt(max(1.0 - k * k, 0.0));
  let kk = dot(q, vec2f(-k, m));
  if (kk < 0.0) { return length(q) - ra; }
  if (kk > m * h) { return length(q - vec2f(0.0, h)) - rb; }
  return dot(q, vec2f(m, k)) - ra;
}
// arc of radius r, half width hw, from angle a0 sweeping sw (clockwise, radians): (distance, arc length from the start)
fn shp_arc(v: vec2f, r: f32, hw: f32, a0: f32, sw: f32, butt: bool) -> vec2f {
  let h = min(0.5 * abs(sw), PI);
  let u = shp_unturn(v, a0 + 0.5 * sw);
  let p = vec2f(abs(u.x), -u.y);              // the arc symmetric about +y (y up)
  var d = 0.0;
  if (butt) {                                 // an annular sector (Quilez, exact)
    let ch = cos(h); let sh = sin(h);
    let q = vec2f(ch * p.x - sh * p.y, sh * p.x + ch * p.y);
    d = max(abs(length(q) - r) - hw, length(vec2f(q.x, max(0.0, abs(r - q.y) - hw))) * sign(q.x));
  } else {
    let sc = vec2f(sin(h), cos(h));
    d = select(abs(length(p) - r), length(p - sc * r), sc.y * p.x > sc.x * p.y) - hw;
  }
  var rel = (shp_cw_angle(v) - a0) * sign(sw);
  rel = rel - TAU * floor(rel / TAU);
  let span = abs(sw);
  var s = rel;
  if (rel > span) { s = select(0.0, span, rel - span < TAU - rel); }
  return vec2f(d, s * r);
}
// pie (a filled sector), Quilez
fn shp_pie(v: vec2f, r: f32, a0: f32, sw: f32) -> f32 {
  let h = min(0.5 * abs(sw), PI);
  let u = shp_unturn(v, a0 + 0.5 * sw);
  let p = vec2f(abs(u.x), -u.y);
  let c = vec2f(sin(h), cos(h));
  let l = length(p) - r;
  let m = length(p - c * clamp(dot(p, c), 0.0, r));
  return max(l, m * sign(c.y * p.x - c.x * p.y));
}
// a sunburst: n rays, each a duty share of its period, from inner to outer radius: (distance, radius)
fn shp_rays(v: vec2f, inner: f32, outer: f32, n: f32, duty: f32, a0: f32) -> vec2f {
  let rho = length(v);
  let per = TAU / max(n, 1.0);
  let th = shp_cw_angle(v) - a0;
  let phi = th - per * round(th / per);
  let dl = abs(phi) - 0.5 * duty * per;
  let dw = rho * sin(clamp(dl, -0.5 * PI, 0.5 * PI));
  return vec2f(max(max(dw, rho - outer), inner - rho), rho);
}
// the exact box-filtered share of a pixel on the inside of a straight edge with unit normal n, the pixel's centre d px
// inside it (the trapezoid of strokes.js)
fn shp_edge_cov(d: f32, n: vec2f) -> f32 {
  let ax = abs(n.x); let ay = abs(n.y);
  let a = max(max(ax, ay), 1e-6); let b = min(ax, ay);
  let h = 0.5 * (a + b); let k = 0.5 * (a - b);
  if (d >= h) { return 1.0; }
  if (d <= -h) { return 0.0; }
  if (abs(d) <= k) { return 0.5 + d / a; }
  let t = h - abs(d);
  let corner = t * t / (2.0 * a * max(b, 1e-6));
  return select(corner, 1.0 - corner, d > 0.0);
}
fn shp_erf(x: f32) -> f32 {   // Abramowitz–Stegun 7.1.26 (|error| < 1.5e-7)
  let a = abs(x);
  let t = 1.0 / (1.0 + 0.3275911 * a);
  let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  return sign(x) * y;
}
// coverage of the side x < 0 of an edge whose pixel-centre distance is x px (x > 0: outside): crisp (sig 0) or a
// Gaussian edge of standard deviation sig px
fn shp_cov(x: f32, n: vec2f, sig: f32) -> f32 {
  if (sig <= 0.0) { return shp_edge_cov(-x, n); }
  return 0.5 - 0.5 * shp_erf(x / (sig * 1.4142135));
}
`;
