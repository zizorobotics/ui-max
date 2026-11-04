// Lambeaux: shreds cut from 1-bit pattern sheets and thrown in a heap on black; every frame is a new throw.
// A shred is a piece of paper printed with one bitmap fill (checker, ordered screen, rules, bricks, dot grid,
// white-noise grain, a dithered gradient, a dithered cloud). Translucent shreds let the ones under them through:
// that is where the greys come from. The heap is laid out on a sheet `zoom` times larger than the frame and
// scaled down for the gif (4 samples per pixel), which is why the bits are irregular and the edges a little soft.
// Greys are composed as display values and linearised once at the end (display: tonemap none, dither 0).

fn bayer2(a: vec2f) -> f32 { let b = floor(a); return fract(b.x / 2.0 + b.y * b.y * 0.75); }
fn bayer8(a: vec2f) -> f32 { return bayer2(0.25 * a) * 0.0625 + bayer2(0.5 * a) * 0.25 + bayer2(a); }
fn imod(a: f32, m: f32) -> f32 { return a - m * floor(a / m); }
fn screen8(q: vec2f, t: f32) -> f32 { return step(bayer8(q) + 0.5 / 64.0, t); }

// one bit of fill `id` at cell q; t = the sheet's tone, u = position across the shred (0..1), sf = the shred's seed
fn pattern(id: u32, q: vec2f, t: f32, u: vec2f, sf: f32) -> f32 {
  var v = 1.0;
  if (id == 0u) { v = imod(q.x + q.y, 2.0); }                                          // checker
  else if (id == 1u) { v = screen8(q, t); }                                            // ordered screen of a flat tone
  else if (id == 2u) { v = step(imod(q.x + q.y, 3.0 + floor(t * 3.0)), 0.5); }        // diagonal rules
  else if (id == 3u) { v = step(imod(q.x - q.y, 4.0), 1.5); }                          // heavier rules the other way
  else if (id == 4u) { v = step(imod(q.y, 2.0 + floor(t * 3.0)), 0.5); }              // horizontal rules
  else if (id == 5u) { v = step(imod(q.x, 2.0 + floor(t * 2.0)), 0.5); }              // vertical rules
  else if (id == 6u) {                                                                 // bricks
    let my = step(imod(q.y, 4.0), 0.5);
    let mx = step(imod(q.x + imod(floor(q.y / 4.0), 2.0) * 4.0, 8.0), 0.5);
    v = max(my, mx);
  }
  else if (id == 7u) { let pp = 2.0 + floor(t * 3.0); v = step(imod(q.x, pp), 0.5) * step(imod(q.y, pp), 0.5); }  // dot grid
  else if (id == 8u) { v = step(hash12(q + vec2f(sf * 13.1, sf * 7.7)), t); }           // white-noise grain
  else if (id == 9u) { v = screen8(q, mix(0.05, 0.95, select(u.x, u.y, t > 0.5))); }    // a dithered gradient
  else if (id == 10u) {                                                                // crosses
    let a = imod(q.x, 4.0);
    let b = imod(q.y, 4.0);
    v = max(step(abs(a - 1.0), 0.5) * step(b, 2.5), step(abs(b - 1.0), 0.5) * step(a, 2.5));
  }
  else if (id == 11u) { v = screen8(q, saturate(0.5 + 0.9 * fbm2(q * 0.09 + vec2f(sf, sf * 1.7), 3))); }  // a dithered cloud
  else if (id == 13u) { v = imod(floor((q.x + q.y) / 2.0) + floor((q.x - q.y) / 2.0), 2.0); }         // diamonds (a checker on its corner)
  return v;
}

// one shred as data: where it lies and what is printed on it
struct Shred { ctr: vec2f, hs: vec2f, ang: f32, rough: f32, id: u32, sc: f32, tone: f32, hi: f32, lo: f32, alpha: f32, stencil: f32, sf: f32, nz: f32, invert: f32 };

