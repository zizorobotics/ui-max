# op-warp-1: op & warp, wave 1 (3 references)

Bot op-warp-1, 2026-11-08. Results: `research/build/results/arena-1160619.json`, `arena-35125526.json`, `arena-1205215.json`.
Nothing committed (git read-only). Every capture went through `tools/capture.mjs` and the GPU lock; no budget errors.

| reference | family | predicted | by eye | compare overall | rounds | minutes | made |
|---|---|---|---|---|---|---|---|
| arena-1160619 half rings | dither-1bit | now 85 | **97** | 0.942 (region 0.81: capture window) | 4 | 40 | template `half-ring-turns`, note `generators/rings` |
| arena-35125526 stamped tube | fourth-wall | close 62 | **63** | 0.786 | 4 | 50 | plugin `system/stamp` (checked), template `stamp-tube` |
| arena-1205215 cafe-wall figure | score-diagram | partly 52 | **66** | 0.938 | 4 | 40 | template `cafe-wall-figure` |

## arena-1160619: sixteen half rings that fan into a broken target (97 against 85)
`sketches/dither-1bit/1160619-half-rings`. Label: ring i turns i + 1 times a loop under one sine ease (one rotate formula),
and a gif-palette snap: the export's 16 greys crush the antialiasing.
- **Process.** Ring i (innermost 0) turns i + 1 whole turns counter-clockwise per loop under one shared sine ease
  `(1 - cos(pi phase)) / 2`: measured on the gif's own 150 frames (extracted, `measure/rings.py`, `ease.py`) within 0.1 deg
  for every ring. The clue: a linear fit was 1.216x the true total, which is 12 / pi^2, the sine ease's signature.
- **Reused.** `ring-wave`'s pattern (one strokes system, a rings generator, one formula over i, per tables) with a rotate
  instead of a sway; `trim [0.5, 1]` for the half; butt caps; gamma srgb. Values level, as the verdict said.
- **What took the rounds (all sub-pixel, all measured):** the gif's palette is 16 greys, all dark but white (0..86, 255), so
  partial edge pixels lighter than 170 turn white: an inline shader over a layer snaps display values to that list
  (after figure-screenshot's soften.wgsl). The geometry (centre 250.5, 250.5; radii; 13.96 px pen; a 1 px white seam along
  the diameter, made as a trim of seam / (2 pi r) at each end) was fitted pixel by pixel with a CPU model of the drawing
  (`measure/model.py`: 4x4 coverage, display-space alpha, the palette; coordinate descent), because 0.5-crossing circle
  fits on a palette-quantised gif are biased ~0.5 px. The strokes' default 0.25 px flattening tilted the butt ends by up to
  2.6 deg: `"tolerance": 0.01` on the generator item. Result: 0.3 % of pixels off by more than 64 levels, mean |diff| 0.003.
- **compare.py.** 0.942 with the capture at its 120-frame cap of a 150-frame loop: region 0.81, palette 0.91 and strokes 0.86
  compare different moments (the middle frame of each sequence: 60 against 75; means over 0-119 against 0-149). Against
  the same 120 frames the mean images differ by 0.003 per pixel.
- **Gaps:** `local-motion-map` (per-ring rotation is still a hand script, not analyze.py), `capture-cap`, `palette-snap`.

## arena-35125526: a cursive tube of stacked outlines (63 against 62)
`sketches/fourth-wall/35125526-stamp-tube`. Label: system/stamp (new plugin): one outline pressed every 8 px along a drawn
spine, each copy over the last, so the line becomes a tube.
- **Searched four ways** (results file): the shape system's `repeat` steps copies in a straight line or a grid, strokes
  cannot fill (so copies drawn as strokes do not cover each other, and the occlusion is the whole look), scatter throws at
  random. The researcher's gap tag `repeat-along-path` names the move and it comes back in this lane (arena-35125532).
- **Made `plugins/system/stamp`** (status checked, 7 unit tests, example captured): a system type that flattens a spine
  (`pathCurve` smooth / corners / linear, or SVG `d`), places copies of any shape-system shape at even arc length (`count`
  or `spacing`, `range`), turns them with the heading (`align`, `rotate`), sizes them along the spine (`scale` as a number,
  `[from, to]` or `[[u, s], ...]`), orders them (`forward` / `reverse`) and hands them to the shape system as data (one
  6-number transform each), so edges are exact and gamma srgb, layers and gradients work. 600 copies draw in 0.8 ms.
