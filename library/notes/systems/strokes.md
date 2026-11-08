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
