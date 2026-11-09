# gradientMap: put the stops where your shader's grey is (signal-glitch-1, 2026-11-08)

The pass reads the source's luma **after the sRGB curve** (`linear_to_srgb(luma)`), then `pow(…, gamma)`. A `shader`
system that writes a designed grey `g` (0..1) as linear light therefore lands at stop position `srgb(g)`, not `g`:
a grey of 0.1 sits at 0.35 on the ramp, so a dark olive stop at 0.08 is never reached and the shadows go blue.

- Give the pass `"gamma": 2.2` and write the grey straight out (`vec4f(vec3f(g), 1.0)`): `srgb(g)^2.2 ≈ g` (0.1 → 0.099,
  0.5 → 0.508), so every stop position is the grey your shader wrote. `recipes/glitch-signal/band-stairs.json` does this
  (a grey clip painted warm black → olive → grey-green → navy → blue → periwinkle → lavender-white).
- At most 8 stops: more are resampled evenly over the range and the exact positions are lost.
- A blur before the map makes every hard edge pass through the middle stops (blue fringes on a black-to-white edge);
  if the reference's edges are hard (trace `edges.hardness` ≥ 0.8), skip the blur: the anti-aliased pixel already gives a
  one-pixel fringe. The blur cost band-stairs' first round its edges (0.49 → 0.85 without it).
