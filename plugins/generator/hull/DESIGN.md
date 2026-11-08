# generator/hull

## What it makes
The outline of a group of circles as closed strokes paths: every disc grown by `pad`, the discs joined with a smooth
web where they come near each other (a metaball's skin), traced as one closed contour per connected group (and one per
hole). Dashed, it is the hull a diagram draws round the members of a set: arena-1417254 (a conference diagram whose
groups TALKS, WORKSHOPS, LIBRARY and SIMULATION are dashed outlines round their circles, redrawn every frame as the circles
drift, splitting into separate outlines when a group's circles move apart). Also Venn-like groupings, a cluster's
boundary, a padded outline round dots.

## The process
A draughtsman draws round a set of coins with a compass set a little wider than each coin, then joins the arcs where two
coins sit close with a curve instead of a corner: the line keeps the same distance from the nearest coin, and between
near coins it bridges the gap. Here the distance is a field, `f(p) = smin_k(|p - c_i| - (r_i + pad))` with the exponential
smooth minimum `-k ln Σ exp(-d_i / k)` (`smooth` = k px; 0 is the plain minimum, sharp cusps where discs meet), and the line
is its zero level traced by marching squares on a `cell` px grid over the circles' bounding box, the vertices placed by
linear interpolation on the cell edges, saddles decided by the cell's centre value. Contours are chained into closed
loops, turned clockwise on screen and started at their top-most point, so a dash pattern and a label anchored on
`points[0]` stay put while the circles move. It runs on the CPU when the strokes system builds; a code piece that moves
the circles calls `hullContours(…)` (exported) each frame and hands the loops to `strokes.set({ paths })`, or sets the
generator item again (a geometry change rebuilds the system).

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "hull"`: nothing ("the foundation has no such atom, no template and no plugin").
- `search "dashed hull outline around a group of circles padded union"`: fields/curlOf, fields/divergenceOf (field
  operators for fluids, no contour), lambeaux-shreds, kunst-tunnels, systems/particles, generators/rings: none traces the
  boundary of a union of discs.
- `search "marching squares contour of a distance field as a path"`: ring-wave, systems/particles, trailField, fields/*,
  sdf/torus: distance fields exist on the GPU (shapes' `output: "field"`, sdf), but nothing turns a level set into a path
  a strokes system can dash.
- `search "labelled circles drifting inside dashed outlines linked by dotted arrows"`: generators/circle, generators/text,
  generators/rings, handCircle: the circles, labels and dotted arrows are all there; the outline round a group is not.
- The shape system draws circles, rings and polygons with exact edges, and `dash` cuts a stroke along an edge, but each
  shape keeps its own outline: two padded circles give two crossing rings, not one hull.

## Cost
CPU only, when the system builds: one field value per grid node per circle (`nodes × circles`), e.g. a 300 × 250 px group
at the default 3 px cell with 4 circles is ~33k evaluations (~1 ms). The grid is capped at `maxCells` per side (the cell
grows to fit), so a huge or far-flung input stays bounded. Nothing on the GPU beyond the strokes it returns.

## Refuses
Shapes other than circles (give polygons as many small circles, or use the shape system), a wobble or hand tremor of its
own (the strokes system's `tremor` does that), dashes (the system's `dash`), labels (a `text` item placed at the contour's
first point, its top), and any memory between builds: the hull is a function of the circles alone.
