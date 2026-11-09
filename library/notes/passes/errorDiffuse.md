# errorDiffuse: a colour dither (mono 0, levels > 2) is not a gif's palette (colour-bloom-1, 2026-11-09)

- With `mono: 0` and `levels` above 2, the default `space: "srgb"` quantises DISPLAY tones per channel, but the ink pass
  writes each level as a linear mix of `ink` and `paper` (black and white by default). A level of 0.5 is then 0.5
  linear, shown as 0.735: every colour lifts toward pastel, a dark ground turns blue-grey. On arena-29855773 (a dark,
  saturated clip) that read as a washed-out picture (overall 0.38). 1-bit work (levels 2) is unaffected.
- A gif encoder is not a uniform grid of levels: its palette is adaptive (median cut, a few hundred colours where the
  picture's colours are), so a flat ground that sits on a palette colour stays clean, and the dither shows only in the
  gradients between entries. A uniform grid of 11 levels dithers that ground heavily (flat-area grain 0.071 against
  the reference's 0.010). Measure first: the reference's grain per channel, its channel correlation and its neighbour
  correlation (error diffusion gives a negative one, -0.16 there).
- What stood in: `effect/scan-grain` with `mono: 0.3, soft: 0, block: 0, coverage: 1, dark: 0` (crisp per-channel noise,
  none on the dark ground): flat-area grain 0.010-0.011 against 0.0097. An adaptive-palette dither is still missing.

## The bayer kernel cannot move its lattice (1-bit-stipple-2, 2026-11-09)
- `kernel: "bayer"` thresholds each cell with `bayer8(cell)` from cell 0, 0 (cells `floor(pos / scale)` from the
  frame's corner): no offset, no other matrix, no grid origin. A gif's ordered screen is often the same matrix shifted
  (arena-14871647: the standard 8 x 8 at offset 2, 2) or on a grid that does not start at 0 (origin 0.243 px there), and
  then every lit tone opens the lattice in the wrong cells (the region map pays). Find the offset by counting, per
  symmetry and offset, the neighbour pairs where the higher threshold is lit and the lower one dark (fewest wins:
  `sketches/dither-1bit/14871647-bayer-torus/screen.py`), and screen inline in a shader with the table, one sample per
  cell; enlarge with `effect/pixel-upscale` when the cells were resampled (`templates/bayer-torus`).
