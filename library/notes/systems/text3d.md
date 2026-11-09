# text3d: letters tipped one by one, from a traced mask (chrome-bevel-1, 2026-11-09)

An Amiga logo whose letters each lean their own way (SCOOPEX, arena-32412051) is one text3d per letter; text3d has no
per-glyph overrides. `recipes/chrome-logo/tipped-letters.json` is the worked example, its scripts in
`sketches/chrome-logo/32412051-scoopex/measure/` (`faces.py` thresholds the faces, `split.py` cuts the masks,
`letters.mjs` writes the systems, `boxes.py` checks each face's box against the reference).
- **Crop each letter's mask round its own centre.** A mask is placed whole (its centre at `position`, `size` = the crop's
  world height), and `rotate` turns it about that centre: a full-frame mask per letter would swing every letter round the
  frame's middle. `split.py` writes a square crop per connected face (specks merged into the nearest letter) and prints
  `size` and `position` for the frame's 2-unit height.
- **The pivot is the middle of the depth, not the face.** The solid runs from the face (z = +depth/2) back, so tipping it
  back by a degrees drops the face by (depth/2) sin a, and turning it by b moves it sideways by (depth/2) sin b: 8 px at
  depth 0.14 and 24 degrees. Move `position` back by that (y + (depth/2) sin a, x − (depth/2) sin b) or every tipped letter
  sits low. The comparer only says "ours lighter, shape or placement differs" there; measure the face boxes.
- A traced face is already foreshortened as the picture shows it: `scale` [1 / cos b, 1 / cos a, 1] takes back what the tip
  adds. Which walls show is the lean: tip back (x) for top walls, turn + (y) for left walls, − for right walls.
- A round `bevel` eats into the face by its own width (0.03 world = 8 px on a 2-unit frame of 566 px); keep it near one art
  pixel and grow the mask by half the difference if the face must keep its traced width. A traced mask's 2 px stair steps
  ridge the walls as vertical streaks: `smooth` 5 cures it.
- Faces and walls in two palettes: run `effect/ramp-dither` with one ramp per material (six creams, ten teals) so a face
  pixel never dithers into a wall colour; `amiga`'s global snap does (library/notes/passes/amiga.md).

# text3d: walls that point inward, and a wall ramp by depth (chrome-bevel-2, 2026-11-09)

arena-32412053 (four salmon script letters condensed into a seal) is `recipes/chrome-logo/salmon-seal.json`.
- **Read each letter's wall side before choosing the turn.** If every letter shows its walls on the same side, the logo is a
  turned solid under a long lens (tipped-letters: `rotate`, fov 10). If the left letters show their right walls and the right
  ones their left (all walls point toward the emblem's middle), it is a wide lens close to an untilted word: fov 50-70 at
  distance 1 / tan(fov / 2) (the frame 2 units tall at z = 0), the solid moved back by half its `depth` (`position` z =
  -depth / 2) so the traced face stays 1:1; the walls' length grows with the distance from the middle, depth / (distance +
  depth) of it. A sweep fit of the face mask over the whole emblem (one shift for all) finds a parallel extrusion even when
  the walls converge: it cost two rounds here.
- **A hand's wall ramp**: `side: { albedo: "#000000", stripes: 8, colors: [red … maroon], into: "emissive" }` steps the walls
  from the face's edge to the back in the picture's own colours, unlit; colours cycle past 8, so end on repeats of the
  darkest. A round `bevel` of a few pixels with `faceEdge` [0.2, 0.5] keeps the rim in the face material and darkens it
  as it turns from a frontal light (the pillowy faces of a hand-shaded logo).

# text3d: a hand-shaded tag as two traced layers (chrome-bevel-2, 2026-11-09)

arena-32412129 (a wildstyle tag of rounded, overlapping parts) is `recipes/chrome-logo/crumble-tag.json`.
- When a logo's darker tones are shading on rounded parts rather than walls, tracing only the light faces fragments it, and
  one pillowed silhouette (every entry of its ramp) melts the parts into a blob. Two text3d of the trace work: the whole
  silhouette set back (`position` z -0.06) in the ramp's dark teal, and the faces in front with a round `bevel` of about
  8 px (`faceEdge` [0, 0.02]: the bevel stays face) under a far light from the upper left; the base shows as the dark
  seams between parts. The face threshold trades definition for fullness: try three entries of the ramp and keep the one
  whose region map is best (#77aaaa fragments, #558888 merges, #6f9e9d kept). A glossy face (roughness 0.3) reads as gel.
