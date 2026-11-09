# The engine, for whoever builds a piece

Read this, then `docs/engine.md` only if you need the internals. Pieces live in
`sketches/<family>/<id>-<name>/` with `index.html`, `sketch.js`, `piece.json`. Two ways to make one:
a **document** (`piece.json` holds everything as data; `sketch.js` is two lines) when the vocabulary below covers
the look, or a **code piece** (`sketch.js` with `definePiece`) when you need raw WGSL. Documents are what you
derive from; code is the escape hatch. Both run, capture, inspect and compress the same way.

## The loop you work in
0. Search the library first, always, before writing a line: `node tools/library.mjs search "<the look, in words>"` (a few
   searches: the look, the process, a param name). It holds every atom of the foundation (rules, emitters, shades, generators,
   finishing passes, fields, systems, patterns, sdf), every template (the recipes, scored against their reference) and every
   plugin (bot-made additions), each with its vibes, how much it is used and when to reach for it; `show <id>` prints the
   code that matters and who uses it. Then start from the nearest template (proven pieces, tagged by vibe):
   `node tools/recipes.mjs list --vibe "paper & ink"`, `node tools/recipes.mjs show <name>`, then
   `node tools/recipes.mjs new <recipe> sketches/<family>/<id>-<name> --set systems.ink.rules[0].strength=2 --ref arena-<id>`
   (a runnable piece whose `piece.json` records what it was derived from). What is not in the library you may make
   (a plugin, a template: "Plugins: making your own" below), tagged `bot-made`.
1. `python tools/analyze.py arena-<id>` → `trace.json` next to the reference: size, loop, 1-bit or not, palette,
   dot/blob statistics, motion per frame (`motion_type`: still | rotate | translate | pulse | flicker | flow), the
   measures below, then `hints` in the foundation's words and `vibe_guess` (top three, `confidence` high or low). Read it
   before writing a line, and look at the reference itself: hints and the vibe guess are suggestions (letters are not
   measured). On a captioned figure the `staves` hint reads the caption's lines as a staff: ignore it there (on a real score it
   is the clue that the grey is staff lines). A gif's `frames/` folder holds about 13 samples across the loop, not its first
   frames in order: to measure frame by frame, extract the gif's own frames first. Pixel art: `python tools/pixelgrid.py arena-<id>` prints the art pixels, row runs and sprites with origins; at a fractional pitch (a picture a site resampled: soft 1.6 px edges, `pixel_grid.size` 1) `python tools/pitch.py --ref arena-<id> --out <piece>/measure` then `python tools/resample.py --dir <piece>/measure --exact` read the pitch, phase and cells.
   Flat pieces: `python tools/boxes.py arena-<id> boxes [x0 y0 x1 y1]` prints every mark's sub-pixel ink box (for a glyph
   `box` or a shape `rect`), `line h|v <pos> <a> <b>` the sub-pixel edges along a row or column, `colours` the exact
   colours. A gif's `timing` (durations, held frames, where each gif frame starts) is in the trace too. Handwriting:
   `python tools/hand.py find arena-<id> --sheet lines.png` numbers its lines on a contact sheet; read them, then
   `python tools/hand.py capture arena-<id> --line "x0,y0,x1,y1:the words" … --out hand.json` captures the writer's hand.
2. Write the piece as a **process** that produces the look (a sprinkler on a turntable, toner on a drum,
   slime mould on agar), not a formula that paints it. Keep irregularities. Messy art, clean engine.
3. `node tools/capture.mjs sketches/<family>/<piece> --frames 0:12` → `renders/frame_*.png` + `render.gif`, on the GPU.
   `a:b` is end-exclusive: `0:12` is frames 0–11, twelve frames (a 59-frame gif is `0:59`); `a:b:step` covers a long loop
   inside the 120-frame cap (`0:306:3`, every third frame) for statistics and time means: the comparer pairs our frame k
   with the reference's frame k, so its motion number wants consecutive frames or a whole loop. Consecutive frames give the
   comparer motion; add spot frames (`--frames 0:12,60,150`) for the rest of the loop.
   A capture with shader or GPU errors fails (non-zero exit) instead of leaving blank frames.
4. `node tools/inspect.mjs sketches/<family>/<piece> --frame 60` → every pass of the frame as a PNG with statistics;
   `--stats` for numbers only; `--describe` prints the piece as data; `--rules` lists the vocabulary.
