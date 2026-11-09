# type-as-matter-1: wave 1, lane type as matter (3 references)

Bot `type-as-matter-1`, 2026-11-08. Nothing committed (git read-only). Result files in `research/build/results/`.

| reference | verdict, expected | by eye | compare.py (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-3284909 periods from every font | now, 88 | **96** | not run (see below); own pixel check: ink IoU 0.992 | 3 | 38 | template `font-periods` (+ `fit.py`) |
| arena-1092219 line-printer map | close, 62 | **75** | 0.857 / 0.863 | 6 | 62 | template `line-printer-map` (+ `transcribe.py`, `build.py`) |
| arena-9600294 THIS & THEN ribbons | partly, 58 | **48** | 0.687 / 0.266 | 3 | 85 | plugin `system/ribbon` (checked) |

Library notes: `library/notes/systems/shape.md` (a reference full of blobs measured in one call),
`library/notes/systems/glyphs.md` (a whole character grid as one glyphs system).

## arena-3284909: periods from every font on a hard drive (dither-1bit)
- Piece `sketches/dither-1bit/3284909-font-periods`. A 10 x 10 grid of white periods on black, each one font's period scaled
  into its cell. Reached a facsimile of the frame: 94 ellipses and 6 polygons in one `shape` system, gamma srgb, display flat.
- **Measured, not placed**: `fit.py` fits each mark by its coverage moments (centre, semi-axes and the tilt: twelve
  periods are italic, turned ellipses, nine of one family at 25.8 x 23.1 px turned -42.5 deg) and a mark the ellipse
  misses as a convex polygon from its straight edges (edge points with outward normals; each edge a peak of the normal
  angle histogram, fitted by total least squares). Two of the six square periods are exact rectangles, two italic ones
  have a kinked side (a pentagon, an octagon), one chamfered octagon appears twice; a weak fit borrows the outline of its
  twin (equal moments = the same font). Residuals end at the JPEG's own edge noise (0.02-0.03).
- Own check (CPU, against preview.jpg): ink IoU 0.9923, no pixel off by more than half a level, mean 0.014 (JPEG
  ringing). By eye 96: borrowed geometry, so it is a facsimile score, not a process score (`source` says so).
- compare.py did not run: the reference is an embed whose manifest `file` is null (only `preview.jpg`), so `analyze.py`
  and `compare.py <piece>` stop on it, and the command passing the preview as `--ref` (relative to the sketch) was
  refused by the shell guard, which resolved it from the project root. Final: skipped.
- Reused: systems/shape; kunst-tunnels' method (every edge measured, gamma srgb, display flat), none of its content.
- Gaps: none that cost points (typeface-missing is solved by measuring).

## arena-1092219: line-printer map of New Hampshire (type-ascii)
- Piece `sketches/type-ascii/1092219-line-printer-map`. A scan of a line-printer map: a legend, then 45 x 50 cells of
  '.', '0', 'X', '#' on cream paper.
- **The grid read off the scan**: `transcribe.py` takes each row's baseline from its first-column full stop (the paper
  feed is uneven: 9.0-11.1 px), the column phase from the full stops (45 columns at 6.682 px, a hair of skew), samples
  every cell's ink above the print's texture and clusters the 2250 cells by k-means; the clusters are printed as small
  pictures and named once by eye (three of them are the 0 at three strike offsets). It matched the picture row by row.
- **Typed back as one glyphs system** (`build.py`): the 50 rows in MS Gothic (a thin monospace gothic with a plain zero),
  box-fitted to the grid's full stops; `letterSpacing` narrows the glyphs while the box keeps the pitch and `lineHeight`
  sets their height; per-glyph overrides carry each row's paper-feed error, the skew and each strike's own jitter. The
  printer's full stop (a 2.2 px square strike) and its heavy oblique # are `shape` strikes at each cell's ink centroid,
  their glyphs left in the text at opacity 0 so the frame and the fit stand. `paper` lays the ribbon's ink on the sheet.
