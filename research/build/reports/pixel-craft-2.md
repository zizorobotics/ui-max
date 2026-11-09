# pixel-craft-2: pixel craft, shift 2 (Bot 12)

2026-11-09, 18:42 to 19:03 by the clock. Four references, all pixel-1bit calibration pieces. Nothing committed (git
read-only).

| reference | verdict | expected | by eye | compare.py | rounds | minutes |
|---|---|---|---|---|---|---|
| arena-4351120 howling beast | now | 97 | 100 | 1.000 (0 px differ) | 1 | 5 |
| arena-4351166 pilot portrait | now | 97 | 100 | 1.000 (0 px differ) | 1 | 4 |
| arena-4351170 Genos, head bowed | now | 96 | 98 | 0.963 (0 px differ at a 0.5 cut, MAE 0.0024) | 1 | 3 |
| arena-4351190 Alita, the stare | close | 80 | 98 | 0.941 (0 art px differ, MAE 0.0026) | 2 | 7 |

## One method for all four
Every piece went the same way, and the scripts are in each piece's `measure/` folder:
1. **The cells.** `tools/resample.py` for every grid. An integer grid gets a hand-written `measure/grid.json` (the
   reference's path, pitch and phase per axis) and `--sx --sy --ox --oy --scale --origin`; a fractional one gets
   `tools/pitch.py` first and `--exact`. All four read with 0 doubtful cells.
2. **The document.** `transcribe.py <piece>` (written for the beast, copied to the others) builds `piece.json` from
   `measure/frame.json` (the document without its drawing), `measure/structure.json` (the elements that say the
   structure) and `measure/art.npy`. It paints the structure in the engine's own rasterizer, appends the breaks (one ink
   run list for what the structure misses, one paper list for what it paints wrongly), and proves the whole document
   against the cells. `--plain` skips the structure. `raster.mjs` is shift 1's rug checker generalised to any pixels
   system: slots are mapped to white or black by luma, and it writes `raster.npy` for the breaks.
3. **The proof before the capture.** Every document had 0 art pixels different in node before any capture. After the
   capture, `frame_check.py` counts pixels across the 0.5 cut, the mean error, and the share of pixels off by 0.25.

**For the integrator:** `transcribe.py` and `raster.mjs` (`sketches/pixel-1bit/4351120-howling-beast/measure/`) are
generic and could be lifted into `tools/` beside `pitch.py` and `resample.py`. `shrink_test.py` and `jpeg_test.py`
(`4351190-alita-stare/measure/`) answer "how was this posted?" for any pixel reference.

## arena-4351120: the howling beast (visionvort)
160 × 160 cells on the exact 4 px grid, 2 colours; the cells redraw the reference with 0 px different.
- **Structure** (`measure/structure.json`):
  - The stat block is a 1-cell rule and four stat rows on a 4-row pitch, each with an icon, a separator dot and a
    number written in binary.
  - The digit 0 is one 3 × 3 glyph copied 4 times at a 4-column advance; the digit 1 is one 1 × 3 rect copied 6 times
    at a 2-column advance. The rows read 001, 0111, 011, 01. The separator dot is one pixel copied 3 times.
  - **The moon is one distance rule**, `where: "abs(hypot(x - 78, y - 39) - 3.9) < 0.4"`: every cell whose centre lies
    3.5 to 4.3 cells from the centre, exactly the artist's ring.
  - The VV box is four rects and one V with its copy.
- Structure says 205 of the 1,510 ink cells with 0 paper breaks; the beast and its ground shadow are transcribed (249 runs).
- One capture: compare.py 1.000 on every metric, 0 pixels different.
- Reused: `house-props-doc`'s frame, `systems/pixels`, `passes/onebit`, `tools/resample.py`. Made: no template (the look is
  `house-props-doc`'s).
- Label: "the moon as one distance rule (|hypot - 3.9| < 0.4) under a stat block whose binary digits are a 0 and a 1
  copied; the beast transcribed".

## arena-4351166: the pilot portrait
140 × 124 cells on a 4 px grid at phase (0, 3); 0 doubtful cells. The black partial rows at the top and bottom are the
document's black ground.
- **The hair is not a checker.** Odd rows are solid white and even rows alternate, the phase flipping every 4 rows. That
  is a 75 % staggered dot screen: black where `y % 2 == 0 && (x + y / 2) % 2 == 1`. The verdict's `(x + y) % 2` would
  have been wrong on half the hair. Bayer at 75 % is a square lattice, so the library has no such screen.
- **Finding the hair.** `measure/hair.py` marks every 4 × 2 window whose eight cells all match the screen (solid windows
  never match), which gives 1,696 screened cells in three pieces.
- **The document:**
  - the hair's silhouette as 83 solid runs, then the dots as one `where` rule in paper over its bounding box;
  - the frame as one quarter of runs with `mirror: 69.5` and `mirrorY: 62.5` on the same element (four images);
  - its two 7-cell cuts as the only paper breaks (14 cells);
  - 33 % of the white said by structure, 756 runs against 1,424 for a plain transcription.
- One capture: compare.py 1.000, 0 pixels different.
- Label: "the hair's one grey as a rule: a 75 % staggered dot screen … inside its solid silhouette, not the checker the
  verdict guessed; the frame one quarter mirrored both ways".

## arena-4351170: Genos (pxlflx)
100 × 100 cells on the exact 6 px grid of a JPEG; 0 doubtful cells, and the cells redraw the reference's 0.5 cut with 0
pixels different.
- **No structure.** These are hand-placed strokes. `measure/halo.py` shows the outline standing one black cell off the
  mass on 50 % of the silhouette's edge (the pilot: 6 %): the artist's habit, carried by the cells. Plain transcription,
  1,271 runs.