5. `python tools/compare.py sketches/<family>/<piece>` → `renders/compare.png` (reference over yours, averages, an 8×8
   ΔE map of where they differ, orientation roses, edge bars, palette strips, the numbers), `metrics.json` and
   `compare.gif`. It prints the sims, then deltas: what to change, most important first ("strokes 1.78× thicker → width
   ×0.56"). Look at the picture: the numbers find what is off, and the eye decides. A higher overall can be a step back
   (two bots kept a lower-scoring version because it was closer); the region map names where shape and placement differ.
   `--ref arena-<id>` or an image path compares against another reference.
6. Change the process, not the numbers. Repeat. Keep the result as a recipe (`recipes/<family>/<name>.json`) when it is
   right. Its own files (a traced mask, a scan, a `file:` shader) go in `recipes/<family>/<name>/`, named in the document as
   `"<name>/…"`: `new` copies them into the piece, and `check` refuses paths that reach outside the recipe.

Reading the numbers (`tools/metrics.py` has every definition):
- `edges.hardness` 1 a step … 0.2 blurred; `width_px` is the 10–90 % rise (0.8 is a sharp pixel edge); `blur_px` ≈ σ
  (post `blur` radius ≈ σ / 1.64). `edges.ramp_share`: smooth gradients (colour fields 0.3+, flat fills and line work < 0.1).
- `orientation`: `rose` (36 × 5°), `angle` (0° horizontal, counter-clockwise), `linearity` (1 straight … 0.5 rings … < 0.25
  swirl), `parallel`, and `radial` / `tangential` / `spiral` about `centre` (spiral + = arms turn counter-clockwise going out).
- `palette_stats.label` 1-bit | monochrome | duotone (`ends`) | limited | full; `chroma_mean` ours / ref = grade saturation;
  `count`, `two_tone`, `exact_colours`. `gradient_stops` drop straight into `["gradientMap", { "stops": … }]` on a picture
  with one ramp; on a multi-hue clip they are mean colours sorted by luma, not the ramp: read the ramp along a line through one
  form. compare's `palette` and `colour` numbers jitter with grain (k-means at a cluster boundary flips 11 ↔ 12 colours): read
  them as ±0.1, and trust `detail`, `scale` and the region map on the amount of grain.
- `strokes` (when `line_likeness` ≥ 0.5): `width.median` px (anti-aliasing counted; in dense hairline bundles `width.p10` is
  the hairline), `curvature.turn_deg_per_px`, `straight_share`, `wobble` (≥ 0.5: tremor).
- `grain.amplitude` in flat areas (σ) and `size_px`; `pixel_grid.size` / `phase` / `regions`; `screen.cell` / `cell_angle`
  (post `halftone`).
- `convergence.points`: where many straight lines meet (a score's fan, a starburst, perspective): `x`, `y`, `rays` (the
  separate rays an arc about the point cuts; bundles count as one), `span` [a0, a1] in screen degrees (0 = right,
  counter-clockwise; [0, 360] for a starburst), `reach` p50 / p90 / max px. Draw the rays from that exact point.
- `staves.systems` (a score): five-line staves fitted as combs, joined into systems where bar lines cross between them, in the
  `staff` / `notes` generators' words: `rect` [x, y, w, h] (x and the first staff's top line, the length, down to the last
  staff's bottom line; pixel centres, so a line on row 56 is 56.5), `staves`, `spacing`, `bars` [x…], `tops` per staff,
  `drift` (px the lines fall left to right: a scan's tilt; past 0.5, one item per staff), `ink` (the lines' darkness: set
  opacity). Under a dense crossing (a fan through the staves) staves come out in pieces: take the tops and spacing, check
  extents and systems on the picture.
- compare: the weights are in `metrics.json` `"weights"` (the region map counts most); `region.worst` names where the shape
  differs (ΔE 0.1 clear, 0.2+ a different shape). Scores from before this comparer (day 2) are not comparable with these.
  The stroke deltas ("more strokes", "add tremor") fire on a photographed painting's JPEG blocks and frame, and on a logo
  whose frame is mostly one flat colour `overall` runs high whatever the emblem does: judge those by eye on a zoom and the
  region map.

## Choosing: the order of moves
The engine is a pyramid. Work from the top and go one level lower only when the level above cannot say what the
reference needs; each step down costs time and accuracy.
1. **Reuse a recipe** (the templates in `recipes/`, each tagged by vibe and scored against its reference):
   `node tools/recipes.mjs list --vibe "<vibe>"`, then `new`.
2. **Mix two recipes**: take a system or a finishing step from another recipe; one document edit.
3. **Change values**: `node tools/recipes.mjs show <name>` lists every editable path; drivers make any of them move.
4. **Assemble the foundation**: rules and emitters (the particle atoms), field ops, shades, finishing passes, SDF
   primitives, strokes and drawn curves, drivers, inputs, cameras. Everything built so far is the foundation.
5. **Inline code inside one piece**: an inline rule `{ "rule": { "phase", "params", "wgsl" } }`, a `shader` system, a
   custom `fs`, raw WGSL in a code piece. It stays in the piece.
6. **Make a plugin** (rare): new reusable code (a rule, a shade, a finishing step, a generator, a system type) only when
   the library has nothing close (three searches say so) and the gap is the reference's core process, or would come back
   on other references. It lives in its own folder under `plugins/`, never in `lib/`: `node tools/plugins.mjs new`, the
   design note first, then the code, then `node tools/plugins.mjs check <name> --gpu` (the gate: the manifest with its
   vibes and `origin: "bot-made"`, every section of the note written, bounded loops, no clash with the foundation, its own
   test, its example piece captured). Try hard not to need one; when you do, the next bot finds it in the library.
Geometry from scratch (a mesh, a path, a mask) is a side door at every level.

The library (`library/`, page `library/index.html`, tools `tools/library.mjs`) is where every level lives: the foundation's
atoms in ultramarine, what bots made in vermilion (`bot-made`, with the bot's name). It is rebuilt from the source, the
recipes and the plugin manifests (`node tools/library.mjs build`), so adding to it is adding a recipe (`"recipe": { …,
"origin": "bot-made", "by": "<you>" }`) or a plugin; a note for the next bot goes in `library/notes/<kind>/<name>.md`.

Pick the vibe first (`docs/vibes.md`), then the process, then the finishing; a piece's design note names all three and
what the piece refuses to do (no bloom on a toner piece, no grain on a flat poster). Everything you add to the library
names its vibe(s), one or more of the thirteen (between two is fine), and a recipe also records its reference, its
compare.py numbers and what it was derived from: the library speeds bots up only if what enters it is proven.

## By vibe: where to start
Per vibe: the recipes to start from (compare.py, and the by-eye score where a calibration bot measured one), the
foundation that carries it, and what cost calibration bots rounds. Every compare.py number here is today's comparer over
the reference's whole length (`node tools/recipes.mjs verify` re-measures; a code recipe is measured in its own piece);
"the cap" is what the engine cannot do for you.
- **noir line**: `ring-wave` (0.983, 94: twenty swaying rings as one strokes system and one formula), `ring-sway` (0.956,
  93, twenty systems); the plates of the diagrams-without-context series: `bell-plate` (0.990, 94: five traced bells and a
  caption set straight from the plate's ink marks by its `caption.py` / `caption.mjs`, one call for the whole caption),
  `tide-arrows` (0.991, 94: filled swept-back arrowheads as `shape` paths at measured tips), `two-pins` (0.994, 95: dashes
  aligned to corners as a vector tool lays them). Strokes hairlines with `blend: "max"`; against Processing or Canvas
  references keep the trace's width and set `gamma: "srgb"`; `each` + `per` + a formula for a lag across many paths. Wire
  globes and knots: `generate: sphere | knot` in world space. A plate is exact geometry, so the work is measurement: a
  CPU script per plate (cuts across every line, sub-pixel fits, one element at a time) turns it into tables, and the first
  capture lands at 0.99; integrated coverage is the pen (the trace's width and the 50 % crossings disagree with it by up to
  0.8 px, one plate may have three pens: measure your own render with the same script). Fit each element, then read the
  rule off the fits: the verdicts describe the textbook figure (equal-area Gaussians, Apollonian circles), not the redrawn
  plate. Vector-tool dashes are stretched per line: a whole number of periods per quarter, a dash centred on each quarter
  point (`dash [d, P − d]`, `dashOffset d / 2` on a path that starts at 0°). `kunst-tunnels` is not the plates' start; the
  plate templates are. The cap: the caption's typeface (a stand-in, 3 points on every plate).
- **paper & ink**: `taste-rings-hands` (0.949, 86: a hand-drawn diagram whose capitals and three lines of handwriting are
  written by the two hands captured from the picture itself, every word on its measured box and baseline), `fan-written` (0.913,
  69: `fan-notes` with its title block, signature, headings and the panels' small annotations written as strokes `text` on
  measured boxes, a percussion clef on every staff), `four-elements-written` (0.915: the labels written with serifs and a broad
  nib, turned 45° on boxes measured with the scan turned back), `fan-notes` (0.913, 66: staves and notation as `notes`, the fan
  as `rays` from the trace's `convergence`, ray ends as `dots`), `four-elements` (0.918, labels in Times), `fan-score` (0.891, 60),
  `four-elements-bookman` (0.944, 90: the labels set in Bookman Old Style regular, the print's own old-style face, on the
  measured turned boxes; Bold is far too heavy), `graph-glissandi` (0.840, 62: Xenakis' crossing glissando lines found as
  straight segments by a line-filter bank, each grown along its own line, the knots the detector cannot split filled by a
  seeded cloud where the scan still holds ink the found segments do not). **The deficit fill is the lane's move for dense
  drawings**: trace what can be traced, then let a seeded process fill only where the reference's ink is still unmatched,
  with the traced geometry's local slopes and lengths, calibrated on a render (paper and blur print darker than the raster
  estimate). A mesh of crossing straight lines is not a skeleton: `tools/trace.py` turns it into a web of cells. `paper`
  widens a pen by about 1 px through bleed and level (a 2.3 px pen prints at 3.3); measure a region's ink before a spot's
  cross-section (one ray's section said twice the ink; the region said otherwise: the core saturates).
  Ink coverage drawn white on black, then `paper` (Beer–Lambert, fibre, skew, `light` for a photographed sheet). **Handwriting in
  the reference: capture the writer's hand** (`tools/hand.py find` → `capture` → `node tools/hand.mjs check`, below under
  Strokes) and write every word with it; lettering and labels with the `text` styles on boxes measured with boxes.py; never a
  handwriting font. A lone hairline in a scan is only 0.1–0.2 of full ink: set opacity, not just width. The cap: words too small
  to read (under ~6 px) cannot be captured or transcribed, so they are stand-ins; joined writing captures with slips (an e that
  keeps its outgoing join); letters a picture lacks come from the base style; rhythms are picked unless transcribed.
- **toner & grit**: `stretched-plant-dyes` (0.944, 90: a colour-copier print solved into cyan, magenta and yellow dye plates,
  each pass grained by `effect/dye-grain` and laid by `paper` with `inks`; a Color-in-Color print is dye transfer, not toner, so
  the lane's other colour copies start here; its `solve.py` reads the dyes off a print's own raw fields, the shorter route:
  0.955, 90 on a second print in six minutes), `sliced-caps` (0.748, 58: a sheet sliced and slid in one shader from a measured
  cut list, the caps drawn as stand-ins because they are products), `telescope-copy` (0.648, 55: the copier texture in one
  `copyGeneration` step, labels on measured boxes; its note holds shift 1's settings for the riso spread, 0.746),
  `toner-mailer` (0.711, and 0.900 with its layout re-measured and a re-copy: its stand-in photos hold the region map at 0),
  `telescope-riso` (0.580, stand-in photos). `collage` (cut, torn, keyed, pattern-filled and text layers, shadows,
  misregistration) with `toner` / `xerox`; scans in one line from `/collection`. After a blur the 50 % point is linear 0.5 =
  sRGB 0.735: use `space: 'linear'` or `copyGeneration`. A re-copy needs a dithering toner: a blurred toner field holds its
  coverage as grey, collage `tone` at its defaults prints two thirds of it, speckle 0.8–0.9 with level about 0.32 keeps it.
  `effect/dye-grain`'s grain belongs to the print: read the trace's grain amplitude, and under 0.01 start at 0.2 (1.0
  lightens the fields and triples the grain). Measure the geometry before the first capture and check the render with the
  same script (band greys, strip slides). The cap: photographs of people and products, which stay stand-ins (pick them by
  measurement, a crop search over the collection's other photographs as `standin.py` did; branded objects are products, so
  only their geometry is taken); a print without people may lend its own plates under the reference policy, with `source`
  recorded, and the by-eye score follows what the policy lends.
- **1-bit & stipple**: `bison-ridge` (0.981, 92: an engraving whose columns above a gap fall a pixel a frame until they land,
  nothing stretched), `weave-field` (0.907, 63: a colour field seen through a measured 8 × 8 woven screen, `effect/weave-screen`),
  `snork-carve` (1.000, 100: a 1-bit logo transcribed, its fold slits cut back in paper), `swelling-dots` (0.982, 96: the
  gif's 1,136 fixed dots read at their smallest, swollen by one measured wave, the gif's nine greys as 8 samples in linear
  light), `speck-ring` (0.977, 95: the density as the gif's own two factors, a ring profile by radius times a travelling dip
  per frame, thrown through a lightly clumped white noise), `bayer-torus` (0.936, 90: the gif's own 8 × 8 screen at its
  measured offset, the torus and light fitted to its 77 × 77 cells frame by frame, the enlargement by `effect/pixel-upscale`),
  `dither-ring` (0.865), `lambeaux-scatter` (0.849, 55: one `scatter` system, no shader code), `lambeaux-shreds` (0.868, 55, a
  hand shader). An animated 1-bit gif whose ink count never changes moves pixels: test that (one line of numpy) before any
  stretch, smear or drag. Three questions settle an animated 1-bit gif early: does the grain hold still (the share of ink
  that stays ink frame to frame), which level is the ink (by share, not by name: the dark can be the commoner), and what the
  gif's few greys are (a renderer's anti-aliasing, k / 8 in linear light; an export tent; or none). `errorDiffuse`'s bayer
  kernel has no offset or grid origin, so a screen on a shifted lattice goes inline; `stipple` cannot take a table of
  centres. compare's strokes delta on a dithered field follows a few lit cells splitting solid ink: ignore it there, and its
  palette is read on a downscaled frame, so it moves with a 1 px grain's clumping. `errorDiffuse` (every classic kernel,
  bit-exact), `onebit`, `stipple` on lit forms, `hatch`, 17 bitmap fills (`<pattern>`); a `finish` system dithers one layer
  and a `scatter` can tear shreds from it (`print-shreds`); a new throw each frame = `"reseed": "frame"`.
- **pixel craft**: `house-props-doc` (1.000 as pure data: a `pixels` system, 0 pixels different), `woven-rug` (0.983, 97: the
  cells read at a measured 2.734 px pitch, the rug said as a fold about one row, a 90-row repeat and the hand's breaks,
  finished by `effect/pixel-upscale`), `house-props` (1.00 by transcription, 98). `python tools/pixelgrid.py arena-<id>` prints
  the art pixels, grids and sprites of an integer grid; at a fractional pitch `tools/pitch.py` and `tools/resample.py` read the
  pitch, phase and cells, and `pixels` draws them at that scale (fractional, one per sprite). Say the structure (`where` rules
  for bonds, `mirror`, `copies`) instead of every pixel, and test mirrors, moves and periods per band before choosing (the
  rug's fold is half its structure). A picture a site shrank is not blurred: finish with `effect/pixel-upscale` (`kernel:
  "export"`, the pitch per axis as `scale`), never `blur`, whose linear-light mix brightens every white-on-black edge. Prove a
  pixel document against the cells in node before a capture (`pixels.js` rasterizes in node:
  `sketches/pixel-1bit/4351174-woven-rug/measure/raster.mjs`; `4351120-howling-beast/measure/transcribe.py` builds a
  document from a frame, a structure list and the cells, appends the breaks and proves it). `tools/resample.py` reads an
  integer grid too, through a hand-written `grid.json`. Read a dither off the cells before writing its rule (a 75 % staggered
  dot screen, `y % 2 == 0 && (x + y / 2) % 2 == 1`, is not a checker). Not every site shrinks with a tent: measure the shrink
  (`4351190-alita-stare/measure/shrink_test.py` exports the cells at 5, 10 and 20× and shrinks them with every filter);
  Instagram's is the tent (`export`), pxlflx's a bicubic (`export-cubic`). compare on a JPEG of 1-bit art counts the JPEG's
  edge greys and its noise on black: 0.94–0.96 is a facsimile there. The cap: irregular art is still transcription.
- **signal & glitch**: `crt-swirl` (0.866, 70: a hue cycle on a measured field, four coarse keys of the swirl stored as
  hue vectors scaled by saturation plus value, each turned to now and blended by hat weights, under fingerprint ridges in a
  tube), `dash-fray` (0.863, 68: a text-mode screen of dash cells on a fixed diagonal lattice, lit by bands whose edges are
  `vec2` keys per slot, the lower rows fraying into threads), `window-trails` (0.787, 55, family fourth-wall: a lap of window
  copies at fixed places round a measured path, each pixel taking the most recent copy that covers it), `noise-smear`
  (0.784, 65: smear streaks with torn seams; its note holds a colour table read bilinearly by the dot palette rule),
  `band-stairs` (0.693, 55: time slices as data, one grey clip of rising bands read per strip at quantised delays),
  `tower-screen` (0.729, 52: windows as data, a frame grid plus one grid per pane position and a sill grid per tower),
  `noise-drag` (0.757, 50). `drag` (random, mean, strands; tears), `gradientMap` palettes (thermal, ironbow, nightvision …),
  `vhs`, `glitch`, `crt`, `scanlines`. The lane's core processes live in one `shader` system per piece with bounded loops and
  early exits, keys drivers carrying measurements (band slots, a hue cycle, `vec4` hat weights) and coarse fields as data
  (`"images": { "keys": { "url": …, "srgb": false } }`). Measure first: a column-over-time image shows whether a lattice
  moves or only its lit field, a residual-hue test whether a field cycles in place, a pane's track whether the stack changes
  or the camera shakes. On a dark-ground piece compare's region follows the mean luma closely: get the tone right first.
  Pixel sorting is still missing (strands stretch pixels, they don't sort them).
- **dust & smoke**: `spark-orb` (0.891, 62: 700k sparks held to a morphing ellipsoid on a measured path, let go from the
  bright patches by `rule/let-go` so the spinning ball draws arms like sprinkler nozzles, a sheet peeled and gathered back),
  `frilled-ball` (0.737, 55: grains held in closed form to a frilled skin by `rule/frilled-skin`, a ball pushed out by a
  domain-warped ridged noise), `rule/path-birth` (grains born along a drawn Catmull-Rom path with half-widths, veins, spray
  and haze: the sand hook, 48), `smoke-fibres` (0.715, 55: the rings piece as fibrous lit dust), `smoke-holes` (0.771: the
  same torn into rows of holes by `rule/perforate`, the lamp's brightness keyed off the reference), `smoke-rings-lit`
  (0.698, 50: the same choreography as folded grey sheets), `glitter-lanes` (0.793: crisp one-pixel glitter thrown out of a
  head point into lanes, pre-aged so the stream is there at frame 0), `galaxy-threads` (0.747: a disc of streak fibres with
  arms wound at birth by `rule/wound-arms`), `smoke-ball` (0.681, 40), `ring-ink`, `physarum`. Closed form at birth is the
  lane's lever every time: say where the matter is as a function (a shell, a path, a skin) and let rules move only what
  moves. A mass that sheds parts is two kinds: the held one (spin and `morph` `only` on it) and the free one (gravity, drag,
  a gathering morph `only` on it), with a rule switching `p.kind` across. Grains that must read as grains are few opaque
  specks under a pixel: many faint grains add up to smoke, a fine net of crests to a web. Take the lamp from the reference,
  not the verdict, and give a lit mass a solid core, or the lamp passes through the shell. `morph`'s damping applies at any
  strength, so a morph keyed to gather later still holds released grains from frame 0. Particles with curl and
  drag; for smoke `sort: "depth"`, `blend: "premultiplied"`, `shade: "smoke"` and a `shadow`; for dust you can see grain
  in, `mode: "streak"` with the shadow's `grain` and `thin` and a birth density by noise; `vortexRing`, `morph`,
  `contain`; `deposit` into trail fields. The engine has no warm-up and a capture starts at frame 0, so apply the past in
  closed form at birth (an emit rule: pre-age a stream along its drag and wind, wind a disc's noise by its rotation). For a
  nearly stationary reference, compare's region map is built on time averages: place the composition against the
  reference's mean image and its column profiles before any single frame. The cap: choreography (curtains, a mass that
  grows, a fuzzy volume rather than crisp folded sheets), not the material.
- **colour bloom**: `orb-run` (0.967, 76: orb-bleed's chemigram shader with every number fitted to the print by its numpy twin
  in OKLab, plus a fast cyan front and the brushed emulsion edge), `scan-clip` (0.916, 72: a blurred clip as seven feathered
  masses fitted to its time-mean and keyed per frame by `scan-clip/fit.py`, under `effect/scan-grain`), `stick-heap` (0.898,
  72, and 0.895, 76 on its sibling: a p5 sketch's tapered two-colour sticks as uneven capsules with sRGB gradients, placed
  by `stick-heap/capsules.py`, a greedy analysis-by-synthesis fitter for any picture of straight tapered strokes),
  `orb-bleed` (0.923, a hand shader, 70), `chemigram-run` (0.846: one circle and one `paper` step). Per-ink `run`, `front`,
  `spread`, `bleed`, `density`; solve the dye colours from three sampled points. **Fit the renderer's own model to the
  reference**: write it as a numpy twin and let least squares or analysis by synthesis place it; the lane has three fitters
  now (feathered ellipses, a chemigram shader, tapered capsules). A greedy shape fit wants a size cap, a truncated loss, each
  shape's colours solved by reweighted least squares, and a refit of every shape against the stack above and below it.
  Read one channel at a time (the blue channel alone showed a core narrowing in a V). What a fitter explains with shapes is a
  clue (pale sticks under a white title were its soft shadow). A p5 `lerpColor` gradient is `space: "srgb"`, not OKLab. Soft orbs and blurred colour fields as data: `shape` with `feather`, radial or distance gradients in OKLab,
  `blend: "multiply"`. Measure a gif's grain off its own frames before choosing a step (per-channel σ, channel and neighbour
  correlation, frame to frame): a scan or a sensor is `effect/scan-grain` (display space, grey speckle on any hue); `silver` on
  saturated colour throws coloured salt, since its crystals develop in linear light. The cap: footage, whose masses' places and
  timing are stand-ins (the heat halo: 50 against 68).
- **chrome & bevel**: `shard-ring` (0.981, 82: one lit crystal stamped seven times round a centre, the light turning with each
  copy and the shadow not, shaded in Amiga ranges by `effect/ramp-dither`), `tipped-letters` (0.861, 66: every traced face its
  own `text3d`, tipped about itself), `interference` (0.904), `letters-possessed` (0.858, 38), `possessed` (0.848, 25). `text3d`
  from a font, a mask, or a layer of brush strokes (`mask: "@ink"`, `grow`) so the letters are written; `env` `stops` for
  airbrushed bands with the horizon at the eye's height. Shade in ranges: `effect/ramp-dither` with one ramp per material
  (the crystal's violets, a cream face, a teal wall) dithers only between a ramp's neighbouring entries, where a global
  `amiga` snap crosses the ranges and turns a penumbra into a third colour. Look at which facet is lit before choosing the
  light: shading that turns with each copy is one drawn object stamped (the light in the object's frame), shading that stays
  put is one lamp over the ring. Small pixel type: the strokes `architect` pen, one `text` item per letter on its measured
  pitch, cut to one bit. `text3d`'s `rotate` turns a mask about the middle of its depth, so a tipped face drops by
  (depth / 2) sin α: move it back. Most of a logo's frame is one flat colour, so compare's `overall` runs high: judge the
  emblem by eye on a zoom. Shift 2 added `salmon-seal` (0.942, 72: one deep text3d of the traced faces under a wide centred
  lens, so every wall points toward the emblem's middle as the original's do), `crumble-tag` (0.902, 68: two traced layers,
  a dark silhouette behind the light faces, the crumbling band as one row mask per block row on the screen's own grid) and
  `ice-board` (0.688, 60: a whole lettered scene as one `system/raymarch` field, the letters' shadows on the tiles, a
  material that marches on through the ice to the board). **Read each letter's wall side before choosing the turn**: all
  walls one way is a turned solid under a long lens; walls pointing inward is a wide lens close to an untilted word; darker
  tones that are shading on rounded parts, not walls, are two layers. The document camera has no roll and no lens shift: a
  tilted horizon goes into the scene's own frame. A raymarch `material()` may call `map()` and march on (`F.camPos`,
  `F.viewProj`, `F.res` are there); text3d `side.stripes` into emissive is a hand-shaded wall ramp by depth; a `params`
  entry given as a number is a scalar (`U.stars.x` fails). The cap: a fluent hand (strokes are placed point by point;
  template letters in unit space help), hand-drawn tube walls with highlights where an extrusion gives straight bands, and
  parts at different depths with walls between them.
- **flat editorial**: `disc-bites` (0.996, 95: each black bite the exact two-arc lens of an equal disc slid over its circle),
  `hundred-patterns` (0.967, 88: forty pattern tiles traced to centre lines and redrawn by one pen, `tools/trace.py`), `palm-riso`
  (0.947, 80: a riso screen finer than the camera, the photo screened at 2× and averaged back, type inked as dye), `kunst-tunnels`
  (0.989, 88: blocks and nested tunnels as `shape` data, every letter a `glyphs` box,
  the gif's hold, cut and quarter turns in one shader), `talk-normal` (0.967 refitted letter by letter, 93), `tali-bam`
  (0.922, 85: TALI an italic by a horizontal skew and BAM! climbing by a vertical one, both the same measured angle, through
  `effect/shear`). Measure every edge off the reference; nested outlines often step by a fixed ratio (a tunnel). `glyphs`
  fitted to measured boxes, fragment by fragment (`grow` gives a lighter stand-in face the original's weight); a group
  turned or moved as a whole: a layer and an `image` system; blocks, rays, rules, stars, arcs and dotted grids as `shape`
  data with exact edges; `display: flat`. **Choose each stand-in face by each letter's measured pixel error** (mean |ref −
  ours| inside the letter's box), not by eye: Arial Black squeezed beats Impact for most lowercase, and the pick differs
  letter to letter. An italic face under a box fit straightens: set the word upright and shear the layer. A letter no
  installed face makes (a 3 : 1 O) is two measured capsules. compare counts colours at 1 % share, so a crisp render of a
  resampled gif reads one colour short however close the shapes are.
- **op & warp**: `half-ring-turns` (0.942, 97: ring i turns i + 1 times a loop under one sine ease, one rotate formula, the
  gif's 16 greys snapped), `cafe-wall-figure` (0.938, 66), `slat-currents` (0.916, 60: a thousand slats turned about axes in
  the picture plane as one strokes system and three formulas, each drawn as the rectangle with the same long edge and
  area), `grain-screen` (0.892, 64: a line screen as the level sets of x plus a drifting push, coverage from the phase
  gradient so bends and pinches stay 1-bit crisp), `striped-knot` (0.851, 66: a trefoil as a black tube with rolling white
  stripes over a line field, `system/tube`), `stamp-tube` (0.786, 63: one outline pressed every 8 px along a drawn spine,
  each copy over the last, `system/stamp`), `glossy-lattice-cube` (0.833, 60: an `instances` lattice combed by a curl flow,
  with `ssao`), `flow-lattice-cube` (0.786, 55, a code piece). Strokes `waves`, `hatch`, `flow` for line fields. **Measure the
  motion before modelling it**, one line of numpy per question: frame-to-frame coherence, a best-shift search, the time
  spectrum per element, one tracked column (every verdict here guessed the motion wrong: a field changing in place, a tilt
  swinging once a loop without travelling, a knot holding still while its stripes roll). Fit on the CPU, capture to
  confirm. Even functions double frequencies: a squash by cos θ swinging about 0 beats at twice the loop, so give θ an
  offset. A path's motion is R S, scale first then turn, which decides whether a projected shape can be drawn at all. The
  cap: the gif's own field (its particular eyes, seams and currents) is the kind of texture, not the picture.
- **type as matter**: `font-periods` (96 by eye: every font's full stop measured into shape data, one ellipse per period by
  its moments), `line-printer-map` (0.857, 75: a character grid read off the scan by k-means over its cells and typed back as
  one box-fitted glyphs system), `system/ribbon` (type as a brush: a text strip read at arc length and signed distance across
  a drawn path; 0.687, 48 on THIS & THEN, where the ribbon's redrawing motion was the miss), `letters-yep-okay` (0.828, 45),
  `yep-okay-warp` (0.829, 45), `star-specimen` (0.976, 95: LEO GEMINI ARIES as one concave four-point star outline per
  lit cell, the stars found by correlating the picture with the plugin's own mark), `gooey-letter` (0.938, 92: a traced
  letter and a dot grid drawn white into one layer, blurred and cut at 0.4, so dots near the letter grow necks: a blur and
  a cut, not a smooth union), `dash-alphabet` (0.917, 90: letters lit one slanted dash per cell of a fixed lattice).
  `system/mark-grid` is the grid of one mark (dash, capsule, disc, box, star) whose tone per cell comes from rows of digits
  or a layer: letters made of what they are printed with. `glyphs` with `output: "distance"` into a layer and one `warp`
  step with an `echo` for contour stripes; or `text3d` `deform` (twist, bend, noise) with `side.stripes` for ribbons and
  sliced extrusions (`letters-twist`). A moving letter is recovered from a gif as a low percentile of its frames aligned by
  the drift (a median keeps the beads where the motion rests); score candidate processes against the frames on the CPU
  before any capture. `post.blur`'s `radius` is not σ (one pass ≈ a gaussian of σ 1.64 × radius; passes add in quadrature),
  and `threshold` with a fixed `soft` gives 2–3 px edges after a wide blur: cut with an edge one gradient-length wide.
  compare's screen delta on a lattice of drawn marks is the lattice's Fourier peak, not a halftone. A row that twists like a
  ribbon but keeps its block is still missing.
- **scan & relief**: `banded-wash` (0.924, 85: a painting photographed, Beer-Lambert washes through `paper` with `inks` whose
  brush load is dragged sideways, under a lamp falloff fitted per channel, a display-space soften, `effect/scan-grain`),
  `thread-on-copy` (0.890, 63: traced stitch lines through `copyGeneration` at a fine cell with a little blur for a velvety
  dark copy, the loose threads as strokes over their offset shadow), `folded-walls` (0.686, 47: a tiling's walls extruded by
  a mound field, drawn by `system/raymarch`), `lace-relief` (0.868, 30). The lane is "the photograph is the subject" only in
  part: a photographed painting or a thread on a copy decomposes into material processes (washes, toner, thread) plus a
  photograph step (the lamp's falloff, the frame, a display-space resample, grain); neither needed `relief`, which over fine
  noise reads as watercolour paper: keep it for real height (lace, embossing). Measure the reference's row and column means
  before any tuning. Shift 2 added `graded-wash` (0.939, 82: a wash whose density is a surface fitted on the photograph's log
  colour, because a field that darkens toward one corner while the band above stays flat is the paint, not a lamp),
  `crater-net` (0.889, 61: a crater field as a height layer under `relief`, cut by a traced net; the bowl's profile decides
  the look, flip the azimuth before the heights, albedo sets the mean) and `slid-copy` (0.806, 36: an original slid on the
  glass while the bar ran, `effect/scan-sweep`, each strip of the copy seeing the original where it lay, then a steep
  continuous toner curve; the city a stand-in). **Ask what the machine did before choosing the atoms**: a lamp or the paint,
  a stack of copies or a moving bar, a screen or continuous tone (an analog copy has no screen). Edges by sub-pixel
  crossings and coverage, never by the darkest pixel's index. The cap: the photograph's content (Phobos's surface,
  Manhattan), and a path-traced render's bright floors and deep contact shadows.

## A document piece

`sketch.js`:
```js
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));   // also loads "file:…" strings and relative images
```
`piece.json` (the ring demo, abridged; `sketches/_template` and `sketches/demo/physarum` are complete ones):
```json
{ "name": "ring", "width": 1280, "height": 720, "fps": 30, "loop": 300, "seed": 7,
  "params": { "spin": { "value": 1, "min": 0, "max": 4, "step": 0.05 } },
  "camera": { "orbit": { "radius": 3.5, "height": 0.8, "turns": 1 } },
  "systems": {
    "ink": { "type": "particles", "capacity": 300000, "size": 0.012, "blend": "additive", "shade": "soft",
             "emitters": [{ "id": "ring", "shape": "ring", "radius": 1, "radius2": 0.8, "axis": [0, 1, 0], "rate": 15000,
                            "life": [2, 4], "velocity": "tangent", "speed": [0.2, 0.4], "color": [1, 0.72, 0.38, 1] }],
             "rules": [{ "rule": "curlFlow", "scale": 1.3, "strength": "$spin" }, { "rule": "drag", "k": 0.2 }, { "rule": "fadeInOut" }],
             "deposit": "trail" },
    "trail": { "type": "trailField", "radius": 0.6, "decay": 0.9 } },
  "post": [["bloom", { "threshold": 0.6, "strength": 0.4 }], ["silver", { "amount": 0.12 }]],
  "display": { "tonemap": "agx", "exposure": 1.2 } }
```
- `"$name"` anywhere reads the parameter `name` every frame (sliders in the preview, `?p.name=` in the URL).
- Colours: `'#rrggbb'` is sRGB, as a picker or the reference's palette gives it; an array `[r, g, b]` is linear light (the
  engine's own space: `[0.5, 0.5, 0.5]` is a light grey, `#808080` is `[0.216, 0.216, 0.216]`). Both work for `background`.
- `camera`: `{ orbit: { radius, height, turns, tilt } }` (a circle over the loop), `{ preset: 'front'|'back'|'top'|'side'|'iso'|'low', distance }`,
  `{ dolly: { from, to, ease } }` (any easing name), `{ keys: [{ t, position, target, fov }] }`, plus `fov`. `{ stage2d: true }`
  is a 2D stage in the piece's pixels: world x = pixel x, world y = **minus** pixel y, and a particle's `size` is its radius in pixels.
- `systems`: `particles` (below), `trailField`, `fluid`, `reaction`, `automaton` (fields, below: a document steps them, but only a
  particle system reads a field, so a document cannot show a reaction's or an automaton's texture; to draw one, write a code
  piece, as `sketches/chroma-field/9602191-drip-lobes` does), and the drawing systems
  `shader`, `strokes`, `glyphs`, `text3d`, `image`, `shape`, `pixels`, `instances`, `finish`. A particle system's `resources: { trail: "trail" }` binds that field's
  current texture under the name `trail` for its rules. `deposit: "trail"` also draws the particles into that field.
  `"emit": N` on the system is a one-time population of its first emitter; `"emit": N` on an emitter fills that emitter;
  `rate` on an emitter is particles per second. `draw: { into: "none" }` keeps a system off the image (it only deposits).
- Particle options in a document, beyond the example: `shade` soft | disc | glow | ring | square | point, or a custom WGSL
  `fn shade(…)` string; `size` in world units (`screenSpace: true`: a pixel half-width); `blend` additive | alpha | premultiplied
  | max; `sort: "depth"` with `blend: "premultiplied"` is the smoke setup (back to front). The stock shades multiply alpha by
  brightness (`aux.w`), so a darker particle is also more transparent; with `blend: "additive"` alpha does nothing (source one,
  destination one), so the intensity must be in the colour or in `aux.w`. `rules/brightness` sets `aux.w` (it does not
  multiply), and `flicker` multiplies it every frame without a reset: set the light each frame before flicker. Emit-phase rules
  see the emitter's randoms `r`, which correlate with position: hash the position for independent randoms.
- An inline rule's top-level keys override its `params` and take drivers like any rule:
  `{ "id": "hold", "rule": { "phase": "post", "params": { "radius": 1 }, "wgsl": "…" }, "radius": { "driver": "keys", … } }`.
- Systems draw in document order (later over earlier). `"into": "name"` (particles: `"draw": { "into": "name" }`) draws
  into a layer instead of the image; `"@name"` in post params or another system's options reads that layer, or an image
  declared at the top: `"images": { "scan": "scan.jpg" }` (relative to the document; a data map such as a field of keys
  is `{ "url": "keys.png", "srgb": false }`, so its numbers are read as stored). A layer starts transparent and holds
  premultiplied colour (composite it as `src + dst · (1 − src.a)`; an `image` system with `"src": "@layer"` does, and turns,
  scales or moves it: see the image system under Print). `"visible"` (a number or a driver) on any system hides
  it for a frame while it keeps its state: a held poster, a cut, a blink. A `shader` system's array params arrive as
  vectors (`"centre": [440.5, 395.5]` is `U.centre`).
- `{ "type": "shader", "fs": "@fragment fn fs(i: VSOut) -> @location(0) vec4f { … }", "params": { "k": 1 }, "inputs": { "src": "@layer" }, "blend": "alpha" }`
  is a full-screen WGSL layer as data (`U.k` live and drivable, the textures by name, samplers `linear` / `nearest`): a
  gradient, a pattern, a custom composite, without leaving the document. `blend`: alpha, additive, opaque, max, multiply.
  A long shader lives in its own file next to the piece: `"fs": "file:lace.wgsl"` (any string `"file:…"` in a document
  loads that file, through `runDocumentAt(url)`, which new pieces use). A new throw every frame (flicker, a heap re-cut
  each frame): seed the hashes with `u32(F.frame)`; a still piece seeds with `F.seed`. WGSL reads `a < b, c > d` inside a
  constructor's argument list as a template list and fails to compile: parenthesise comparisons there. A `params` name that
  is a WGSL reserved word (`layout`) fails the capture too.
- `{ "type": "finish", "src": "@photo", "post": [["errorDiffuse", {…}], ["blur", {…}]], "into": "sheet" }` runs a finishing
  chain on one layer or image and draws the result into another (or the image), in document order: dither a photo into a
  sheet, then cut shreds from `@sheet`; toner one picture and not its neighbour. Params take drivers like `post`'s;
  `blend` as for shader (multiply lays the result like ink over what is there); without `into` and without `blend` the
  result is laid **opaque**, so a finished layer of black type blacks out the frame: give it `"blend": "alpha"`. The chain
  runs at the source's resolution: a
  half-size image as `src` gives half-size grain and blobs; draw it into a full-size layer first (an `image` system with `into`)
  when the finish belongs at the sheet's resolution.
- `post`: a chain of `[name, params]` from the finishing kit; `display`: tone map and exposure, always last. Flat, pixel, 1-bit
  and paper pieces want `"display": { "flat": true }` (no tone map, no dither): the default AgX maps paper white to 229. The
  default dither never touches exact black or white.
- Match the reference's timing: `fps` may be fractional (12.5 for an 80 ms gif), so motion numbers compare. A gif that holds a
  frame (a 5 s poster, then 100 ms frames) plays at 1000 / its median duration with the loop its total; compare.py pairs the
  captured frames with the gif's in order, so capture the frame where each gif frame starts: the trace's hint gives the list
  (`--frames 0,50:64`), and `recipes.mjs verify` uses it. When a capture is capped short of a long gif (120 frames of 201),
  compare's sheet samples each sequence over its own length, so its panels show different moments; the per-frame metrics
  pair frames by index, but palette and strokes read the middle frame of each sequence and region compares time means over
  different windows, so they drift (op-warp-1 saw region 0.81 against 0.003 per pixel). Cover the whole loop inside the cap
  with a step instead of a window: `--frames 0:306:3` is every third frame, and compare pairs by frame number.
- Blending in layers: a system drawn first onto the image with `blend: "alpha"` over premultiplied output darkens its
  antialiased edges (its alpha is straight); a full-screen layer drawn first with the default opaque blend replaces the
  background entirely (`system/ribbon` defaults to `premultiplied` for that reason).
- Derive: `node -e` or a bot script with `import { derive } from 'lib/engine/paths.js'`:
  `derive(doc, { 'systems.ink.emitters[0].shape': 'torus', 'systems.ink.rules[0].strength': 2 }, { name: 'ring-torus' })`
  returns a new document with `derivedFrom` recorded. `listPaths(doc)` lists every editable value.

## Drivers: anything can move
Any number in a document (a rule's strength, an emitter's rate, a post param, the camera's radius, a colour) may be a
driver, evaluated every frame on the CPU. Nothing recompiles, and seeking to a frame equals playing up to it.
```json
"strength": { "driver": "lfo", "wave": "sine", "base": 1, "amp": 0.5, "cycles": 2 }
"exposure": { "driver": "keys", "keys": [[0, 0.2], [0.5, 1.4], [1, 0.2]] }
"radius":   { "driver": "noise", "base": 3, "amp": 0.4, "cycles": 3, "octaves": 2 }
"rate":     { "driver": "envelope", "attack": 0.05, "decay": 0.2, "sustain": 0.3, "release": 0.3, "gate": [0.1, 0.4], "amp": 20000 }
"glow":     { "driver": "follow", "source": "$level", "attack": 0.02, "release": 0.4 }
"angle":    { "driver": "expr", "expr": "TAU * phase + 0.2 * sin(TAU * phase * 3)" }
"spin":     { "value": "$spin", "drivers": [{ "driver": "lfo", "amp": 0.3 }, { "driver": "keys", "keys": [[0, 0], [0.1, 1]], "op": "mul" }] }
```
- **Time**: `over` is the loop phase 0..1 by default; `"time"` (seconds), `"frame"`, or `"$name"` (a slider, a scroll
  position: keys over `"$scroll"` are scroll-driven animation). LFO and noise: `cycles` per loop (seamless) or `rate` in Hz.
- **Output**: `base` + `amp` × signal, or `range: [lo, hi]`; `clamp: [lo, hi]`; vectors and `'#hex'` colours work anywhere.
  LFO waves: sine, cosine, triangle, square (`duty`, `soft`), saw, sawDown, pulse; `offset` shifts the phase (in cycles:
  0.25 = a quarter later). `unipolar: true` runs 0..1.
- **Per element**: in a strokes system every path is an element, and an `expr` sees `i` (its index) and `n` (the count), so
  one expression lags or varies every path: `"7 * cos(TAU * (phase - 0.55 * i / n))"` is a wave running out through the
  rings. Evaluated for the whole system, `i` is 0 and `n` is 1. Measured values per element go in `per` tables and `"=…"`
  formulas (see Strokes).
- **Keys** are `[t, v]` or `{ t, v, tension, bias, continuity, slope, weight, in, out }`. `interp`: `smooth` (default: one
  curve through every key, velocity continuous, flat at peaks, never overshooting), `natural` (C2, may overshoot),
  `monotone`, `corners` (keys are where the motion turns), `fit` (many measured keys, `tolerance`), `linear`, `step`,
  `ease` (each segment shaped by its key's ease: `[t, v, "outBack"]`; the default when a key names one). `wrap: true`
  loops the curve seamlessly. Per key: `tension` 0 loose … 1 a sharp turn, `bias` −1 … 1 leans the slope on the outgoing
  or incoming side, `continuity` 0 … 1 breaks the tangent, `slope` (dy/dx, or `[in, out]`), `weight` (handle reach as a
  share of the span, 1/3 = Hermite, like After Effects' influence; or `[in, out]`), `in` / `out` free Bézier handles `[dx, dy]`.
- **Eases** anywhere an ease is asked for: linear, smooth, smoother, in, out, inOut, in/out/inOut + Cubic, Quart, Quint,
  Sine, Expo, Circ, Back, Elastic, Bounce; step; CSS `ease-in-out`, `cubic-bezier(0.4, 0, 0.2, 1)`, `steps(4)`; GSAP
  `power2.out`; or a **drawn shape**: `{ "curve": [[0.06, 0.88]], "tension": 0.8 }` (the points are where the line
  turns, (0,0) and (1,1) implied; `tension` 0 loose … 1 sharp, `flow` 0 a round arc … 1 flowing into straight runs, per
  point as `[x, y, tension]` or `{ x, y, tension, bias, flow }`; add points for any shape; `mode: "smooth"` passes
  through them instead).
- **Stacks** apply in order: `op` add (default for lfo and noise), mul (envelope), replace (keys, expr, follow), with `amount`.
- **Params** take stacks: `"params": { "spin": { "value": 1, "min": 0, "max": 4, "drivers": [...] } }`. Every `"$spin"`
  reads the driven value; the slider moves the base.
- **Live**: rule and emitter numbers, piece params, post params, camera, background, field step params, display.
  Set once: capacity, size, shade, blend, grid (drive a size through a rule: `{ "id": "pulse", "rule": { "phase": "update", "params": { "s": 1 }, "wgsl": "p.misc.y = R.s;" }, "s": { "driver": "lfo", "base": 1, "amp": 0.4 } }`).
- **See it**: `node tools/curve.mjs '<driver, ease or {"curves": {…}}>' --out renders/curve.png` draws the value over the
  loop with keys and handles, and the velocity underneath (smooth = no jumps).
- **Code pieces**: `const wobble = ctx.drive({ driver: 'lfo', amp: 0.3, cycles: 2 }); … wobble(t)`; from `drivers.js`:
  `ease.outBack(x)`, `easeFn('power2.out')`, `bezier(0.4, 0, 0.2, 1)`; from `curves.js`: `graphCurve(points, opts).at(x)`,
  `pathCurve(points, { mode: 'corners', tension: 0.5, closed })` (a drawn path as a polyline).

## Inputs: pointer, scroll, audio
A piece reads what the viewer does as numbers: in WGSL `F.pointer` (x, y, down, inside; 0..1 over the canvas, y down),
`F.motion` (vx, vy, speed, clicks; per second), `F.scroll` (progress of the canvas through the viewport, page 0..1,
velocity, visible share), `F.audio` (level, bass, mid, treble; 0..1); in drivers `input.pointer.x`, `input.scroll.progress`,
`input.audio.bass` (in `over` or an expression); in code `t.inputs`. You cannot scroll or click, so script them as data;
captures use the script, the preview uses the real page:
```json
"inputs": { "pointer": { "x": { "driver": "keys", "keys": [[0, 0.2], [1, 0.8]] }, "y": 0.5, "down": { "driver": "lfo", "wave": "square", "unipolar": true } },
            "scroll": { "progress": { "driver": "keys", "keys": [[0, 0], [1, 1]], "interp": "linear" } },
            "audio": { "src": "track.mp3" } }
"spin": { "driver": "keys", "keys": [[0, 0], [1, 6.28]], "over": "input.scroll.progress" }
```
Audio from a file is analysed per frame offline in captures (deterministic) and live in the browser (after a click).
Record a real session with the preview's record button (its inputs panel shows the frames as they come; save recording
writes the JSON) or in the console (`__piece.inputs.record()` … `JSON.stringify(__piece.inputs.recording())`), save it next
to the piece and replay it: `node tools/capture.mjs <piece> --inputs rec.json`. A reload (tier, seed, a saved file) ends a
recording; the panel keeps its frames for save recording until the next one starts.

## Budgets
Every tier has a spec sheet; a request past it is refused before anything is allocated, with the numbers:
| tier | particles | engine GPU memory | texture side | GPU frame |
|---|---|---|---|---|
| master | 16M | 8 GB | 16384 | 13 ms |
| web | 2M | 1.5 GB | 8192 | 12 ms |
| mobile | 300k | 384 MB | 4096 | 24 ms |
| bot caps (over any tier) | 6M | 4 GB | 4096 | 13 ms |

Captures run under the bot caps unless the integrator lifts them (`--caps none`): the lower of the tier and the caps wins,
and `quality.heavy` does not lift them. The card is also protected by the machine, not by you: one browser on the GPU at
a time (`tools/.gpu.lock`: every capture, inspect and test waits its turn; a holder is stopped after 20 minutes), one
capture is at most 120 frames (`--allow-long` is the integrator's), a capture whose frames take over 600 ms of GPU time
three times in a row is stopped with the reason (cut particles, taps, passes or resolution), unbounded WGSL loops are
refused at compile time, and three device resets within a minute stop a piece. A refused budget comes back as a
`BudgetError` with the numbers: fit the piece, do not fight the guard.
Size systems from `ctx.q.particles` with `quality.particles: { master, web, mobile }`; a master piece that truly needs
more says why: `quality: { heavy: "30M grains of sand for a capture" }` (caps ×2). A live piece running past 3× its
frame budget draws every other frame; a frame past 200 ms pauses it with a note (space resumes). A WGSL `loop {}` or
`while (true)` without a break or return is refused at compile time. `__piece.guard()` reports usage and slow frames.

## A code piece

```js
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
const piece = definePiece({
  name: '406-dot-swirl', width: 320, height: 256, fps: 10, loop: 27, seed: 406,
  seekable: true,                 // frame(f) depends only on f? then true (no particles / histories)
  pixelated: true,                // CSS: hard pixels when displayed
  quality: { particles: { master: 2e6, web: 3e5, mobile: 4e4 }, scale: { master: 1.5, web: 1, mobile: 0.6 } },
  params: { drag: { value: 0.016, min: 0, max: 0.05, step: 0.001 }, tint: [1, 0.7, 0.4] },
  setup(ctx) { /* make resources once */ return state; },
  frame(graph, ctx, t, state) { /* declare this frame's passes */ },
});
export default piece;
runPiece(piece);
```
`ctx` (same object every frame): `engine, width, height, scale, q` (resolved quality), `params`, `rng` / `noise`
(seeded, CPU), `camera`, and factories: `ctx.particles(spec)`, `ctx.history()`, `ctx.accumulator()`, `ctx.fluid()`,
`ctx.reaction()`, `ctx.automaton()`, `ctx.trailField()`, `ctx.mesh(geom)`, `ctx.instances(n)`, `ctx.primitives`,
`ctx.source2d()`, `ctx.sdf(graph, opts)`, `ctx.bakeSDF(opts)`, `ctx.lit(opts)`, `ctx.lights`, `ctx.text(opts)`, `ctx.glyphs(opts)`,
`ctx.drive(spec)` (a driver as a function of `t`), `ctx.drivers`, `ctx.clock(frame)`, `ctx.inputs`.
`t` (per frame): `frame, time, dt, phase` (0..1 through the loop), `fps, loop, seed, params` (driven), `inputs`, `q`.
`definePiece({ inputs: {...} })` scripts inputs the way a document does.

## Cameras
`ctx.camera.orbit({ turns: t.phase, radius: 4, height: 1 })`, `.dolly(from, to, t.phase, { ease: 'smooth' })`,
`.preset('iso', 5)`, `.stage2d(width, height)` (pixel coordinates, 2D pieces), `.keys([{ t, position, target, fov }], t.phase)`
(Catmull-Rom through the positions), `.lookAt(eye, target)`, `.fov`. Set the camera inside `frame()`: it applies to that frame.

## Passes (the frame graph)
```js
const hdr = graph.texture('hdr');                                    // transient, rgba16float, frame size
graph.pass('scene', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass, ctx) => { /* draws */ });
graph.pass('scene3d', { color: [{ handle: hdr }], depth: { handle: graph.depthTexture('z') } }, ...);
post.display(graph, hdr, { tonemap: 'agx', exposure: 1.2 });        // → the canvas, always last
```
Textures you declare are allocated only for the passes that use them; passes nobody reads are skipped. Any texture
can be read back by name through the inspect tool. A custom full-screen effect is one call:
```js
screenPass(graph, { name: 'mine', out, inputs: { src: hdr }, params: { amount: 0.5, tint: [1, 0, 0] },
  fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
    let c = textureSample(src, linear, i.uv).rgb;            // samplers: linear, nearest; F: frame uniforms; U: your params
    return vec4f(mix(c, U.tint, U.amount * snoise2(i.pos.xy * 0.01 + F.time)), 1.0); }` });
```
WGSL has `#include <math>` (`PI`, `TAU`, `INV_PI`, rot2, sat3, remap, smootherstep, rotate_axis, basis), `<hash>` (pcg,
rand1/2/3, hash12/13/22/33, ign), `<noise>` (snoise2/3, fbm2/3, curl3, worley2), `<color>` (luma, srgb, tonemap_agx/aces, oklab),
`<sdf>` (the distance-field library: `sd_*` 3D, `sd2_*` 2D shapes such as sd2_circle, sd2_box, `op_*`). Screen passes, `shader`
systems and SDF passes include all five; particle shaders include all but `<sdf>` (add `#include <sdf>` in `extraWGSL`).
`#include <shapes>` (on its own line in `fs` or `extra`) adds the shape system's library: `shp_circle`, `shp_box`, `shp_arc`,
`shp_rays` return (distance, arc length along the edge), plus `shp_round_box`, `shp_ellipse`, `shp_capsule`, `shp_pie`, and
`shp_edge_cov(d, n)`, the exact share of a pixel whose centre is `d` px inside a straight edge of unit normal `n` (a box of
fractional edges is the product of four: exact).
Don't redeclare their names (a second `PI` is a compile error). Two traps on this GPU: inside non-uniform control flow (an
`if` that depends on the pixel) sample with `textureSampleLevel`, not `textureSample`; and don't index a uniform vector's
components with a runtime value (`U.v[i]`): unroll it or use a `switch`.

