# effect/dye-grain

## What it makes
The grain of a print laid in dye, one pass per ink: thin dye breaks into fine clumps with paper showing between them,
each ink with its own clumps, while the solids stay even and the colour of every tint stays the dye's own (a pale
magenta is a rose pink, not a salmon). Built for Sonia Landy Sheridan's "Stretched Plant #2" (arena-5328999), a 3M
Color-in-Color print: a thermal dye-transfer colour copier whose cyan, magenta and yellow passes each take up their dye
in their own uneven specks.

## The process
A dye-transfer copier (or a riso drum, a sublimation printer) lays each ink in its own pass. The dye does not land as
an even film: it transfers in clumps, so at a pixel the density is the pass's intended density times how much that
spot took up, a field that averages 1 over the sheet (the dye is all there, only uneven) and is clumped at two scales
(single specks of `cell` px over softer clumps of `clump` px). A thin tint breaks visibly into specks; a full layer
fills every valley and is nearly even (`solid` damps the grain as the density approaches 1). Each pass is a separate
run through the machine, so each ink has its own field (`seed` + the channel), and where two inks' clumps meet the
overlap shows as darker specks of the mixed colour.

The step works on densities, before the inks are laid: rgb in = the three inks' densities (what `paper` reads with
`inks: [...]`, or luma for one ink with `mono: 1`), rgb out = the same densities with the grain. Then `paper` turns them
into colour with Beer-Lambert (paper × (ink / paper)^density), which is what keeps a tint's hue: a mean density of 0.27
of a crimson magenta is a rose pink, whereas the same share of solid specks mixed with white (`toner`, `copyGeneration`,
any area model) is a duller, warmer pink.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "grain per ink dye density mottle each plate"`: passes/paper (Beer-Lambert dye inks, the
  right colour model, but its only per-pixel grain is `dry`, which keeps thin ink on the tooth's peaks and so thins the
  tint: the mean density drops, the haze lightens, and all three inks share one tooth), patterns/grain (a 1-bit white-noise
  screen: area, not density), passes/copyGeneration (a thresholded screen: solid specks, an area model), passes/toner
  (coverage mixed paper-to-ink: an area model), templates/chemigram-run (three dye layers through paper, no grain).
- `search "dye transfer uneven take-up speckle thin dye"`: passes/paper, fields/advect and fields/fluid (dye moved by a
  flow, not grain), templates/palm-riso (a riso screen through copyGeneration, one ink, area), templates/orb-bleed.
- `search "paper inks density dry tooth"`: passes/paper, passes/stipple (pen dots, area), passes/xerox (toner on edges),
  passes/toner.
In the build (sketches/xerox-print/5328999-stretched-plant), three dye plates through copyGeneration (solid specks, one
pass per ink) scored 0.889 and printed the rose-pink ground as red specks; the same plates as densities through paper
without grain scored 0.840 (right colour, far too smooth: detail 0.59); with this grain inline 0.923, then 0.942. The
researcher's gap tag for the reference, `collage-layer-misregister`, asks for exactly this part: "each colour pass with
its own mottle and coverage". It would serve the lane's other colour-copier prints (arena-5329014, arena-5328957,
arena-25919660) and any riso or sublimation print laid as densities.

## Cost
One full-screen pass: one texture load, three integer hashes and three simplex noises per pixel (one each with `mono`).
0.05 ms at 1637 x 2100 on this machine. No loops.

## Refuses
It does not lay the inks or choose their colours (`paper` with `inks` does, after it), does not move the plates
(misregistration is `misregister` or the plates' own offsets), does not threshold (a toner's solid specks are
`copyGeneration`), does not blur, and does not make the sheet's own texture (paper's fibre, mottle and tooth). The grain
does not move between frames unless `animate` is 1.
