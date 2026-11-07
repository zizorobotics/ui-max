# Bot 05: flat editorial (37 references)

Research only, 2026-11-07. One file per reference in `research/feasibility/items/` (all 37 written, `"bot": 5`); traces I
made are in `research/feasibility/traces/` (arena-179929, 179932, 1890062, 195583, 981117).

## Counts
| verdict | references |
|---|---|
| now | 11 |
| close | 17 |
| partly | 7 |
| not-yet | 2 |

Mean expected score **66.5** (sum 2459 / 37). Levels: foundation 30, inline 4, recipe 3. Confidence: high 8, medium 22, low 7.

### Per vibe
Every reference has flat editorial as its first vibe, so the totals above are the vibe's. Split by the second vibe:

| second vibe | refs | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| (none: pure flat editorial) | 18 | 8 | 9 | 1 | 0 | 75.6 |
| op & warp | 5 | 2 | 3 | 0 | 0 | 74.0 |
| toner & grit | 3 | 0 | 0 | 3 | 0 | 43.3 |
| signal & glitch | 2 | 0 | 0 | 1 | 1 | 28.0 |
| type as matter | 2 | 1 | 0 | 0 | 1 | 52.5 |
| chrome & bevel | 1 | 0 | 1 | 0 | 0 | 77 |
| pixel craft | 1 | 0 | 1 | 0 | 0 | 74 |
| dust & smoke | 1 | 0 | 1 | 0 | 0 | 66 |
| colour bloom | 1 | 0 | 1 | 0 | 0 | 62 |
| paper & ink | 1 | 0 | 1 | 0 | 0 | 62 |
| noir line | 1 | 0 | 0 | 1 | 0 | 56 |
| 1-bit & stipple | 1 | 0 | 0 | 1 | 0 | 40 |

By family: score-diagram 8 (mean 76.1: now 5, close 2, partly 1), editorial-poster 12 (72.4: now 4, close 7, not-yet 1),
zine-flyer 5 (57.8: close 3, partly 2), xerox-print 4 (56.0: close 2, partly 2), line-geometry 2 (68), type-ascii 1 (80),
chrome-logo 1 (74), chroma-field 1 (62), particle-matter 1 (60), glitch-signal 2 (28).

The pattern: where the reference is shapes, rules and set type, the engine says it as data (70-93). Points go to three
things: photographs and engravings that are the content, typefaces that are not on the machine, and measuring or
tracing many marks by hand in 30 minutes.

## Top gaps (ranked by points summed over the references they affect)
| # | gap (tag) | refs | points | smallest addition |
|---|---|---|---|---|
| 1 | `photo-content` | 7 | 135 | A public-domain photo pack (old-master details, plants and gardening, interiors, everyday objects) loadable through `images` and one finish. For real people and products (Elpis actors, Moro, the Nike shoe) nothing is appropriate: stand-ins only. |
| 2 | `typeface-missing` | 20 | 93 | Run `fontAvailable` once over the Office and Windows faces (Garamond, Century Schoolbook, Rockwell, Cooper Black, Brush Script MT, Onyx, Old English Text MT, Copperplate Gothic, Yu Gothic, Meiryo, Microsoft YaHei, SimSun) and print the list in the manual; add one Futura-like and one Helvetica-like open face if installing fonts is allowed. Small per reference (avg 4.7), but it touches more than half the slice. |
| 3 | `fluent-letterforms` | 3 | 68 | Make the traced-mask route routine: a contour tracer that turns a lettering region of the reference into a mask file or shape paths (INTERFERENCE, Hitmen, the CJK wordmarks). |
| 4 | `line-tracing` + `shape-tracing` | 3 | 51 | One boxes.py extension: centre lines of a line drawing as strokes paths with per-point pressure (hand.py already traces centre lines for letters), and region outlines as simplified polygons for `shape` with `smooth`. It would also serve gaps 3, `ornament-engraving` (179931) and the Soil headline. |
| 5 | `engraving-figure` | 2 | 22 | A public-domain engraving pack (botanical plates, insects), finished with `onebit` or `stipple`. |
| 6 | `object-tracking` | 2 | 16 | An analyzer mode that tracks N blobs (discs, glyphs) over a gif's frames and prints per-object keys for `per` tables or keys drivers. |
| 7 | `type-shear` | 2 | 12 | `skew: [degx, degy]` on the glyphs block and the image system (shapes already have it); today a shader layer reading a sheared uv. |
| 8 | `shape-extrude` | 2 | 12 | `extrude` on a shape: an oblique sweep `by: [dx, dy]` or toward a vanishing point with walls coloured by facing (both Kamekura posters). |
| 9 | `iso-drawing` | 1 | 14 | A strokes generator for boxes, cylinders and planks in isometric projection with hidden lines (the horoscope page). |
| 10 | `word-box-measure` | 2 | 10 | boxes.py grouping marks into words (one glyphs box per word, reading order). |

Smaller ones, one reference each: `ornament-engraving` 12, `dash-field` 8 (a strokes generator of short segments whose
angle follows a formula of position), `scatter-gradient` 8 (size and density gradients across a scatter, strokes on
shapes), `type-on-path` 6 (a glyphs `path` motion, generalising `arc`), `graph-layout` 6, `motion-trail` 5, `body-text` 5,
`logo-content` 4, `vanishing-point` 4, `cell-grid-read` 4, `tiny-writing` 3, `page-photo` 3, `shape-per-element` 2.

