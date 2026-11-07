# Bot 06: noir line (37 references)

Research only, no GPU. One file per reference in `items/arena-<id>.json` (`"bot": 6`). New traces for the five gifs that had
none: `traces/arena-1417254.json`, `arena-2315128.json`, `arena-2674148.json`, `arena-271317.json`, `arena-3119740.json`.

## Counts

| verdict | references | mean expected |
|---|---|---|
| now | 17 | 88 |
| close | 11 | 65 |
| partly | 7 | 48 |
| not-yet | 2 | 18 |
| **all** | **37** | **70** (2581 / 37 = 69.8) |

Level that covers it: recipe 2, foundation 24, inline 10, plugin 1. Confidence: high 11, medium 13, low 13.

**Per vibe.** Every reference in the slice has noir line as its first vibe, so the whole slice is one row: 37 references,
17 / 11 / 7 / 2, mean 70. Split by the second vibe the idea names:

| group | n | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| noir line only | 22 | 14 | 2 | 5 | 1 | 74 |
| + op & warp | 2 | 1 | 1 | | | 82 |
| + flat editorial | 2 | 1 | 1 | | | 79 |
| + 1-bit & stipple | 1 | 1 | | | | 80 |
| + type as matter | 3 | | 3 | | | 63 |
| + scan & relief | 1 | | 1 | | | 62 |
| + colour bloom | 2 | | 1 | 1 | | 60 |
| + dust & smoke | 1 | | 1 | | | 60 |
| + chrome & bevel | 2 | | 1 | 1 | | 51 |
| + paper & ink | 1 | | | | 1 | 15 |

The slice splits in two. **The diagram plates** (the "diagrams-without-context" series: 14 historical diagrams redrawn as
white lines on black, 1200², each with a three- or four-line printed caption) are all `now`, mean **88.5**. They are
geometry a bot measures or computes, plus a caption set in a stand-in face. **The other 23** (renders, wireframes,
simulations, gifs, figurative drawings) have a mean of **58**. That is where the gaps are.

## Top gaps (summed points; items × points per item)

| # | gap (tag) | items | points | kind | smallest addition |
|---|---|---|---|---|---|
| 1 | `typeface-missing` | 14 | 42 | content | a document `fonts` key that loads a font file with FontFace (and awaits `document.fonts.load`) before glyphs build, plus one bundled open-licence grotesk (Inter or similar) for the plates' captions. The repo has no font files today. |
| 2 | `line-art-capture` | 1 | 40 | tool | `tools/lines.py capture arena-<id> --out lines.json`: hand.py's centre-line tracing applied to a whole white-on-black line drawing, giving strokes paths with the measured pen width. The patent-figure sheet goes from ~38 to ~80, and every figurative line drawing in the collection gains. |
| 3 | `mesh-import` | 1 | 30 | engine | an OBJ/PLY loader into `ctx.mesh` and a document system that takes a mesh file, plus one public-domain bust scan. Pairs with `edge-lines` (10): a Sobel post step on depth and normals. |
| 4 | `wire-surface` | 2 | 18 | engine | a world-space strokes generator `surface` (a formula or a heightfield layer, u/v line counts, jitter, light per point, a depth pre-pass for hidden lines, drivers on its parameters so it can deform over the loop) |
| 5 | `volume-fluid-3d` | 1 | 15 | engine | SPH pressure and viscosity rules on the particles' neighbour grid (`density` exists) plus a surface-lines draw mode |
| 6 | `depth-of-field` | 1 | 12 | engine | a `dof` post step reading depth (strokes and particles writing depth), or a documented focus-band blur (tilt-shift) |
| 7 | `colour-along-path` | 3 | 11 | engine | `colorAlong` / `opacityAlong: { stops }` on any strokes path or generator (per-point `colors` exist, but only on hand-listed paths) |
| 8 | `marks-to-data` | 2 | 11 | tool | a boxes.py mode that writes measured marks as document items: boxes as shape rects or dots, straight marks as segments with their arrowhead end |
| 9 | `motion-tracking` | 1 | 10 | analysis | `boxes.py track`: fit circles or follow marks across a gif's frames and print keys per element |
| 9 | `notation-transcription` | 1 | 10 | content | a reader that lists note heads and accidentals with their staff step |
| 9 | `glyph-outline-geometry` | 1 | 10 | engine | a `glyphPoints` generator (or glyphs `output: "contours"`): a letter's outline and interior as points or paths |
| 12 | `hull-outline` / `pen-gesture` / `flow-fit` | 1 each | 8 each | engine / engine / analysis | a `hull` strokes generator over moving circles; movement (sigma-lognormal dots) on any path, not only on text; a per-region orientation measure that a curl field can be fitted to |
| 15 | `drainage-flow`, `cloth-sim` | 1 each | 6 each | engine | a `downhill` particles rule; a `cloth` system whose rows and columns feed strokes |
| 17 | `pixel-snap`, `height-collide`, `hand-loops`, `world-arrows`, `vector-glyphs`, `sdf-clip-caps`, `iso-contours` | 1 each | 3–5 | engine | see the items |

