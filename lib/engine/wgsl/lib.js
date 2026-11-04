// Shared WGSL, pulled into shaders with `#include <name>` (see shader.js). `#include <sdf>` (the
// distance-field library, lib/engine/wgsl/sdf.js) and `#include <shapes>` (2D shapes with arc length and exact edge
// coverage, lib/engine/wgsl/shapes.js) are registered at the bottom.

import { SDF_WGSL } from './sdf.js';
import { SHAPES_WGSL } from './shapes.js';

export const WGSL = {
  math: /* wgsl */ `
const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;
const INV_PI: f32 = 0.31830988618;
fn rot2(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
// (saturate(x) is a WGSL builtin)
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.0), vec3f(1.0)); }
fn remap(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (d - c) * (x - a) / (b - a); }
fn smootherstep(e0: f32, e1: f32, x: f32) -> f32 { let t = saturate((x - e0) / (e1 - e0)); return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
// rotate v about unit axis by angle (Rodrigues)
fn rotate_axis(v: vec3f, axis: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c); }
// an orthonormal basis around n (Duff et al. 2017)
fn basis(n: vec3f) -> mat3x3f {
  let sgn = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (sgn + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + sgn * n.x * n.x * a, sgn * b, -sgn * n.x), vec3f(b, sgn + n.y * n.y * a, -n.y), n);
}
`,

  hash: /* wgsl */ `
#include <math>
// integer hashes (PCG family): the right tool for seeds derived from (frame, index, k)
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn pcg2d(p: vec2u) -> vec2u { var v = p * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v = v ^ (v >> vec2u(16u)); v.x += v.y * 1664525u; v.y += v.x * 1664525u; return v ^ (v >> vec2u(16u)); }
fn pcg3d(p: vec3u) -> vec3u { var v = p * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v = v ^ (v >> vec3u(16u)); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
fn u2f(u: u32) -> f32 { return f32(u) * 2.3283064365386963e-10; }        // u32 -> [0,1)
fn rand1(seed: u32) -> f32 { return u2f(pcg(seed)); }
fn rand2(seed: vec2u) -> vec2f { let h = pcg2d(seed); return vec2f(u2f(h.x), u2f(h.y)); }
fn rand3(seed: vec3u) -> vec3f { let h = pcg3d(seed); return vec3f(u2f(h.x), u2f(h.y), u2f(h.z)); }
// float hashes for screen-space noise (Dave Hoskins)
fn hash12(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn hash13(p: vec3f) -> f32 { var p3 = fract(p * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
fn hash22(p: vec2f) -> vec2f { var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
fn hash33(p: vec3f) -> vec3f { var p3 = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
// interleaved gradient noise: an ordered, evenly spread screen-space value for dithering
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
// gaussian from two uniforms (Box-Muller)
fn gauss2(u: vec2f) -> vec2f { let r = sqrt(-2.0 * log(max(u.x, 1e-7))); let a = TAU * u.y; return vec2f(r * cos(a), r * sin(a)); }
// uniform direction on the sphere / disc
fn sphere_dir(u: vec2f) -> vec3f { let z = 1.0 - 2.0 * u.x; let r = sqrt(max(0.0, 1.0 - z * z)); let a = TAU * u.y; return vec3f(r * cos(a), r * sin(a), z); }
fn disc_pt(u: vec2f) -> vec2f { let r = sqrt(u.x); let a = TAU * u.y; return vec2f(r * cos(a), r * sin(a)); }
`,

  noise: /* wgsl */ `
#include <math>
#include <hash>
fn _mod289_3(x: vec3f) -> vec3f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn _mod289_4(x: vec4f) -> vec4f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn _perm3(x: vec3f) -> vec3f { return _mod289_3(((x * 34.0) + 10.0) * x); }
fn _perm4(x: vec4f) -> vec4f { return _mod289_4(((x * 34.0) + 10.0) * x); }
fn _taylor4(r: vec4f) -> vec4f { return 1.79284291400159 - 0.85373472095314 * r; }

// simplex noise 2D, -1..1 (Ashima / Gustavson)
fn snoise2(v: vec2f) -> f32 {
  let C = vec4f(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  var i = floor(v + dot(v, C.yy));
  let x0 = v - i + dot(i, C.xx);
  let i1 = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), x0.x > x0.y);
  var x12 = x0.xyxy + C.xxzz;
  x12 = vec4f(x12.xy - i1, x12.zw);
  i = i - floor(i * (1.0 / 289.0)) * 289.0;
  let p = _perm3(_perm3(i.y + vec3f(0.0, i1.y, 1.0)) + i.x + vec3f(0.0, i1.x, 1.0));
  var m = max(0.5 - vec3f(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), vec3f(0.0));
  m = m * m; m = m * m;
  let x = 2.0 * fract(p * C.www) - 1.0;
  let h = abs(x) - 0.5;
  let ox = floor(x + 0.5);
  let a0 = x - ox;
  m = m * (1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h));
  let g = vec3f(a0.x * x0.x + h.x * x0.y, a0.yz * x12.xz + h.yz * x12.yw);
  return 130.0 * dot(m, g);
}

// simplex noise 3D, -1..1
fn snoise3(v: vec3f) -> f32 {
  let C = vec2f(1.0 / 6.0, 1.0 / 3.0);
  let D = vec4f(0.0, 0.5, 1.0, 2.0);
  var i = floor(v + dot(v, C.yyy));
  let x0 = v - i + dot(i, C.xxx);
  let g = step(x0.yzx, x0.xyz);
  let l = 1.0 - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + C.xxx;
  let x2 = x0 - i2 + C.yyy;
  let x3 = x0 - D.yyy;
  i = _mod289_3(i);
  let p = _perm4(_perm4(_perm4(i.z + vec4f(0.0, i1.z, i2.z, 1.0)) + i.y + vec4f(0.0, i1.y, i2.y, 1.0)) + i.x + vec4f(0.0, i1.x, i2.x, 1.0));
  let n_ = 0.142857142857;
  let ns = n_ * D.wyz - D.xzx;
  let j = p - 49.0 * floor(p * ns.z * ns.z);
  let x_ = floor(j * ns.z);
  let y_ = floor(j - 7.0 * x_);
  let x = x_ * ns.x + ns.yyyy;
  let y = y_ * ns.x + ns.yyyy;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let s0 = floor(b0) * 2.0 + 1.0;
  let s1 = floor(b1) * 2.0 + 1.0;
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  let a1 = b1.xzyw + s1.xzyw * sh.zzww;
  var p0 = vec3f(a0.xy, h.x);
  var p1 = vec3f(a0.zw, h.y);
  var p2 = vec3f(a1.xy, h.z);
  var p3 = vec3f(a1.zw, h.w);
  let norm = _taylor4(vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  var m = max(0.5 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  m = m * m;
  return 105.0 * dot(m * m, vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

fn fbm2(p_in: vec2f, octaves: i32) -> f32 {
  var p = p_in; var s = 0.0; var a = 0.5; var norm = 0.0;
  for (var i = 0; i < octaves; i++) { s += a * snoise2(p); norm += a; p = p * 2.03 + 17.1; a *= 0.5; }
  return s / norm;
}
fn fbm3(p_in: vec3f, octaves: i32) -> f32 {
  var p = p_in; var s = 0.0; var a = 0.5; var norm = 0.0;
  for (var i = 0; i < octaves; i++) { s += a * snoise3(p); norm += a; p = p * 2.03 + 17.1; a *= 0.5; }
  return s / norm;
}
// divergence-free flow from three noise fields: the standard particle advection field
fn curl3(p: vec3f, eps: f32) -> vec3f {
  let dx = vec3f(eps, 0.0, 0.0); let dy = vec3f(0.0, eps, 0.0); let dz = vec3f(0.0, 0.0, eps);
  let o1 = vec3f(31.7, 0.0, 0.0); let o2 = vec3f(0.0, 57.3, 0.0);
  let dfz_dy = (snoise3(p + dy + o2) - snoise3(p - dy + o2)); let dfy_dz = (snoise3(p + dz + o1) - snoise3(p - dz + o1));
  let dfx_dz = (snoise3(p + dz) - snoise3(p - dz));          let dfz_dx = (snoise3(p + dx + o2) - snoise3(p - dx + o2));
  let dfy_dx = (snoise3(p + dx + o1) - snoise3(p - dx + o1)); let dfx_dy = (snoise3(p + dy) - snoise3(p - dy));
  return vec3f(dfz_dy - dfy_dz, dfx_dz - dfz_dx, dfy_dx - dfx_dy) / (2.0 * eps);
}
// cellular (Worley) distance to nearest feature point, 0..~1
fn worley2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); var d = 8.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let o = hash22(i + g); let r = g + o - f; d = min(d, dot(r, r)); } }
  return sqrt(d);
}
`,

  color: /* wgsl */ `
#include <math>
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn srgb_to_linear(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn linear_to_srgb(c: vec3f) -> vec3f { let x = sat3(c); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
// ACES fitted (Narkowicz)
fn tonemap_aces(x: vec3f) -> vec3f { return sat3((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); }
// AgX (Benjamin Wrensch / Troy Sobotka), the neutral look used by Blender 4
fn _agx_contrast(x: vec3f) -> vec3f {
  let x2 = x * x; let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
fn tonemap_agx(c: vec3f) -> vec3f {
  let M = mat3x3f(vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051), vec3f(0.0784335999999992, 0.878468636469772, 0.0784336), vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  let Minv = mat3x3f(vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438), vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241), vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116));
  let min_ev = -12.47393; let max_ev = 4.026069;
  var v = M * max(c, vec3f(1e-10));
  v = clamp(log2(v), vec3f(min_ev), vec3f(max_ev));
  v = (v - min_ev) / (max_ev - min_ev);
  v = _agx_contrast(v);
  v = Minv * v;
  return sat3(v);
}
fn hsv2rgb(c: vec3f) -> vec3f { let p = abs(fract(c.xxx + vec3f(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3f(1.0), sat3(p - 1.0), c.y); }
// OKLab, for perceptual mixing
fn rgb_to_oklab(c: vec3f) -> vec3f {
  let l = pow(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 1.0 / 3.0);
  let m = pow(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 1.0 / 3.0);
  let s = pow(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 1.0 / 3.0);
  return vec3f(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
}
fn oklab_to_rgb(c: vec3f) -> vec3f {
  let l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z; let m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z; let s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  let l = l_ * l_ * l_; let m = m_ * m_ * m_; let s = s_ * s_ * s_;
  return vec3f(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}
`,

  // the frame uniform block every pass can bind at group 0
  frame: /* wgsl */ `
struct Frame {
  view: mat4x4f, proj: mat4x4f, viewProj: mat4x4f, invViewProj: mat4x4f,
  camPos: vec3f, time: f32,
  res: vec2f, invRes: vec2f,
  frame: f32, dt: f32, seed: f32, phase: f32,
  // inputs (inputs.js): positions 0..1 over the canvas, y down; velocities per second
  pointer: vec4f,   // x, y, down, inside
  motion: vec4f,    // pointer vx, vy, speed, clicks
  scroll: vec4f,    // progress through the viewport, page 0..1, velocity, visible share
  audio: vec4f,     // level, bass, mid, treble (0..1)
};
`,
  fullscreen: /* wgsl */ `
struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs_fullscreen(@builtin(vertex_index) i: u32) -> VSOut {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VSOut; o.pos = vec4f(p[i], 0.0, 1.0); o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o;
}
`,
  sdf: SDF_WGSL,
  shapes: `#include <math>\n#include <sdf>\n${SHAPES_WGSL}`,
};