## Five most ready to build first
1. `arena-25070182` (93, high): twelve grey discs each bitten by an equal black disc, hairline outlines. 36 shapes, 3 lines.
2. `arena-1154512` (86, high): the mint slide diagram, circle, four nested boxes, dashed arrow, Arial labels.
3. `arena-195583` (85, medium): radial score, eight tick rulers and about 90 turned squares (script the boxes).
4. `arena-23572437` (84, high): Kamekura's 8 x 8 grid of discs whose centre dots change by ring, on a gold disc.
5. `arena-1506973` (83, high): pitch lines extended into the poster grid, red and blue discs, Cyrillic title.

Already recipes, reuse as they are: `arena-179933` (talk-normal, 90) and `arena-174106` (kunst-tunnels, 88). Next in
line: `arena-484809` (82), `arena-179929` (80), `arena-1890062` (80), `arena-30693521` (80).

## Not recreation material
- `arena-18709806` (18): a TV drama poster whose subject is studio photographs of three real actors. The steal (a glitch
  tear built from stacked paper) is good for new pieces.
- `arena-572625` (25): a portfolio sheet of finished custom CJK logotypes. The content is the letterforms, one design per
  word; only traced masks would bring them back, and that is copying, not process.
- `arena-1385328` (40): Charlesworth's erased front page. Its only image is a news photograph of a real person (Aldo Moro
  held by the Red Brigades). The erasure and layout are reproducible, but the photo should not be fabricated.
- `arena-3541893` (38): a commercial product photo (a Nike shoe) sliced into sliding bands. The slicing is a good recipe
  for new pieces; the shoe is the content.
- `arena-1384972` (72): Kosuth's dictionary entry is a page of text. It is feasible as typesetting, with little process
  beyond the photostat edge.

Borderline: `arena-1385018` (Kruger: the borrowed fresco photo is half the work), `arena-16791528` (photos are about 45 %
of the sheet), `arena-18473613` (engravings are about 40 %).

## What in the brief and the manual was unclear, wrong or missing
1. **The brief's analyzer command does not work as written.** With an `arena-<id>` target, `tools/analyze.py` ignores
   `-o` and writes `trace.json` next to the reference in `collection/` (lines 492-501: `-o` only applies to a file-path
   target). My five runs therefore created five new, untracked files:
   - `collection/arena/graphic-scores-2/179929-sh-gif/trace.json`
   - `collection/arena/graphic-scores-2/179932-zg-gif/trace.json`
   - `collection/arena/creative-coding-1529913592/1890062-bb356f9227c8fc6dd3486b35ab744b2b-gif/trace.json`
   - `collection/arena/graphic-notation/195583-url-1-gif/trace.json`
   - `collection/arena/generative-design-history/981117-a-simple-flexible-system/trace.json`

   No tracked file was rewritten: git shows only untracked files. I re-ran each one in the file-path form
   (`python tools/analyze.py collection/<dir>/original.gif -o research/feasibility/traces/arena-<id>.json`), and the right
   copies are in `traces/`. I tried to delete the five stray files, but the shell guard refused (it read `-Confirm:$false`
   as a variable file target). Per the rules I did not retry, so they still need deleting by hand. Two more strays from
   other bots are there too: `collection/arena/generative-grn2fc5wch4/162609/trace.json` and
   `collection/arena/glitch-6l4oe1s6un0/1005854-tumblr-oolvgyc1t61qzuq4lo1-500-gif/trace.json`. Fix the brief to the
   file-path form, or make analyze.py honour `-o` for ids.
2. **Fonts are under-documented.** The manual lists a few display faces, but Office faces are evidently installed (Century
   Gothic and French Script MT come with Office), so Garamond, Rockwell, Century Schoolbook, Cooper Black and others
   probably are too. It says nothing about Japanese, Chinese or Cyrillic faces, which 7 of these 37 references need.
   Neither research bots (no browser) nor Python (shell guard) can check, so one printed list would settle it.
3. **Type features exist in text.js but are not in the manual:** `align: "justify"`, per-glyph `glyphs` overrides in a
   document, and `outline` with `fill: 0` for outline type. `arc` appears only inside a code comment. Two type features
   are missing altogether: skew for type (shapes have skew; glyphs and image systems do not) and type along a path or
   spiral.
4. **Shapes have no per-element formulas.** Strokes have `each` / `per` formulas; shapes do not. So "blocks as shape
   data" cannot animate 80 shapes one by one without 80 drivers. Strokes dots and circles are the workaround
   (arena-1890062).
5. **Measuring is the flat editorial bottleneck** (the calibration says half the time). boxes.py gives per-mark ink
   boxes, but no word grouping, contours, centre lines or cell-grid read. The tags `word-box-measure`, `shape-tracing`,
   `line-tracing` and `cell-grid-read` all point at one boxes.py extension.
6. **The flat editorial recipes are both Swiss posters.** Nothing covers flat diagrams (8 of my references are
   score-diagram family but flat), one-ink riso flyers, or Kamekura-style extrusions. The first builds above would seed
   those.
