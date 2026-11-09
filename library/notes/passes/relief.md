# relief: a crater field as a height layer (scan-relief-2, 2026-11-09)

A moon's shaded relief (arena-2601514, the Phobos net) is a height layer under `relief`, not a picture:
`recipes/score-diagram/crater-net/craters.wgsl` writes height as luma (0.5 + h / unit, h in px) from four power-law
scales of jittered cells (a crater per cell with some probability: many small, few large), and a `finish` runs
`["relief", { "height": "@height", "strength": 60, "azimuth": 315, "elevation": 30, "ambient": 0.35, "albedo": "#a4a4a4" }]`.
What it took:
- **The bowl's profile decides the look.** A parabolic bowl `d^2 - 1` has a kink at the rim: under the lamp each crater
  reads as a flat disc with a hard outline. A soft bowl `-(1 - d^2)^2` meets the ground smoothly and reads as the
  shaded-relief map's soft craters.
- **Which way is up.** Maps of small moons show their craters as soft bumps lit from the top left; bowls (negative
  height) lit from the bottom right (azimuth 315) read the same way. Flip the azimuth before you flip the heights.
- **albedo sets the mean, strength and elevation the contrast.** With `albedo` given, a flat area keeps exactly that
  colour; raising it 14 levels (#a4 to #b2) took the region map from 0.77 to 0.63 (the net too light). Change the
  contrast with strength and elevation, the mean with albedo.
- **Swells are slopes too.** A broad fbm swell of 30 px under strength 70 put big dark patches across the net; keep
  the swells low (12) and let the craters carry the relief.
- Grooves as a sine across a direction need a hard warp (4 x fbm on the phase) or they read as a fingerprint moire.
