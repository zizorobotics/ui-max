# strokes: a colour per point (noir-line-1, 2026-11-08)

An explicit path item takes one colour per point, multiplied into the system's colour and interpolated along the line:
```json
"paths": [{ "points": [[214.2, 160.1], [215.0, 163.0], …], "colors": ["#1e2cff", "#2131ff", …] }]
```
(`'#hex'` sRGB or `[r, g, b(, a)]` linear; the alpha scales the pen's opacity there.) That is how a strand coloured by its
age, a streak that cools along its length or a gradient wire is drawn today: compute the points and their colours in a
script and write them into the document (`recipes/particle-matter/strand-ring` does it for 30 strands, 8631 points).

What does not work: **generated** paths (`generate: [{ shape: … }]`, plugin generators too) lose per-point colours, because
`collectPaths` builds them without `colors` (lib/engine/strokes.js, the `generate` loop). A generator that returns
`{ points, colors }` is drawn in one colour. Until the engine passes them through, colour along a generated path means
writing the generator's points out as explicit `paths`.

# strokes: a printed line drawing, traced and redrawn by one pen (flat-editorial-1, 2026-11-08)

When a reference is many small line drawings (pattern tiles, a diagram, an engraving's outlines) and authoring them one by
one would take hours, trace the drawing's centre lines and let one pen redraw them: `python
recipes/line-geometry/hundred-patterns/trace.py <image> <piece>/lines.path --exclude <type boxes> --blobs <piece>/knots.png`
(`--dark` for dark lines on light paper). It thins the ink (tools/hand.py's thinning and skeleton graph), pulls every chain
to the line's sub-pixel centre, snaps sharp corners to where the two sides' lines meet, and prints the pen width (ink area
over length). Then one system draws all of it, with the file's text as SVG path data:
```json
"lines": { "type": "strokes", "svg": ["file:lines.path"], "width": 3.0, "join": "miter", "cap": "round", "blend": "max", "color": "#fff" }
```
`"join": "miter"` keeps traced squares square (a round join re-rounds every snapped corner). Knots wider than ~6 px (fan
tips, acute junctions) leave holes between centre lines: `--blobs` writes their own coverage as an RGBA mask for an image
system in the same layer. 2420 chains, 75 700 px of line draw in 0.02 ms. The geometry is the reference's: record it as
`source`. `recipes/line-geometry/hundred-patterns.json` is the worked example (0.967).
