# Raymarching thin things (scan-relief-1, 2026-11-09)

`sdfPass` marches whatever `map()` returns, so thin walls, wires and studs are cheap only if the distance is bounded
well. On arena-1965622 (thousands of 0.09-unit walls on a lattice, seen from 36 units up) two bounds did it, in
`recipes/particle-matter/folded-walls/walls.wgsl`:
- **a neighbourhood with an edge**: evaluate only the walls of the 3 x 3 cells round the point (a flat `for k < 9` loop with
  `k % 3`, `k / 3`, not nested loops: this GPU's pipeline compiler), and cap the distance by how far the point is from
  that block's edge in the ground plane: walls outside the block are at least that far, so the cap is safe and costs
  nothing.
- **a slab skip**: above the tallest wall return `p.y - top`, so rays from the camera drop straight to the walls instead of
  crawling at the block-edge cap.
The scene can read the frame camera: `F.viewProj * vec4f(x, 0, z, 1)` puts a ground point in the picture's pixels, so a
field can be laid out where the reference has it (the walls' mound clusters). A far sun is a point light whose
brightness falls with the square of the distance: the `sun` option does that sum for you. `layout` is a WGSL reserved
word: a param named `layout` fails the shader.

# A whole lettered scene in one field, see-through ice, a camera from two vanishing points (chrome-bevel-2, 2026-11-09)

arena-32412096 (DANE: ice letters standing on a floating checkerboard) is `recipes/chrome-logo/ice-board.json`, its scene in
`recipes/chrome-logo/ice-board/` and its measuring scripts in `sketches/chrome-logo/32412096-ice-board/measure/`.
- **Letters belong in the scene, not in text3d systems beside it**, when they stand on something: one `map()` with the board,
  the letters (2D distance functions extruded by `ib_extrude`, rounded) and the props gives shadows from letters onto the
  tiles and lets a material see the rest of the scene. Separate text3d passes share only depth: no cross shadows.
- **See-through in `material()`**: the material may march. `normalize(p - F.camPos)` is the view ray; `refract` it at `n`,
  step through the solid (`-d` while inside), then march the scene on to the next surface and return its colour as
  `emissive` (tinted, times a transmission) with the skin's `albedo` times (1 - transmission). Cheap: only ice pixels march.
  `F.viewProj` also gives the picture's pixel in a material (screen-space streaks).
- **Camera from the picture**: two board edges that are parallel on the board meet at a vanishing point; the board's other
  pair at a second. With the principal point at the centre, f^2 = -(v1 - c) . (v2 - c), and the board's axes are the rays
  through v1 and v2 (`measure/camera.py`). The document camera has no roll: keep it at the origin looking down -z and put
  the roll into the scene's frame (params `O`, `ex`, `ey`, `ez`; `ib_local` turns a point into board space).
- Place before capturing: `measure/overlay.py` draws every object's box from `layout.json` over the reference through that
  camera. A standing letter shows the wall on the side its right vector turns toward the camera (dot with the direction from
  the letter to the camera, not the camera's axis).
- A params entry given as a number is a scalar in WGSL: `U.stars.x` on `"stars": 0.955` fails the shader (one capture).
