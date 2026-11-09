# threshold: the gooey cut, and why its edge goes soft after a wide blur (type-as-matter-2, 2026-11-09)

Blur then threshold is the classic gooey (metaball) look: shapes drawn white into one layer, a wide gaussian, a cut.
Shapes closer than about two sigmas grow necks to each other and let go as they part; a letter dragged over a dot grid
beads along every edge (arena-1515156, `recipes/type-ascii/gooey-letter.json`). Against that gif it beat every smooth
minimum of two distance fields (cubic, quadratic, exponential, root smin, fitted on the CPU over the band round the
letter): 3420 differing pixels a frame against 4460, the long thin necks only the blur gives.

- `passes/threshold` cuts with a fixed `soft` in luma units: the edge is `2 · soft / |∇G|` px wide, and after a
  sigma-6 blur |∇G| is only about 0.06 per px, so `soft: 0.07` gave 2.3 px edges (compare.py edges 0.63, the dots
  blurry). For a crisp cut divide by the gradient instead: `recipes/type-ascii/gooey-letter/cut.wgsl` reads the blurred
  layer (a `finish` system with only `["blur", …]` `into` a layer) and lays `clamp(0.5 + (G − level) / (|∇G| · edge))`
  on in display values (`edge` 1.35 px matched the gif's 1.5 px 10–90 %).
- The level moves straight edges: at `level` t a long edge moves out by σ · Φ⁻¹(1 − t) (t 0.4, σ 6: 1.5 px), and convex
  corners round by about σ. A letter traced off the reference's result is already fat and round: inset it by that much
  (the template's build.py re-contours its distance field at −1 px), then fit sigma, level and the dot radius together
  (`measure/model.py --gooey2`).
- Set the blur by sigma: `post.blur`'s sigma is 1.69 × radius per pass (the note on `passes/blur`).