Not counted as fixable: `video-footage` (1 item, 40 points; arena-5684412 is film of a plotter).

One thread runs under gaps 4, 12 and 15: **line geometry that changes every frame, as data**. Documents hold strokes
paths as static lists that can only be offset, turned, scaled or trimmed per path. A wire sheet that refolds, a hull
that stretches and a cloth that settles all need a code piece that calls `set({ paths })` each frame. Together those
gaps touch 4 references and about 32 points.

## Five to build first

1. `arena-50121193` (93): five equal-area Gaussians on one baseline, computed from five measured peak heights.
2. `arena-24977579` (92): a wave and a barcode. One `boxes.py line h` across the bars gives every bar's x.
3. `arena-24977581` (92): a filled core and hairline rings. One `line h` through the centre gives every edge.
4. `arena-29235038` (92): the thousand-cell cube in oblique projection. Four corners and one offset define it.
5. `arena-24914941` (91): a dashed sphere with solid axes. The pen is measured: 2.26 px, #dcdcdc on #000000; caption cap height 19.8 px.

Build one plate first and keep it as a **diagram-plate recipe**: a black 1200² frame, a 2.3 px #dcdcdc pen with
`gamma: "srgb"`, and the caption as glyph lines on measured boxes. The other 13 plates are then each a geometry swap
(~88 each). `arena-841677` is already a recipe (`ring-wave`, 94): it is the noir line calibration reference.

## Not recreation material

- `arena-5684412`: video of a pen plotter on a desk. It is footage, and the drawing is a small part of the frame. The
  plotted contour globe alone would be an easy 80+ piece if taken as its own reference.
- `arena-271317`: a turning 3D scan of one particular bust. This is not material until the engine can import a mesh and
  a scan exists; the edge-line rendering itself is a process the engine could add.
- `arena-1173650` (partly): figurative patent drawings of hands and people. These are only recreation material with a
  line-art capture; a bot drawing them from scratch caps near 40.

## What in the manual and brief was unclear, wrong or missing

1. **Brief step 2 is wrong for arena ids: `analyze.py arena-<id> -o <path>` ignores `-o`** (tools/analyze.py lines
   492–502: `-o` is honoured only for a file-path target). It writes `trace.json` into the collection folder. I hit
   this once, on arena-1417254. I moved that new, untracked file to `traces/arena-1417254.json`; the item folder is back
   to its prior state (only the other session's untracked idea.json is there). For the other four gifs I passed the
   file path instead: `python tools/analyze.py collection/<dir>/original.gif -o research/feasibility/traces/arena-<id>.json`,
   which honours `-o`. Seven other untracked `trace.json` files sit in `collection/` now (1890062, 981117, 162609,
   1005854, 195583, 179929, 179932). They are not in my slice and I did not touch them. `git status` shows no tracked
   trace modified.
2. The analyzer's staves detector fires on non-scores: grid walls, labels and rivulets in 4 of my 5 new traces
   (1417254, 2315128, 2674148, 3119740). Its strokes measure collapses on dense meshes: on 2031053 it reports
   line_likeness 0.06 and a "width" of 42.8 px.
3. Transparent gifs show a white ground in the extracted frames (2674148), while the trace says `dark_background: true`.
   A bot should check the trace before believing the frame.
4. Things the code supports but the manual does not say:
   - per-point `colors` on strokes paths;
   - `set({ paths })` rebuilds geometry (the manual's "nothing is rebuilt" reads as if geometry can never change);
   - arrowheads are silently skipped for `space: "world"`;
   - pen-speed `dots` exist only inside the `text` generator.
5. `sketches/line-geometry/406-dot-swirl` is a code piece made for arena-177496. It has no score and does not appear in
   `recipes.mjs list`, so a build bot will not find it.
6. Verdict for a recipe built on the reference itself that scores 60 by eye (arena-2886122, `glossy-lattice-cube`): by
   definition it is `now`, by score it is `close`. I used the score.
7. The noir line entry under "By vibe" names only the ring recipes. The biggest group in this slice (printed diagram
   plates with captions) borrows its caption method from flat editorial's `kunst-tunnels`. The manual could say so.
8. The shell guard refused a read-only Python one-liner that tallied my item files ("system administration command").
   I did not retry it. The counts above come from my own records; Grep confirms all 37 files carry `"bot": 6`.
