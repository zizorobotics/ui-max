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
