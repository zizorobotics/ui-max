# effect/weave-screen

## What it makes
A colour field seen only through a locked woven screen: a regular lattice of tiny pixel crosses with two short black
slots per 8 x 8 cell (a quincunx on the 45-degree lattice, 5.25 px apart in the gif), through which churning colour
shows; the field moves, the weave never does. Built for Nicolas Boillot's 2012 "Lambeaux" gifs, arena-5152579 (the
churning blotches) and its sibling arena-5152578 (a warm oval in a dark ring), which share the same screen.

## The process
A woven screen laid over a lit picture, or an ordered dither with a clustered cell: each place of the 8 x 8 cell has its
own threshold, the tone at which light first comes through there. The places that light first are the threads (they
print strongest); the two slots never light (the holes of the weave). Where the field is dark only the threads come
through, as small crosses; where it is bright everything lights but the slots. The cell is measured, not designed: in
the gif, per place of the cell, the local tone (the lit share in a 15 px box) at which a pixel there turns from dark to
lit (sketches/dither-1bit/5152579-weave-field/measure.py). Boillot's gifs are 640 x 480 pictures cut down to 593 x 445
by nearest neighbour, so the screen works on that source grid (`grid`) and the cut-down drops the same rows and
columns the gif's did; `grid` [0, 0] keeps the frame's own pixels.

The field comes in as the step's source: rgb is the colour each pixel would print at full strength (the piece throws
its inks there: confetti, a photo, a gradient), alpha is the tone (`tone: "alpha"`, how much light the field lets
through at that pixel) or the colour's own display luma (`tone: "luma"`). Per pixel and frame: lit when the tone, with a
thrown `jitter`, beats the place's threshold; a lit pixel prints its colour at one of four strengths that follow how far
the tone clears the threshold (`weave`: 0 by the tone alone, 1 by the clearance, so the threads show as a weave and not
only as holes); a dark pixel is the black ground (`dark`) or, a `faintShare` of the time, a faint print (`faint`, the
near-black olive of the gif). Each pixel re-throws its randoms on a `rethrow` share of frames, at its own moments.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "lattice of tiny pixel crosses over churning colour blotches"`: patterns/crosses (plus
  signs on a 4-bit grid at 31 %, a fill, not a screen; no threshold per place), passes/amiga, templates/glossy-lattice-cube
  (a 3D lattice, not a screen).
- `search "colour field seen through a fixed woven screen per channel dither"`: passes/dither (Bayer 8 x 8 to n tones),
  passes/errorDiffuse (bayer, bluenoise, random screens and the diffusion kernels; mono 0 dithers each channel), passes/amiga
  (a listed palette after an ordered dither on chunky cells). All three screen with a fixed Bayer or noise matrix: none
  takes a measured cell, none keeps each pixel's own thrown colour (they quantise the field's colour), and none works on a
  cut-down source grid, so the gif's dropped rows and columns and its slots come out wrong.
- `search "weave crosses pattern 45 degree lattice screen"`: patterns/crosses, patterns/rules-45, passes/halftone (an AM
  dot screen on a rotated grid: round dots that grow, not a woven cell with slots), lambeaux-scatter (shreds with bitmap
  fills).
- `search "fbm noise colour field evolving loop hue shift"`: passes/grade, fields/fillField, templates/noise-smear: the field
  side, which stays in the piece (a shader system); only the screen is reusable.
The researcher's gap tag for both Boillot gifs is `weave-screen` ("a <pattern> 'weave' usable as the screen"): a pattern
is a 1-bit fill and cannot carry per-place thresholds, strengths and a cut-down grid, so it is a finishing step.

## Cost
One full-screen pass: one texture read (nearest), one integer hash, a 64-entry constant table. 0.02-0.05 ms at 593 x 445.

## Refuses
It does not make the field (colours, blotches, the swing over the loop belong to the piece's own shader), does not
quantise to a palette (an `amiga` step after it can), does not blur or anti-alias (a woven pixel is one pixel), and has one
cell, Boillot's measured weave: another screen is another plugin or an `errorDiffuse` kernel, not a param here.