## Particles
```js
const ps = ctx.particles({
  capacity: ctx.q.particles, size: 0.006, blend: 'additive', shade: 'soft',   // shade: soft | disc | glow | ring | square | point | smoke | custom WGSL
  kinds: ['spark', 'ash'],
  emitters: [{ id: 'core', shape: 'sphere', radius: 0.5, rate: 20000, life: [2, 4], velocity: 'radial', speed: [0.2, 0.5],
               spread: 0.3, color: [1, 0.7, 0.3, 1], color2: [1, 0.3, 0.1, 1], sizeRange: [0.5, 1.5], kind: 'spark', storeHome: true }],
  rules: [{ rule: 'curl', scale: 1.3, strength: 1 }, { rule: 'drag', k: 0.4 }, { rule: 'colorOverLife', from: [1, 0.8, 0.5, 1], to: [0.3, 0, 0, 1] },
          { rule: 'separate', radius: 0.05, strength: 2 }, { rule: 'spawnOnDeath', only: 'spark', kind: 'ash', count: 3 }],
  resources: { img: texture },          // textures and buffers rules may read: `textureSampleLevel(img, linear, uv, 0.0)`
  grid: { min: [-2, -2, -2], max: [2, 2, 2], cell: 0.1 },   // for neighbour rules (default: from the bounds rule or ±2)
  sort: 'depth',                        // back-to-front for alpha blending
});
// per frame:
ps.rule('curl', { strength: t.params.swirl });   // any rule or emitter number, by id, no recompile
ps.emit(500, 'core');                            // extra particles this frame (rate emits continuously)
ps.step(graph, { dt: t.dt, frame: t.frame });
graph.pass('particles', { color: [{ handle: hdr }], reads: [handleUsedAsResource] }, (pass) => ps.draw(pass));
```
**Shapes:** point, sphere, shell, disc, ring, box (`extent`), line (`a`, `b`), torus (`radius`, `radius2`), cone, texture
(`tex`, `texMin`, `texMax`: particles where the image is bright, in its colours). **Velocity:** none, radial, direction
(`dir`), normal (`axis`), tangent, random, with `speed: [min, max]` and `spread`. **Birth palette:** `palette: ['#..', …]`
(up to 16), `paletteBy: 'random' | 'noise'`, `paletteWeights`, `paletteScale`, `paletteOffset`, `paletteBlend` (0 hard, 1 a
gradient). Any colour param takes `'#hex'`, and enum names work (`"mode": "bounce"`).
**Rules** (`node tools/inspect.mjs --rules` prints them with their numbers): forces `gravity drag wind curl curlFlow turbulence
jitter attract repel gravityWell vortex vortexRing orbit spring springHome limitSpeed noiseDisplace`; texture-driven `flowField2D imageForce2D
physarum sdfCollide sdfAttract`; bounds `bounds planeCollide sphereCollide contain morph`; look `colorOverLife colorRamp colorBySpeed sizeOverLife
fadeInOut brightness flicker`; control `kill age custom`; at birth `jitterBirth storeHome birthColor`; neighbours `separate align
cohere interact collideParticles density`; death `spawnOnDeath`. `only: 'kind'` restricts a rule to a species;
`enabled: false` switches one off; an inline rule is `{ rule: { phase, params, wgsl } }` with phase `emit` (at birth),
`update` (every frame, before the position moves), `post` (after it moves: constraints such as bounds and collisions,
so no step carries a particle through a wall), `death`, or `neighbor`.
Raw WGSL still works: `emit`, `update` and `shade` strings (see `sketches/demo/particle-field`), `extraWGSL` for helpers.
`Particle { pos, life, vel, age, color, misc, aux, kind, seed, flags, cell }`; `misc.y` scales the sprite, `aux.w` is
brightness, `misc.x` the segment length in `mode: 'segment'`. **Draw modes:** `sprite` (default), `point`, `segment`
(a quad along the velocity), `streak` (fibres along the real motion with exact sub-pixel coverage: see Smoke).
`await ps.counts()` reports dead/alive/nanKilled/events (tests and tools only); `ps.describe()` is the system as data.

