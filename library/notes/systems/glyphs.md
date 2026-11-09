# glyphs: a whole character grid as one system (type-as-matter-1, 2026-11-08)

A typed or printed character grid (a line-printer map, typewriter art, ASCII art) is one `glyphs` system, not one per row:
`text` is the rows joined by `\n`, `kerning: false`, and a `box` around the grid's ink (first column's mark to the last
column's, first row's to the last row's). Then:
- **The box keeps the pitch; `letterSpacing` sets the glyph width.** Extra spacing widens the layout, the box squeezes it
  back, so every glyph narrows while the columns stay where they were measured (`letterSpacing: 6` at a 48 px font
  narrowed MS Gothic by a fifth). `lineHeight` does the same for the glyphs' height against the rows' span.
- **Per-glyph overrides carry what a machine does unevenly**: `glyphs: [{ offset: [dx, dy] }, …]`, one per ink glyph in
  order (spaces and line breaks skipped). A line printer's paper feed (rows 9.0-11.1 px apart) is each row's distance from
  a straight line through the baselines; a slight skew is a dx per row; each strike's jitter is the cell's ink centroid
  against its character's mean. Thousands of overrides cost nothing at draw time.
- **`opacity: 0` keeps a glyph's place**: a mark the face draws wrong (the printer's square full stop, its oblique #) is
  drawn by a `shape` system at the cell's ink centroid, and its glyph stays in the text invisible, so the monospace
  frame and the box fit do not move.
- A grow of −0.3 px breaks a thin face's strokes at 10 px (MS Gothic's 0 fell apart); −0.12 thins without breaking.
- Faces with a plain zero here: MS Gothic (thin monospace gothic), Lucida Console (heavy), Courier New (serif). Consolas
  slashes its zero.
`recipes/type-ascii/line-printer-map.json` and its `transcribe.py` (reads the grid off a scan by k-means over the cells)
and `build.py` (writes the document) are the worked example.

# glyphs: pick the stand-in face letter by letter, by each letter's own error (flat-editorial-2, 2026-11-09)

When no installed face is the original, one face per word is a guess; one face per **letter**, chosen by measurement, is
not. Give every big letter its own system and its own measured box (`tools/boxes.py … boxes`), capture once per candidate
face, and score each letter's box by the mean absolute difference against the reference (a few lines of numpy over the
boxes plus a 3 px margin). Keep, per letter, the face with the lower error. On the Kab/Usine poster (arena-179933) the
heavy grotesque lowercase came out **Arial Black** for t a k n r m a (errors 25-34 where Impact gave 33-44: a squeezed
Arial Black keeps the original's long crossbars and big arms), **Impact** for o, l and the digits 1 9 4 (Bahnschrift's
condensed 9 was 63 against Impact's 26), **Bahnschrift condensed 700** for the 0. Then weight each letter with `grow`
from one stem measured on both (`boxes.py … line h`): with a box, `grow` g changes a stem of share s of the letter's width
W to s·(W − 2g) + 2g, so g = (target − s·W) / (2(1 − s)); a face whose stem share is far off (Impact's t, s ≈ 0.64) cannot
be grown into the original, change the face instead. Overall 0.939 → 0.967, region 0.775 → 0.901.

A letter no installed face makes is a shape: the poster's ultra-condensed O (sides 13.3 px, top and bottom 10.4 px, a
3.2 : 1 box) is two `capsule`s, the outer one black and the counter in the paper colour, both measured by `line h` / `line v`
crossings (`sketches/editorial-poster/179933-talk-normal`). Squeezing a wider face's O into that box keeps its horizontals
twice too thick (21 px), and no `grow` fixes a ratio.

# glyphs: an italic is a skew, so set it upright and shear it (flat-editorial-2, 2026-11-09)

A box fit stretches a glyph to its box, so an **italic face** fitted to a taller box than its own proportions leans
less: on arena-179934 Arial Narrow Bold Italic fitted to TALI's letters leaned 0.12 px per px where the poster leans 0.236
(13.3 deg). Measure the lean on two rows of a stem (`boxes.py … line h`), unshear each letter's box by arithmetic
(upright x = x + slope · (y − top)), set the letters upright into a layer, and slant the layer with plugin `effect/shear`
in a `finish` (`"post": [["shear", { "skew": [-13.28, 0], "origin": [0, top] }]]`): the slant is then exact whatever
the box. A word whose baseline climbs with upright stems (BAM! on the same poster) is the vertical skew,
`"skew": [0, -13.28]` about its first stem. `recipes/editorial-poster/tali-bam.json` does both.
