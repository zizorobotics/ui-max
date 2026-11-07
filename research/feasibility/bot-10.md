# Bot 10: toner & grit + pixel craft (32 references)

Research only. Every reference was looked at; traces read where they existed, and for seven pixel pieces I ran the analyzer
into `traces/` (file-path form, see issue 1). Boxes and pixelgrid were used to measure pitches. No GPU, no command refused.

## Counts

| vibe (first) | refs | now | close | partly | not-yet | mean expected |
|---|---|---|---|---|---|---|
| toner & grit | 19 | 0 | 7 | 9 | 3 | 47.6 |
| pixel craft | 13 | 10 | 2 | 0 | 1 | 87.1 (91.8 without the photo piece) |
| **all** | **32** | **10** | **9** | **9** | **4** | **63.6** |

Levels: recipe 2, mix 1, values 11, foundation 12, inline 6, plugin 0.

Toner & grit is lower than the vibes table's 58 because this half of the family is mostly photographs and found pictures
(Bearden, Warhol, Sheridan's faces and figure, the ITC sleeves). The pieces that are process (Meneeley's slid strips,
Sheridan's plant passes and ink fields, Munari's two-depth mesh, the shard columns, the STARS card) sit at 60-66.
Pixel craft is far above the table's 62. A clean still on an integer grid transcribes at ~97 with pixelgrid.py and the
pixels system. The real caps are art upscaled by a fractional factor, which pixelgrid cannot read, and photo content.

## Top gaps (items x points)