## Smoke: lit dust
Dense dust is lit matter, not light: draw it as occluding smoke and let it shadow itself.
```json
"dust": { "type": "particles", "capacity": 3000000, "emit": 3000000, "size": 0.8, "screenSpace": true,
  "blend": "premultiplied", "sort": "depth", "shade": "smoke",
  "shadow": { "light": [0.6, 0.8, -0.25], "slices": 24, "absorb": 2, "ambient": 0.02, "intensity": 0.5, "forward": 0.3 },
  "emitters": [{ "shape": "sphere", "radius": 0.8, "color": [0.85, 0.85, 0.85, 0.035] }],
  "rules": [{ "rule": "curlFlow", "strength": 0.2, "mix": 0.25 },
            { "rule": "vortexRing", "center": { "driver": "keys", "keys": [[0.15, [0, 0, -0.4]], [0.3, [0, 0, 0.5]]] },
              "axis": [0, 0.2, 1], "radius": 0.6, "core": 0.2, "strength": 2.5 },
            { "rule": "morph", "shapes": [{ "sdf": "sphere", "radius": 0.8 }, { "sdf": "box", "size": 1.3 }],
              "blend": { "driver": "keys", "keys": [[0.03, 0], [0.08, 1]] }, "band": [-0.2, 0] },
            { "rule": "contain", "radius": 0.9 }] }
```
- `shadow`: the system's own opacity shadow map. `light` points at a directional light. `absorb` 1 means the dust
  blocks light as much as it blocks the view; raise it for deep folds. Particles get `ambient` + `intensity` ·
  `color` · transmittance, and `forward` (−1..1) brightens dust between you and the light. `bounds` is "auto" or
  [x, y, z, r]. Live in a document (drivers move the light) and in code: `ps.rule('shadow', {…})`. Set once: `res`
  (256), `slices` (16). Inspect shows `<system>: shadow map`. Cost: about 0.3 ms per 1M particles.
- `shade: "smoke"`: dimming (aux.w) and shadow darken dust but never thin it. Stock shades thin dim dust.
- `vortexRing`: a smoke ring's flow. Fluid goes through it along +axis and round the outside, and it rolls a sheet of
  dust into a bright donut around a dark hole; drive `center` through the mass. `strength` = swirl speed about the
  core.
- `contain`: a soft wall past `radius`. `attract` and `spring` squeeze a cloud; `sphereCollide` is a hard wall.
- `morph`: onto a shape or along a list (`blend` 0..n-1): sphere, box (`size` = edges, `round`), torus (`radius`,
  `tube`), capsule, cylinder, ellipsoid. `band` [lo, hi] is where particles settle: [-0.05, 0] a skin, [-9, 0] a volume.
  Set `strength` to 0 to let the flow take over.
- CPU: `ctx.noise.curl3(x, y, z)` is a divergence-free flow (no hand-written differences); `ctx.noise.noise3d`
  returns the value and gradient.
- Recipe: `smoke-rings-lit` (dust & smoke): a lit dust ball that becomes a box and is rolled open by two rings. Read
  as folded grey sheets; `smoke-fibres` is the same piece drawn as fibrous dust (below).

**Fibrous dust: fibres, grain, veils.** Sprites of 60 faint layers read as paper or plastic. Real dust is grains you can
see: draw it as streaks, let the shadow speckle, let thin dust fade, and lay its density unevenly at birth.
```json
"dust": { "type": "particles", "capacity": 4000000, "emit": 4000000, "size": 0.35, "screenSpace": true,
  "blend": "premultiplied", "sort": "depth", "shade": "smoke",
  "mode": "streak", "streak": { "shutter": 1, "min": 1, "max": 8 },
  "shadow": { "light": [0.6, 0.8, -0.25], "slices": 32, "bias": 1, "absorb": 3, "ambient": 0.035, "intensity": 0.9,
              "forward": 0.3, "grain": 0.5, "thin": 0.3 },
  "emitters": [{ "shape": "sphere", "radius": 0.8, "color": [0.85, 0.85, 0.85, 0.022],
                 "palette": [[0.85, 0.85, 0.85, 0], [0.8, 0.8, 0.8, 0.15], [0.8, 0.8, 0.8, 1], [0.85, 0.85, 0.85, 1.4]],
                 "paletteBy": "noise", "paletteScale": 2.2, "paletteBlend": 1 }], "rules": [ … ] },
"post": [], "display": { "tonemap": "aces", "exposure": 1.3 }
```
- `mode: "streak"`: each particle is a fibre from where it was when the frame began to where it is: its real motion,
  whatever moved it (flow, `vortexRing`, `morph`), not only its velocity. `streak`: `shutter` (the share of the frame's
  motion, 1), `min` and `max` in pixels (min > 0 draws fibres where the dust barely moves, along its velocity; max caps
  fast dust), `blur` (0 a fibre: ink grows with length; 1 motion blur: a dot's ink spread along), `soft` (edge
  softness as a share of the half-width, 0.25). Live: drivers or `ps.rule('streak', {…})`.
- Coverage is exact at any width: `size: 0.3` (the half-width) lays exactly 0.6 px of ink across a fibre and a 0.05 px
  speck its πh², wherever it falls between pixels, so millions of sub-pixel grains add up smoothly with no dotted moiré
  and no post `blur`. The shade's
  colour at the centre is used (streaks are for fine dust; big soft sprites stay `sprite`). `max: 0` draws exact dots.
- `shadow.grain` (0..1): a ray to the light finds a gap or it doesn't. Each particle (by a number fixed for its life)
  is lit fully or dimmed to T·(1 − grain); the mean stays T, so shadows keep their depth and turn to speckle: lit
  grains scattered through the dark, as in the reference's holes. 0.5–0.7 for dust, 1 for black-and-white salt.