// (value, alpha) the shred leaves at sheet point pv; alpha 0 outside it or on a stencil's empty bits
fn lay(s: Shred, pv: vec2f) -> vec2f {
  let l = rot2(pv - s.ctr, -s.ang);
  var e = abs(l) - s.hs;
  if (s.rough > 0.0) {
    e.x -= s.rough * snoise2(vec2f(l.y * 0.06, s.nz));
    e.y -= s.rough * snoise2(vec2f(l.x * 0.06, s.nz + 17.0));
  }
  if (max(e.x, e.y) > 0.0) { return vec2f(0.0); }
  let q = floor((pv - s.ctr) / s.sc);
  let bit = pattern(s.id, q, s.tone, l / (2.0 * s.hs) + 0.5, s.sf);
  let b2 = select(bit, 1.0 - bit, s.invert > 0.5);                                   // black marks on a white sheet
  if (s.stencil > 0.5 && b2 < 0.5) { return vec2f(0.0); }
  return vec2f(mix(s.lo, s.hi, b2), s.alpha);
}

// a point of the heap: uniform over a box whose corners are rounded off, its outline bulging and denting
// differently in every throw (wob: how much, tw: the throw's seed)
fn heap(u: vec2f, wob: f32, tw: f32) -> vec2f {
  let b = u * 2.0 - 1.0;
  let l = length(b);
  let r = select(b, b * mix(1.0, 1.0 / l, 0.6), l > 1.0);
  let th = atan2(r.y, r.x);
  return r * (1.0 + wob * snoise2(vec2f(cos(th), sin(th)) * 1.3 + vec2f(tw * 7.1, tw * 3.3)));
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let throwId = u32(F.frame) % u32(U.throws) + u32(U.seed) * 1000u;
  let tw = f32(throwId % 997u) * 0.618;
  let Z = U.zoom;
  let C = U.centre * Z;
  let R = U.radius * Z;
  // four samples per pixel on the big sheet
  let p0 = (i.pos.xy + vec2f(-0.25, -0.25)) * Z;
  let p1 = (i.pos.xy + vec2f(0.25, -0.25)) * Z;
  let p2 = (i.pos.xy + vec2f(-0.25, 0.25)) * Z;
  let p3 = (i.pos.xy + vec2f(0.25, 0.25)) * Z;
  var col = vec4f(0.0);
  // the table's edge: one long dashed strip at the same height in every throw
  let hy = U.horizon.z;
  if (abs(i.pos.y - hy) < 1.0 && i.pos.x > U.horizon.x && i.pos.x < U.horizon.y) {
    col = vec4f(U.horizon.w * mix(0.4, 1.0, step(imod(floor(i.pos.x / 2.0), 3.0), 1.5)));
  }
  let n = u32(U.count);
  for (var k = 0u; k < n; k++) {
    let a = rand3(vec3u(k, throwId, 1u));
    let b = rand3(vec3u(k, throwId, 2u));
    let c = rand3(vec3u(k, throwId, 3u));
    let d = rand3(vec3u(k, throwId, 4u));
    let f = rand3(vec3u(k, throwId, 5u));
    let g = rand3(vec3u(k, throwId, 6u));
    // the sheets in the box: mostly checkers, ordered screens and diamonds; rules, grain, gradients and clouds now and then
    var sheets = array<u32, 16>(0u, 0u, 0u, 0u, 0u, 1u, 1u, 1u, 1u, 13u, 13u, 2u, 8u, 9u, 11u, 3u);
    var s: Shred;
    s.ang = 0.0;
    s.rough = 0.0;
    s.id = sheets[min(u32(d.x * 16.0), 15u)];
    s.sc = Z * (1.0 + floor(d.y * d.y * U.maxScale)) * mix(0.85, 1.15, c.z);       // bits of 1-4 frame px, never quite whole
    s.tone = mix(U.tone.x, U.tone.y, d.z);
    s.invert = select(0.0, 1.0, g.x < U.invert);
    s.sf = f32(k) + f32(throwId) * 0.37;
    s.nz = c.z * 50.0 + f32(k) * 3.1;
    s.stencil = select(0.0, 1.0, f.x < U.stencil);
    s.hi = mix(U.white.x, U.white.y, f.y);
    s.lo = select(0.0, s.hi * 0.3, f.z < 0.15);
    s.alpha = mix(U.alpha.x, U.alpha.y, fract(f.z * 7.31 + f.y * 3.7));
    if (a.x < U.kinds.x) {                    // a block cut from a sheet
      s.ctr = C + R * heap(a.yz, U.wobble, tw) * 0.95 + gauss2(c.xy) * 0.06 * R;
      s.hs = vec2f(mix(4.0, 70.0, b.x * b.x), mix(3.0, 55.0, b.y * b.y));
      if (b.z < 0.1) { s.hs = vec2f(mix(1.5, 7.0, b.x), mix(20.0, 80.0, b.y)); }    // a tall sliver
      s.ang = select(0.0, (c.x - 0.5) * 1.2, c.y < 0.25);
      s.rough = select(0.0, mix(0.5, 3.0, c.x), g.y < 0.5);                          // scissors that wandered
    } else if (a.x < U.kinds.y) {             // a splinter flying out of the heap, mostly sideways, some up or down
      var th = select(0.0, PI, a.y < 0.5) + (b.z - 0.5) * 0.3;
      if (c.y < 0.2) { th = select(0.5 * PI, -0.5 * PI, a.y < 0.5) + (b.z - 0.5) * 0.3; }
      else if (c.y < 0.5) { th = TAU * c.x; }
      let dir = vec2f(cos(th), sin(th));
      let len = mix(12.0, 90.0, b.x * b.x);
      let side = vec2f(-dir.y, dir.x) * (a.z * 2.0 - 1.0);
      s.ctr = C + dir * R * mix(0.5, 0.95, c.z) * select(1.0, 0.8, abs(dir.y) > 0.5) + side * R * 0.8 + dir * len;
      s.hs = vec2f(len, mix(0.6, 2.5, b.y));
      s.ang = th;
      if (g.y < U.inside) {                   // or a splinter that stayed in the heap, lying any way
        s.ctr = C + R * heap(vec2f(a.z, c.z), U.wobble, tw) * 0.85;
        s.hs = vec2f(mix(8.0, 45.0, b.x), mix(0.6, 2.0, b.y));
        s.ang = TAU * c.x;
      }
    } else if (a.x < U.kinds.z) {             // a long thin strip flung sideways
      let g = gauss2(a.yz);
      s.ctr = C + vec2f(g.x * 50.0, g.y * 45.0) * Z;
      s.hs = vec2f(mix(80.0, 250.0, b.x), mix(0.6, 1.6, b.y)) * Z;
      s.ang = (b.z - 0.5) * 0.04;
    } else {                                  // a torn rag
      s.ctr = C + R * heap(a.yz, U.wobble, tw) * 0.8;
      s.hs = vec2f(mix(10.0, 60.0, b.x), mix(8.0, 50.0, b.y));
      s.ang = (c.x - 0.5) * 1.2;
      s.rough = mix(3.0, 12.0, b.z);
      if (d.z < U.flat) { s.id = 12u; s.hi = mix(0.45, 0.8, f.y); s.stencil = 0.0; s.invert = 0.0; }   // a flat grey rag
    }
    let r0 = lay(s, p0);
    let r1 = lay(s, p1);
    let r2 = lay(s, p2);
    let r3 = lay(s, p3);
    col = mix(col, vec4f(r0.x, r1.x, r2.x, r3.x), vec4f(r0.y, r1.y, r2.y, r3.y));
  }
  let g = dot(col, vec4f(0.25));
  return vec4f(srgb_to_linear(vec3f(g)), 1.0);
}
