# templates/noise-smear: placing the colour (signal-glitch-2, 2026-11-09)

The template's colour comes from an anisotropic-noise ramp, so its region map stays low (0.314 on arena-263741): the
olive, teal and blue sit where the noise puts them, not where the reference has them. What worked
(`sketches/glitch-signal/263741-streak-field/work/palette.py`):

- **Along a slant, colour placement is one-dimensional.** `x0 = x + slope * y` is constant along a streak, so the
  reference's mean colour in bins across x0 (24 here) by a few bands down (2) is the field the streaks carry. Measure
  it in linear RGB.
- **An inline rule can index its own local array, never a uniform vector.** Pass the table as params `k0..k47`
  (3-arrays arrive as `vec3f`), build `var $tab = array<vec3f, 48>(R.k0, …, R.k47);` in the emit rule and read it
  bilinearly. Mix in the old ramp's hue at the table's luminance (`hue` 0.35) for the streak-to-streak changes.
- **Calibrate per bin against the capture, not the reference alone.** A table equal to the reference's means renders far
  too dark (overall 0.65, region 0): the dots cover only part of the field, the drag averages in the black between them
  and the grain takes its share. `table *= reference / ours` per bin and channel, clamped to [0.4, 2.5], twice: 0.785 /
  region 0.374.
- **Keep the grain.** The reference's grain is strong (0.106). Lightening `silver` to make the colour read saturated
  cost more in grain and detail than it gained (0.700). Raise `grade` saturation instead (1.6).
- **What a per-bin mean cannot hold:** the saturation of streaks of different hues side by side (their mean is grey),
  and the seams' rainbow S-folds (the drag's tears give a dark crack with a thin lip). A table of hue shares per bin, and
  tears with a bend and a hue ramp on the lip, are the two additions still missing.