- `shadow.thin` (0 off): a particle keeps smoothstep(0, thin × the cloud's typical density, the density round it) of
  itself (the map's own density, against the density the dust sits in). Veils thin away at their edges, stray grains
  vanish, a crumpled sheet turns to wisps. 0.3–0.6.
- A fibre carries 3–8× a sprite's ink (2hL + πh² px², h the half-width, L the length), so cut alpha when you switch:
  aim for 5–8 layers, count × alpha × (2hL + πh²) ≈ 5–8 × the mass's area in pixels (`smoke-fibres`: 4M × 0.022 ×
  0.64 of palette alpha × 3.9 px² over 38k px ≈ 6). Twelve or more turns it opaque and hides its holes and rings.
  `absorb` 2–3 then gives the mass a terminator; at 1 the light runs through thin dust and the ball goes flat.
- Unlit dust must stay black: `display.tonemap: "aces"` (AgX lifts 0.01 to mid-grey, so shadowed dust reads as grey
  felt); then `ambient` 0.02–0.04 gives the shade dark greys, as a lit reference has.
- Holes and mottling that travel with the dust: a birth `palette` whose alpha runs 0 → 1.4 by noise
  (`paletteBy: "noise"`, `paletteBlend: 1`); `paletteScale` sets their size. A sheet then tears where it was thin.
- Count and alpha set the grain: 1M × 0.12 opaque fibres read as fleece; 4M × 0.02–0.05 as lit veils with fine
  speckle in the shade (at 380²). Fibres follow the flow, so `curlFlow` and rings comb them. Long, soft fibres
  (`max` 12+, `soft` 0.5) read as motion blur rather than fibre.
- A slab pattern on surfaces oblique to the light: `slices: 32`, `bias: 1`.
- Cost at 380²: 1M streaks 1.6 ms a frame, 4M 5.7 ms (draw 2.9, shadow 1.3).

## Fields
```js
const fluid = ctx.fluid({ pressureIters: 30, vorticity: 8, boundary: 'closed' });
const { velocity, dye } = fluid.step(graph, { dt: t.dt, splats: [{ pos: [0.5, 0.5], radius: 20, velocity: [300, 0], dye: [1, 0.5, 0.2] }] });
const rd = ctx.reaction({ preset: 'coral', seed: 'center' });  rd.step(graph);          // rd.texture: r = A, g = B
const ca = ctx.automaton({ rule: 'life' | 'highlife' | 'cyclic' | 'rule30' | { wgsl }, seed: 'random' });  ca.step(graph);
const trail = ctx.trailField({ kernel: 'box3', radius: 1, decay: 0.93 });
const sense = trail.read(graph);                  // what agents sample this frame (bind it as a particle resource)
trail.diffuse(graph, { deposit: depositHandle });   // next = blur(prev) * decay + deposit; the runner swaps and clears
```
Free ops on any handle: `advect, diffuse, decay, gradient, curlOf, divergenceOf, splat, flowField, fillField`; `readField`
and `fieldStats` for tests and tools. Velocities are in texels per second; uv origin top-left.

## Distance fields, light, text
```js
ctx.sdf(graph, { out: hdr, depth: graph.depthTexture('z'), scene: `fn map(p: vec3f) -> vec2f { return vec2f(sd_sphere(p, 1.0), 1.0); }`,
  material: `fn material(id: f32, p: vec3f, n: vec3f) -> Material { ... }`, lights: [{ pos: [2, 3, 3], color: [1, 0.9, 0.8], intensity: 30 }],
  ambient: [0.02, 0.02, 0.03], shadows: 'soft', ao: true, params: { blink: 0.3 }, resources: { vol: baked.texture } });
const baked = await ctx.bakeSDF({ positions, indices, resolution: 64 });   // sdf_tex(vol, linear, p, bmin, bmax) in map(); sdfCollide rule for particles
const lit = ctx.lit({ material: { albedo: '#d8c9a8', roughness: 0.4 }, lights: ctx.lights.studio() });
graph.pass('scene', { color: [{ handle: hdr }], depth: { handle: graph.depthTexture('z') } }, (pass) => lit.draw(pass, mesh, instances));
const label = ctx.text({ text: 'HELLO', font: '600 120px sans-serif' });  // label.texture (sRGB), textOverlay / asciiPass in post
```
- In a document: `{ "type": "raymarch", "scene": "file:walls.wgsl", "material": "file:walls-material.wgsl", "params": { … },
  "sun": { "azimuth": 135, "elevation": 15, "intensity": 3, "softness": 16 }, "lights": [ … ] }` (`plugins/system/raymarch`)
  stages the same `sdfPass` through the document's camera: a sun given by azimuth and elevation (a far lamp whose intensity
  the plugin scales by its distance squared, so give the irradiance you want), soft shadows, occlusion, the shared depth;
  `recipes/particle-matter/folded-walls` is the worked example (a tiling's walls, the distance bounded two ways so thin walls
  march cheaply: 27 walls a flat loop, a slab skip above the tallest). In code `ctx.sdf(graph, …)` is `sdfPass`
  (`sketches/demo/sdf-eye` imports it directly); a far sun there needs intensity × distance² by hand.
Meshes: `ctx.primitives.sphere|box|torus|torusKnot|cylinder|cone|icosphere|tube(path, radius)|plane|wireGrid`, instanced through
`ctx.instances(n)` (`inst.set(i, matrix, color); inst.upload()`). Reversed-Z: depth clears to 0, compare `greater`.
Environment reflections: `env: { preset: 'studio' | 'sunset' | 'chrome90s' | 'night' | 'white' | 'black', rotate, intensity }` on
`ctx.lit({ material, env })` and `ctx.sdf(graph, { env, reflections: 0–2, background: 'env' })`. Off by default.
- Override any colour: `sky`, `zenith`, `ground`, `nadir`, `glow`, `box`, `box2`, `strip`, `sun`, `checkerColor`.
- `horizon`: the sky/ground line's height, −1…1 (the sine of its elevation); `sharp` 0…1: how hard that line is;
  `glowWidth`: how fast the glow line falls off, in the same units as `horizon`.
- Softboxes: `boxSize` [half-width, half-height] in radians and `boxDir` / `box2Dir` (where they hang); `stripWidth`,
  `sunSize` (radians), `sunDir`, `checker` (floor tiles per unit; 0 = none), `stars`; `image: envImage(engine, bitmap)` for
  an equirect.
- **Airbrushed chrome**: `stops: [[elevation°, colour], …]` (1–8) replaces zenith, sky, ground and nadir with one vertical
  ramp of bands. Two stops at one elevation make a hard edge: `[0, '#100010'], [0, '#d0c0d0']` is the bright horizon line.
  `horizon` still moves it; roughness blurs it. The faces of a front-on logo only see a few degrees either side of the eye's
  height (about ±8° at 3.7 units) and the bevels see everything, so put several bands within ±8°: each face then carries
  4–6 tonal bands and every bevel a thin bright edge.

## Strokes: drawn lines
```js
const lines = ctx.strokes({                     // = strokes(ctx.engine, { stage: [width, height], … }): the piece's pixels, y down
  paths: [[[40, 300], [90, 280, 0.6], [160, 310]],                                  // [x, y(, pressure)]
          { points: [[60, 60], [200, 40], [260, 160]], smooth: 'corners', tension: 0.4, width: 3, color: '#a02010', arrow: 'end' }],
  svg: ['M 120 80 C 200 40 260 120 330 90', { d: icon, viewBox: [0, 0, 24, 24], rect: [600, 100, 200, 200] }],
  generate: [{ shape: 'hatch', polygon: [[860, 140], [1160, 190], [1010, 420]], angle: 32, spacing: 5.5 }],
  dots: [[400, 500], { at: [420, 500], size: [5, 3.6], angle: -20 }, { points: [[440, 500], [460, 500]], size: 3 }],
  width: 1.4, join: 'round', cap: 'round', color: '#ffffff', blend: 'max', gamma: 'linear',
  tremor: { amp: 0.4, wavelength: 80, weight: 0.2 }, taper: [0.1, 0.2], dash: [12, 6], trim: [0, 1], stagger: 1, pace: 'length' });
lines.render(graph, { target: ink, load: 'clear', clear: [0, 0, 0, 1] });   // or lines.draw(pass, ctx) inside your pass
lines.set({ trim: [0, t.phase], dashOffset: -t.frame, width: 2 });          // any number, every frame: nothing rebuilt
lines.set({ each: { offset: (i, n, t) => [0, 6 * Math.sin(TAU * (t.phase - i / n))] } }).animate(t);   // each path its own move
```
- Traced drawings: `python tools/trace.py <image> <piece>/lines.path [--exclude x0,y0,x1,y1 …] [--dark] [--blobs knots.png]`
  thins a printed line drawing (pattern tiles, a diagram, an engraving's outlines) to its centre lines and writes SVG path
  data; the system loads it with `"svg": ["file:lines.path"]` (any `file:` string loads next to piece.json). A traced square
  wants `"join": "miter"` (a round join re-rounds every snapped corner); a generate item's `tolerance` (px, default 0.25) is
  how finely circles are flattened, and a coarse one tilts butt-capped ends. The geometry is the reference's: record it as
  `source`. `hundred-patterns` (0.967) is the worked example.
- In a document: `{ "type": "strokes", "paths": […], "svg": […], "generate": […], "dots": […], "width": "$weight", "trim": [0, { "driver": "keys", … }] }`
  (`recipes/score-diagram/four-elements.json`, `recipes/line-geometry/ring-wave.json` and `recipes/score-diagram/fan-notes.json` are
  complete ones). Pixel space by default; `space: 'world'` takes [x, y, z(, pressure)], projected every frame with the width still in
  pixels (noir wireframes); `transform` turns it; `occlude: true` hides it behind nearer surfaces. A path item takes a colour per
  point (`{ "points": [[x, y], …], "colors": ["#…", …] }`: colour along the stroke, as `strand-ring` does); generated paths
  drop them (`collectPaths` builds a generator's paths without `colors`), so a generator cannot yet colour along its paths.
- `dash: [on, off]` and `dashOffset` belong to the system, not to a path item; `dashOffset` is the pattern's position at the
  path's start (as in SVG), so `dashOffset: d / 2` centres a dash on the start. A vector tool stretches the period per line
  to a whole number of periods per quarter: measure each closed path's period from its runs (`two-pins`). Arrowheads are an
  open V or a filled triangle; a notched, swept-back head is a `shape` path placed at the tip, the shaft ending inside it
  (`tide-arrows`).
- **Every path moves on its own, live** (one system for twenty rings, a fan, a row of letters): `offset` [dx, dy], `rotate` (deg),
  `scale`, `origin`, `width`, `opacity`, `trim` [from, to], `color` on any item (`paths[k]`, `svg[k]`, `generate[k]`, `dots[k]`), or for
  every path in `each`. A formula is evaluated once per path: `"each": { "offset": ["=7 * cos(TAU * (phase - 0.25 - 0.55 * i / n))", 0] }`.
  i is the path's index and n the count (in `each`: every path of the system; in an item: the paths that item made), plus phase,
  time, frame and the piece's params. Measured values per path go in `per` tables, read at i:
  `"per": { "amp": [6.3, 6.3, 6.2, …], "lag": [0.25, 0.26, …] }, "each": { "offset": ["=amp * cos(TAU * (phase - lag))", 0] }`.
  Driver objects work too and are evaluated per path with i and n among the parameters (an `expr` driver reading i and n), but in a
  document only formulas can read `per` tables (the document resolves drivers once more for the whole system, without them).
  An item's value beats `each`, key by key. Rotate and scale turn about `origin`, else the generator's `center` (rays: their
  `origin`), else the path's own centre; the pen keeps its width. A generator option with a motion name keeps its meaning (hatch
  `offset`, flow `scale`, rays `origin`, an SVG's `rotate` / `scale` / `origin` placement): move those with `"motion": { … }`.
  Nothing is rebuilt; a code piece calls `lines.animate(t)` each frame when `each` holds functions of (i, n, t) or drivers.
- **Dots**: filled discs or tilted ellipses with the exact area per pixel at any size (a 0.4 px dot lays 0.126 px² of ink):
  `"dots": [[x, y], { "at": [x, y], "size": [5, 3.6], "angle": -20 }, { "points": [[x, y], …], "size": 3, "color": "#…" }]` or the
  `dot` generator. A dot is the pen pressed once: no size → the pen's width, and a live `width` grows it. (A path of one point is
  still a round-capped zero-length stroke.)
- Coverage is the exact pixel area at any angle; under 1 px a line is drawn at 1 px and fainter (no beading, no gaps). A stroke never
  darkens itself at a join; separate strokes pile up where they cross. **`gamma: 'srgb'`** lays coverage on as display-space alpha, as
  Processing, p5, Java2D and Canvas2D do: their half-covered white pixel on black shows 128, linear light shows 188. Against such
  references keep the trace's measured width and set `gamma: 'srgb'` (a light pen is taken over a dark ground, a dark pen over a light
  one); leave it linear for coverage that goes into `paper`.
- Generators (`listGenerators()`): line, circle (ellipse, arc), polygon, star, spiral, rose, lissajous, harmonograph, waves, rings
  (`radii: [r…]` as measured), **rays** (a fan from `origin`: `angles: [deg | [deg, reach] | [deg, reach, start]]` or `count` over `span`;
  `reach` px, [min, max] seeded or one per ray; `start`; `jitter`; the trace's `convergence` gives the origin), **dot**, hatch (rect or
  polygon, `cross`), grid, **staff**, **notes**, **text** (below), flow (evenly spaced streamlines), handCircle, scribble; 3D: sphere,
  knot. Angles in degrees, clockwise on screen. A path's own `cap` beats the system's.
- **Lettering: write titles, labels and annotations with a pen** (`text`, lib/engine/lettering.js), never a handwriting font:
  ```json
  "lettering": { "type": "strokes", "color": [1, 1, 1], "blend": "additive", "width": 0.55, "opacity": 0.95, "generate": [
    { "shape": "text", "text": "IMAGINARY LANDSCAPE NO. 3", "serif": true, "box": [73.4, 99.6, 183.6, 108.8] },
    { "shape": "text", "text": "John Cage", "style": "hand", "box": [61.5, 234.5, 97, 245.5], "seed": 4, "width": 0.7 },
    { "shape": "text", "text": "AIR", "box": [26.3, 14.8, 57.6, 29.1], "angle": 45, "nib": 0.5, "jitter": 0 } ] }
  ```
  Single-stroke letters (capitals, lowercase, digits, punctuation, accents through Unicode: é, ñ, ç …) as centre lines, written in the
  order a hand writes them (a `trim` with `stagger: 1, pace: "length"` writes the text on). `style`: **architect** (upright capitals, an
  even technical pen: lettering guides, Leroy, plotters), **hand** (a looser slanted print hand), **dynamics** (p, mf, sfz: swung, with
  a broad nib). **`box: [x0, y0, x1, y1]` is the ink box measured in the reference** (`python tools/boxes.py arena-<id> boxes …`): the
  written ink, the pen's width included, lands on it within a pixel, letters stretched to fit (`boxFit: "height"` keeps their own
  width, placed by `align`). Without a box: `at` = the first baseline [x, y], `size` = the cap height px, `align` left | center | right,
  `lineHeight` × size, "\n" breaks lines, `letterSpacing` px. `angle` turns the block (degrees, clockwise) about the box's centre: for
  turned labels measure the box with the scan turned back (the unturned ink box, centred where the label sits).
  The hand, seeded per letter (`seed`): `jitter` (a number × the style's variation, 0 = mechanical, as for printed type; or
  `{ size, baseline, rotate, slant, spacing, wobble, weight }`), `pressure` (how much lighter a stroke lands and lifts; 0 for type),
  `nib: contrast 0..1` or `{ angle: -30, contrast }` (thick or thin by direction: old-style and italic stress), `serif: true` (serifs
  where stems meet the guide lines: Leroy roman, letterpress), `slant` degrees, `stretch` (letter width ×), `xHeight` (share of the cap),
  `case: "upper"`; the system's `tremor` and `taper` apply too. Music signs in text: `{treble}` `{bass}` `{percussion}` `{sharp}`
  `{flat}` `{natural}` (or ♯ ♭ ♮ 𝄞 𝄢), on a grid where the cap height is one five-line staff. Each stroke is an element that turns
  about its letter's middle, and formulas read `letter`, `letters`, `line`, `lines`: `"each": { "offset": [0, "=-3 * sin(TAU * (phase -
  letter / letters))"] }` waves a word letter by letter. Pen: a scanned 6 px title is a thin dark line (0.5–0.6 px at opacity ~0.95),
  not a wide grey one; bold type at 12 px cap height is ~1.6 px with `nib: 0.5`. `sketches/demo/strokes-lettering` is the specimen;
  `recipes/score-diagram/fan-written.json` and `four-elements-written.json` use it on references.
