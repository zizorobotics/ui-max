# shape: one shape clipped by another (flat-editorial-1, 2026-11-08)

The shape system has no clip or mask key. When a shape must vanish outside another (a black disc slid over a pale one,
a moon's phase, the overlap of a Venn diagram, a bite out of a circle), draw the **intersection itself** as a `path`
whose `d` is two SVG arcs. `path` flattens arcs within `tolerance` (0.02 is invisible) and the edges get exact coverage:
```json
{ "shape": "path", "d": "M 333.834 609.398 A 78.105 78.105 0 0 0 418.506 511.439 A 77.13 77.13 0 0 0 333.834 609.398 Z",
  "fill": "#000000", "tolerance": 0.02 }
```
For circles A (centre c, radius Ra) and B (centre b, radius Rb), d = |b − c|, u the unit vector c → b, n = (−u.y, u.x):
- a = (d² + Ra² − Rb²) / 2d, h = √(Ra² − a²); the crossings are P1,2 = c + a·u ± h·n (none when d ≥ Ra + Rb).
- The lens is: M P1, the arc of A to P2 (large-arc 1 only when a < 0), the arc of B back to P1 (large-arc 1 only when
  d − a < 0: a small offset with Ra > Rb), Z.
- The sweep flag: 1 when the arc, going by increasing angle in y-down coordinates, meets the arc's middle point (for A:
  c + Ra·u; for B: b − Rb·u) before its end point; else 0. Compute it, do not guess it.
- The part of A outside B (a crescent) is the same two arcs with A's other side (flip A's large-arc flag and sweep).

Why not order or blend: a slid disc reaches past its own circle into a neighbour's (12 discs 171 px apart, offsets up to
130 px), so drawing order cannot hide it, `multiply` darkens the neighbour too, and even-odd contours fill B − A as well.
`recipes/score-diagram/disc-bites.json` holds twelve such lenses; `recipes/score-diagram/disc-bites/lens.mjs` turns a
list of `{ c, b }` centres into the path items (`node lens.mjs cells.json 78.105 77.13`).

# shape: a reference full of blobs, measured in one call (type-as-matter-1, 2026-11-08)

A specimen of many similar marks (periods from a hundred fonts, dots, pebbles, punctuation, confetti) is faster and more
exact measured than placed: `python recipes/dither-1bit/font-periods/fit.py <image> <piece.json> --report` prints every
mark's fit, and without `--report` writes them into the document's shape system (`--system <name>`, `--count n` to
assert the number found, `--light | --dark` for the ink tone).
- Round marks become `ellipse` items from their coverage moments (centre, semi-axes, `rotate`): an italic face's
  period is a turned ellipse (-42.5 deg in the font-periods reference), which a box from `boxes.py` cannot say.
- A mark the ellipse misses (residual above 0.06) becomes a `polygon` from its straight edges: each edge is a peak of
  the outward-normal angle histogram, fitted by total least squares; corners where neighbours meet. Kinked sides and
  chamfers come out as extra corners (pentagons, octagons) on their own.
- A residual of 0.02-0.03 is a JPEG's own edge noise: the fit is done. A mark whose moments equal another's is the same
  glyph: a weak fit borrows the twin's outline, moved.
- On an embed whose manifest `file` is null (only `preview.jpg`), `analyze.py`, `compare.py <piece>` and `recipes.mjs
  verify` stop on the missing file; `boxes.py` and `fit.py` take the image path.

# shape: soft colour fields, fitted; and the crease of a thin feathered shape (colour-bloom-1, 2026-11-09)

- `feather` is a Gaussian of the SIGNED DISTANCE with sigma = feather / 4 (wgsl/shapes.js `shp_cov`; the quad reaches
  one feather past the outline, so the tail is there), not a blur of the shape. On a shape thinner than about two
  sigmas (an ellipse with ry 19 and feather 88) the coverage keeps the distance's kink on the medial axis: a thin bright
  crease runs down the middle of a soft band. Widen the shape, or blur the field after it (`["blur", { "radius": 6 }]`
  in post, or a `finish` system on its layer): a true blur has no crease.
- A blurred colour field (a defocused video, a gradient poster) is faster and more exact fitted than placed:
  `python recipes/chroma-field/scan-clip/fit.py --frames <png frames> --layers <layers.json> --write <piece.json>`
  fits feathered ellipses with the renderer's own model (exact ellipse distance, sigma = feather / 4, over in linear
  light) to the frames' time-mean, then refits place, radii and feather per frame with a spring and writes keys.
  Seven ellipses held arena-4000934's mean to rms 5.6 / 255 (region 0.861). An ellipse cannot say a slab with a
  straight edge and a corner: that stays soft (use a polygon there).
