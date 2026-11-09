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