- **The piece:** two stamp spines (the main loop, read as 32 points off a gridded copy, and the exit tube in front of the
  thin strip), depth faked by scale keys (0.28 on the strip running away, 0.6 on the narrow back pass), the stamp an
  ellipse 44 x 92 with the small chin notch the reference's outline shows; the silhouette as three fat round-capped
  strokes where it shows plus two ear dots; the square measured to 0.25 px; a stand-in cartoon face (ellipses and pen
  lines: the reference's character is not copied) and a stand-in logo. Recorded in `source`.
- **What is off:** the reference's copies are the head's outline turning in perspective, so the far passes show thick black
  crescents; one flat stamp gives even stripes everywhere. The spine is by eye (a few px off in places).
- **Gaps:** `figure-drawing` (the head), `stamp-in-perspective` (copies seen in 3D), `centreline-trace` (reading a tube's spine).

## arena-1205215: a printed figure with the cafe-wall photograph (66 against 52)
`sketches/score-diagram/1205215-cafe-wall-figure`. Label: nothing new to the library: the cafe wall as measured tile rows,
and a photo layer laid on the page with print grain that scales with tone (inline).
- **The op content is exact:** five rows of grey tiles on black, every tile edge measured per row (`measure/cafe.py`:
  crossings of each row's column profile between the two tones; alternate rows shifted half a 23.8 px tile), dark 1.8 px
  mortar, skirting and lit band, frame. The second photograph is shapes from bright-pixel profiles (five staggered brick
  columns, the sign as a white box with stand-in words: they are ~4 px). Panels (b) and (c) on boxes.py measures: 1.6 px
  pens, 1.25 px outlines, a seeded stipple, a 3.1 px baseline; italic panel letters in Times on measured boxes.
- **Finishing:** both photographs in one layer, laid on the page by one shader (`print.wgsl`): a 3-tap soften in display
  values and grain that scales with tone, so the printed blacks stay solid and the line art stays crisp (a global blur had
  softened the pen lines to 0.41 hardness against 0.66; additive grain had greyed the blacks). Tones matched by sampling
  (tiles 118 / 119, blacks 1 / 0.6, stipple blocks 209 / 208).
- **Gaps:** `photo-content` (the room, the shelf's wedge, the sign's lettering), `tiny-writing`, `italic-at-6px` (the Times
  italic letters come out heavier than the scan's).

## The lane's lessons
- **Op content is measurable geometry, and the geometry is most of the score.** Rings, tiles, a spine: when the process is
  mathematical the reference gives its own numbers (rates, radii, edges) and the engine reproduces them to a pixel. Read the
  numbers off the frames (per-element tracking, per-row profiles), not off the trace's summary.
- **Fit a CPU model of the drawing to the frames when sub-pixel matters.** Coverage by sub-samples, the compositing space,
  the export's palette, then coordinate descent on the share of pixels that differ: a minute of CPU, no GPU rounds, and it
  finds what crossing-based fits cannot (a seam, a half-pixel centre). `sketches/dither-1bit/1160619-half-rings/measure/model.py`.
- **The export is part of the process.** A gif's palette (or a print's screen and grain) changes edges and tones as much as
  the drawing does; model it as a last step in display values, after `figure-screenshot`'s layer-and-shader compositor.
- **Carried the batch:** `ring-wave` (pattern and per-element formulas), the shape system (tiles, bricks, 600 transformed
  copies, all exact), strokes (pens, dots, the text generator for stand-in words), `figure-screenshot`'s compositor idea.

## What misled, and where I left notes
- The trace's k-means palette (#484848 8.6 %, #d4d4d4 8 % on arena-1160619) hid that the gif has no light grey at all; a
  histogram of every frame's exact values told the truth. (No note: it is the analyzer's output, not a library entry.)
- The strokes generators flatten circles to 0.25 px by default, which tilts butt-capped ends: note left at
  `library/notes/generators/rings.md` (with the half-ring trim and the seam trim).
- The verdict on arena-35125526 said "ellipses about 110 x 60, spacing ~3-4 px": the stamped outline is the head's
  silhouette and the copies sit ~8-11 px apart (3.6 px turned the tube grey in round 1).

## Manual and brief lines that were unclear or wrong
1. Brief, the loop step 1: `python tools/analyze.py arena-<id>` writes `trace.json` into `collection/`, which the same brief
   makes read-only. `-o <piece>/measure/trace.json` works; the line should say so.
2. Manual, "A document piece": "the metrics pair frames by index and stay right" when a capture is capped short of a long
   gif. Not for all of them: compare.py's palette and strokes read the middle frame of each sequence and region compares
   time means over different windows (arena-1160619: region 0.81 against 0.003 per pixel on the same window). A fix: compare
   only the reference frames whose indices were captured.
3. Manual, Strokes: a generate item's `tolerance` (px, default 0.25) is not documented; it matters for butt caps and exact
   radii.
4. `node tools/plugins.mjs new system/<name>` writes an `index.js` that imports `post.js` at the top, which does not load in
   Node (the same trap the 1-bit-stipple-1 note describes for effects): import inside the factory instead
   (`plugins/system/stamp/index.js` imports `shapes.js` there).
5. The shape system refuses an `ellipse` without `at` (`shapes[0].at must be [x, y]`); a default of [0, 0] would help code
   that places shapes by `transform` (the stamp sets it).

## Rule slips and refusals
- One shell command was refused by the guard: an inline `python -c` edit of my build script that contained backslash
  escapes. Not retried; the same edit was made with the Edit tool. A listing of the shared notes folder was refused at the
  start (outside the project); read with Glob/Read instead.
- Time boxes: arena-1160619 ran ~10 minutes over its 30 (the pixel model fit), arena-35125526 used its 30 + 20 for the
  plugin, arena-1205215 ran ~10 over. Rounds: 4 each (of 8).
- The gif frames extracted for measuring arena-1160619 were deleted afterwards (`measure/frames.py` writes them again).
