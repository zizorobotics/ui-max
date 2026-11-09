# colour bloom, shift 1 (colour-bloom-1, 2026-11-09)

Three animated gifs of family chroma-field, in the lane's order. Every piece runs and captures; every result file is in
`research/build/results/`. Nothing committed (git read-only).

| reference | predicted | by eye | compare overall / region | rounds | minutes | piece |
|---|---|---|---|---|---|---|
| arena-4000934 (Rhum: a clip printed and scanned) | now, 74 | **72** | 0.916 / 0.861 | 7 | 30 (plugin included) | `sketches/chroma-field/4000934-rhum-scan` |
| arena-29855773 (Fairphone: hollow forms through a heat ramp) | close, 68 | **50** | 0.764 / 0.417 | 8 | 14 | `sketches/chroma-field/29855773-heat-halo` |
| arena-9602191 (Superposition: dripping Gray-Scott lobes) | partly, 50 | **52** | 0.819 / 0.471 | 8 | 15 | `sketches/chroma-field/9602191-drip-lobes` |

## arena-4000934: a blurred clip printed and scanned back (72 against 74)
- **Process.** Seven feathered ellipses over a red ground (the video's colour masses), defocused by a blur, then a
  print-and-scan grain re-thrown every frame. The masses are fitted, not placed: the shape system's own model (exact
  ellipse distance, sigma = feather / 4, over in linear light) fitted to the gif's time-mean (rms 22 → 5.6 / 255),
  then place, radii and feather refitted per frame with a spring and written as keys (the drift and swell of the clip).
- **Grain, measured off the 29 frames.** About 8 / 255 per channel, channel correlation 0.7 (grey speckle on any hue),
  neighbour correlation 0.4 (lag 2: 0), none from frame to frame. Per colour region it follows how half-laid the inks are,
  not the luma: 5.4 in the solid red, 4.1 in the navy, 8.9 in the green, 7.2 in the violet. `silver` (round 1, the
  verdict's choice) threw sparse coloured salt (its crystals develop in linear light, so a dark channel jumps a whole
  crystal): 0.849, detail 0.64. A display-space grain took it to 0.912.
- **Made:** plugin `effect/scan-grain` (checked: 7 tests, example captured; used by all three pieces), template
  `recipes/chroma-field/scan-clip.json` with its fitter `scan-clip/fit.py` + `layers.json` (any blurred colour field:
  `fit.py --frames <dir> --layers <json> --write <piece.json>`), notes `library/notes/passes/silver.md` and a section in
  `library/notes/systems/shape.md` (a feathered shape thinner than its feather keeps a crease on its medial axis; blur after).
- **Gaps:** `soft-slab` (the pink slab's crisp top edge and the green notch in the middle frames: ellipses round them off;
  a feathered polygon per frame would say it, 4), `local-motion-map` (done here by the fit; an analyzer step would serve
  the lane, 2), `comparer-pixel-grid` (compare reads a 2 px grid the gif barely has: pixel 0.25, 1).

## arena-29855773: out-of-focus masses through a heat ramp (50 against 68)
- **Process.** One shader layer (`masses.wgsl`): large soft masses (taller than wide: the reference's edges run vertical;
  together about 3/4 of a frame, as measured) drift on closed paths and swell. In the clip's first third they are summed
  into one intensity and read through the non-monotonic heat ramp measured along one line through a hollow form (ground,
  dark red, orange rim, lilac grey, blue band, navy core), so strong masses turn hollow and merging masses share their
  bands. Then pale green and lilac masses, then flat red, blue and lilac masses. A one-octave warp bends every form.
- **Measured:** the loop is 86 frames (the gif's 171 are two passes: frame 0 ≈ 86, 10 ≈ 96), so `--frames 0:171:2` covers
  both passes in 86 captures; the phases' timing, mean colours per cell, cover; the grain is the gif's palette dither
  (per channel, channel correlation near 0, neighbour correlation −0.16), stood in by `scanGrain` per channel and crisp.
- **Why 50:** footage, so the masses' places are stand-ins (the brief's rule); the heat phase is the reference's process
  but its orange plateaus are wider than the clip's thin rims, and the pale phase lacks its orange edge. Region 0.42.
- **Made:** note `library/notes/passes/errorDiffuse.md` (a colour dither with `mono: 0, levels > 2` writes display levels
  as linear ink/paper mixes, lifting every colour; and a gif's palette is adaptive, not a uniform grid).
- **Gaps:** `local-motion-map` (fit masses per frame after inverting the ramp to an intensity: 10), `thin-rims` (summed
  Gaussians make plateaus: 4), `adaptive-palette-dither` (2).

## arena-9602191: an audio visualiser's dripping Gray-Scott lobes (52 against 50)
- **Process (a code piece, `sketch.js`).** Gray-Scott written as an `automaton` custom rule with a drip: after the
  update each cell takes a share of the cell above (n[0]), so the pattern hangs down in drips; the feed breathes on the
  generation (`U.gen`) and varies slowly over the field. The past is grown on the CPU in `setup` with the same rule (3000
  steps at 120², about a second) and handed over as the seed, so frame 0 already has lobes and drips. B is read through
  the reference's colours with two thin bands high in the ramp (they draw the lobes' outlines in the pink) and lit from
  above (dark under every lobe). The slider panel (14 bars, fills and labels measured over all frames) is drawn once on a
  canvas over the pattern darkened beneath it. `scanGrain` for the gif's noise.
