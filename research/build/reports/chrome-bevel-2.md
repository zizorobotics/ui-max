# chrome & bevel, shift 2 (bot chrome-bevel-2, 2026-11-09)

Three demoscene logos, all stills of family chrome-logo. Three templates added, no plugin, three library-note sections.
Nothing committed (git read-only); no shell refusals; GPU only through `capture.mjs` and `compare.py`. Minutes by the clock
(`date` at each reference's start and at its box's end).

| reference | predicted | by eye | compare (overall / region) | rounds | minutes |
|---|---|---|---|---|---|
| arena-32412096 DANE (ice letters on a board in space) | partly 52 | **60** | 0.688 / 0.079 | 8 | 22 |
| arena-32412053 the salmon seal (four script letters) | partly 50 | **72** (letterforms traced) | 0.942 / 0.945 | 7 | 8 |
| arena-32412129 the crumbling-band tag (wildstyle) | partly 48 | **68** (letterforms and block layout traced) | 0.902 / 0.864 | 8 | 6 |

## arena-32412096: the ice board (`sketches/chrome-logo/32412096-ice-board`)
- **Process.** The whole board game is one distance field in `system/raymarch` (scan-relief-1's plugin): a 5 x 5 slab of
  tiles chamfered at 45 degrees toward every seam, block letters D, A, N, E written as 2D distance functions, extruded and
  rounded (the D and the N lying face up, the A and the E standing, the A leaning 10 degrees), three ice cubes as full
  stops; one sun from behind the camera's left with soft shadows, so the letters shade the tiles. The stones are fbm in
  `material()`: granite stretched along the tile's grain with grey and near-black specks, marble dark slate with pale
  wisps. **The ice sees through itself**: `material()` refracts the view ray at the face, marches it through the solid and
  on to the board, and returns the stone it meets as emission, tinted, under a pale skin streaked in screen space. A shader
  layer draws the sky (wound fbm bands, one-art-pixel stars, a four-point glint, three lit balls); the signature is strokes;
  `effect/ramp-dither` lays the 29 colours down as five ranges on 2 px cells.
- **Measured.** The camera from the picture's two vanishing points (the board's edges): f = 310 px from their
  orthogonality, fov 83.8, the board's frame from their directions (the document camera has no roll, so the board carries
  the 4-degree tilt); the tiles' size and phase from the brown and blue runs along board lines (`measure/camera.py`,
  `tiles.py`, `place.py`). Every letter's and cube's box drawn over the reference through that camera before any capture
  (`measure/overlay.py`, `layout.json`).
- **By eye 60.** The same scene: the board's perspective, seams, thickness and checker, the stones' grain, the letters' and
  cubes' places, the planets. Visible: the ice reads paler and more solid than the original's glassy letters, the nebula is
  noise placed elsewhere (the region map stays near 0.1 for it and for the stone textures), the N lying on its side reads
  less clearly, the A's arch and the D's counter are near the face, not it.
- **Made:** template `ice-board` (its WGSL in `recipes/chrome-logo/ice-board/`). **Reused:** system/raymarch,
  effect/ramp-dither, systems/shader, systems/strokes.
- **Gaps:** translucent-material (6: a transmission channel in the shading would make the march standard),
  typeface-missing (4), face-texture (3), raymarch-env (2: the plugin has no env or mirror bounces).

## arena-32412053: the salmon seal (`sketches/chrome-logo/32412053-salmon-seal`)
- **Process.** One text3d of the traced faces (the picture's eight salmon entries), extruded deep (1.1 for a 0.95-tall
  mask) under a 70-degree lens 1.43 away, the solid moved back by half its depth so the face stays 1:1, untilted: every wall
  points toward the emblem's middle, as the original's do (the left letter shows its right walls, the right letter its
  left). The walls take a hand's stepped ramp by depth (`side` stripes into emissive, red at the face to maroon behind); the
  faces a ramp across x under a nearly frontal far light, a 4 px round bevel darkening their rims; `effect/ramp-dither` with
  a wall range and a face range on 2 px cells.
- **The round that mattered:** rounds 1-2 built a turned extrusion from a sweep fit of the face mask (best: 18 px to the
  left, IoU 0.82); the left letter's walls came out on the wrong side. Read by eye, the walls converge: round 3 switched to
  the centred wide lens (region 0.915 to 0.939), round 6 widened it to 70 degrees (0.937, the counters filled).
