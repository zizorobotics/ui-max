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

## Not for upscaled pixel art (pixel-craft-1, 2026-11-09)
A pixel picture posted at a fractional pitch (soft 1.6 px edges, "medium edges" and "blur ≤ 0.3" in its trace) was not
blurred: it was exported big and shrunk by the site in display values. `post.blur` mixes in linear light, so every
white-on-black edge brightens (arena-4351174: mean luma 0.362 against the JPEG's 0.335; error 0.036+, worse than no blur
at 0.035). Use `plugins/effect/pixel-upscale` (`kernel: "export"`, `radius: 1`, the measured pitch as `scale: [sx, sy]`):
error 0.0097, edges 1.6 px like the JPEG's, compare.py 0.983.

## `radius` is not sigma; a wide blur is many small passes (type-as-matter-2, 2026-11-09)
One pass is a 9-tap kernel read at 0, ±1.3846 r, ±3.2308 r (weights 0.2270, 0.3162, 0.0703): its sigma is about
**1.69 × radius**, and passes add in quadrature, so sigma = 1.69 · radius · √passes. For a gaussian of sigma 6 use
`{ "radius": 1.255, "passes": 8 }`, not `radius: 4.2` in one pass: at a large radius the five taps sit 5 and 13 px apart
and the kernel rings. My first gooey cut used radius 1.5 × 8 passes thinking sigma = 1.414 r and got sigma 7.2: the
dots shrank and the edges went soft (compare.py 0.728 → 0.865 once fixed). Blur then cut is the gooey look:
`recipes/type-ascii/gooey-letter.json` (and the note on `passes/threshold`).
