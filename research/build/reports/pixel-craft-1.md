# pixel-craft-1: pixel craft, shift 1 (Bot 12)

2026-11-09, 15:17 to 15:40. Two references, both pixel-1bit. Nothing committed (git read-only).

| reference | verdict | expected | by eye | compare.py | rounds | minutes |
|---|---|---|---|---|---|---|
| arena-4351144 house and props sheet | now | 100 | 100 | 1.000 (0 px differ) | 1 | 4 |
| arena-4351174 woven rug | close | 74 | 97 | 0.983 (0 art px differ, MAE 0.0097) | 4 | 20 |

## arena-4351144: the house and props sheet (the lane's calibration piece)
`node tools/recipes.mjs new house-props-doc sketches/pixel-1bit/4351144-house-props --ref arena-4351144`, no edits, one
capture: compare.py 1.000 on every metric, and the piece's `measure/diff.py` counts 0 differing pixels (ink share 0.2245
both). What it carries as data: the house is one sprite of 169 x 118 art pixels on a 3 px grid; both roof planes are a
running bond in a 2:1 shear as one `where` rule each (courses along u = x + 2y and v = x - 2y, the right plane inverted),
the gable band two more rules; the arched window and the whole porch are a left half mirrored about art column 83.5; the
right balustrade is the left one moved 68 art pixels, the door's bars one rect copied every 3. Transcribed: the door,
posts, steps, walls, brick foundation (runs and rects), the 11 props as 4 px sprite rows, one off-grid paper row.
- Reused: `templates/house-props-doc`, `systems/pixels`, `passes/onebit`. Made: nothing. Label: "nothing new".
- Searches: "1-bit house sprite sheet game assets", "running bond roof bricks sheared mirror porch", "pixels sprites rows
  runs where mirror copies", list --vibe "pixel craft" (all found the template first).
- Gaps: none. The 100 is the template's (borrowed content for the props, said in `source`).

## arena-4351174: the woven rug (hermippe_pixelart)
**The grid.** `measure/pitch.py` cuts every row and column of the luma at 0.5, places each crossing at sub-pixel
precision, and finds the pitch as the peak of a Rayleigh periodogram (R = |sum exp(2 pi i e / p)| / N, coarse then
fine), the phase from the winning sum's angle: x 2.73424 px, y 2.73346 px, phase (-0.012, 0.010), R 0.94 and 0.96 (a
clean grid). That is exactly 1080 / 395 by 1200 / 439: the picture is a 395 x 439 art upscaled to 1080 x 1200.
`measure/resample.py --exact` reads every cell over the middle half of its span (3 x 3 bilinear taps), cuts at 0.5, and
counts doubtful cells (within 0.12 of the cut): 0. Redrawn at one scale the way the pixels system draws, it differs from
the reference cut at 0.5 on 0.85 % of document pixels, all edge rounding.
**For the integrator (pixelgrid.py):** the method is those two scripts; both take `--ref arena-<id>` / `--dir` and run on
any reference (`python sketches/pixel-1bit/4351174-woven-rug/measure/pitch.py --ref arena-<id> --out <dir>`, then
`resample.py --dir <dir> --exact`). Search a pitch range that excludes its double and half (`--lo`, `--hi`).

**The process of the softening.** The JPEG's edges are 1.6 px ramps. Measured in `measure/soften_test.py`,
`keys_test.py`, `export_test.py` (mean absolute display-value error against the JPEG): nearest 0.035; `post.blur` 0.036+
(linear light brightens every white-on-black edge: mean luma 0.362 against 0.335); the best display-space gaussian
0.027; a direct bicubic upscale 0.022 but edges 2.1 px; **the art exported big (nearest, whole scale) and shrunk by the
site's tent filter, 0.0097, edges 1.57 px**. Its limit (each cell's exact area under a one-pixel tent) is the new
plugin's `export` kernel: 0.0100, edges 1.59. The capture: MAE 0.0097, no pixel off by 0.25 anywhere.

