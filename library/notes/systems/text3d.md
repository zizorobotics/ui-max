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
