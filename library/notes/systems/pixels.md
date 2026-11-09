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