| gap | refs | points | smallest addition |
|---|---|---|---|
| `photo-content` | 11 | 197 | a stock pack of public-domain pictures under `/collection/stock`: faces close-up and in profile, 1930s-60s street crowds, a figure with a raised arm, outdoor snapshots, NASA 1970s station and colony paintings, fantasy illustration. Also a rule on what a bot may take from its own reference (issue 4) |
| `silhouette-trace` + `line-art-trace` | 4 + 5 = 9 | 52 + 46 = 98 | one tool, `tools/trace.py fill\|line arena-<id> --rect ...`. `fill` thresholds a region into smoothed polygons for a shape system (potrace-like); `line` is hand.py's skeleton tracer generalised into strokes paths with widths. It would be pixelgrid.py for drawn figures: the Screamers face (30 pts alone), the STARS foliage, Meneeley's caps, Schiff's leopards, Sheridan's sprigs, the Oldenburg map, the Depressive Silence dragon and knotwork |
| `pixelgrid-scan` | 3 | 41 | pixelgrid.py with a fractional k fitted from edge spacings, a phase (and rotation for scans), thresholded to two colours. Measured pitches: Alita 4.8 px (100 x 100 art), the hermippe rug 2.735 px, the DSS sticker ~8.6 px. The pixels system already takes a fractional `scale` |
| `typeface-missing` | 5 | 15 | blackletter, a rounded heavy, an outlined serif, a Futura-like heavy; Haettenschweiler covers the condensed gothic |
| `pixelgrid-palette` | 2 | 8 | keep exact colours up to 36 (the pixels legend's 0-9a-z) before median cut; `--colours 2` for JPEG'd 1-bit; a `--doc` flag that writes a ready pixels system |
| smaller | 1-2 each | 2-8 | `joined-script` 8, `lit-ribbons` 8 (stroke shaded across its width, folded leaves), `pattern-cell-grid` 8 (classify cells by texture), `tiny-writing` 7, `collage-layer-misregister` 6 (plates per pasted layer, not per board), `pattern-on-bent-strip` 6, `collage-polygon-cut` 5, `scatter-density-ramp` 5, `shape-pattern-fill` 4, `scatter-circles` 4, `cross-stitch` 4, `slit-scan-sweep` 4, `fluent-letterforms` 3, `slice-and-slide` 2 |

## Five most ready to build first

1. `arena-4351166` space-pilot portrait, 97. pixelgrid reads 4 px at phase (0, 3); the hair's checker is one `where` rule.
2. `arena-4351135` 1-bit character sheet, 97. 3 px grid; the frame and plates as structure, the sprites from pixelgrid's cut.
3. `arena-4351112` robot with stat block, 97. 4 px grid at (0, 0).
4. `arena-4351117` circuit tree, 97. 4 px grid; the traces as `line` elements with 45-degree bends.
5. `arena-36922306` Hammerbeam card deck, 95. Native 1:1, so `--k 1 --phase 0,0`. The rows are big (490k characters).

Also `arena-4351120` (97, calibration easy) and `arena-4351170` (96, JPEG: threshold first). `arena-4351144` is already a
recipe at 1.000. For toner & grit, build these first: `arena-5339068` (Meneeley, 66, all process: a disc grid, strips, toner on green),
`arena-5328999` (Sheridan plant, 62: one sprig pasted per ink pass), and `arena-4083612` (60). That one is toner-mailer with
its Ink Free letter swapped for the `chromance-letter` hand captured from this very picture: one system to change.

## Not recreation material (or mostly not)

- `arena-1371812` Bearden, The Street: about forty photographs of particular people. Stand-ins give the process only (28).
- `arena-1371884` Warhol photostat and `arena-5328912` Sheridan, Sonia in Time: each is one photographed face. The trap:
  `telescope-copy` loads both originals as stand-in photos, so a bot starting from it would hold its own reference.
- `arena-1240494` Meyer, New Jersey I: a snapshot (85 % of the picture) with three stitched patches. The stitching is one
  shader; the snapshot is the piece.
- `arena-4083594` ITC sleeve b: two dense found illustrations; the credits frame is trivial.
- Mostly content: `arena-5328957` (a figure photo under an easy grid of stitched seams), `arena-4083592` (found space
  paintings; a rendered station of capsules and cylinders is a fair stand-in).

## What in the manual or brief is unclear, wrong or missing

1. **The brief's analyzer command writes into `collection/`.** `tools/analyze.py` ignores `-o` when the target is an
   `arena-<id>`: lines 492-501 always write `collection/<dir>/trace.json`. Only a file-path target honours `-o`, so I ran
   `python tools/analyze.py collection/<dir>/original.<ext> -o research/feasibility/traces/arena-<id>.json`.
   `git status` shows 7 new untracked `trace.json` files in `collection/` from other bots (1890062, 981117, 162609,
   1005854, 195583, 179929, 179932); no tracked trace was modified. Fix: honour `-o` for a single id.
2. **Analyzer hints that would mislead a build bot.** The `staves` hint fires on hatching and pixel art: Hammerbeam 64
   staves, the rug 70, the sticker 14, the robot 3, the tree 2, the character sheet 1 (with a "scan tilt"), the eye logo 1.
   The beast (4351120) gets "swirling: curl / flow field". Sheridan's colour fields (5329014) get "a fan of rays" at the
   corner. JPEG'd 1-bit gets "3 flat grey levels: posterize 3". Suggest no staves or curl hints when `onebit` or
   `pixel_grid.size >= 2`, and none for line spacing under ~4 px.
3. **pixelgrid.py** takes an integer k only, median-cuts past 16 colours (the eye logo has 30 exact colours; the legend
   takes 36), has no two-colour threshold for JPEG uploads, and prints rather than writing a pixels system. The manual
   should say a sprite's `scale` may be fractional (pixels.js: nearest art pixel per document pixel). Nothing says so.
4. **No rule on using the reference itself.** Pixel art is accepted as transcription (the house at 1.000). Traced masks
   are allowed for letters (chrome). Recipes load other references as stand-in photos. Nothing says where this stops for
   a photostat face or a two-tone stencil poster: a tone mask traced from the reference is near a copy. My scores assume
   stand-ins for photographs and no tracing beyond pixel transcription. Say it in the manual.
5. **Toner & grit says "scans in one line from /collection"**, but no stock pack exists. Name the stand-ins a bot may
   use and where they live.
6. **Smaller engine notes:**
   - shapes have no `<pattern>` fill (collage, scatter and shader do);
   - `misregister` is board-wide only, while Sheridan's passes want it per pasted layer;
   - scatter has no disc kind and no density ramp;
   - the font list has no blackletter, rounded, outlined serif or Futura-like heavy.
7. The vibes table's "pixel craft: now 62, irregular art is still transcription" undersells clean stills (~97) and does
   not name the real cap: fractional-pitch uploads (Instagram 1080, 480 px JPEGs).