- Rounds: 0.659 (Lucida Console: far too heavy and wide, rows merged) → 0.657 (MS Gothic, but the font's dots and #) →
  0.830 (dots and # as strikes, narrower glyphs) → 0.830 → 0.857 (strokes thinned 0.12 px, X at 0.8) → 0.857.
- By eye 75: the same sheet; the face differs in details (the legend's 1 and L, the X's crossing).
- Gaps: typeface-missing (the printer's gothic, 6 points). char-grid-transcription is solved by the recipe's script.

## arena-9600294: THIS & THEN, text as a brush (type-ascii)
- Piece `sketches/type-ascii/9600294-ribbon-text`. A drawing tool's recording: ribbons dragged along mouse paths carry
  THIS & THEN, Basho's haiku, racetrack stripes and gradient tapes; the gif is two recorded sessions spliced (frames
  111-148 then 0-62, a clear at 63; frames 66-110).
- **Built inline first**, a shader system with the spines baked into generated WGSL, then as **plugins/system/ribbon**
  (the researcher's gap tag `text-on-path` names it for the lane): each pixel asks a band's spine how far along it is and
  how far across, signed (+ where the letters' tops are), so a text strip set into a layer rides the band and turns
  over on the way back; stripes fold the distance across; a ramp repeats along the arc length; `draw` (a live share, a
  driver) draws a band on with square ends. Eight bands, 456 spine points, 0.10 ms at 720 x 720. The plugin reproduced
  the inline numbers (0.686 → 0.687). Its test (6 checks) and `plugins check --gpu` pass.
- Paths traced by eye on the gif's frames 18, 90 and 114; the draw-on and the sessions are keyed drivers over the frame.
- By eye 48: the right process and roughly the right page, but the ribbons drawn in frames 18-60 and session B's first
  middle band are not traced (the page stands still where the reference keeps drawing: motion 0.09, region 0.27), and my
  racetrack loop is the furthest from its path.
- Gaps: path-from-picture (8), motion-choreography-guess (12), typeface-missing (3). No template (not a recreation to
  start from at 48; the plugin's example carries the look).

## Lane lessons
- **What carried the batch**: `systems/shape` (exact ellipses and polygons), `systems/glyphs` (box fit + letterSpacing +
  lineHeight + per-glyph offsets and opacity), `passes/paper`, and measuring: boxes.py (it takes an image path, so an
  embed's preview works), compare.py's region map (it found the heavy face at once: 0.12 → 0.86). Neither type-as-matter
  template (letters-yep-okay, yep-okay-warp) applied to this batch: they are warped type; this lane is also specimens,
  character grids and type on paths.
- **Measure the reference's marks instead of placing them**: three times in a row the content was transcribed by a
  script kept with the piece (fit.py, transcribe.py, the traced spines), with the engine doing the process. The scripts
  live in the recipes' own folders so the next bot reruns them.
- **What misled**: my own count (45 full stops, not 44: a wrong pitch slid a whole column across each row); the verdicts'
  stand-in faces (Consolas slashes its zero; Lucida Console is too heavy for a line printer at 10 px); the four gif samples
  in `frames/` are not in time order, and this gif is two sessions spliced: extract the gif's own frames first (the brief
  says so; it is the right call). Notes left: `library/notes/systems/shape.md`, `library/notes/systems/glyphs.md`.
- **The shell guard refused four commands, all mine to avoid and all skipped, none retried**: a listing of the notes
  folder (outside the project: read with the file tools instead), compare.py with a `../../../` `--ref`, a script path
  through a shell variable, and `Remove-Item … -Confirm:$false` (the switch reads as a variable path). Consequences: no
  compare.py number for arena-3284909; two superseded inline shader files stay in the 9600294 piece folder.

## Manual and tool lines to fix (for the integrator)
- `tools/analyze.py`, `tools/compare.py` (with `"ref": "arena-<id>"`) and `recipes.mjs verify` stop on an embed whose
  manifest `file` is null (`unsupported operand … 'NoneType'`): fall back to the item's `preview` (arena-3284909 and the
  other embeds of the lane: 3284907, 3284908, 10025454, 7258632 are all "one frame of a video").
- `docs/engine-for-bots.md`, "A document piece": say that a system drawing first onto the image with `blend: "alpha"`
  over premultiplied output darkens its antialiased edges (alpha is straight), and that a full-screen layer drawn first
  with the default opaque blend replaces the background (the ribbon plugin defaults to `premultiplied`).
- The brief's shell rules could name `-Confirm:$false` and `$var\path` as refused forms (both cost me a step).
- "By vibe: where to start" for type as matter could add: `font-periods` (specimens of marks, measured), `line-printer-map`
  (character grids), `system/ribbon` (type along a drawn path).
