# orb-bleed: fit the shader's own numbers to the reference; the brushed edge (colour-bloom-2, 2026-11-09)

- **Fit, don't hand-tune.** orb-bleed is closed-form (a capsule distance, smoothsteps, Beer-Lambert), so a numpy twin
  of its fragment shader (noise replaced by its mean) fitted with `scipy.optimize.least_squares` in OKLab against the
  reference, on a 2 px grid, does in four minutes what eight hand rounds did not: mean ΔE 0.026 → 0.012, compare's
  region 0.726 → 0.907. The twin and its fitter: `recipes/chroma-field/orb-run/twin.py` (`fit`, then `write` puts the
  numbers into piece.json). Hold the disc's edge (`sK.x` ≤ 0.9): a 2 px grid averages the reference's crisp outline, so a
  free fit softens it (edges 0.989 → 0.783).
- **What the fit found** (all three were the template's "known misses"): the black core does not run down as a column, it
  narrows in a V under the orb (`kIn` 0.42, `kMax` 70, its edge softening 0.29 px per px of run); the indigo absorbs red and
  green about equally (`epsB` ≈ 2.1, 2.2, 0.67, not 3.6, 3.1, 1), which is why the template's navy end went black-blue
  (4, 4, 68 where the print is 31, 13, 99); the run widens as it falls (`r2` 88 > `r1` 72).
- **A fourth dye: the fast cyan front.** The blue's outer rim is cyan (optical density 1.77 / 1.17 / 0.37 there) while the
  column is violet inside: the fastest component of the blue runs farthest. `cAmt`, `cOff`, `sC`, `epsC` (red only),
  stronger on one side (`cSide`).
- **The brushed edge (gap `brush-edge`).** The emulsion was laid with a wide flat brush in vertical strokes, each ending at
  its own height; below the end the paper is the border's white (blue channel 247, not the cream's 232), so the edge is
  the emulsion's, not the dye's. The pink stops at its own stroke ends a few px higher, pools just above them and keeps a
  pale share below in some strokes. Measured per column (`orb-run/edge.py`: the first row whose blue stays above 240;
  `brush.py`: where paper-green minus green drops under 14) and written as strokes `[x0, x1, end, tail]` with a row of
  bristle teeth (`teeth`, `teethF`) and bristle streaks along the brush's travel only in the last ~30 px before the end
  (streaks over the whole pink read as a curtain).
- **Paper fibre, faintly.** The border's watercolour texture measures sd 1.64 (luma minus a 9 px box) against 0.8 for
  uniform grain, but matching it (`fibre` 0.045) pushed compare's grain to 0.82 and detail to 0.85: the comparer reads
  grain in the flattest 40 %, the border. `fibre` 0.015 with `grain` 0.02 keeps both above 0.93.
- Result: `recipes/chroma-field/orb-run.json` (0.967, region 0.910, 76 by eye against the hand shader's 70); still off:
  the stroke ends are clean blocks with teeth where the print's are painterly.
