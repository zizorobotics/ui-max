# system/stamp

## What it makes
A body made of copies: one shape (any `shape` system shape: an ellipse, a polygon, an SVG path, with its fill and its
stroke) stamped hundreds of times along a drawn spine, each copy turned with the spine and laid over the one before, so
the stack of outlines reads as a tube, a slinky, a ribbon of coins. Built for arena-35125526 (a cursive tube of ~300 white
outlines with black edges ending in a cartoon head, Justin Lincoln); the same move is the researcher's gap
`repeat-along-path` on arena-35125532 (squares stamped along looping paths into ribbons).

## The process
An Illustrator blend, or a rubber stamp walked along a pencil line: the spine is drawn first (points smoothed by
`curves.js` `pathCurve`, or SVG path data), then the stamp is pressed at equal steps of arc length, its axis turned to
the line's heading at that point (or kept to the page), its size following the line's progress. Every press covers what
is under it, so the drawing order is the depth: the last press is on top, and where the spine crosses itself the later
part lies over the earlier one. The copies go to the shape system as data (one 6-number transform each), so their edges
are the shape system's exact coverage and everything that system does (gradients, feather, gamma srgb, layers) works.

## Library search (what exists, why it is not enough)
- `search "stacked white outlines slinky tube looping knot"` → generators/knot (a wire, not copies), templates/kunst-tunnels
  (nested outlines stepping by a ratio about one centre), chemigram-run, galaxy-threads: nothing places copies on a path.
- `search "one shape stamped many times along a curved path blend"` → systems/shape (its `repeat` steps copies along a
  straight line or a grid by a fixed offset, rotation and scale per copy: no curve, no heading), rules/morph (particles onto
  a shape), emitters/line (particle births on a segment), systems/strokes (lines only: a stroke cannot be filled white, so
  copies drawn as strokes do not cover each other, and the stack's occlusion is the whole look).
- `search "repeat along path count align tangent scale"` → rules/align (boids), passes/pixelScale, emitters/line: nothing.
- `search "shape repeat ellipse fill stroke polygon"` → systems/shape, generators/polygon, generators/circle,
  systems/scatter (a heap thrown at random, not placed along a line).
Writing the copies out by a script as a long `shapes` list would work once; the gap tag names the move for a second
reference, so it is a system type that keeps the spine and the stamp as data (change the count or the shape, not 300
entries).

## Cost
CPU, once, when the system is made: flattening the spine (pathCurve at 0.1 px), one pass over it for arc length, and one
6-number transform per copy (300 copies: well under a millisecond). The GPU cost is the shape system's: one record per
copy, 10k shapes draw in about 0.16 ms at 1280 x 720. Nothing per frame: the spine, the count and the stamp are set once
(a live change of them rebuilds the copies); the shape system's own live values (colours, opacity) move as usual.

## Refuses
- 3D: copies are placed in the picture plane; a spine with z or a tube seen in perspective is not modelled (scale along
  the path can fake a little depth).
- A stamp that brings its own placement (`transform`, `rotate`, `scale`, `skew`, `translate`, `origin`, `repeat` on the
  stamp shape): the stamp's frame is the spine's, so its turn and size go in the system's `rotate` and `scale`.
- Varying the shape itself along the path (a morph between two outlines, as Illustrator blends between different shapes):
  one shape, pressed many times.
- Unbounded work: at most 20000 copies.