**The structure** (`measure/fold.py`, `motifs.py`): the rug is not one fold. The left part (border chain, zigzag bands,
the left figures) folds about art row 219 (95 % agree); the right part (checker pyramids, fishbone arrows, arches, the
right figures) repeats every 90 rows (a fold over the whole width put its checker one row off); the border chain repeats
every 32 rows. The document (`measure/transcribe.py struct --upscale`): a black ground rect; the fold (the left part's
top half and the right part's top frieze, element `mirrorY: 219`); the repeat (one 90-row block from row 61 and
`copies` at +90, +180, +270); two run lists of breaks (2,357 white and 4,359 black art pixels where the hand changed a
copy or a mirror image, the figures above all). 93.4 % of the rug's white is the fold and the repeat; 7,507 runs against
9,102 for a plain transcription. Every version was checked against the cells in node with the engine's own rasterizer
(`measure/raster.mjs`: 0 art pixels differ) before a capture.

Rounds: 1 transcription, nearest (0.884: edges 0.60, colour 0.53, scale 0.70); 2 + `pixelUpscale` cubic (0.950); 3
`export` (0.983: edges 0.989, scale 0.976, strokes 0.988, colour 1.000, no deltas left); 4 the structured document
(identical, 0.983). Region 0.985 at round 2 and 0.965 at round 3 with every 8 x 8 block's ΔE under 0.01: the JPEG is
0.003 brighter than any clean model; not a miss.
- Reused: `templates/house-props-doc` (the frame), `systems/pixels` (fractional scale and origin, element mirrorY, copies),
  `passes/display`.
- Made: plugin `effect/pixel-upscale` (checked: 8 tests, example captured; kernels `export` (default), `cubic` (Keys,
  `a`), `linear`; `scale` per axis, `origin`, `radius`, `space`, `mix`); template `recipes/pixel-1bit/woven-rug.json`
  (`recipes.mjs check`: 59 ok); notes `library/notes/systems/pixels.md` (new) and a section in
  `library/notes/passes/blur.md`.
- Searches: "woven rug mirrored figures checkerboard pyramids zigzag bands", "pixel grid as a loom weaving stepped
  diagonals mirror fold", "fractional scale resample pitch mirrorY copies", "upscale resample bilinear soft pixel edges
  jpeg", show passes/blur, passes/blit, systems/pixels. Nothing resampled by a kernel at a cell pitch: `blit` is one
  hardware bilinear sample, `pixelScale` integer only, `blur` linear light; the display-space softeners are recipe-inline
  3-taps at the document's own pixels.
- Gaps: `pixelgrid-scan` (the method is ready in the two scripts); `pixels-scale-xy` (one scale per sprite: the rug
  drifts up to 0.15 px at the far edges before the shrink step, invisible after it).
- Label: "the site's shrink as a process (effect/pixel-upscale, export kernel) over cells read at a measured 2.734 px
  pitch; the rug a fold about row 219 and a 90-row repeat".
- Borrowed: the cells are the reference's own (source recorded); the 97 is a transcription score in content. What is
  the engine's: the shrink as a process and the rug said as a fold, a repeat and breaks.

## Lessons for the lane
- **Carried the batch:** `systems/pixels` (it already takes a fractional scale; the manual and the library entry say
  "integer scale", which undersells it: my note says so) and `house-props-doc` as the frame. The rest of the lane's
  fractional pieces (arena-4351190 at 4.8 px, arena-4084237 at ~8.6 px) should run `pitch.py` / `resample.py` and finish
  with `effect/pixel-upscale` instead of a blur; start from `woven-rug`.
- **Misled:** the verdicts' "post: blur 0.3 (the reference is an upscaled JPEG)" (4351174 and 4351190): `post.blur`
  measured worse than no blur on such a picture. Note left (`passes/blur.md`). The fold looked like the whole structure
  and is half of it: test mirrors, moves and periods per band before choosing.
- **Check in node first:** pixels.js's rasterizer runs in node with the WebGPU enums stubbed; a structured document
  can be proved exact against the cells without the GPU (note left in `systems/pixels.md`).
- **Manual lines:** "Pixels: … at integer scale" (library summary of `systems/pixels`) should say fractional scales
  work, one per sprite; the Pixels section could say that an element's `mirrorY` keeps later corrections while the
  sprite's `mirrorY` copies over them. compare.py's region score falls 0.02 for ΔE below 0.01 per block on a near-facsimile.
- **Refusals (none retried):** an `ls` of the shared notes folder (outside the project: read with Glob and Read
  instead); a `sed` edit whose pattern held a slash the guard read as a path (made with the Edit tool instead). A hook
  suggested the preview tool after a file write; the brief forbids the preview tool and the browser, so it was not used.