- **By eye 72** with borrowed letterforms (recorded in `source`). Visible: one plane of faces cannot overlap letters in
  depth as the original does (its C is cut straight by the last letter's walls), the airbrushed patches inside the faces
  are a ramp.
- **Made:** template `salmon-seal` (derived from tipped-letters). **Reused:** systems/text3d (mask, side stripes, ramp),
  effect/ramp-dither, tipped-letters' traced-face route.
- **Gaps:** fake-3d-extrusion (5), fluent-letterforms (4, carried by the trace), hand-shaded-pixels (3).

## arena-32412129: the crumbling-band tag (`sketches/chrome-logo/32412129-crumble-tag`)
- **Process.** The band is data on the screen's grid: 32 px blocks at phase (28, 30) found from where black meets the band
  colour (`measure/blocks.py`), one 24-bit row mask per block row, drawn by a shader with one u32 test per pixel, plus the
  lighter strip; exact. The tag is two traced layers of text3d: the whole silhouette (every entry of its aqua ramp) set
  back in dark teal, and the light faces (from #6f9e9d up) in front, pillowed by a 0.03 round bevel under a far light from
  the upper left; the base shows as the dark seams between parts. `effect/ramp-dither` with one 17-entry aqua ramp and the
  ground's three colours; the 'nose' signature by the strokes architect pen.
- **Rounds.** 1: the faces alone, turned down-right as the verdict and a sweep fit (8, 10 px) said: fragmented (region
  0.69). 2: one pillowed silhouette: a blob (0.81). 3: the two layers: the letters read (0.80). 4: glossy faces read as gel
  (0.64). 5-7: the face threshold (#77aaaa fragments 0.839, #558888 merges 0.846, #6f9e9d kept 0.864). 8: full tubes
  (bevel 0.04) worse (0.822): round 7 restored and captured again for the app.
- **By eye 68** with borrowed letterforms and block layout (recorded in `source`). Visible: the original's airbrushed tube
  shading along each stroke and its drawn walls are a cushion bevel here; some seams between overlapping parts are lost.
- **Made:** template `crumble-tag` (derived from tipped-letters; shader and masks in `recipes/chrome-logo/crumble-tag/`).
  **Reused:** systems/text3d, systems/shader, systems/strokes + generators/text, effect/ramp-dither.
- **Gaps:** fluent-letterforms (8: parts at different depths with walls between), hand-shaded-pixels (5).

## The lane's lessons
- **What carried the batch:** `effect/ramp-dither` on all three (five, three and three ranges: a logo's palette is its
  materials' ranges); `system/raymarch` for a scene whose letters stand on something (one field: shadows from letters onto
  tiles, a material that can see the rest of the scene); tipped-letters' traced-face route (one mask framed 1:1) for the
  two flat logos; measuring scripts in the piece folder before any capture (vanishing points, a layout overlay, the block
  grid, a palette with bboxes).
- **Read each letter's wall side before choosing the turn.** All walls one way: a turned solid under a long lens
  (tipped-letters). Walls pointing toward the emblem's middle: a wide lens close to an untilted word (salmon-seal). Darker
  tones that are shading on rounded parts, not walls: two traced layers (crumble-tag). The verdicts guessed the first case
  for all three; a sweep fit of the face mask assumes it too.
- **What misled, and the notes left:**
  - the verdict's text3d-per-letter route for a lettered scene: separate passes share only depth, no letter shadows on the
    board, no see-through (note `library/notes/plugins/system/raymarch.md`, new section);
  - the sweep fit and the verdicts' wall directions (note `library/notes/systems/text3d.md`, two new sections: inward walls
    and the stepped wall ramp; the two-layer tag);
  - blocks.py's grid search scored 16 px as well as 32 (16 divides every edge): read the edge list, not the best score;
  - which wall of a standing letter shows depends on its turn against the direction from the letter to the camera, not
    the camera's axis (misjudged twice on the A).
- **Manual lines unclear or missing:**
  - Camera: document camera keys take position, target and fov only, no roll and no lens shift; a tilted horizon goes
    into the scene's own frame. The manual does not say so.
  - system/raymarch: `material()` may call `map()` and march (a see-through material), and `F.camPos`, `F.viewProj` and
    `F.res` are there; neither its design note nor the manual says it.
  - text3d `side.stripes` into emissive is a hand-shaded wall ramp by depth; colours cycle past eight, so end on repeats of
    the darkest. The manual names stripes for colour bands only.
  - A params entry given as a number is a scalar: `U.stars.x` fails the shader. Cost one capture.
- **The comparer on logos:** the seal and the tag are mostly flat ground, so `overall` runs high; the board scene's region
  map stays near 0.1 whatever the composition does, because its textures (nebula, stone) are noise. Judged by eye on 2-3x
  side-by-side zooms (`measure/zoom.py` in each piece).
