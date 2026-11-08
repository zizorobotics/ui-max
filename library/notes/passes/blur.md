# blur: it drops a layer's alpha (paper-ink-1, 2026-11-08)

`post.blur` (lib/engine/post.js) blurs `.rgb` and writes `alpha = 1.0`. On the image that is harmless; on a **layer**
(`{ "type": "finish", "src": "@fig", "post": [["blur", …]] }`) it is not: a layer holds premultiplied ink with alpha 0
where nothing was drawn, and after the blur every pixel is opaque, so black ink on a transparent layer comes back as a
frame of solid black (arena-1205181, round 2: compare.py "your render is one colour (#000000)").

To soften one layer and lay it over the rest (a resampled bitmap figure in a screenshot, a softer scan pasted on a page):
- read the layer in a `shader` system and filter its alpha yourself: `recipes/score-diagram/figure-screenshot/soften.wgsl`
  (black ink: each tap's display value over white is `srgb(1 − a)`, mixed by a separable 3-tap `[a, 1 − 2a, a]` in display
  values, as a screenshot resampler does; `kunst-tunnels/cut.wgsl` does the same for a gif export);
- or draw the layer as white coverage on black and finish it with `["blur"], ["paper", { "invert": … }]`, which turns
  coverage into an opaque sheet (the four-elements order), then draw what must stay crisp after it.
