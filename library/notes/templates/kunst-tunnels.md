# kunst-tunnels: not the start for the diagram plates (noir-line-2, 2026-11-09)

The noir line lane's verdicts name `kunst-tunnels` as the start for every plate of `collection/arena/diagrams-without-context`
(1200 × 1200, #dcdcdc line on black, a four-line caption in a neo-grotesk). It is a pale poster of black blocks: nothing
in it carries over but `display: flat`. Start a plate from the plate templates instead:
- `bell-plate` (arena-50121193, 0.990): the caption tools. `python recipes/score-diagram/bell-plate/caption.py arena-<id>
  x0 y0 x1 y1 <piece>/caption.json --light` groups boxes.py's ink marks into lines, words and descender fragments;
  `captionSystems()` in `bell-plate/caption.mjs` sets them in Arial (grow -0.12 matched the plates' ink), checking every
  count against the text you write. A caption costs one command and four lines of text. Also: a family of curves traced
  off the plate (column cuts assigned to the nearest curve, a smooth free-exponent bell plus its residual).
- `tide-arrows` (arena-25014376, 0.991): circles fitted to radial cuts, a ring of samples for a starburst, arrows refined
  from grid-read guesses, and the plates' filled notched arrowheads as shape paths.
- `two-pins` (arena-28239883, 0.994): many circles fitted one by one, and dashed lines read off the plate with the vector
  tool's alignment (`library/notes/systems/strokes.md`, "dashes as a vector tool lays them").
`disc-bites` (flat editorial, arena-25070182) is the same series with shape fills. The plates' pens differ (2.15, 3.18,
2.67 / 2.17 / 2.0 px): measure each by integrated coverage across the line, not by its 50 % crossings or the trace's width.