- **compare.py 0.963 is the JPEG, not the drawing.** colour is 0.683 because it counts the JPEG's edge greys as a third
  level; palette 0.905 and detail 0.927 follow those greys. The JPEG is grey (no chroma), 30 values, mean error against our
  clean frame 0.0024.
- **A JPEG step would not fix it.** `measure/jpeg_test.py` re-encoded our frame: libjpeg at quality 88 gives 0.0020; the
  reference's own tables (4:2:0) give 0.0016, with only 80 % of pixels equal. So it was not one encode of these cells, and
  every remainder is below sight.
- By eye 98. Label: "nothing new: a plain transcription …; the JPEG's ringing left out".

## arena-4351190: Alita (pxlflx)
**The grid.** `tools/pitch.py --lo 4.3 --hi 5.3`: 4.79982 by 4.80072 px, R 0.99 (exactly 480 / 100).
`tools/resample.py --exact`: 0 doubtful cells.

**Structure.** `measure/mirror.py`: the face folds about column 51 on only 78 % of its white (the eyes 75 %), and a fold
plus its breaks costs 613 runs against 473 plain. Plain transcription.

**Round 1** used woven-rug's process (pixels at 4.8, `effect/pixel-upscale` `export`): 0.934, MAE 0.0037.

**Which shrink?** The region misses sat only in near-black border blocks, where the JPEG's black (0.28 / 255) becomes
ΔE 0.03 through OKLab's cube root. The edges were softer than the reference's (0.677 against 0.729).
`measure/shrink_test.py` exported the cells at 5, 10 and 20x and shrank them with Pillow's five filters:
- **Alita:** bicubic from 10x, 0.0024 (ramps 1.40 px against the reference's 1.44); the tent, 0.0037 (1.56 px).
- **The rug, same test:** bilinear (the tent) 0.0097, equal to its capture; bicubic 0.0108.

So sites differ, and the shrink is a measurement. **New kernel `export-cubic` in `effect/pixel-upscale`**: each cell's
exact share of Keys' kernel through its closed-form integral (a piecewise quartic), support 2 `radius`, the limit of a
bicubic shrink of a big export.

**Round 2:** 0.941, MAE 0.0026 (scale 0.946 → 0.993, edges 0.971 → 0.987). compare.py lists no deltas above its
thresholds.

**What is left.** The reference's luma table is libjpeg's quality-80 table exactly, and encoding our capture at quality 80
takes the error to 0.0021. compare's colour (4 levels against 2), palette and region scores measure that JPEG noise.
Gap `jpeg-codec` (3 points): not built, because it would be a second plugin past this box's plugin allowance and changes
nothing by eye.

- **The plugin's change:** additive; the default and the other three kernels are untouched. JS twins `keysCdf` and
  `exportCubicWeights`, WGSL `pu_C` and `pu_ecw`, a radius check (under 0.75 of the scale, so four cells cover the
  support). 2 new tests (10 pass; one caught clamped overshoot, one an exact-limit rounding). DESIGN.md and the summary
  are updated, and `plugins.mjs check effect/pixel-upscale --gpu` passed at 19:01. **Status set from "reviewed" back to
  "checked": please re-review.**
- By eye 98. Label: "the site's bicubic shrink as a process: effect/pixel-upscale's new export-cubic kernel …".

## Lessons for the lane
- **Carried the batch:**
  - `tools/resample.py` for every grid (integer ones through a hand-written `grid.json`);
  - `systems/pixels` as data (`where` with `hypot`; `mirror` and `mirrorY` on one element; `copies` for glyphs);
  - woven-rug's process for the fractional piece;
  - the node proof, which caught nothing because nothing was wrong: every document went to the GPU exact.
- **Misled:**
  - The pilot's verdict named a checker where the cells hold a staggered 75 % dot screen. Read a dither off the cells
    before writing its rule.
  - "Every site shrinks with a tent" (my own shift-1 assumption): measure the shrink with `shrink_test.py`.
  - compare.py's colour and region scores on JPEGs of 1-bit art count the JPEG's edge greys and its noise on black. On
    these pieces 0.94–0.96 is a facsimile.
  - Note left: a section in `library/notes/systems/pixels.md` (integer grids through `resample.py`, structure plus
    breaks, screens as a silhouette plus one rule, quarters, the fold test, which shrink).
- **The lane's remaining pieces:**
  - arena-4351117 (trees, 4 px) and arena-4351135 (the sprite sheet, 3 px): `transcribe.py` with a `structure.json` of
    glyphs and copies.
  - arena-4084237 (the sticker, ~8.6 px, tilted): `pitch.py`, then `shrink_test.py` to choose `export` or `export-cubic`.
  - arena-36922306 (1:1, 700 × 700): `transcribe.py --plain` over the cells, the card frames as structure.
- **Manual lines:**
  - The pixels row of `docs/engine-for-bots.md` could add that `resample.py` reads integer grids through a hand-written
    `grid.json`, and that the shrink filter differs by site.
  - `systems/pixels`'s library summary still says "at integer scale".
  - `capture.mjs` needs `index.html` in the folder (my first capture printed its usage line and stopped): the brief's
    step 3 could say "copy index.html and sketch.js".
- **Refusals (none retried):**
  - From inside a piece's `measure/` folder, `python hair.py ..` was refused: the guard resolves `..` from the project
    root, and `../` paths are a listed refused form. I ran the script the standard way from the project root with the
    piece folder's path, as every other command in the shift.
  - A hook suggested the preview server after edits; the brief forbids the preview tool and the browser, so it was not used.
