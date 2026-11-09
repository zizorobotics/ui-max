// The Bayer torus (arena-14871647): a torus turning once about the vertical axis per loop, rendered at the gif's 77 x 77
// cells (one sample at each cell's centre, as a 77-pixel render) and screened by the 8 x 8 Bayer matrix the gif itself
// uses: the standard matrix two cells off the engine's bayer8 (measured by screen.py), so a lit tone opens the same
// lattice as the gif's. The cells come out flat, ink or paper; effect/pixel-upscale then enlarges them the way the gif
// was made (a big nearest export shrunk by a tent one pixel wide: edges one pixel soft). The torus, its turn and its
// light are fitted to the gif's own cells by fit.py: tone = gain * max(n.l, 0) ^ gamma, one light, no ambient.
// U.pitch / U.origin: the art grid in document px per axis (measure.py); U.ink / U.paper: linear colours.
const SCREEN = array<f32, 64>(
  4.0, 36.0, 14.0, 46.0, 6.0, 38.0, 12.0, 44.0,
  52.0, 20.0, 62.0, 30.0, 54.0, 22.0, 60.0, 28.0,
  11.0, 43.0, 1.0, 33.0, 9.0, 41.0, 3.0, 35.0,
  59.0, 27.0, 49.0, 17.0, 57.0, 25.0, 51.0, 19.0,
  7.0, 39.0, 13.0, 45.0, 5.0, 37.0, 15.0, 47.0,
  55.0, 23.0, 61.0, 29.0, 53.0, 21.0, 63.0, 31.0,
  8.0, 40.0, 2.0, 34.0, 10.0, 42.0, 0.0, 32.0,
  56.0, 24.0, 50.0, 18.0, 58.0, 26.0, 48.0, 16.0);

// world -> the torus's own frame: the turn about the vertical axis, then the tilt about the horizontal one
fn tor_local(p: vec3f) -> vec3f {
  let a = TAU * (F.phase * U.turns + U.start);
  let c = cos(a);
  let s = sin(a);
  let p1 = vec3f(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
  let ct = cos(U.tilt);
  let st = sin(U.tilt);
  return vec3f(p1.x, ct * p1.y - st * p1.z, st * p1.y + ct * p1.z);
}
// a direction in the torus's frame back to the world
fn tor_world(n: vec3f) -> vec3f {
  let a = TAU * (F.phase * U.turns + U.start);
  let c = cos(a);
  let s = sin(a);
  let ct = cos(U.tilt);
  let st = sin(U.tilt);
  let p1 = vec3f(n.x, ct * n.y + st * n.z, -st * n.y + ct * n.z);
  return vec3f(c * p1.x + s * p1.z, p1.y, -s * p1.x + c * p1.z);
}
fn tor_sd(q: vec3f) -> f32 { return length(vec2f(length(q.xy) - U.major, q.z)) - U.minor; }

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let cell = floor((i.pos.xy - U.origin) / U.pitch);
  // U.shift (cells): where the render's centre sits; the gif's lies half a cell up and left of the grid's middle (a
  // render centred on a pixel rather than between two: centre.py)
  let centre = U.origin + (cell + 0.5 - U.shift) * U.pitch;
  let xy = (centre / F.res - 0.5) * vec2f(F.res.x / F.res.y, -1.0) * U.view;
  // U.dist > 0: a perspective camera at (0, 0, dist) looking through the image plane z = 0; 0: orthographic rays
  var ro = vec3f(xy, 2.0);
  var rd = vec3f(0.0, 0.0, -1.0);
  var far = 4.0;
  if (U.dist > 0.0) {
    ro = vec3f(0.0, 0.0, U.dist);
    rd = normalize(vec3f(xy, -U.dist));
    far = U.dist + 2.0;
  }
  var t = 0.0;
  var hit = false;
  for (var k = 0; k < 200; k++) {
    let d = tor_sd(tor_local(ro + rd * t));
    if (d < 0.0002) { hit = true; break; }
    t += d;
    if (t > far) { break; }
  }
  var tone = 1.0;
  if (hit) {
    let q = tor_local(ro + rd * t);
    let nl = normalize(q - U.major * vec3f(normalize(q.xy), 0.0));
    let n = tor_world(nl);
    tone = saturate(U.gain * pow(max(dot(n, normalize(U.light)), 1e-6), U.gamma));
  }
  let m = (vec2i(cell) % vec2i(8) + vec2i(8)) % vec2i(8);
  let th = (SCREEN[m.y * 8 + m.x] + 0.5) / 64.0;
  return vec4f(select(U.ink, U.paper, th < tone), 1.0);
}
