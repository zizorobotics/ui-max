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
