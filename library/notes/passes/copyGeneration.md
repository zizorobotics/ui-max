# copyGeneration: a toner, not a dye (toner-grit-1, 2026-11-09)

copyGeneration prints solid specks: a 30 % tint comes out as 30 % of the area in full-strength ink with paper between.
Mixed back by the photograph's blur that is an area mix (Murray-Davies), and it has its own colour: a magenta tint
made of solid magenta specks is a dull salmon-pink, while the same amount of dye laid thin (Beer-Lambert, `paper`
with `inks`) is a clear rose pink. So:
- **A black-and-white photocopy, a riso, a laser print**: copyGeneration (toner or ink in solid specks) is right.
- **A colour copier of the 1970s (3M Color-in-Color: thermal dye transfer), a dye-sublimation print, a chemigram**:
  the tints are dye at partial density. Lay the plates as densities through `paper` (`inks: [c, m, y]`) and give each
  pass its grain with `effect/dye-grain` (mean kept, solids even). Test it on the tints: if the light ground's blue
  is above its green while the solid red absorbs more blue than green, the red is magenta over yellow and the print is
  dye (arena-5328999: copyGeneration plates 0.912, dye plates 0.944 and the right pinks).
- **Feeding a plate measured from a scan**: a solve in log space gives density d; copyGeneration wants area
  a = (1 - T^d) / (1 - T) on the ink's most absorbing channel (T = ink / paper there). Fed d directly it prints a
  third of the ink (arena-5328999 round 1: 0.687, the ground almost white).
The piece's measure scripts (sketches/xerox-print/5328999-stretched-plant/measure/) solve the plates, and
recipes/xerox-print/stretched-plant-dyes is the template.

# copyGeneration: a velvety dark copy on a high-resolution scan (scan-relief-1, 2026-11-09)

telescope-copy's settings (cell 4.5, soften [0.8, 2.2], edge 0.35) are for a copy seen small. On a scan at ~1700 px
(arena-3923764, Maria Lai's dark copy under thread) they print coarse blobs of solid toner and paper: the field came
out mid-grey and blotchy (region 0.24). A dark copy that reads as grey velvet: `cell` 1.4, `soften` [0.7, 1.0],
`edge` 1, `grain` 0.04, `speckle` 0.08, then a `blur` 0.6 in the same `finish` chain (the scan). With a fine cell and
grain on, the copy prints **0.15-0.2 coverage lighter than its master**: set the master darker than the tone you
measured (a field scanned at 55 wanted `#0a0a0a`; a band at 146 wanted `#7a7a7a`) and the `ink` darker than the
darkest field (`#1d1d1d`). Lighter washes in the copy are feathered shapes in the master, not `uneven`.
`recipes/xerox-print/thread-on-copy.json`.

# copyGeneration is a screen: an analog copier's high-key copy is not (scan-relief-2, 2026-11-09)

A 1960s xerographic copy of a photograph (arena-25926722, Munari) is continuous tone: smooth grey where the lid was,
solid black window grids, everything else burnt out white, and no dot structure anywhere. copyGeneration's random screen
printed the lid's grey as coarse speckle (round 1: grain 0.48). Use a steep curve instead: `smoothstep(0.3, 0.6, e)` on
the exposure, ink 0.08, paper 0.97 (an inline shader, `recipes/xerox-print/slid-copy/drum.wgsl`), then a 0.3 blur and
`effect/scan-grain` 0.01. If the original moved on the glass while the bar ran, `effect/scan-sweep` makes the exposure.
