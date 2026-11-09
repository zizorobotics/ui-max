# pixels: fractional scales, checking a document in node, a fold and a repeat (pixel-craft-1, 2026-11-09)

**A fractional scale works.** `scale: 2.733831` and a fractional `origin` are accepted: the fragment shader maps every
document pixel to the art pixel holding its centre (`floor((doc + 0.5 - origin) / scale)`), so cells come out 2 or 3 px
wide exactly where an upscale put them. A picture posted at 1080 wide (Instagram) is usually a whole-art upscale: read the
pitch per axis off the picture (`sketches/pixel-1bit/4351174-woven-rug/measure/pitch.py --ref arena-<id> --out
<piece>/measure`: a periodogram of the sub-pixel 0.5 crossings; R near 1 is a clean grid) and the cells
(`resample.py --dir <piece>/measure --exact`: each cell read over the middle half of its span, cut at 0.5, doubtful cells
counted). The rug's pitch was 1080 / 395 across and 1200 / 439 down.

**One scale for both axes.** A sprite has one `scale`; when the axes differ (2.73418 and 2.73349), use the mean and accept
the drift (here under 0.15 px at the far edges). `effect/pixel-upscale` takes `[sx, sy]` and reads the cells per axis, so
after it the drift is gone from the picture.

**Check a document against the cells in node, before any capture.** `pixels.js`'s rasterizer is pure JS: stub the
WebGPU enums first (as `tests/unit/systems.test.mjs` does: `GPUBufferUsage`, `GPUTextureUsage`, `GPUShaderStage`,
`GPUMapMode`), then `await import('lib/engine/pixels.js')` and `buildPixels(doc.systems.<name>)`; each sprite comes back
as `{ w, h, x0, y0, frames: [Uint8Array] }` of colour slots (1 ink, 2 paper, 0 nothing). The rug's
`measure/raster.mjs` counts art pixels that differ from the transcription: every structured version of the document was
proved exact (0) this way, at no GPU cost.

**Say a woven or tiled piece as a fold, a repeat and breaks.** An element's `mirrorY` paints the element and its image
(the sprite's own `mirrorY` copies everything past the axis afterwards and would wipe corrections: use the element's).
`copies: [[0, 90], [0, 180], [0, 270]]` repeats a block. Then two run lists, one ink and one `"color": "paper"`, fix what
the hand changed: compute them as the difference between the cells and what the fold and the repeat paint. Test the
structure band by band before choosing (the rug's `measure/motifs.py`: best mirror axis, best move, periods per column
band): the rug folds on the left and repeats every 90 rows on the right; a fold over the whole width put the right
part's checker one row off.

## Structure first, then the breaks; screens, quarters, and which shrink (pixel-craft-2, 2026-11-09)
**Integer grids through the same tools.** `tools/resample.py` reads an integer grid too: write `measure/grid.json` by
hand (`{"ref": "<the reference's path>", "x": {"pitch": 4, "phase": 0}, "y": {"pitch": 4, "phase": 3}}`) and run it with
`--sx 4 --sy 4 --ox 0 --oy 3 --scale 4 --origin 0 3`. Its redraw counts the strips outside the cells as white: on a black
ground those are the background, not a miss (the pilot's 2,240 "different" pixels were its four partial rows).
**Say the structure, let a script add the breaks.** `sketches/pixel-1bit/4351120-howling-beast/measure/transcribe.py`
takes `measure/frame.json` (the document without its drawing) and `measure/structure.json` (glyphs with copies, rules,
mirrored quarters), paints the structure in the engine's own rasterizer (`raster.mjs` in the same folder, any pixels
system, white on black or black on white), and appends two run lists, the ink and the paper the structure does not say;
then proves the whole document (0 art pixels differ). `--plain` transcribes everything. A structure element that paints a
wrong cell shows up as a paper break, so "0 paper breaks" means the structure is exact.
**A dither region is a silhouette plus one rule.** A screen clipped to a drawn region (the pilot's hair): its silhouette as
solid runs, then the screen's minority cells as one `where` rule in the other colour over the silhouette's bounding box
(outside the silhouette they land on ground or under the transcription painted later). Read the screen off the cells
before writing the rule: the verdict's "(x + y) % 2 checker" was a 75 % staggered dot screen, `y % 2 == 0 && (x + y / 2)
% 2 == 1` (bayer at 75 % puts the dots on a square lattice instead). The region falls out of the cells: every 4 x 2 window
whose eight cells all match the screen (`4351166-pilot-portrait/measure/hair.py`; solid windows never match).
**Mirror and mirrorY on one element give four images:** a rounded frame is one quarter (the pilot's: rows 5-9 the corner,
10-62 the side, `mirror: 69.5, mirrorY: 62.5`). A ring is a distance rule: `where: "abs(hypot(x - 78, y - 39) - 3.9) <
0.4"` was exactly the beast's moon. Glyphs that repeat (pips, binary digits) are one element with `copies`.
**Not every face folds:** test before you fold (`4351190-alita-stare/measure/mirror.py`): at 78 % agreement a fold plus its
breaks cost 613 runs against 473 for the plain transcription.
**Which shrink a site used is a measurement.** `4351190-alita-stare/measure/shrink_test.py <piece>` exports the cells at 5,
10, 20x and shrinks them with Pillow's filters: the Instagram rug is the tent (`effect/pixel-upscale` `export`), pxlflx's
480 px post the bicubic (`export-cubic`, 0.0026 against the tent's 0.0037, edges 1.40 px against the reference's 1.44).
What is left after that is the site's JPEG (quality 80 on 4351190: `measure/jpeg_test.py` reads the reference's tables):
compare.py's colour, palette and region scores count its edge greys and its noise on black; nothing in the library
encodes a JPEG yet (gap `jpeg-codec`).
