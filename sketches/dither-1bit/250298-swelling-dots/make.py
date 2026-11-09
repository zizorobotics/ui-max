"""Writes the swelling dots' two shaders from the measurements (dots.json: the 1,120 fixed centres; curve.json: the
radius by the wave's phase, its speed and centre):
  wave.wgsl  the wave as a tone for the stipple pass (darkness 0..1 between the curve's smallest and largest radius)
  dots.wgsl  the dots themselves: discs at the gif's own centres, each radius = F(frame - its distance / speed), drawn
             with exact anti-aliased coverage and mixed in display values, as a 2D renderer does

  python sketches/dither-1bit/250298-swelling-dots/make.py
"""
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
cen = np.array(json.load(open(HERE / "dots.json"))["centres"])  # (row, column) in pixel indices
cv = json.load(open(HERE / "curve.json"))
F = np.array(cv["curve"])
# the gif's frame cuts a stipple that goes on past its edges: when the dots swell, dots outside ink the border.
# offframe.py reads them from what they ink on the plateau (mirroring the inner dots across the edges, tried first,
# changed nothing measurable: the border's gaps are where real dots outside are)
extra = np.array(json.load(open(HERE / "offframe.json"))["centres"]) if (HERE / "offframe.json").exists() else np.zeros((0, 2))
print("dots", len(cen), "+ off-frame", len(extra))
cen = np.concatenate([cen, extra]) if len(extra) else cen
N = len(cen)
pts = ",\n".join("  " + ", ".join("vec2f(%.2f, %.2f)" % (c[1] + 0.5, c[0] + 0.5) for c in cen[k:k + 6]) for k in range(0, N, 6))
curve = ",\n".join("  " + ", ".join("%.3f" % v for v in F[k:k + 16]) for k in range(0, len(F), 16))
head = """// The swelling dots (arena-250298): 1,120 black dots that never move, each swelling and shrinking with one radial wave
// that runs out from a centre a little above and left of the frame's middle, so an even stipple floods to solid and
// drains. CURVE is the dots' radius by the wave's phase (frames, 0.25 apart over the 64-frame loop), measured on the gif
// with exact overlaps (wave.py: equal discs ink the pixels nearer than R to a centre); a dot's phase is
// frame - (its distance from U.centre) / U.speed.
const NC = %d;
const CURVE = array<f32, %d>(
%s);
fn radius_at(dist: f32) -> f32 {
  let ph = (F.frame + U.phase - dist / U.speed) * 4.0;
  let n = f32(NC);
  let u = ph - floor(ph / n) * n;
  let j = i32(floor(u));
  return mix(CURVE[j %% NC], CURVE[(j + 1) %% NC], u - floor(u));
}
""" % (len(F), len(F), curve)
wave = head + """
// out: the darkness for the stipple pass as linear grey (paper share), 0 at the curve's smallest radius, 1 at its largest
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let r = radius_at(length(i.pos.xy - U.centre));
  let d = saturate((r - U.rmin) / (U.rmax - U.rmin));
  return vec4f(vec3f(1.0 - d), 1.0);
}
"""
dots = head + """
const ND = %d;
const P = array<vec2f, %d>(
%s);
// the gif's anti-aliasing is 8 samples a pixel resolved in linear light: its only greys are coverage k / 8 between
// the two inks (98, 132, 157, 178, 196, 212, 227). So: the standard 8x sample pattern, each sample ink when it lies in
// any disc near the pixel (each disc's radius from its own distance to the wave's centre), mixed in linear (U.ink,
// U.paper are linear)
const S = array<vec2f, 8>(vec2f(1.0, -3.0), vec2f(-1.0, 3.0), vec2f(5.0, 1.0), vec2f(-3.0, -5.0),
  vec2f(-5.0, 5.0), vec2f(-7.0, -1.0), vec2f(3.0, 7.0), vec2f(7.0, -7.0));
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  var mask = 0u;
  for (var k = 0; k < ND; k++) {
    let q = P[k];
    if (length(p - q) > U.rmax + 1.0) { continue; }
    let r = radius_at(length(q - U.centre));
    for (var s = 0u; s < 8u; s++) {
      if (length(p + S[s] / 16.0 - q) < r) { mask |= 1u << s; }
    }
  }
  return vec4f(mix(U.paper, U.ink, f32(countOneBits(mask)) / 8.0), 1.0);
}
""" % (N, N, pts)
(HERE / "wave.wgsl").write_text(wave, encoding="utf-8")
(HERE / "dots.wgsl").write_text(dots, encoding="utf-8")
print("dots", N, "curve", len(F), "speed", cv["speed"], "centre", cv["centre"], "-> wave.wgsl, dots.wgsl")
