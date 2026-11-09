# effect/pixel-upscale

## What it makes
Pixel art as it reaches us through Instagram, a blog or an export dialog: the art drawn at a fractional size (2.734 px
per art pixel for arena-4351174, the woven rug by hermippe_pixelart; 4.8 px for arena-4351190; ~8.6 px for the sticker
arena-4084237), its cells softened at the edges by the resampler and never turned into a blur. Every edge is a short
ramp, one-pixel lines stay one pixel and keep their darkness, and a cell's middle keeps its exact colour.

## The process
How pixel art usually reaches the collection: the artist exports the small drawing big, nearest, at a whole scale (4x,
8x: hard cells), and the site shrinks the export to its own width (1080 for Instagram) with an antialiasing filter, a
tent one output pixel wide (Pillow's bilinear shrink), in display values, because the files hold sRGB numbers and the
resizer never linearises them. Every cell edge then collects a share of the tent: a ramp about 1.6 px wide wherever the
edge falls between pixels, and a cell's middle keeps its colour. That is `kernel: "export"` (the default): each art
cell's exact area under a tent of `radius` document px (1 = Pillow's bilinear), the limit of a large export. The two
other kernels are the other pipeline, the small art upscaled straight to the big size by the resizer: `"cubic"` (Keys,
a = -0.5: Pillow's and browsers' bicubic; -0.75: Photoshop's older one) and `"linear"` (a tent per cell, the softest).
The pixels system draws the art nearest at its fractional scale (each cell exactly where it falls, 2 or 3 document
pixels wide); this step reads every cell back at its centre (a cell's centre always lands in a document pixel the cell
owns, for any scale > 1) and redoes the resizer's arithmetic per document pixel, at the art's own pitch per axis
(`scale: [1080 / 395, 1200 / 439]` for the rug, which the pixels system can only draw at one mean scale).
Measured on arena-4351174 (mean absolute display-value error against the JPEG, the 10-90 % edge rise by metrics.py):
nearest 0.035; post.blur 0.036+ (its linear-light mix brightens every white-on-black edge: mean luma 0.362 against the
JPEG's 0.335); the best display-space gaussian (sigma 0.5) 0.027; `cubic` 0.022 but edges 2.1 px; `export` 0.0100 with
edges 1.59 px (the JPEG's: 1.61), the same as an actual 8x export shrunk by Pillow (0.0097). The capture with `export`:
MAE 0.0097, no pixel off by more than 0.25, compare.py 0.983 (edges 0.989). The scripts are in
`sketches/pixel-1bit/4351174-woven-rug/measure/` (soften_test.py, keys_test.py, export_test.py, frame_check.py).

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "upscale resample bilinear soft pixel edges jpeg"` → `passes/pixelScale` (exact k x k
  integer upscaling, no softening, integer k only), `passes/blit` (one bilinear texture sample of a layer: the hardware
  filter in linear light, at the texture's own size, no cubic and no fractional cell grid), `passes/blur` (a gaussian in
  linear light: brightens white-on-black edges, the measured worst of the candidates), `systems/pixels` (draws the cells
  nearest at a fractional scale, one scale for both axes).
- `node tools/library.mjs search "fractional scale resample pitch mirrorY copies"` → `passes/pixelScale`, `systems/pixels`,
  `passes/blit` again; nothing that resamples by a kernel.
- `node tools/library.mjs search "woven rug mirrored figures checkerboard pyramids zigzag bands"` and `"pixel grid as a loom
  weaving stepped diagonals mirror fold"` → `systems/pixels`, `templates/house-props-doc`, `patterns/checker`,
  `plugins/effect/weave-screen` (a locked screen over a colour field: not a resample).
- The recipes' display-space softeners (`recipes/score-diagram/figure-screenshot/soften.wgsl`, `kunst-tunnels/cut.wgsl`)
  are a fixed 3-tap [a, 1 - 2a, a] at the document's own pixels: a screenshot's half-pixel blur, with no cell grid, so a
  2.734 px cell gets the same ramp at every edge instead of the resizer's phase-dependent one, and they live inline in
  one recipe each. This step is that idea at the art's pitch with the resizer's kernel, reusable by any upscaled pixel art.

## Cost
One full-screen pass: 16 texel loads (`textureLoad`, no sampler) and 8 kernel weights (10 tent integrals for
`export`) per document pixel, no loops (the 4 x 4 taps are unrolled), no extra textures. At 1080 x 1200: 0.027 ms of
GPU time on the 5090 (the rug's capture).

## Refuses
It does not find the grid: give it the pitch and origin you measured (the rug's `measure/pitch.py` and `resample.py`
do that; `tools/pixelgrid.py` reads integer grids). It does not add JPEG blocks, ringing or chroma subsampling (the
trace's "three grey levels" on such pictures are that noise: not worth copying), and it does not downscale (a scale of 1
or less is refused: a cell's centre must fall inside a document pixel the cell owns). It treats the whole image as one art grid: draw one sprite
grid per piece, or run it on a layer (`finish`) that holds only that sprite.
