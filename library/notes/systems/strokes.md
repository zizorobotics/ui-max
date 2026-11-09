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

# strokes: a mesh of crossing straight lines is not a skeleton (paper-ink-2, 2026-11-09)

flat-editorial-1's trace (tools/trace.py, two sections up) fails on hairlines that cross every few pixels (Xenakis'
Pithoprakta graph, arena-195585): the thinned
mask of a dense mesh is one connected blob whose skeleton is a web of cells, not lines (it scores 0.795 on ink in the right
places, and looks wrong). Find straight segments instead: `recipes/score-diagram/graph-glissandi/measure/segments.py`
(numpy + scipy only: a bank of 9 px line filters every 3°, the ink pixels grouped by their best orientation into thin
groups, each fitted by its principal axis, then grown along its own line while the ink stays on it and off its sides
(crossings darken the sides too, so knots stop it), duplicates suppressed, collinear pieces joined, graph rules dropped).
It finds the lines the eye can follow but only half the ink: where lines pile into knots, throw a seeded cloud of
segments where the scan still holds ink the found ones do not (a deficit at σ 3 with the graph's rules masked out), each
with the slope and length of a found segment nearby, until about three quarters of the deficit is filled (the raster
estimate prints lighter than paper + blur do: fill to 0.12 was 1.28× too dark). Draw each found segment at its own ink
(mean darkness × 1.2, at least 0.5) and the fill at 0.55, a 0.9 px pen. 0.840, region 0.796.

# strokes: a path's motion is R S, and a turn about an axis in the picture is not (op-warp-2, 2026-11-09)

`each` (and an item's) `rotate` and `scale: [sx, sy]` place a path as p' = origin + offset + R·S·(p − origin): the scale
first, in the path's own axes, then the turn. So a path can be a turned, stretched rectangle but never a sheared one. A
flat thing turned by θ about an axis in the picture plane at angle φ (a window slat, a card, a coin seen tipping) projects
as R(φ)·diag(1, cos θ)·R(−φ), which shears it. Draw it as the rectangle with the same long edge and the same area:
`rotate = atan2(b, a)` (degrees), `scale = [sqrt(a² + b²), |cos θ| / sqrt(a² + b²)]`, with a = cos²φ + cos θ sin²φ and
b = (1 − cos θ) sin φ cos φ; three formulas over i, one noise call per field each (`recipes/line-geometry/slat-currents.json`,
1000 slats on a 20-column grid: col = mod(i, 20), row = floor(i / 20)). Two traps there:
- **cos is even.** A turn that swings about 0 (θ = A sin 2πt) squashes twice a loop, so every slat beats at twice the loop
  and the motion reads double speed (compare's motion 0.64): swing it about a static offset per path (θ = θ₀(col, row) +
  A sin …) to bring the once-a-loop beat back (0.84).
- **Shared edges double the ink.** Slats that touch at rest drawn on the same line make 2 px pens read as one heavy line:
  inset each path half a pixel (neighbours' edges side by side) and thin the pen (1.2 px against the measured "2 px").

# strokes: dashes as a vector tool lays them (noir-line-2, 2026-11-09)

Dashed lines exported from a vector tool (the diagram plates of `collection/arena/diagrams-without-context`) are rarely a
plain repeat: "align dashes to corners and path ends" stretches the pattern so a circle holds a **whole number of periods
per quarter** with a dash **centred on each quarter point**, and an open line starts and ends on a whole dash. So one
nominal 8 / 8 pattern measures 16.52, 16.01, 15.66 and 16.17 px on four circles of one plate. Read it, don't guess it:
coverage sampled along the fitted line, every run's start and end in arc length (`recipes/score-diagram/two-pins/measure.py`,
`runs_along`), then
- a circle: n = round(quarter / measured period), P = quarter / n, d = P × (measured dash / measured period); a closed path
  that starts at 0 degrees with `dash: [d, P - d]` and `dashOffset: d / 2`. `dashOffset` is the pattern's position at the
  path's start (`ph = s + dashOffset` in `dash_sd`), as in SVG, so d / 2 starts the path in the middle of a dash;
- an open line: from the first dash's start to the last dash's end, P = (L - d) / (n - 1), offset 0;
- an arc cut by a frame: start the path at the frame and carry the full circle's phase: `dashOffset = (d / 2 - s) mod P`,
  s the arc length from the path's start to a quarter point.
`dash` and `dashOffset` belong to the system, not the path item: one system per differently stretched line (a plate with
ten dashed circles is ten small systems, 0.001 ms each). Measured with integrated coverage, a 2.17 px dashed pen beside a
2.67 px solid one is the plate's own, not a rendering difference.
