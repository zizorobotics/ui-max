# amiga: a global palette breaks a logo's colour ranges (chrome-bevel-1, 2026-11-09)

`amiga` adds a Bayer offset to each colour and snaps it to the nearest entry of ONE listed palette. On a demoscene logo
whose palette is several short ranges of close colours (arena-32412198: a ground and its shadow, eleven crystal violets,
a white; arena-32412051: six creams, ten teals) that crosses ranges:
- a soft shadow's penumbra halfway between ground #1f1f2f and shadow #131727 snaps to the crystal's #1b1b27 (nearer the
  midpoint than either end) and comes out as a band of a third colour, where the original has a one-pixel checker of the two;
- a dim cream face near a pale teal can dither into teal, and a gradient between non-neighbouring entries mixes colours an
  artist never put side by side.
Use `effect/ramp-dither` (a plugin) when the reference is hand-shaded in ranges: `ramps` lists each material's range dark
to light, a lone colour is a ramp of one, and every cell takes one of the two neighbouring entries of the ramp its colour
lies on (OKLab), by `bayer2` (checkers) to `bayer8`. `hold` keeps entries flat, `reach` passes colours far from every ramp.
`amiga` stays the right step for a raytraced logo quantised to the screen's palette (interference, letters-possessed).
