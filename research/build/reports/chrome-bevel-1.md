# chrome & bevel, shift 1 (bot chrome-bevel-1, 2026-11-09)

Two demoscene logos, both stills of family chrome-logo. One plugin and two templates added; three library notes.
Nothing committed (git read-only); no shell refusals; GPU only through `capture.mjs`, `compare.py` and the plugin gate.

| reference | predicted | by eye | compare (overall / region) | rounds | minutes |
|---|---|---|---|---|---|
| arena-32412198 UNDERGROUND LABEL (shard ring) | close 76 | **82** | 0.981 / 0.998 | 5 | 55 (20 of them the plugin) |
| arena-32412051 SCOOPEX | partly 52 | **66** (letterforms borrowed) | 0.861 / 0.782 | 8 | 35 |

## arena-32412198: the shard ring (`sketches/chrome-logo/32412198-shard-ring`)
- **Process.** One crystal made once and stamped seven times round a centre. The pixels showed that the lit facet is
  always the counter-clockwise one: the light turns with each copy (the artist drew one shard and rotated copies), while
  the drop shadow falls the same way for all. So: a height field over the measured kite (tip, girdle 11.5 art px in, a fine
  inner point), a ridge down the axis, convex facets; a distant light in the crystal's own frame (0.52, 0.58, 0.60), solved
  from the four facet tones; occlusion toward the crowded centre; the shadow = the silhouette moved (11, 17) art px with a
  soft edge. The tone picks a place on the crystal's violet range and `effect/ramp-dither` lays it down: checkers between
  two neighbouring violets, and the penumbra a one-pixel checker of shadow and ground, exactly the original's edge.
  Everything is drawn at 640 × 480 in the frame's top-left and shown by `pixelScale` 2. The name is written by the strokes
  `architect` pen, one letter per 6 px box on the 7 px pitch, cut to one bit with half-covered corners taken as the
  palette's lilac; the hairline is two OKLab gradients the ramps dither; the signature four strokes.
- **Measured** (`measure/shards.py`): the centre, the seven angles (they drift up to 7° from even: kept), tip and inner
  radii, the kite's widths, the shadow offset by a shift search. All recorded in `source`.
- **By eye 82.** The same emblem: ring, facets, shadows, name and hairline land where the original's do. Visible on a close
  look: the artist's own dither texture inside a facet (runs and irregular patches, against a regular Bayer), the pen's
  pointed A and its N and G, the signature. compare (0.976 → 0.981) says little: most of the frame is flat navy.
- **Made:** plugin `effect/ramp-dither`, template `shard-ring` (its shader in `recipes/chrome-logo/shard-ring/`).
- **Reused:** systems/shader, systems/strokes + generators/text (architect), systems/shape (gradient boxes),
  passes/pixelScale. `kunst-tunnels` (the lane's start_from) carried nothing: the emblem is a lit object, not a flat poster.
- **Gaps:** hand-shaded-pixels (the hand's dither, 4), typeface-missing (the square pixel font, 3), the signature (1).

## arena-32412051: SCOOPEX (`sketches/chrome-logo/32412051-scoopex`)
- **Process.** The letters' faces thresholded from the picture (its six cream, pink and white entries) and split into one
  mask per letter, each cropped round its own centre; one `text3d` per letter, tipped back 16-26° so its top walls show and
  turned -12..14° so the left or right walls show as the original's do; `scale` takes back the foreshortening the tip adds.
  Faces: rough cream under a lamp in front of the middle of the word over a pink ambient (white in the middle, pink at both
  ends, as in the original); walls: teal metal reflecting an airbrushed studio (env stops). `effect/ramp-dither` with a face
  ramp (six creams) and a wall ramp (ten teals) on 2 px cells: the faces' fine checker of two creams, no cream-teal mixing.
- **The round that mattered:** compare's region map said "ours lighter, placement differs" (round 7, region 0.671);
  `measure/boxes.py` showed every face 6-8 px low. text3d turns about the middle of its depth: a face tipped back by a
  drops by (depth/2) sin a. Positions moved back: region 0.782, every face on its rows (round 8).
- **By eye 66**, with borrowed letterforms (recorded in `source`; as a process score it is lower). Visible: the walls are
  straight extrusion bands where the original's are hand-drawn rounded tubes with highlights along each letter; round 8's
  faces are 7-19 % thin (grow 0; round 7's grow 1 was 5-9 % fat): grow 0.5 is the next step, not taken (box spent).
- **Made:** template `tipped-letters` (derived from letters-possessed; masks in `recipes/chrome-logo/tipped-letters/`).
- **Reused:** systems/text3d (mask, side, env stops, lights), effect/ramp-dither, systems/strokes, letters-possessed's
  traced-mask route.
- **Gaps:** fake-3d-extrusion (tube walls with highlights, 6), typeface-missing (carried by the trace, 4),
  per-glyph-3d-transform (six systems work; glyph overrides on text3d would say it in one, 3), hand-shaded-pixels (3).

## The lane's lessons
- **What carried the batch:** `effect/ramp-dither` (made on the first reference, used at once on the second): demoscene
  logos are shaded in ranges, one per material, and a global palette snap (`amiga`) crosses them. Then text3d with a
  traced mask (the letters-possessed route), the strokes architect pen for small pixel type, pixelScale for art-size
  drawing, and short measuring scripts in the piece folder (components, axes, shift searches, face boxes) instead of eyeing.
- **Look at which facet is lit before choosing the light.** On a ring of copies the shading either turns with the copy (one
  drawn object stamped: light in the object's frame) or stays put (one lamp over a ring): the pixels say which.
- **What misled, and the notes left:**
  - `amiga` on a range palette: a penumbra snaps to a third colour (note `library/notes/passes/amiga.md`).
  - text3d's depth-centred pivot under `rotate`, the bevel eating a traced face, stair-step ridges (note
    `library/notes/systems/text3d.md`).
  - a whole word in one pen box wanders off a pixel font's pitch (section in `library/notes/generators/text.md`).
  - the lane's start_from `kunst-tunnels` for the shard ring (a flat poster for a lit object).
- **Manual lines unclear or missing:**
  - "Type: Framing" says how a mask lands 1:1 but not that `rotate` turns it about the middle of its depth.
  - Shapes: a fill takes at most 16 stops (shapes.js refuses more; the manual does not say). Cost one capture.
  - A `shader` system's WGSL reads `a < b, c > d` inside a constructor as a template list: parenthesise comparisons.
    Cost one capture.
  - Shell: PowerShell `Set-Content -Encoding utf8` writes a byte-order mark, `capture.mjs` then fails on JSON.parse, and the
    Write tool keeps the mark when it rewrites the file. Cost two captures; `measure/nobom.mjs` strips it. Edit JSON with
    node scripts or the Write/Edit tools, never Set-Content.
  - Loop step 1: I ran `analyze.py` for arena-32412198 only after the piece (`-o` into the piece's `measure/trace.json`);
    pixelgrid.py and my own measure script had already given the grid, palette and centre, and the trace agrees
    (convergence at (639, 485) against the ring centre (639.9, 486.7)).
- **The comparer on logos:** both references are mostly one flat colour, so `overall` runs high whatever the emblem does;
  judge by eye on a side-by-side zoom (`measure/zoom.py` in both pieces) and use the region map and per-letter boxes.
