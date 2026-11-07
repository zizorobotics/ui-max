# Bot 02: paper & ink (2 of 2), 42 references

Research only, 2026-11-07. One file per reference in `items/arena-<id>.json` (`"bot": 2`). One trace written:
`traces/arena-35657371.json` (the slice's only gif). No GPU tool, no browser, no git writes. The shell guard refused nothing.

## Counts

| verdict | refs | share |
|---|---|---|
| now | 8 | 19 % |
| close | 21 | 50 % |
| partly | 12 | 29 % |
| not-yet | 1 | 2 % |

**Mean expected score: 62.0** (by eye, 30-minute build). Confidence: 1 high, 24 medium, 17 low. Level: recipe 1,
foundation 38, inline 3, plugin 0.

By vibe. Every reference has paper & ink first, so the rows below count any vibe tag:

| vibe tag | refs | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| paper & ink | 42 | 8 | 21 | 12 | 1 | 62.0 |
| op & warp | 5 | 2 | 3 | 0 | 0 | 73.6 |
| flat editorial | 5 | 1 | 3 | 1 | 0 | 66.6 |
| type as matter | 3 | 0 | 0 | 2 | 1 | 38.3 |
| colour bloom | 2 | 0 | 0 | 2 | 0 | 48.5 |
| 1-bit & stipple | 2 | 0 | 1 | 1 | 0 | 50.0 |
| dust & smoke | 1 | 0 | 0 | 1 | 0 | 38.0 |

By family, and by the groups that matter in this slice:

| group | refs | mean | note |
|---|---|---|---|
| score-diagram | 25 | 67.8 | now 7, close 14, partly 4 |
| line-geometry | 4 | 72.5 | arrows cover, typewriter city, two counted lattices |
| particle-matter | 4 | 57.0 | the three DRAW2 thread drawings (63) and a macro gif (38) |
| zine-flyer + xerox-print + chroma-field | 8 | 41.8 | demoscene papers, a collage, a photo of a score |
| Cardew's Treatise pages (6) | 6 | 78.0 | primitives on a page; one dense page (78462) at 60 |
| printed diagrams with labels (10) | 10 | 70.4 | the labels are the work |
| demoscene papers (6) | 6 | 39.5 | figure drawings and graffiti letters are content |

## Top gaps (items × points)

The slice is capped by **reading the reference into data**, not by the engine. Line art, flat marks and labels are
all things the engine draws exactly; what costs the 30 minutes is measuring hundreds of them.

| # | gap (tag) | kind | refs | points | smallest addition |
|---|---|---|---|---|---|
| 1 | `line-art-vectorize` | tool | 12 | 94 | the pixelgrid.py of line art: skeletonize a clean drawing, fit lines, circular arcs, ellipses and polylines with widths and ink level, follow each stroke through crossings, print them as strokes items. hand.py's centre-line tracer is most of it. |
| 2 | `figure-drawing` | content | 6 | 84 | a contour-and-tone tool turning drawn ink into editable strokes plus a tone layer to stipple or hatch (the traced-silhouette route the manual gives for letters, applied to figures). Whether that counts as recreation is the user's call. |
| 3 | `fluent-letterforms` | content | 5 | 71 | template letters in unit space for graffiti / wildstyle / outlined display styles, or the same contour tool. A blackletter face for the Hardline sticker. |
| 4 | `shape-transcription` | analysis | 3 | 28 | boxes.py shapes: per mark, a polygon / lens / circle fit with filled share, printed as shape items (Donatoni's 85 shards, Stegall's field, the spindle score). |
| 5 | `photo-content` | content | 5 | 27 | the DRAW2 trio can use a heavy blur of the reference as its colour source; the cloud sky and two painting photos stay stand-ins. |
| 6 | `tiny-writing` | content | 7 | 22 | a "texture of writing" mode: the hand style writing seeded pseudo-words at a size and slant along a path. |
| 7 | `joined-script` (hand slips) | content | 6 | 19 | mostly: capture the test hands again with more lines (F→L in the Disney hand, S→C in the vote sheet, 9 of 25 lines in Karpow). |
| 8 | `pencil-grain` | engine | 3 | 18 | strokes `grain` from the hand's recorded `pen.grain` (crayon, graphite): coverage broken by a paper-tooth noise. |
| 9 | `image-sampled-color` + `wander-paths` | engine | 3 | 31 | strokes `colorFrom: "@image"` and a `wander` generator (momentum random walks whose turn and density read a layer): the DRAW2 trio as data, no script. |
| 10 | `region-trace` | tool | 2 | 16 | contours of a tone region as polygon rings for hatch / shape (Kayn's spires, the No-Stop City river). |

Then: `text-on-path` (3 refs, 14: labels along arcs and curved arrows), `ocr-labels` (2, 14), `line-bundle` (3, 11: a
ribbon of parallel lines offset from one spine, three Treatise pages), `wet-wash-texture` (1, 10: salt blooms and
granulation in `paper`), `rotated-box-measure` (2, 9), `depth-of-field` (1, 8: there is no dof pass in lib/engine),
`brush-gesture` (1, 8). The transcription tools together (rows 1, 4, 10, `ocr-labels`, `rotated-box-measure`,
`line-web-transcription`, `rule-reading`) account for 23 mentions and about 170 points across the slice.

## Build these first

1. `arena-670775` four elements, 86, high: the recipe `four-elements-written` is this reference.
2. `arena-78464` Treatise p. 75, 84: one spine, ~20 jogging polylines, circles, staves.
3. `arena-2078931` Treatise ovals stretching into an arc, 82: turned ellipses, a hatch-gridded circle, staves.
4. `arena-674134` Penrose diagram, 82: the grid is a known formula (atan of t ± r); Arial labels on boxes.
5. `arena-78459` Treatise porthole, 82: two circles, `{bass}` `{flat}` in the lettering, brackets, staves.

Next at 80: `arena-2079155` (the flaring bundle, a formula), `arena-2634235` (30 arrows on orange stock),
`arena-78465` (a four-line ribbon over a circle). A Treatise recipe from the first of these would carry the other five
pages (same staves, pens and paper).

## Not recreation material

- `arena-35657371`: macro footage of a real surface (a focus pull over ink bursts). A process can give the family;
  the surface is the subject, and the engine has no depth of field.
- `arena-2226742`: a photograph of a booklet on a music stand; the score is printed over a cloud photograph, which is
  what the picture is.
- `arena-704954`: a typeset reference sheet (four columns of chess moves): recreating it is retyping ~250 tokens.
- `arena-4083588`: a private letter, a page of pencil handwriting on a letterhead: writing it again is transcribing
  correspondence; only the letterhead is design.
- `arena-4083603` (and largely 4083586, 4083587, 4083590, 4083595): authored graffiti and cartoon drawings by named scene
  artists. The engine can lay their ink, hatching, stipple and nets; the drawings themselves could only be traced,
  which is copying. Scored honestly as stand-ins (30-47).
- `arena-6854185`: the chart is lettering and arrows (good material), but its spot drawings are Disney characters:
  stand-ins only.

## What in the manual or brief was unclear, wrong or missing

1. **The brief's analyze command writes into `collection/`.** `tools/analyze.py` ignores `-o` for an `arena-<id>`
   target (lines 492-504: an id goes to the manifest loop, which always writes `<item dir>/trace.json`; `-o` is read
   only for a file-path target). I ran it on the original's path instead:
   `python tools/analyze.py collection/<dir>/original.gif -o research/feasibility/traces/arena-<id>.json` (same trace,
   without id / family / role). Seven untracked `trace.json` files appeared in `collection/` between 21:54 and 21:55
   today, almost certainly from other research bots following the brief:
   `creative-coding-1529913592/1890062-…-gif`, `generative-design-history/981117-a-simple-flexible-system`,
   `generative-grn2fc5wch4/162609`, `glitch-6l4oe1s6un0/1005854-…-gif`, `graphic-notation/195583-url-1-gif`,
   `graphic-scores-2/179929-sh-gif`, `graphic-scores-2/179932-zg-gif`. No tracked trace was modified (git status shows
   only `??`). I did not touch them; the integrator should decide whether to delete them and fix the brief or `-o`.
2. **Fonts.** The manual's list omits Times New Roman (the four-elements recipe uses it), Courier New (typewriter
   labels: the wormhole diagram), Segoe UI Symbol (Unicode chess figurines and ●▲■) and any blackletter. Python cannot
   list system fonts under the guard; a one-line way to list installed faces would save guessing.
3. **Strokes options the manual does not say.** `dash` is per system, not per path (solid, dashed, dotted and dash-dot
   lines need one system each: the Huber moon, the Personae chart). A dotted line is a dash with ~0.1 px on and round
   caps. Arrowheads take `arrowSize`, `arrowAngle` and `arrowFill` (strokes.js), the manual shows only `arrow: "end"`;
   there is no arrowhead partway along a path.
4. **Shapes cannot take pattern fills**: only collage layers and `scatter` can. For a ruled or stippled fill inside an
   arbitrary outline the route is `hatch` with `polygon` (or a `finish: stipple` over a soft layer); say so under Shapes.
5. **Test hands are not surfaced.** Four references in this slice have captured hands in `hands/tests/`
   (`disney-chart` 6854185, `hope-votesheet` 4083595, `karpow-pencil` 4083588, `less-is-more-crayon` 2169165). The
   slice entries and the manual's by-vibe notes do not mention them; a build bot should be told.
6. **Verdict scale.** No rule for "every primitive exists but there is too much to place in 30 minutes" (the dense
   Treatise page 183, Donatoni's 85 numbered shards). I used `close` at 60 and named the transcription tool as the gap.
7. The slice lists two frames for a 48-frame gif (the collection keeps a sample); timing came from the trace.