- **Handwriting: capture the writer's hand from the picture, then write with it** (`hand`; tools/hand.py, tools/hand.mjs). No
  font and no hand-drawn alphabet: the letters come from the reference, so any handwriting in the collection can be written again.
  1. **Find**: `python tools/hand.py find arena-<id> --sheet lines.png` lists candidate lines of writing (box, letter size, slant,
     pen, how joined) and numbers them on a contact sheet. Look at it and read the words; fix a box that merges two lines.
  2. **Capture**: `python tools/hand.py capture arena-<id> --line "x0,y0,x1,y1:outer rings perceive" … --name <name> --out
     hand.json --sheet sheet.png` (or `--lines lines.json`: `[{ "box", "text" }]`). A line's box holds all of its ink, ascenders
     and descenders too; its text is what is written there, one space for every gap (a comma standing alone between gaps is its
     own word). It finds the passage's slant, cuts the words where the gaps suit the words' widths, matches each word's marks
     (pen-down groups; a dot or an accent rides on the mark under it) to its letters: a letter can be several marks, one mark can
     hold several joined letters (cut where the skeleton is thinnest near where each should end), a speck can be nothing. Then it
     traces each letter's centre line (strokes run straight through crossings) and keeps up to 4 instances per letter that sit
     where that letter sits and agree with each other. hand.json holds the letters (upright centre lines on the cap grid with the
     pen's relative width), the writer's lines (`xHeight`, `ascender`, `descender` of the cap height, `slant`, `gap`, `space`,
     `lineHeight`), `pen` (`px`: ink area over centre-line length, or twice the distance to the stroke's edge when that is wider,
     as for a heavy marker; `ink`, `paper`; `grain`: over 0.23 the line is pencil, wax or toner, which capture smooths over
     before deciding what is ink), `jitter`, `joins`, and every word's ink box and baseline on the page. The sheet colours
     each letter, marks where letters joined (red) or the pen lifted (blue), and shows every kept instance: check it before
     writing.
  3. **Check**: `node tools/hand.mjs check hand.json --sheet side.png` writes the captured lines back with the hand and scores
     them against the picture (recall, precision and F of the centre lines, within half a pen plus 5 % of the cap height), and
     prints the same with each letter's most typical instance and with the base style at the same measures (what the captured
     letters add). `node tools/hand.mjs specimen hand.json --out s.png --text "…"` shows it writing anything (grey: letters the
     hand lacks, written by its base style).
  4. **Write**: `{ "shape": "text", "text": "…", "hand": "file:hand.json" }` (the file next to piece.json; a recipe keeps it in
     `<recipe>/`), the system's `width` = `pen.px`. To recreate a reference word for word: `box` = the word's box in hand.json,
     `boxFit: "width"` (side to side on the box), `at: [box[0], baseline]`, `size` = its line's `cap`, `slant` = its line's,
     `pick: "typical"` for the closest copy (default: one of the writer's real instances at random, as the writer varies). New
     text: `at` + `size` (the cap height; the hand's x-height and line height follow). Letters the hand lacks come from its base
     style set to its lines; accents are added by the writer.
  `hands/` holds the captured ones, each with the `.lines.json` it was captured from (`--lines hands/<name>.lines.json` captures it
  again): `taste-rings-lower` (a backslanted print hand with very tall ascenders: check F 0.85, typical 0.85, base style 0.73),
  `taste-rings-caps` (felt-pen capitals: 0.76, typical 0.84, base 0.77: write capitals with `pick: "typical"`), `chromance-letter`
  (a joined European hand, 46 letters: 0.60, typical 0.63, base 0.50). `recipes/score-diagram/taste-rings-hands.json` uses two.
  Tested on seven references it was not built on (`hands/tests/README.md`, by eye): clean ink lettering and print hands come back
  as the same writer (crayon with Chinese characters 72, Disney chart capitals 70, marker lettering 70), soft pencil reads
  (60: strokes whole, the copy solid where the pencil is grainy); a signature in ballpoint on a photostat (20) and a small
  script with one or two instances per letter (15) do not yet. Capture smooths over grain, reads coloured ink by its colour,
  cuts straight rules and arrow lines that run out of a word's box before cutting letters (a line that stays inside the box
  still joins the letter it touches), and sizes a line with fewer than three letters from its ink box.
- **A pen in motion** (`movement`, lib/engine/pen.js): `"movement": true` (on by default with a hand) writes every stroke the way
  a hand moves. Each centre line becomes a plan of quick pen movements toward virtual targets (the kinematic theory of rapid
  movements, Plamondon's sigma-lognormal model: each movement's speed a lognormal curve in time, its direction turning along an
  arc), overlapping so the pen cuts corners and slows into cusps; the plan is fitted so the path retraces the letter (within ~1 %
  of the cap), then repeated with a hand's seeded errors (the targets a little elsewhere, drifting together; each movement a
  little early or late) and the line thins where the pen is fast. `{ overlap: 0.45 (0: stops at every target; 0.7: fast and round),
  sigma, stop, place, time, turn, spread (the errors), speed (the thinning), dots, reach }`. `dots: 8` writes marks at equal times
  instead of a line: they spread apart on fast strokes and fuse on slow curves (pen-speed drawings). `joins: 0..1` joins two
  letters of a word where one's stroke ends near the next one's start (a hand's own share by default). The pen has its own seeded
  stream: movement changes the strokes, not where the letters go.
- **Scores.** `staff`: `rect: [x, y, w, h]` is one system (x and the first staff's top line; w the staff length; h down to the last
  staff's bottom line), `lines` 5, `spacing` px, `staves` per system, `rows` systems `gap` px apart, bar lines through the system at
  `bars: [x…]` (or one list per row) or every 1/`measures`, `end: 'final'`; engraving weights from the spacing (lines 0.13, bars 0.16 of a
  space; `lineWidth`, `barWidth`). `notes` takes the same layout keys and `music`: one string per staff (or one for all), measures split
  by `|`, tokens `w h q e s t` + `.` dotted + `r` rest + `@n` the staff step (0 the bottom line, 1 the space above, 8 the top line of five;
  `@2,6` a chord), `[ … ]` beams a group (eighths and shorter beam per beat by default), `R` a whole-measure rest, `?` or a missing
  measure one drawn from `pick` (seeded), `-` empty; `range: [lo, hi]` walks unpitched heads, `stem: 'up'`, `staff: true` draws the
  staff too. Heads are tilted filled ellipses (open for h, w), with stems, beams, flags, rests, dots and ledger lines. `clef: 'treble' |
  'bass' | 'percussion'` (or one per staff) opens every staff with its clef, written with a broad nib, and the first measure starts
  after it. The trace's `staves.systems` gives each system's `rect`, `staves`, `spacing` and `bars` ready to paste (`python
  tools/analyze.py arena-<id>`); the lines sit on pixel rows (a row profile shows every second row dark at spacing 2), so measure by
  hand only on clean columns. Dynamics and directions are `text` items (`style: "dynamics"` for f, mf, pp).
- The hand: `tremor` { amp px, wavelength, jitter, weight, boil fps }, `taper`, per-point pressure, `smooth` corners | smooth | fit with
  `tension` (curves.js: draw a line by its turning points). Draw-on: `trim`, `stagger` 1 (one path after another), `pace` 'length' (a
  plotter), or a `trim` formula per path for any order and timing.

## Shapes: 2D shapes as data
```json
{ "type": "shape", "fill": "#1b1712", "shapes": [
  { "shape": "circle", "at": [320, 200], "r": 80, "fill": "#d2462e", "stroke": "#000", "strokeWidth": 4, "align": "inside" },
  { "shape": "box", "rect": [40, 300, 560, 12], "rotate": -8 },
  { "shape": "capsule", "from": [100, 100], "to": [260, 180], "r": [40, 18], "feather": 40, "blend": "multiply", "fill": { "radial": {}, "stops": ["#3d2bd8", "#efe7d8"] } },
  { "shape": "polygon", "points": [[0, 400], [300, 380], [640, 420], [640, 480], [0, 480]], "edge": { "scallop": [20, 6], "range": [0, 650] }, "fringe": { "period": 3, "length": 9 } } ] }
```
- Shapes: circle (`at`, `r`), ellipse (`r: [rx, ry]`), box (`rect: [x, y, w, h]` or `at` + `size`; `radius` or `[tl, tr, br, bl]`
  rounds it), capsule (`from`, `to`, `r` or `r: [r1, r2]`), line, ring (`width`), arc (`start`, `sweep` in degrees clockwise from
  12 o'clock, `cap: butt | round`), pie, ngon (`n`), star (`n`, `inner` 0..1), polygon (`points`, or a list of contours: holes by
  even-odd; `smooth: smooth | corners`, `round`), polyline (open), path (`d`: SVG), rays (`n`, `duty`, `angle`, `r`, `inner`).
  `listShapes()` (shapes.js) lists them with their keys; an unknown key fails with the list.
- Paint: `fill`, `stroke` + `strokeWidth` + `align` (center | inside | outside), `opacity`; a colour or a gradient
  `{ linear: [x0, y0, x1, y1] | { angle } (CSS), radial: { at, r }, conic: { at, angle }, distance: [d0, d1] (inside the edge),
  stops: ['#..', [t, '#..'], …] (at most 16: shapes.js refuses more), space: oklab (default) | srgb | linear }`. `feather` px: a Gaussian edge on the signed distance
  (σ = feather / 4; not a blur of the shape, so a shape thinner than its feather keeps a crease along its medial axis: `blur` the
  layer after it for a defocused mass; soft orbs; boxes blur exactly). `blend`: over, add, multiply (ink, dye), screen, max, erase.
- Edges as a place to work: `edge: { scallop | zigzag | wave: [period, depth], range: [s0, s1], phase }` moves the outline along
  its arc length (closed edges fit whole bumps); `fringe: { period, length, width, jitter, taper, color }` grows hairs out of it;
  `dash: [on, off]` cuts the stroke along it. `output: "field"` writes (signed distance px, arc length, its phase within
  `fieldPeriod`, coverage) into a layer for a shader (eyelets along a lace edge: `sketches/demo/systems-shapes`).
- Transforms per shape: `rotate` (deg, clockwise), `scale`, `skew`, `translate`, `origin`; `repeat: { count, step, rotate, scale }
  | { grid: [cols, rows], gap }` with `jitter: { at, rotate, scale, opacity }` and `palette` (cycled, or `paletteBy: "random"`);
  `gap` is the pitch, the step from one copy to the next, not the space between them. A shape placed by `transform` alone may
  leave `at` out (it defaults to [0, 0]).
- Exact: straight edges are the true pixel area at any angle, axis-aligned boxes exact at the corners, circles within 0.01.
  10k shapes draw in about 0.16 ms at 1280×720. In code: `ctx.shapes({ shapes: [...] }).render(graph, { target })`.
- `"gamma": "srgb"` on the system lays edges on as display-space alpha, the way Illustrator, browsers and 2D canvases
  composite: against such references a dark edge on a light ground otherwise reads a quarter pixel thin and white on black
  bold (calibration K halved its differing pixels with it). Glyphs take the same option; strokes too.
- Nested outlines (a tunnel seen down its axis, stacked cards) usually step by a fixed ratio: measure two rings and list
  them, or `repeat: { count, scale }` about the shape's `origin`.

## Pixels: pixel art as data
```json
{ "type": "pixels", "ink": "#000", "paper": "#fff", "sprites": [
  { "scale": 4, "origin": [55, 363], "rows": ["..####", ".#....#"], "legend": { "+": "#e43b44" } },
  { "scale": 3, "draw": [{ "rect": [33, 2, 80, 67], "vars": { "u": "x + 2*y" }, "where": "u % 8 >= 6" },
                         { "runs": { "75": [[33, 37], 49], "76-77": [33] }, "mirror": 83.5 }, { "rect": [82, 3, 85, 43], "color": "paper" }] } ] }
```
- Art pixels, x right, y down, from the sprite's `origin` (document px); `scale` px per art pixel (fractional too: 2.734 for a
  picture a site resampled; one scale per sprite); each sprite its own grid and phase (`python tools/pixelgrid.py arena-<id>`
  reads an integer grid off a reference; `tools/pitch.py` and `tools/resample.py` a fractional one, with its cells).
- Elements, painted in order: `rows` + `legend` ('#' ink, 'o' paper, '.' nothing, palette digits 0-9a-z), `runs` { "y" | "y0-y1":
  [x | [x0, x1]] }, `rect` / `rects` (inclusive corners), `pixels`, `line` / `lines` (Bresenham), `where` (a rule over `rect`, with
  `vars`; x, y, w, h, frame) and `else`; per element `color` (ink, paper, clear, a palette index, '#hex'), `mirror` (column, may
  be 83.5), `mirrorY`, `shift` / `copies`. Per sprite: `mirror` (the right half is the left one's image), `size`, `frames` +
  `frame`, `flipX`, `flipY`, `tile`, `opacity`. Moving, flipping, fading and recolouring redraw nothing.
- Say the structure, not the pixels: a brick bond is one `where` rule, a symmetric porch a half and a `mirror`, a balustrade a
  `copies` list (`recipes/pixel-1bit/house-props-doc.json` renders its reference with 0 pixels different). An element's
  `mirrorY` keeps the corrections painted after it; the sprite's `mirrorY` copies over them.
- `pixels.js` rasterizes in node (the WebGPU enums stubbed), so a structured document can be proved exact against the cells
  before a capture (`sketches/pixel-1bit/4351174-woven-rug/measure/raster.mjs`). A resampled picture's soft edges are the
  site's shrink, not a blur: `effect/pixel-upscale` (`kernel: "export"`, the pitch per axis as `scale`) after the sprite,
  never `blur`.
- Flat output: `"display": { "flat": true }` (and `onebit` for a 1-bit sheet). A 2× tier is exact (2 × 2 per pixel).

## Instances: lit meshes placed by a pattern, turned by a flow
```json
{ "type": "instances", "mesh": "capsule", "at": { "lattice": [16, 16, 16], "box": [-1, 1] },
  "orient": { "flow": "curl", "scale": 0.45, "drift": 0.35, "planar": 0.35 }, "streamline": { "steps": 2, "length": 0.26 },
  "radius": 0.023, "material": { "albedo": "#fff", "roughness": 0.18, "metallic": 0.35 }, "env": { "preset": "studio", "intensity": 0.35 },
  "lights": [{ "key": [-3, 8, 0.5], "intensity": 75 }], "color": [0.42, 0.42, 0.42], "occlusion": { "depth": 0.25, "strength": 0.5 } }
```
- `at`: `{ lattice: [nx, ny, nz], box, jitter }`, `{ scatter: n, box | sphere: r | shell: r, center }`, `{ points: [[x, y, z], …] }`,
  `{ image: "@layer", count, size: [w, h], threshold }` (points on a plane where the layer is bright).
- `orient`: the mesh's +Y follows `flow`: curl (whorls, divergence-free), noise, vortex (`axis`, `center`, `pull`, `lift`), radial,
  or a direction [x, y, z]; `scale` (frequency), `drift` (through the noise over the loop), `planar` (share of z kept: layered
  whorls). `streamline: { steps, length, overlap }` chains `steps` elements along the flow (curved tubes).
- `mesh`: capsule (round caps at any length), sphere, icosphere, box, cylinder, cone, torus; capsules take `radius` and `length`
  (tip to tip), other meshes `size: [x, y, z]`. `material` (`preset`: chrome, plastic, …), `lights` ("studio" or `key | fill |
  rim | point | sun | spot | hemi | ambient`), `env` (reflections), `color`, `colorJitter`, `occlusion` (darken by depth inside
  the volume). Add `["ssao", {…}]` to `post` for contact creases. Placement runs on the GPU every frame it moves: 8k capsules
  place in 0.02 ms and draw in 0.17 ms. In code: `ctx.meshField({…})` (`ctx.instances(n)` is the low-level instance buffer).
- Light thin cylinders from above or the side: a key behind the camera flattens them.

## Paper: ink on a sheet
```js
const page = post.paper(graph, ink, { tone: '#efe6d2', ink: '#1b1712', bleed: 1.2, fibre: 0.5, age: 0.4, dry: 0.2, skew: 0.4, vignette: 0.25 });
post.display(graph, page, { tonemap: 'none' });      // paper is display-ready colour: no tone map after it
```
Keep the document `seed` small (under a few thousand): `paper` adds `F.seed × 1.37 × 41` to its hash input, and a seed in the
millions (an arena id) loses f32 precision and draws horizontal streaks that pass for fibre (flat-editorial-1).
`ink` is coverage: draw everything white on black (strokes `blend: 'max'` = one pen's union; `'additive'` = crossings stack and darken like
ink). A dark drawing on light: `invert: true`. Three pens: `inks: ['#…', '#…', '#…']` read from r, g, b. White ink on black paper: tone
'#111111', ink '#eeeeee'. `bleed` px the ink wicks (ragged along the grain), `dry` thin ink skips on the tooth, `fibre` (+ angle, scale),
`age` (+ foxing), `skew` degrees the sheet leans in the scan, `vignette`, `light: { angle, amount }` (a photographed sheet:
the light falls off linearly toward `angle`, 0° darker to the right, 90° darker downward, 135° toward the bottom left),
`noise`, `seed`, `boil`. Document: `"background": [0, 0, 0]`, systems drawn white, `"post": [["paper", {…}]]`,
`"display": { "flat": true }`.

Wet dye (watercolour, chemigrams, colour bloom, ink that ran): `bleed`, `run`, `spread`, `front` and `density` take one value per
ink, `[r, g, b]`, so each ink behaves on its own:
- `bleed` px (up to 64): the ink wicks into the sheet and stops at a ragged tide line; `[1, 12, 30]` keeps the first ink crisp and
  blooms the third.
- `run` px (up to 256): wet dye drifts downstream along `runDir` (`[0, 1]` = down the sheet, gravity; `[1, 0]` = to the right) and
  fades softly. `front` 0 leaves a tail that fades from the source; 1 carries the dye away as a band that pools a run's length
  away (chromatography); between, a column with a rounded end. `spread` fans the run out (px sideways per px travelled).
  `carry` scales the strength that travels (above 1, the run is as dark as its source). A thick shape runs farther than a hairline.
- `density` per ink: how dark one layer of that ink is (Beer–Lambert exponent).
Draw each ink as a mask in pure red, green or blue (a shader layer or strokes), then one `["paper", { "inks": [...], "run": [...],
… }]` step. Colour prints are three subtractive dye layers: a near-black area is all three stacked, so pick a yellow, a blue and a
magenta and solve their colours from three sampled points (all three, two, one); `recipes/chroma-field/chemigram-run.json` does
this for a chemigram from one drawn circle.

## Print: scans, toner, collage and the 1-bit screen
Scans in one line (in setup): `const scan = await ctx.image('/collection/<dir>/<file>', { mips: true })` (dir and file from
`collection/manifest.json`; relative URLs resolve against the piece's page; `srgb: false` for normal maps and masks).
`imagePass(graph, scan, { fit: 'cover' })` is a backdrop. Documents: `"images": { "scan": "…" }`, then `"@scan"` in any param;
`{ "type": "image", "src": "@scan", "fit": "cover", "into": "photo" }` draws it as a layer.
```js
post.errorDiffuse(graph, hdr, { kernel: 'atkinson', scale: 3, ink: '#111', paper: '#eee8da' })   // exact, bit for bit
post.hatch(graph, hdr, { angles: [45, -45], spacing: 6 })           // a family per angle; lines swell, cross, merge to black
post.stipple(graph, hdr, { spacing: 6, size: 3.3, minSize: 1.5 })   // blue-noise pen dots, more and bigger where darker
const dots = ctx.printLit({ style: 'stipple', cell: 0.03, material, lights });   // dots that ride a turning mesh
graph.pass('scene', { color: [{ handle: hdr }], depth: { handle: graph.depthTexture('z') } }, (pass) => dots.draw(pass, mesh, inst));
```
- **kernel**: `floyd atkinson jarvis stucki burkes sierra sierra2 sierralite` diffuse error; `bluenoise bayer random` are screens.
  Zoom into the reference: worms → floyd / jarvis; clipped highlights, chunky → atkinson; a regular lattice and a 50 % checkerboard →
  bayer; even grain → bluenoise; clumpy grain → random. **scale**: px per cell (count the reference's runs).
- **tile**: 0 is one error field (the classic texture, but a moving object re-flows everything after it); animation wants `tile: 32`–`64`
  (only changed tiles re-dither) or a screen kernel. Atkinson passes on 6/8 of the error (its blown look); `compensate: 1` keeps its
  texture with the input's tones. `levels`, `mono: 0` (per channel), `serpentine`, `threshold`, `curve`.
- 1-bit pieces end with `"display": { "tonemap": "none", "dither": 0 }`: exactly two colours out.
- Hatch follows form with `direction: tex, field: 'normal'` (lines run round the form) or `field: 'phase'` (one line per unit of a scalar);
  `wobble` engraves by hand. Screen stipple is for stills and 2D; anything that turns wants `printLit` (dots pinned to the surface, round
  and one size; `style: 'hatch'` wraps lines along local axes; `'outline'` is the contour).
```js
post.collage(graph, hdr, { canvas: [1755, 2418], background: '#f5f4f0', misregister: { r: [2, 0], b: [-1, 1] }, layers: [
  { src: scan, rect: [0, 0, 880, 512], crop: [0, 0.2, 0.6, 0.6], tone: { level: 0.4, grain: 4 }, shadow: { offset: [5, 6], blur: 3, opacity: 0.5 } },
  { src: page, rect: [40, 40, 400, 520], rotate: -3.5, mask: 'torn', edge: { rough: 7, white: 3 } },
  { src: { text: 'TONER', font: '900 150px Impact' }, rect: [250, 470, 420, 0], ink: '#1f4fd8', blend: 'multiply', offset: [6, -4] } ] })
```
- Collage: one pass per layer, in order; rects in the reference's own pixels with `canvas` (values within ±1 are uv; `h: 0` keeps the
  source's aspect). `mask`: `rect` (scissors: never quite square, a hair of white), `torn` (fibrous, light core), `luma` (keyed by
  brightness), `alpha` (text), `none`, or a texture. `blend`: normal, multiply (inks, toner), screen, darken, lighten, add. `tone: {…}` makes
  a photo toner; `ink` prints a layer in one riso ink; a text source is `{ text, font, color, … }` (system fonts: Ink Free and Segoe Print for
  hands, Impact for punk). `post.toner` and `post.misregister` also work alone. `sketches/demo/collage-doc` and `recipes/zine-flyer/`
  are complete documents.

**Tone spaces.** `blur` (and any resample) averages linear light, so a blurred 50 % dither is linear 0.5, which is **sRGB 0.735**.
Print steps judge tone the way print tools do, display-encoded (`toner`, `errorDiffuse`, `hatch`, `stipple`, collage `tone`): after a
blur their level 0.5 prints almost nothing, and the midpoint is level 0.265. Give the step `space: 'linear'` (its 0.5 is then the
midpoint) or use `copyGeneration`, which thresholds coverage and has no space to get wrong. `xerox`, `threshold` and `onebit`
judge linear luma; `space: 'srgb'` switches xerox and threshold.
```js
post.copyGeneration(graph, photo, { cell: 4.5, screen: 'random', soften: [0.8, 2.2], streaks: 0.6, exposure: 0.4, contrast: 1.6, ink: '#0a7fdc', paper: '#f7f9fb' })
```
- **copyGeneration**: the enlarged photocopy of a copy, in one step. A screen of `cell`-px dots is the master (`screen`: errorDiffuse's
  kernels; random = the copier's clumpy mottle, floyd = worms, bayer = a lattice), each dot spreads `soften` σ px in the enlargement
  (`[x, y]`: more along the paper path, blobs drawn out down the page), the drum cuts at the coverage midpoint (`threshold` 0.5 keeps a
  50 % field at 50 %; higher is a darker copy) and streaks run down the page (`streaks`, `direction`). `generations: 2`–`3` copies the
  copy: rounder, fewer, merged blobs. Blob size ≈ cell + 2 × soften: measure the reference's smallest blobs. `exposure` and `contrast`
  decide where forms survive (1.4–1.8 keeps a face legible); `edge` 0 hard 1-bit … 1 antialiased; `rough`, `speckle`, `grain`,
  `uneven` are the print's own irregularities. `recipes/xerox-print/telescope-copy.json`. One photo only: `{ "type": "finish",
  "src": "@photo", "post": [["copyGeneration", { … }]], "into": "page" }`, then paste `"@page"` in a collage.
- **Dye prints** (a colour copier such as 3M Color-in-Color, a riso in several inks, sublimation): lay them as dye densities, not
  toner. Each ink's density plate goes through `effect/dye-grain` (its own clumpy take-up per pass, lighter in the solids) and
  `paper` with `inks` lays them Beer–Lambert, which keeps a thin magenta a rose pink where solid specks mixed with white
  (`toner`, `copyGeneration`, any area model) print a duller salmon. The test for a dye print: a light tint whose blue sits above
  its green, against a solid red absorbing more blue than green, means magenta over yellow. Density and area are different
  numbers: a plate solved in log space holds density d, and an area model needs a = (1 − T^d) / (1 − T) for an ink of
  transmittance T, or the ground prints a third as dark. `recipes/xerox-print/stretched-plant-dyes` and its note show the solve.
- **Bitmap fills**: `#include <pattern>` in any shader (a `shader` system's `"extra"`): `pattern(id, cell, tone, uv)` → 1 ink / 0 paper,
  and `bayer2 / bayer4 / bayer8(cell)`. Names (ids in this order; WGSL constants `PAT_CHECKER`, …): flat (the tone as a tint), checker,
  diamonds, bayer, bayer4, bayer2, rules0, rules90, rules45 (rising, /), rules-45 (\), crosshatch, bricks, dots, crosses, grain,
  gradient (dark at uv.x = 1), cloud. `tone` is the ink share of the tone patterns; `cell` = floor(px / bit size) plus any offset.
  `sketches/demo/print-patterns` is the card: every pattern at five tones.
- **Collage `fill`**: `{ "rect": [40, 40, 300, 200], "mask": "torn", "fill": { "pattern": "dots", "scale": 2, "tone": 0.2, "ink": "#111", "stencil": 1 } }`.
  A layer with no `src` is a sheet printed with the pattern (`stencil: 1`: clear film, only the ink bits land: Zipatone). With a `src`,
  `"tone": "src"` screens the photo through the pattern (bayer an ordered dither, dots a coarse dot screen, rules a line screen) and a
  number prints the pattern's ink over the image. `scale` px per bit, `angle`, `offset`, `invert`; the bits turn with the layer.
- **Labels on a measured box**: `{ "src": { "text": "TELESCOPE", "font": "900 20px Arial Black", "color": "#0a7fdc" }, "box": [306, 978, 404, 992] }`.
  Measure the label's ink in the reference ([x0, y0, x1, y1]) and the text's ink lands on it within a pixel, whatever size the font
  says (it is redrawn at the size the box's height asks for). `"boxFit": "height"` keeps the font's own width, anchored by `align`.
  Without a box a text layer's rect includes the canvas padding (0.25 × size) and the line box (1.1 × size).
- **The image system** places, crops and mirrors: `{ "type": "image", "src": "@scan", "rect": [56, -300, 1280, 1708], "fit": "cover",
  "align": [0.5, 0.3], "crop": [0.2, 0.1, 0.9, 0.6], "flip": "x" }`. `rect` [x, y, w, h] in the frame's px (uv when every value is
  within ±1; h 0 from the aspect; a negative w or h mirrors); `fit` cover | contain | stretch; `align` which part stays when cover
  crops; `crop` [u0, v0, u1, v1] the part of the image used (uv, or its px when any value is above 1): an enlarged detail is a crop
  in a big rect; `flip` 'x' | 'y' | 'xy'.
- **A layer as a group, turned and moved**: draw the group into a layer, then `{ "type": "image", "src": "@hex", "rotate": 90,
  "origin": [440.5, 395.5], "offset": [4, -3], "scale": 1 }` lays it on the image turned (degrees, clockwise) and scaled about
  `origin` (document px; default the rect's centre), then moved by `offset`; every number takes a driver (quarter turns per frame:
  `"rotate": { "driver": "expr", "expr": "90 * frame" }`). Quarter turns are exact (each pixel a texel moved, no blur) when the
  origin sits on pixel centres (440.5) or corners (440) in both axes and the offset is whole px; other angles are bilinear with
  anti-aliased edges. A layer composites as premultiplied colour, a loaded image with its straight alpha.

**Scatter: a heap of shapes.**
```json
"heap": { "type": "scatter", "count": 560, "reseed": "frame",
  "place": { "box": [310, 228, 162, 122], "round": 0.6, "wobble": 0.15 },
  "shapes": [{ "kind": "rect", "share": 0.55 }, { "kind": "splinter", "share": 0.3, "width": [3, 8] }, { "kind": "strip", "share": 0.03 }, { "kind": "rag", "share": 0.12 }],
  "fill": { "patterns": { "checker": 5, "bayer": 4, "diamonds": 2 }, "scale": [1, 2], "tone": [0.6, 1], "invert": 0.5, "stencil": 0.3,
            "opacity": [0.6, 1], "ink": "#ffffff", "paper": "#000000" },
  "fixed": [{ "kind": "strip", "at": [297, 268], "size": [554, 2], "pattern": "rules90", "scale": 2 }],
  "supersample": 2 }
```
- Shreds, confetti, rags, torn-paper piles, splinters: `count` shapes a throw. Kinds: `rect` (a scissor cut; a `ragged` share wanders
  by `rough` px, a `tilt` share turns within `angle`), `sliver` (tall, thin), `splinter` (a pointed shard: a `fly` share flies out of
  the heap along `directions` { sideways, vertical, any }, the rest lie in it; `length`, `width`, `taper`, `inside`), `strip` (long,
  thin, flung sideways across the middle; `spread` px), `rag` (torn: `rough` px). Sizes are full `[[wmin, wmax], [hmin, hmax]]` px,
  leaning small (`lean` 2; 1 uniform); angles in degrees, clockwise. A kind may carry its own `fill` (merged over the scatter's).
- `place.box` [cx, cy, rx, ry]; `round` 0 a box … 1 a disc; `wobble` the outline breathes differently each throw; `jitter`.
- `fill`: `patterns` (a name, a list or { name: weight }), `scale` px per bit (an integer step from [min, max]; `jitter` 0.1–0.15
  makes bits irregular like a resampled gif), `tone`, `invert` (share printed as the negative), `stencil` (share where only the ink
  bits land), `opacity`, `tint`, `ink` / `paper` (a colour, a list or { colour: weight }), `turn` (bits turn with the shape).
  `"image": "@sheet"` cuts the shapes from a layer or an image: its darkness is each bit's tone (`"patterns": "flat"` shows its own
  tones, `"imageFilter": "nearest"` keeps a 1-bit sheet's bits, `"imageAt": "stage"` keeps the window where the shape lies). Shreds
  torn from a dithered photograph: an image system into `photo`, a finish system `errorDiffuse` from `@photo` into `sheet`, a
  scatter cutting from `@sheet` (`sketches/demo/print-shreds`). `fixed`: shapes in every throw at `at` / `size` (`over: true` on top).
- Composed in display values (`"space": "display"`, the default: a 50 % white shred over black is display 0.5, as the 2D tools behind
  these gifs compose); `"linear"` composes in light. `supersample` n: n × n samples a pixel (1: hard 1-bit edges). 600 shapes at
  2048² draw in 0.4 ms. In code: `ctx.scatter({…}).render(graph, { target, t })`.
- **Re-seeding per frame** (the trace's motion `flicker`): `"reseed": "frame"` throws a new heap every frame and repeats with the loop
  (frame 25 of a 25-frame loop is frame 0); a number N holds each throw N frames; `throws` caps the distinct throws. A `shader`
  system re-seeds by hashing the frame into its randoms: `rand3(vec3u(k, u32(F.frame) % 25u, 1u))`.

## Type: per glyph, as distance fields, in chrome
```js
const L = ctx.layoutText({ text: 'talk normal', font: '400 120px Impact', maxWidth: 400, align: 'center' }); // glyphs[i]: ch, x, y (baseline), advance, bbox
const word = ctx.glyphLayer({ text: 'talk', font: '400 160px Impact', box: [128, 232, 365, 310], color: '#000' }); // ink fitted to a box measured in the reference
// grow: 2 (px, negative thins): a stand-in face as heavy as the original, its ink still filling the box
word.glyph(2, { rotate: 12, offset: [0, -20], opacity: 0.6 });   // one glyph (ink glyphs; spaces skipped)
word.render(graph, { target: hdr });                              // pixels, y down, over what is there
// motion: [{ type: 'wave', amp: [0, 20], cycles: 1 }, { type: 'enter', progress, stagger: 0.5, from: [0, 80], opacity: 0 },
//          { type: 'jitter', offset: [4, 4], rotate: 6, rate: 12 }, { type: 'arc', radius: 300 }]; stretch: [0.7, 1]; outline, glow, palette
// output: 'distance' writes the signed distance in px (+ outside) instead of ink: warps and magnification stay crisp
const sdf = ctx.textSDF({ text: 'NOIR', font: '900 200px "Arial Black"' });   // r16float: px to the edge (+ outside); TEXTSDF_WGSL samples it
const m = ctx.maskSDF(await ctx.image('logo.png'), { channel: 'luma', invert: true }); // any image (a hand-drawn wordmark) → distance field
const f = jumpFlood(graph, maskHandle, { spread: 32, smooth: 1 });   // any mask → distance field every frame (outlines, glows, collision)
const logo = ctx.text3d({ text: 'HAVOK', font: '900 200px Impact', depth: 0.35, bevel: 0.06, material: { preset: 'chrome' },
  env: { preset: 'chrome90s' }, reflections: 2, floor: { y: -0.6, tile: 0.5 }, background: 'env' });
logo.render(graph, { target: hdr, depth: graph.depthTexture('z') });
const brush = ctx.text3d({ mask: '@ink', size: 2, grow: 3, depth: 0.1, bevel: 0.02 });   // letters you draw: strokes into a texture, every frame
brush.render(graph, { target: hdr, depth: graph.depthTexture('z'), mask: inkHandle });   // (sketches/demo/letters-drawon)
```
- **Write the letters, don't hunt for a font.** Draw them with a `strokes` system `into` a layer (white, `blend: "max"`, pressure
  per point for a broad nib, a few tapered paths for spikes), then `{ "type": "text3d", "mask": "@ink" }` extrudes that layer
  every frame. `trim` on the strokes draws the logo on.
  - `grow` (px, negative thins) gives the pen weight: `grow: 3` turns a 10 px stroke into 16 px chrome, or a thin calligraphic
    font into heavy strokes.
  - A traced silhouette goes into the same kind of layer (`{ "type": "image", "src": "@trace", "into": "caps" }`) and strokes
    correct it there: a black stroke with `blend: "alpha"` cuts a counter. Read it with `"channel": "luma"`; a layer reads
    alpha otherwise.
  - Example: `recipes/chrome-logo/letters-possessed.json`.
- **Framing.** A mask is placed whole, like a full-frame image: its centre at `position`, `size` = the world height of the
  image or layer. With a lens of `fov` degrees at distance `size / 2 / tan(fov / 2)` it lands 1:1 on the reference's pixels
  (size 2, fov 30 → 3.732). `grow` counts the source's px: font px for text, image px for an image, the piece's px for a layer.
  `rotate` turns the mask about the middle of its depth: a face tipped back by α drops by (depth / 2) sin α (SCOOPEX's faces
  sat 6–8 px low), so move `position` to compensate.
- **The field** (text and masks):
  - `channel` alpha | luma | red, `invert` (dark ink on paper), `threshold` (the coverage that is the edge, 0.5);
  - `spread` px (default: past the bevel and the grow);
  - `smooth` tent passes: 1 by default, 2 for a scanned or traced mask; mirrors show a raw jump flood's per-row wobble as streaks.
- **Shape and look:**
  - `depth`, `bevel` (world units), `bevelShape` round | chamfer | flat.
  - `position`, `rotate` [x, y, z] degrees, `scale` (a number or [x, y, z]).
  - `material` (preset or { albedo, roughness, metallic, emissive }).
  - `side` (the walls' own material). `side: { stripes: 12, colors: ['#e31a21', '#0810ff'], offset, into: 'emissive' }` slices
    the walls into bands along the depth, front to back, colours in turn (a sliced extrusion; `offset` in bands moves them).
  - `faceEdge` [0.55, 0.85]: where the bevel turns from wall to face.
  - `ramp: { stops: [[0, '#000'], [1, '#999']], axis: 'x' | 'y', into }`: colour across the faces.
  - `floor: { y, tile, colors, roughness, grain }`.
  - `props` (≤ 6: `{ shape: 'sphere' | 'box' | 'slab' | 'plane', position, size | radius, rotate, round, material }`). Props
    stand in the same raymarch, so they reflect and occlude: a cube behind a logo, a chrome band under its letters.
- **deform** bends type as matter:
  - `{ twist: 60, axis: 'y', center: [0, 0, 0], angle: 20 }`: each slice along `axis` turns `twist` degrees per world unit plus
    `angle`; rows twist like ribbons, mirrored and edge-on where they pass 90°.
  - `bend` degrees per unit: `bendAxis: 'y'` wraps the line round a vertical cylinder, ends going back; `'z'` makes an arch.
  - `noise: { amp, freq, speed, seed }`: a drifting wobble, `amp` in world units, `freq` cycles per unit, `speed` per second of
    the clock (seekable).
  - Every number takes a driver. The march shortens its steps by the deform's stretch, so it never steps through a letter;
    `stepScale` (0.9) lower and `steps` higher if a thin part still breaks.
  - Example: `sketches/demo/letters-twist`.
- **maxDist** is automatic (1000; 40 with a floor), so a distant, near-orthographic camera (10° at 41 units: 100 px per unit)
  works.
- In a document:
  - `{ "type": "glyphs", "text": "…", "font": "…", "box": [x0, y0, x1, y1], "motion": [...] }`; the box is the **unrotated**
    ink box (a `rotate` turns it about its centre afterwards: for a word turned on screen, convert the on-screen box first);
    `"gamma": "srgb"` for type from a 2D tool; `python tools/boxes.py arena-<id> boxes x0 y0 x1 y1` prints the boxes;
  - `"grow": 2` (px on screen, negative thins) weights a stand-in face to the original's stems: every edge moves out along the
    glyph's distance field, and with a `box` the fit shrinks by 2 × grow so the grown ink still fills the measured box (measure
    a stem, grow by half the difference). The field's reach follows the fit, so a 400 px face fitted to a 40 px box grows as far
    as a 40 px one (up to 128 atlas px; a driver on grow rebuilds the field a few times as it outgrows it). Canvas's ink box
    runs a pixel or so wide on some faces (Arial Black), so a plain fit can sit that much inside the box; grow keeps that offset.
    Tiny type breaks: a 6 px label from a 40 px font loses its thin strokes (S+1 came out S-·); `grow` 0.2 at a lower opacity
    (about 0.7) keeps it legible;
  - `{ "type": "text3d", "text": "HAVOK", "font": "…", "material": { "preset": "chrome" }, "env": { "preset": "chrome90s" } }`,
    with `"mask": "@logo"` (an image) or `"mask": "@ink"` (a layer drawn earlier in the document).
  - Complete ones: `recipes/chrome-logo/interference.json`, `recipes/editorial-poster/talk-normal.json`, `sketches/demo/letters-doc`.
- Materials: chrome, blackChrome, silver, gold, copper, brushed, plastic, matte, ice, ink.
- A flat mirror shows the horizon at the camera's height: put the eye where the reference's letters change from sky to ground.
- Fonts here:
  - display: Impact, Arial Black, Bahnschrift (`'condensed 700 120px Bahnschrift'`), Segoe UI Black, Haettenschweiler,
    Century Gothic, Franklin Gothic Medium, Arial Narrow; text faces Arial (the nearest Helvetica stand-in), Consolas (mono);
    Helvetica, Akzidenz and Futura are not installed;
  - calligraphic: Gabriola, French Script MT;
  - handwriting: Ink Free, Segoe Print; but a hand, a lettering guide or a plotter is written, not set: the strokes `text`
    generator (Strokes) draws single-stroke letters with the pen, and its ink can feed `text3d` through a layer.
- Python can't reach the system fonts (the shell guard refuses paths outside the project): draw masks in the browser.

**Warped type with an echo** (`recipes/type-ascii/letters-yep-okay.json`):
```json
"systems": { "text": { "type": "glyphs", "text": "…", "font": "…", "box": [99, 106, 646, 620], "output": "distance", "into": "text" } },
"post": [["warp", { "layer": "@text", "source": "distance", "field": "noise", "amp": [126, 84], "freq": [0.005, 0.0016], "speed": 0.35,
                    "window": [99, 106, 646, 620], "edge": 0.45,
                    "echo": { "copies": 32, "lag": 0.063, "colors": ["#0810ff", "#e31a21"], "band": 2 } }]]
```
- The push:
  - `field` noise | curl (swirls that neither pile up nor thin out); `amp` px, [x, y]: keep y small and rows stay rows;
  - `freq` noise cycles per px [x, y]: a slope of amp·freq·2.5 above 1 folds the letters into mirrored slivers;
  - `speed` noise time per second; `time` s to scrub it with a driver; `seed`.
- `window` [x0, y0, x1, y1] px: x fades to `edge` at the left and right sides, y at the top and bottom; outside, only `edge`
  is left (0: still).
- `echo`: `copies` (≤ 64) drawn at t − k·`lag` seconds, oldest first, under the current letters (only where they show), in
  `colors` (≤ 8) changing every `band` copies. The history is copies × lag × speed noise units long: a longer one gives wider
  contour stripes.
- `source: "distance"` reads a distance glyph layer (crisp at any warp); a coverage layer (alpha) is re-cut with `sharpen`.
  `color` is the current copy's colour (a distance layer has none: white). Without a layer the whole image is warped.

## Smears, occlusion, exact pixels: `drag`, `ssao`, `pixelScale`
```json
"post": [["drag", { "mode": "mean", "angle": 261, "length": 190, "wrap": true, "mask": "@band", "maskInvert": 1,
                    "tears": { "at": [[331, 421], [681, 421]], "wobble": 26, "wavelength": 260, "lip": 0.9, "fold": 0.8 } }],
         ["silver", { "amount": 1, "size": 1.2, "crystals": 4, "mono": 1 }], ["blur", { "radius": 0.35 }]]
```
- **drag** carries the image the way an endless feedback loop does: every pixel takes its colour from upstream.
  `mode`: `random` (one upstream pixel at an exponential distance: saturated speckle streaks, the palette kept exactly),
  `mean` (the exponentially weighted mean: smooth smudges, comet tails), `strands` (comb dashes `width` px across, each
  repeating one pickup: stretched pixels). `angle`: where colour goes, degrees, 0 right, 90 up (the trace's
  `orientation.angle`, or it + 180). `length`: px. `flow: "@layer"` steers it per pixel (rg = a direction in px, y down: a
  fluid's velocity; `flowAs: "angle"`: r in turns, a noise layer that bends the slant a few degrees looks natural);
  `speed` lets |flow| scale the length. `jitter` / `grain` (px) speckle it; `wrap` feeds the upstream edge from the far
  side; `mask: "@layer"` (luma; `maskInvert`) is where to drag; `seed`; `animate: 1` re-rolls every frame.
- **tears** are seams colour cannot cross: `at: [[x, y], …]` (a point on each, px) or `count`, `wobble`, `wavelength`,
  `length`. Downstream of a cut the colour is fresh (`lip` brightens it), the line is a `crack`, `fold` lights one side
  and shades the other. Chain two drags for two textures: a short `random` drag masked to a band scatters its blobs while
  the long `mean` one smears the rest (`recipes/glitch-signal/noise-smear.json`).
- Grain over a smear: `silver` mono with few crystals (3–4) and amount ~1 gives light-grey speckle on any hue; a 0.35
  blur after it is a JPEG.
- **ssao**: `["ssao", { "radius": 0.35, "strength": 1 }]` darkens creases and contacts from the frame's depth (whatever
  drew with depth: text3d, sdf, meshes; it finds `z` itself, `"depth": "@z"` says so). `radius` in world units (`units:
  "px"` for pixels), `samples`, `slices`, `bias`; `output: "ao"` shows the occlusion. Pixels without depth are untouched.
  Run it before fxaa, bloom and grain. Code: `post.ssao(graph, hdr, { depth: zHandle, radius: 0.3 })`.
- **pixelScale**: `["pixelScale", { "scale": 3, "offset": [0, 0], "crop": [0, 0, 169, 169] }]` shows each art pixel as an
  exact k × k block (`scale: [2, 1]` for wide pixels), with no drift when the frame is not a multiple of the art (a nearest
  `blit` maps through uv and slips a pixel every few blocks). Draw the art small (a canvas at art size, or the top-left of
  a layer and `crop` to it); `from: "@layer"` scales a layer instead of the image; `background`, `edge: "clamp" |
  "repeat"`. It passes numbers through: write linear values, and end with `"display": { "flat": true }`.

## The finishing kit (`post.*`), each `(graph, src, params) → handle`
`tone` · `onebit` · `silver` (film grain as developing crystals) · `blur` (`radius` 1 ≈ a gaussian of sigma 1.64 px, `passes`
repeats it; below 0.3 it is not linear (0.17 measured σ 0.69 on a pixel edge) and it blurs linear light, which thins a
display-space edge again: a screen capture's softness is 0.2–0.3; for flat pieces soften in display values with a small shader
after the layer, as `recipes/score-diagram/figure-screenshot/soften.wgsl` and kunst-tunnels' `cut.wgsl` do: `blur` writes alpha 1,
so a `finish` system cannot soften one layer, `library/notes/passes/blur.md`) · `bloom` · `dither` · `halftone` · `xerox`
(toner on a drum; `space`) · `copyGeneration` (the enlarged photocopy of a copy) · `crt` · `lens` · `fxaa` · `grade` · `sharpen` ·
`pixelate` · `posterize` · `threshold` (`space`) · `scanlines` ·
`vhs` · `glitch` · `glint` (a star filter on highlights: `threshold`, `points` 4/6/8, `length`, `angle`) · `amiga` (a 4-bit or listed
palette with ordered dither and chunky cells) · `relief` (a heightfield under a raking lamp: lace, embossing, paper relief;
`height` (default: the image's luma), `strength`, `azimuth`, `elevation`, `ambient`, `sheen`, `cavity`, `albedo`; flat paper keeps its
colour exactly) · `gradientMap` (luma through a colour ramp: `map` thermal, ironbow, inferno, magma, viridis, nightvision, sepia,
blueprint, riso, mono, or `stops: ['#..', …]` / `[[pos, '#..'], …]`; `quantize` n bands it like a thermal camera) ·
`drag` (feedback smears: random, mean, strands; flow, mask, tears) · `ssao` (ambient occlusion from depth) · `pixelScale`
(exact integer upscaling) · `warp` (a layer pushed through noise or curl, windowed, with echo copies at earlier times in
colour bands: kinetic type) · `display` (tone map + sRGB + dither, to the canvas).
`post.chain(graph, src, [['bloom', {...}], ['silver', {...}]])` threads them.

## Plugins: making your own
When three library searches find nothing for a look's core process, and an inline rule or a `shader` system inside the piece
would not do (the same thing will be needed again, or it is a shade, a generator or a system type, which cannot be inline),
make a plugin. It is one folder, `plugins/<kind>/<name>/`, kind one of `rule`, `shade`, `effect`, `generator`, `system`, `mixed`,
the name lowercase with hyphens (`plugins/rule/sway/` is the worked example: read it first).
```
node tools/plugins.mjs new rule/frilled-skin --summary "…one sentence…" --vibe "dust & smoke" --by <your name> --for arena-<id>
```
writes `plugin.json` (the manifest: summary, vibes, `origin: "bot-made"`, by, since, status), `index.js` (a stub of that kind),
`DESIGN.md` (the design note: what it makes, the process, the library search and why nothing was enough, cost, what it
refuses), `test.mjs` (its own test) and `example/` (a document that uses it). It refuses a name the library already has
and prints the closest entries: read them before writing a line. Write the note, then the code:
- `index.js` exports `{ name, rules: { frilledSkin: { phase, doc, params, wgsl } } }` (or `shades`, `effects`, `generators`,
  `systems`); the definitions are exactly what the engine takes (rules.js, SHADES, `post.chain` steps, strokes generators,
  `registerSystemType` factories), so everything in this manual about them applies. Loops must be bounded.
- A document uses it with `"plugins": ["rule/frilled-skin"]` and then its names as usual (`{ "rule": "frilledSkin" }`,
  `"shade": "bead"`, `["frost", {…}]` in post, `"shape": "zigzag"` in strokes paths, `"type": "ribbon"`).
- `node tools/plugins.mjs check rule/frilled-skin --gpu`: the gate. It fails on a TODO left in the note, a missing vibe, a
  name the foundation has (unless `"replaces"` lists it with the reason in the note), an unbounded loop, a failing test or an
  example that does not capture. When it passes, the manifest's status becomes `checked` and the library is rebuilt; the
  integrator's review makes it `reviewed`. Use your plugin in your piece straight away; it does not wait for the review.
Never edit `lib/` for a plugin, never make one for a value or a one-off inline rule, and never make one without the search.
- A vec4-list param (`vec4s`, such as a path's points) holds no more entries than its default: reserve the capacity in the
  default (16 points of zeros, say), and a document fills what it needs. A rule may write `p.kind` (it is stored back): that
  is how a grain changes population mid-life (`rule/let-go`), with the other rules gated by `only`.

## Diagnosing
`node tools/inspect.mjs <piece> --frame 40` dumps every pass; `--stats` numbers only. `node tools/evalpiece.mjs <piece> --tier master
"await __piece.seekTo(80); return await __piece.state.ps.counts()"` runs any snippet against a loaded piece. The preview
(`node tools/serve.mjs`, then `http://127.0.0.1:8417/tools/preview/?piece=sketches/<family>/<piece>`) has params as sliders,
a timeline, tier and seed, per-pass GPU ms, the inputs as they arrive, the guard's budgets and slow frames, live reload. A
preview in a hidden tab or pane gets no animation frames from the browser and stands still: step it (◀ ▶, `__piece.step()`).
A browser may quantize GPU times (the app's browser pane: 0.066 ms steps), so a light pass reads 0. A WGSL compile error
in a capture shows only as `Waiting failed: 120000ms exceeded`, with no page error: when a capture times out, read your
shader first (`TAU` and `PI` are already defined by `<math>`; a keys driver with `wrap` must not have a key at t = 1; a
`params` name may be a WGSL reserved word). `npm test` and `npm run test:gpu` must stay green; every GPU tool
waits for the GPU lock, so run them one at a time.
