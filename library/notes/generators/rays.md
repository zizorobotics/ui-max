# rays: re-fit a measured fan to the photograph (paper-ink-2, 2026-11-09)

fan-written's (and fan-notes') rays are off the photograph's by about 0.4° on average (arena-195587): harmless near the
origin, but a 400 px ray 0.3° off ends 2 px beside its note, and the long diagonals into block C missed the print's lines
entirely. `sketches/score-diagram/195587-imaginary-landscape/measure/refit.py` re-fits them:
- per ray, the angle within ±0.5° whose line carries the most **excess** ink (on the line minus the darker of two side lines
  3 px off: staves and notes darken the side lines too, so crossings do not count), summed from r 90 to the ray's length;
- the end, the last radius whose 8 px window still averages over 22 grey levels of excess;
- `--unique`: each angle used once per set, rays at least 0.08° apart. Without it the dense bundles collapse onto their
  strongest lines and the fan reads as fewer, heavier strokes (0.883 against 0.913).
Even unique, the dense upper bundle came out coarser than the template's (0.909); re-fitting only the lower, sparser set
was best (0.916, region 0.820 against 0.793, ink 0.99 of the print's). `measure/rayends.png`-style sheets (fitted rays red
over the photograph, template ends blue) show at once which rays to trust.

Ink: a lone ray in the print carries about 0.9 px of full ink, the template's about 0.5, but raising the rays' opacity
darkens the saturated core and the score blocks first (1.6 / 1.8: 1.26× the print's ink, 0.891). Compare ink per block
(`measure/blocks.py`) before touching ray weights.
