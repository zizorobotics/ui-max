# system/tube

## What it makes
A thick tube that runs along a 3D path (a trefoil or torus knot, or points you draw), seen flat: one fill colour, with
stripes painted along its surface that follow the tube round its bends, roll round it over the loop and twist along it,
and with every crossing decided by depth, so the tube passes over and under itself. Over a field drawn before it (lines,
a pattern) the tube hides what is behind it, and the field shows again through its loops. Built for arena-549724 (a
trefoil as a black tube with white stripes, rolling, on thin white horizontal lines over black, where the tube is pure
black on black and only its stripes and the gap it cuts in the lines draw it); it closes the research's `tube-along-path`
and `tube-surface-lines` gaps, and a tube of stacked outlines seen in perspective (`stamp-tube`'s `stamp-in-perspective`)
is the next use.

## The process
A hose pushed through a bent wire frame, or a ball pressed along the path at every step and the dents merged: a tube is
a sweep of one sphere along a centre line. Seen from far away (an orthographic view) a sphere is a disc, so the picture
of the whole sweep is the union of the discs round the projected centre line, and the surface the eye sees at a pixel is
the front of the nearest covering sphere. Paint is put on the tube the way a candy-cane maker lays stripes on a rope
before twisting it: lines at fixed angles round the tube in a frame that rides along the path (across the tube in the
path's plane, and out of it), so the stripes bend with the tube, and turning that frame along the path (twist) or over
time (roll) moves them as a rope rolling in the hands would.

## Library search (what exists, why it is not enough)
- `search "trefoil knot tube with white stripes along its length"`: `generators/knot` (a (p, q) torus knot as a closed
  wire for strokes, a line not a tube: no width in depth, no surface), `templates/stamp-tube` (mine, shift 1: stacked
  outlines along a 2D spine; no depth, no surface frame), `templates/crt-swirl`, `plugins/system/ribbon` (a flat band
  along a 2D path).
- `search "raymarch distance to a curve tube stripes by angle around it"`: `plugins/system/raymarch` (a lit SDF scene
  through the document's camera: a tube is possible as your own map(), but it is shaded and lit, needs a camera fitted
  to the reference, and the stripes would be your own material code; the flat sweep is exact and simpler for line art),
  `rules/morph` (particles onto shapes), `emitters/torus`, `templates/dither-ring` (a torus raymarched once, no path).
- `search "horizontal lines field hidden behind a black shape occlusion"`: `systems/shape`, `passes/scanlines`,
  `fields/*`: occlusion between two line systems only by drawing order, which this system gives (it draws over what
  came before, with exact coverage).
- The researcher's verdict for arena-549724 names the same lack: "no document system draws a tube along a curve; the
  surface stripes need a frame along the knot written in code" (`tube-along-path`, `tube-surface-lines`).

## Cost
One full-screen pass. Per pixel a flat loop over the path's samples (`samples`, default 720, at most 2048): a 2D distance
each, a square root for the covering ones; then one frame and one stripe lookup for the front sphere. 720 samples over
500 x 500 px take 0.23 ms on the reference machine. The path is baked once into a private array of the shader (the knot's
shape is set when the system is made); the view (spin, tilt, wobble), the centre, the radius, the colours and the stripes
stay live.

## Refuses
- Perspective, lighting and shading: the tube is flat colour and stripes (use `plugins/system/raymarch` for a lit tube).
- Radii that vary along the path, open ends with caps (the path is closed; an open path's ends show as round sphere ends).
- Stripes that cross the tube (rings round it, a chequer): only lines along it, at fixed angles round it.
- More than 2048 samples (a path that long should be split into tubes), and a path that leaves the view's depth.
