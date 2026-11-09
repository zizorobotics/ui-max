"""Writes ring.wgsl: the speck ring's ink density as the gif's own two factors (polar.py): a radial profile (the ring's
solid core with its grainy tails, the same in every frame) times an angular factor per frame (the travelling dip that
opens the ring and closes it). The shader writes the paper share as a linear grey; errorDiffuse's random kernel, held
still (animate 0), throws the specks from it, as the gif's fixed white-noise screen does.

  python sketches/dither-1bit/5966399-speck-ring/make.py
"""
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
p = json.load(open(HERE / "polar.json"))
rad = np.clip(np.array(p["radial"]), 0, None)
ang = np.array(p["angular"])
T, NA = ang.shape
# a light circular smoothing of each frame's angular factor ([1, 2, 1] / 4 over 5-degree bins)
ang = (np.roll(ang, 1, axis=1) + 2 * ang + np.roll(ang, -1, axis=1)) / 4
ang = np.clip(ang, 0, None)


def table(v, per=12):
    return ",\n".join("  " + ", ".join("%.3f" % x for x in v[k:k + per]) for k in range(0, len(v), per))


wgsl = """// The speck ring (arena-5966399): a ring of near-black specks on pale grey whose one arc thins to a loose spray, the thin
// arc travelling round until the ring closes, then opening again. The density is the gif's own two factors (polar.py,
// make.py): RAD, the ring by radius (a solid core from r ~ 120 to 240 px with grainy tails both sides; 8 px bins from
// U.r0, the same in every frame) times ANG, the angular factor per frame (72 bins of 5 degrees, %d frames: the dip, fully
// open and ~170 degrees wide in frames 0-5, filling in to ~0.06 deep by frame 11, deepening again, while it travels ~20
// degrees a frame). Out: ink or paper through a fixed white-noise screen (U.clump: how much of its four neighbours'
// noise each pixel's threshold takes); U.clump < 0 writes the paper share as linear grey for errorDiffuse random instead.

const NR = %d;
const RAD = array<f32, %d>(
%s);
const ANG = array<f32, %d>(
%s);

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let d = i.pos.xy - U.centre;
  let r = length(d);
  let a = (degrees(atan2(d.y, d.x)) + 360.0) %% 360.0;
  let fr = (r - U.r0 - 4.0) / 8.0;
  let r0 = i32(floor(fr));
  let rt = fr - floor(fr);
  let rad = mix(RAD[clamp(r0, 0, NR - 1)], RAD[clamp(r0 + 1, 0, NR - 1)], rt) * select(1.0, 0.0, r0 >= NR - 1 || fr < 0.0);
  let fa = (a - 2.5) / 5.0;
  let a0 = floor(fa);
  let at = fa - a0;
  let j0 = (i32(a0) + 72) %% 72;
  let j1 = (j0 + 1) %% 72;
  let k = i32(floor(F.frame + 0.5)) %% %d;
  let ang = mix(ANG[k * 72 + j0], ANG[k * 72 + j1], at);
  let ink = clamp(rad * ang * U.gain, 0.0, 1.0);
  if (U.clump < 0.0) { return vec4f(vec3f(1.0 - ink), 1.0); }
  // the screen inline: a fixed white noise per pixel (U.seed, never the frame), mixed with U.clump of its four
  // neighbours' (the gif's specks clump a little: a neighbour of an ink pixel is ink ~0.025 more often than the density)
  let q = floor(i.pos.xy) + vec2f(U.seed * 131.0, U.seed * 71.0);
  let nb = hash12(q + vec2f(1.0, 0.0)) + hash12(q - vec2f(1.0, 0.0)) + hash12(q + vec2f(0.0, 1.0)) + hash12(q - vec2f(0.0, 1.0));
  // a lightly blurred white noise, kept in 0..1 (so empty paper stays clean): its specks clump and its response is a
  // little steeper than the density, as the gif's are (a zero-mean mix that stays uniform scored worse: 0.944 to 0.971)
  let thr = (hash12(q) + U.clump * 0.25 * nb) / (1.0 + U.clump);
  return vec4f(select(U.paper, U.ink, thr < ink), 1.0);
}
""" % (T, len(rad), len(rad), table(rad), T * NA, table(ang.ravel()), T)
(HERE / "ring.wgsl").write_text(wgsl, encoding="utf-8")
print("radial bins", len(rad), "frames", T, "angles", NA, "-> ring.wgsl")
