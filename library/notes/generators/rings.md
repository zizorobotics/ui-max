# rings: half rings, butt ends and the flattening tolerance (op-warp-1, 2026-11-08)

Half rings (or any arc of a ring) from the `rings` generator: each circle is a closed path that starts at 3 o'clock and
runs clockwise on screen, so `"each": { "trim": [0.5, 1] }` is the top half and `[0, 0.5]` the bottom; `rotate` turns
every path about the generator's `center` (deg, clockwise). `recipes/dither-1bit/half-ring-turns.json` is the worked case:
sixteen half rings, ring i turning i + 1 times a loop under one ease, one formula.

Two things that cost rounds:
1. **Set `"tolerance": 0.01` on the generator item when the ends show.** Circles are flattened to a polygon whose chords
   stray up to `tolerance` px (default 0.25) from the circle. A butt cap is cut square to the last chord, not to the
   radius, so at r ~ 220 px the end leans by up to 2.6 deg (half a pixel across a 14 px band), and the edges between
   vertices sit up to 0.25 px inside the radius. At 0.01 px a 235 px circle has ~340 chords and draws in 0.02 ms.
2. **A seam along the diameter is a trim, not a gap in the drawing.** When the halves of a reference stop short of the
   diameter (a white seam), trim each end by the seam's arc length: `"trim": ["=0.5 + seam / (TAU * r)", "=1 - seam /
   (TAU * r)"]` with the radii in a `per` table as `r`. A radial trim matched the reference as well as a chord cut did.

Measuring the geometry: 0.5 crossings of a palette-quantised gif are biased by up to half a pixel. Fitting a CPU model of
the drawing to the frames pixel by pixel (coverage by sub-samples, display-space alpha, the gif's palette; coordinate
descent on the share of pixels off by more than 64) found centre, radii, pen and seam to 0.06 px in a minute
(`sketches/dither-1bit/1160619-half-rings/measure/model.py`).
