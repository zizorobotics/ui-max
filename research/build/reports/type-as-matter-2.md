# type-as-matter-2: shift 2, lane type as matter (3 references)

Bot `type-as-matter-2`, 2026-11-09, 17:27-18:10 by the clock. Nothing committed (git read-only). Result files in
`research/build/results/`.

| reference | verdict, expected | by eye | compare.py (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-1515156 beaded R over a dot grid (gif) | close, 78 | **92** | 0.938 / 0.944 (120 frames) | 5 | 21 | template `gooey-letter` (+ trace, fit and build scripts); notes on `passes/blur`, `passes/threshold` |
| arena-10025454 dash alphabet (embed) | close, 72 | **90** | 0.917 / 0.828 | 4 | 15 | plugin `system/mark-grid` (checked); template `dash-alphabet` |
| arena-11579709 LEO GEMINI ARIES in stars | close, 72 | **95** | 0.976 / 0.992 | 2 | 6 | template `star-specimen`; the star's `waist` in `system/mark-grid` |

All three scores are near facsimiles of borrowed content (an outline and a drift, a frame's cells, the stars' places),
recorded in each `source`; the processes are the engine's.

## arena-1515156: a black R drifting over a dot grid, beaded where it meets the dots (type-ascii)
- Piece `sketches/type-ascii/1515156-beaded-r`. 640 x 640, 120 frames: the R drifts from the top left to the bottom
  right and back (a palindrome about frame 60) over a fixed grid of r 8.25 dots at 32 px; every dot near an edge fuses.
- **The R traced off the gif's own frames** (`measure/track.py`, `measure/outline.py`): the R is the biggest dark blob;
  its drift by cross-correlation; the letter itself is a LOW PERCENTILE (10 %) of the blob's ink over all 120 frames
  moved back by the drift. A median kept the beads: the start and end of the drift share one grid phase (221.5 = 7 x 32
  - 2.5, 129.4 = 4 x 32 + 1.4) and the R rests there half the loop. Marching squares to a 364-point outline with its
  counter (a shape polygon, even-odd). Helvetica Bold's R (vertical leg) is not installed: tracing it costs nothing.
- **The fusion fitted on the CPU before any capture** (`measure/model.py`): every smooth minimum of the two distance
  fields (cubic, quadratic, exponential, root; k 0-32) against blur-and-cut, scored in the band round the letter over
  six frames. Blur-and-cut won (3420 differing pixels a frame against 4460): the gif's necks reach farther and stay
  thinner than any smin makes them. Sigma 6, cut at 0.4, dots r0 9, the letter inset 1 px.
- **Built as data**: the R polygon (translate keyed per frame) and the dot grid (one circle, `repeat: { grid }`) white into
  a layer; a `finish` system blurs it (`radius 1.255, passes 8`); a small inline shader (`cut.wgsl`) cuts at 0.4 with
  an edge one gradient-length wide, laid on in display values.
- Rounds: 0.859 (the verdict's smin, every 6th frame) → 0.728 (blur + `passes/threshold`: blur too wide, edges soft) →
  0.865 (blur fixed, gradient cut) → 0.923 (all 120 frames: motion 0.965) → 0.938 (edge 1.35 px).
- By eye 92: the same letter, drift and beads; the gif's yellow and blue fringe colours are left out (colour 0.65).
- Gaps: gif-palette-fringe (3). `distance-smooth-union` was the verdict's tag; the reference does not use it.

## arena-10025454: De la Lorraine, an alphabet of slanted dashes (type-ascii)
- Piece `sketches/type-ascii/10025454-dash-alphabet`. One video frame, 960 x 720: A-X in three rows of eight cells, each
  letter an 11 x 9 bitmap of one slanted dash, dim dashes where the letter is not.
- **Measured**: the column profile over all three letter rows gives one lattice (89 peaks: 9.698 px, every 12th column a
  gutter); the autocorrelation gives the row pitch (22.15 in every row); one dash folded over its 1061 bright copies
  gives its lean (15.2 deg: 5.3 px over 19.5). Every dash's tone is read off the frame (`measure/cells.py`) and mapped
  through 1.222 t^1.235 (a blurred dash's mean to its level: bright to white, dim to the frame's #232323).
- **Made `plugins/system/mark-grid`**: a grid of one mark (dash, capsule, disc, box, star; filled or outlined) whose tone
  per cell comes from rows of characters or from a layer read at each cell's centre. The researcher's tag
  `mark-grid-from-mask` names it across the lane and the next reference needed it at once. Test 8/8, `check --gpu` ok,
  example captured (a word set in Bahnschrift sampled into dashes, a row of stars).
- **The alphabet is elastic** (the film is called Élastique): A, B and C are not "scattered" as the verdict said; they
  are the same letters on lattices of their own, A squeezed across (6.03 x 27.6), B and C blown up (50.8 x 63.3, 42.85 x
  54.6) until a few of their dashes fill each cell. Three more grids (`measure/abc.py`): region 0.678 → 0.828.
- Rounds: 0.844 → 0.855 (wider, brighter dashes: the dim ones too bright) → 0.905 (the tone curve, edge 2.6) → 0.917.
- By eye 90: the frame cell for cell; the video's ghosts (half-bright overlapping dashes inside D, M, N) come out as dim
  single dashes.

## arena-11579709: LEO GEMINI ARIES in star outlines (type-ascii)
- Piece `sketches/type-ascii/11579709-star-specimen`. 1280 x 853: three centred words of serif pixel capitals whose
  pixel is a concave four-point star outline, touching its neighbours tip to tip, each letter on a barely whiter cell.
- **Found by correlation, not transcribed by eye** (`measure/stars.py`): the picture's darkness correlated with the
  plugin's own star finds all 285 stars (the verdict guessed 350); run with six waists it also chose the star's shape
  (0.33 of the half span: the peaks rose from 3.17 for the default circle star to 3.59). Single linkage at 29 px splits
  the stars into letters (O and G fall in two parts each); each part gets its own lattice phase (pitch 19.89 px) and
  every star lands within 1.3 px of its cell: no half steps (`measure/letters.py`).
- **Drawn by `system/mark-grid`** (16 grids of '#' rows), the star given a `waist` (the corner circle through both tips
  and the waist; test added, gate re-run), over the letter cells as `shape` boxes (#fcf8f7 on #f9f8f6).
- Rounds: 0.970 (the default star, #444, 1.2 px) → 0.976 (waist 0.33, #5c5c5c, 1.35 px: the line darkness of the
  picture, 0.0144 against 0.0142).
- By eye 95. Gap: the cells are 3 red levels over the ground, too faint to measure cleanly: each letter's stars + 20 px (1).

## Lane lessons
- **What carried the batch**: measuring the reference's own structure with a script kept beside the piece, then the
  engine doing the process: a moving letter recovered by a low percentile of aligned frames; lattices from profiles and
  autocorrelation; marks found by correlation with the plugin's own mark. And a CPU model of each candidate process
  scored against the frames before any capture: it chose the gooey cut over the verdict's smin in one run. One plugin
  (`system/mark-grid`) carried two references; `systems/shape`, `post blur` and a `finish` system did the rest.
- **The verdicts' processes were guesses three times**: the beads are a blur and a cut, not a smooth union; the scattered
  cells are stretched lattices, not a random hash; the half steps are per-letter phases. Each was found by looking at
  zooms of the reference's own pixels, not by reading the verdict.
- **What misled, and the notes left**: `post.blur`'s `radius` is not sigma (1.69 x radius per pass, passes in
  quadrature: note on `passes/blur`); `passes/threshold` with a fixed `soft` gives 2-3 px edges after a wide blur (note on
  `passes/threshold`, with the gradient cut); a median of aligned frames keeps whatever sits at a phase the motion rests
  on; compare.py's screen line ("8.95 px at -23 deg") is the lattice's Fourier peak, not the dash's slant.
- **The lane file**: the message said its items' `start_from` now lead with shift 1's templates and a "Shift 1" note
  carries my lessons; the file I read at 17:27 had `wave2` but neither (start_from letters-yep-okay / kunst-tunnels).
- **No shell-guard refusals this shift** (the brief's list of refused forms helped). Leftovers in my own folders: a zoom
  of arena-11579709 written into `10025454-dash-alphabet/measure/z-leo.png` by mistake, and the 2 MB `rfield.npy` in
  `1515156-beaded-r/measure/` (the letter's distance; `build.py --grow` reads it).

## Manual and tool lines to fix (for the integrator)
- `docs/engine-for-bots.md` and the library summary of `passes/blur`: "radius in pixels" reads as sigma; say sigma = 1.69
  x radius per pass, and that a wide blur should be several passes.
- "By vibe: where to start", type as matter, could add: `gooey-letter` (a letter fused with a pattern: blur and cut),
  `dash-alphabet` and `star-specimen` (letters made of one mark per cell), `system/mark-grid` (the mark grid itself;
  also for the 1873 letters built of small type and the line printer's cells).
- `tools/compare.py`'s screen delta suggests `post.halftone` for any regular lattice; for a lattice of drawn marks it
  misleads (it is not a halftone).
