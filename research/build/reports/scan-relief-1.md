# scan & relief, shift 1 (scan-relief-1, Bot 13), 2026-11-09

Batch: arena-1240484, arena-3923764, arena-1965622 (lane file `research/build/lanes/scan-relief.json`, wave 1).
Results: `research/build/results/arena-1240484.json`, `arena-3923764.json`, `arena-1965622.json`. Nothing committed
(git read-only).

| reference | verdict, expected | by eye | compare (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-1240484 Agnes Martin, Gratitude | now, 84 | **85** | 0.924 / 0.938 | 5 | 40 | template `banded-wash` |
| arena-3923764 Maria Lai, Via Crucis | close, 60 | **63** (borrowed line geometry) | 0.890 / 0.696 | 6 | 42 | template `thread-on-copy` |
| arena-1965622 folded walls render | partly, 52 | **47** | 0.686 / 0.181 | 8 | 55 | plugin `system/raymarch`, template `folded-walls` |

## arena-1240484: Agnes Martin, Gratitude (2001), photographed in its frame
- Piece `sketches/xerox-print/1240484-gratitude` (document, derived from kunst-tunnels' approach: measured shape edges,
  a display-space soften). Label: *a painting photographed: Beer-Lambert washes whose brush load is dragged sideways,
  under a lamp falloff fitted per channel*.
- Process: a gesso tone under three thin washes drawn as coverage masks on the measured ruled edges (r the blue field,
  g the orange band, b the cream strips), laid by `paper` with three inks. The white band is the blue at a quarter
  strength (with the gesso as the tone the orange's red is out of reach: an ink can never be lighter than the tone).
  The dark seam under the orange band is the two soft edges overlapping, Beer-Lambert, nothing drawn. The brush: a load
  field of horizontal strokes multiplied into the masks and a `drag` (mean, 12 px) in a `finish`. The photograph: the
  lamp's falloff fitted on the row and column means ((1 - ay (1 - y/H)^2)(1 - ax (1 - x/W)^ex), per channel, warmer and
  darker to the top left) as a multiply shader; the inks solved by dividing it out; the frame as three even-odd polygons
  on measured, slightly keystoned edges; `soften.wgsl` resamples in display values; `effect/scan-grain` 0.01.
- Rounds: 0.880 (linear blur lifted the frame's dark gap 60 → 104) → 0.914 (display soften; relief stipple: wrong
  texture) → 0.905 (drag streaks) → 0.924 → 0.924.
- Reused: kunst-tunnels (approach), shape, shader, finish, paper, drag, effect/scan-grain. Made: `recipes/xerox-print/banded-wash`
  (+ load.wgsl, soften.wgsl); a section in `library/notes/passes/paper.md`.
- Gaps: `jpeg-blocks` (the reference's fine texture is its JPEG compression: compare's scale 0.64), `lamp-falloff`
  (paper's `light` is linear and grey).

## arena-3923764: Maria Lai, Via Crucis di Ulassai (1981), thread on a photocopy on card
- Piece `sketches/xerox-print/3923764-via-crucis` (document, derived from telescope-copy). Label: *a copy and its thread
  in one sheet: the traced stitch lines go through copyGeneration, the loose threads lie on top with their shadow*.
- Process: the copy's white line work traced by `tools/trace.py` on the field alone (`measure/prep.py`) and split
  (`measure/split.py`, by length, brightness and smoothness) into printed stitches (into the copy's master, printed by
  one `copyGeneration` at cell 1.4 + a 0.6 blur: a velvety dark copy) and loose threads (strokes on top over an offset
  shadow). The card is `paper` (measured tone, coarse fibre, the scan's light) with the scanner bed as an opaque white
  ink; the beige satin rows and the grey zigzag are shape outlines with zigzag edges; the date in the base hand on its
  boxes; display soften and `effect/scan-grain`.
- Rounds: 0.700 / region 0.24 (telescope-copy's cell 4.5 made coarse blobs, the field 96-150 against 55-87) → 0.81 →
  0.844 → 0.888 → 0.867 (more blur: worse) → 0.890.
- Source recorded: the traced line geometry is the reference's (no people in it; the policy allows it), so 63 is not a
  process score; with stand-in line work it would be ~45.
- Made: `recipes/xerox-print/thread-on-copy` (+ stitches.path, threads.path, soften.wgsl); a section in
  `library/notes/passes/copyGeneration.md`.
- Gaps: `thread-strand` (twist highlight, a shadow that follows the light), `drawing-transcription` (the split is rough:
  part of the bottom-right tangle prints as toner), `satin-stitch` (sparkle, needle holes).
- Slip: I ran this reference's three library searches after the first round, not before (they found nothing that
  changed the build; recorded in the result file).

## arena-1965622: folded walls on a triangular lattice (greyscale render)
- Piece `sketches/particle-matter/1965622-folded-walls`: began as a code piece (`sdfPass`), now a document drawn by
  the new plugin. Label: *a tiling's walls each as tall as the taller of its two cells, tops folded: crumpled paper tubes
  raymarched as data (system/raymarch)*.
- Process (walls.wgsl): a cell extrusion. Every triangle cell has a height (a mound field, crumpled per cell) and every
  wall rises to the taller of its two cells with a folded top. The distance is bounded two ways: the walls of the 3 x 3
  cells round the point, capped by the block's edge (a flat loop of 27 walls), and a slab skip above the tallest wall.
  15 ms at 500 x 640, 200 steps. The eight mound clusters were read by eye off the picture and laid on the ground
  through the camera (`F.viewProj`), recorded as source. Low sun at the back right, soft shadows, AO, fxaa, ACES.
- Rounds: 0.67 (cells too small, light too weak) → 0.55 (floors all in shadow) → 0.64 → 0.64 (cell extrusion: the
  tubes appear) → 0.69 (clusters placed) → 0.618 (taller base, turned lattice: worse) → restored → 0.686 as a document.
- Made: plugin `plugins/system/raymarch` (checked: its test, its example captured): a raymarched scene as a document
  system (`"type": "raymarch", "scene": "file:…", "material", "params", "sun": { azimuth, elevation, intensity,
  softness }, "lights"`, AO, shared depth). It closes the research's `sdf-system` gap: every raymarched reference was a
  code piece until now. Template `recipes/particle-matter/folded-walls` (+ walls.wgsl, walls-material.wgsl); note
  `library/notes/plugins/system/raymarch.md` (the bounds that make thin walls cheap).
- Gaps: `cell-extrusion` as a generator (other tilings, heights from a layer), `path-traced-light` (the reference's
  bright floors and deep contact shadows), `measured-layout` (a height estimate from shading instead of blobs by eye).
- Over the box: one verification capture after round 8 (restoring round 7's values), one capture of the document
  version, two gate captures of the plugin's example (the first had no mounds).

## The lane's lessons
- **What carried the batch**: `paper` with `inks` (a painting's washes are dyes, and Beer-Lambert makes edge seams for
  free), `copyGeneration` at a fine cell, `tools/trace.py` (flat-editorial-1's tracer) for line work on a dark ground,
  `sdfPass` with two distance bounds, and measuring the reference's row and column means before any tuning. For
  photographed pieces the photograph is a process of its own: the lamp's falloff, the frame, a display-space resample.
- **The scan & relief verdicts**: the lane is "the photograph is the subject" only in part. A photographed painting and a
  thread-on-copy both decompose into material processes (washes, toner, thread) plus a photograph step (light falloff,
  soften, grain); neither needed `relief`. relief over fine noise reads as watercolour paper; keep it for real height
  (lace, embossing).
- **What misled**: the Martin verdict's "vertical brush streaks" (the stretched reference shows horizontal brushwork and
  JPEG blocks); its `boxes.py line` probe finds no light-on-light edges (numpy profiles do); the Lai verdict's card
  colour (#d6ad78 against a scanned #eecb96); telescope-copy's coarse settings at 1700 px; the walls verdict's "zigzag
  by a per-cell hash" (the look is cell extrusion). Notes left: `library/notes/passes/paper.md`,
  `library/notes/passes/copyGeneration.md`, `library/notes/plugins/system/raymarch.md`.
- **Manual lines unclear or wrong**: the manual's raymarching is code-piece only ("A code piece ... `ctx.sdf`"), and
  `ctx.sdf` is not used by any piece (sdf-eye calls `sdfPass`): point bots to `sdfPass` or now to `system/raymarch`.
  The lights section should say a far sun needs intensity x distance². compare's stroke deltas ("more strokes, add
  tremor") fire on a photographed painting's JPEG blocks and frame: worth a line saying to ignore them on photographs.
- **For the integrator**: the library index was rebuilt by the plugin gate before `folded-walls` was written: run
  `node tools/library.mjs build` to list it. The `measure/` folders hold regenerable intermediates (field.png, crops,
  look.txt) that can be dropped before a commit. One shell-guard refusal (a grid image through a `../` path), not
  retried.