- **Why a code piece:** the `reaction` class has no flow step, and a document steps `reaction` and `automaton` systems but
  cannot show their texture (only particles can read a field). Previewing the rule in numpy before any capture caught a
  seed that dies (dense B) and sorted six regimes in two minutes.
- **Why 52:** the right process, colours and panel; the reference's lobes are denser and busier, its drips longer, and it
  re-forms every frame where ours evolves slowly. Region 0.47.
- **Made:** note `library/notes/fields/reaction.md` (drips as an automaton rule, showing a field, seeding, pre-growing,
  regimes that live with a drip). No template (a code piece) and no plugin (see the refusal below).

## The lane's lessons
- **What carried the batch:** measurement before building. Extracting every gif's own frames and measuring the grain
  (per-channel sigma, channel and neighbour correlation, frame-to-frame correlation) named three different grains, a
  scan, a palette dither and a gif's noise, where the verdicts said `silver` or `dither`. Fitting the renderer's own
  model to a time-mean gave composition in one pass. Atoms used: `systems/shape` (feather), drivers/keys, `passes/blur`,
  `systems/shader`, the automaton's custom rule, `effect/scan-grain`. No existing colour bloom template fit any of the three
  (`chemigram-run` and `orb-bleed` are still dye runs on paper).
- **Misled, with notes left:** `silver` on saturated colour (note); `errorDiffuse` as a colour dither (note); a thin
  feathered shape's crease (note in `systems/shape.md`); `reaction` in a document (note).
- **Misled, no note (the comparer and analyzer are not mine to change; for the integrator):**
  - `analyze.py`'s `pixel_grid` returns size 2 from its tiles when the whole-picture fit fails (phase and score null), the
    trace's hint then says "drawn on a 2-px grid", the verdict asked for `pixelScale 2`, and compare scores pixel 0.25 for
    its absence. arena-4000934's frames have no such grid (neighbour correlation 0.47 within pairs, 0.42 across).
  - compare's palette metric flips between 11 and 12 k-means clusters with the grain's spread: 0.96, 0.82, 0.95 for the
    same field. Its grain number is a luma measure (green-dominated), which disagreed with motion and scale on the amount.
  - The trace's `gradient_stops` "drop straight into gradientMap" (manual, Reading the numbers), but on a multi-hue clip
    (29855773) they are mean colours sorted by luma, not the clip's ramp; read the ramp along a line through a form.
- **Manual lines to fix:** "By vibe: colour bloom" could add `scan-clip` (0.916) and `effect/scan-grain`; Shapes should
  say `feather` = 4 sigma of a Gaussian on the signed distance (not a blur); "systems: … reaction, automaton" should say a
  document steps them but cannot show them; the brief's list of refused forms could add "a search containing a
  process-stopping word" (Gray-Scott's second parameter name).

## Rule slips and safety
- Three shell-guard refusals, none retried: (1) at the start, a `ls` of the shared notes folder (outside the project; read
  with Glob and Read instead); (2) reference 3's library search command, whose text held the word the guard reads as
  stopping processes. Its result file records the refusal and the searches that stood in (the lane list, reference 2's
  search, a Grep of `library/index.json`); (3) at the end, a shell read of a tool's saved output outside the project
  (the final `recipes.mjs check`; its result, 56 recipes ok, read with Grep instead).
- The three references' traces were read as they were (`trace.json` beside each reference, already there); `analyze.py`
  was not re-run, so nothing was written into `collection/`. Each gif's frames were extracted into the piece's own
  `measure/gif/`.
- GPU: only `capture.mjs`, `compare.py` and `plugins.mjs check --gpu`, one at a time through the lock (one wait behind
  Bot 9); 23 captures and 3 gate runs, no budget error, no stopped capture (the heaviest frame 2.7 ms of GPU, errorDiffuse's
  sequential scan in 29855773's first round; every other frame under 0.07 ms). Writes: my three piece
  folders, `plugins/effect/scan-grain/`, `recipes/chroma-field/scan-clip*`, four notes in `library/notes/`, three result
  files and this report.

## Final summary
- arena-4000934: 72 by eye (predicted 74), 0.916.
- arena-29855773: 50 (predicted 68), 0.764.
- arena-9602191: 52 (predicted 50), 0.819.
- Library: plugin `effect/scan-grain` (checked), template `scan-clip` with `fit.py`, notes on silver, errorDiffuse,
  reaction and shape.
