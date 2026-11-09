# system/mark-grid

## What it makes
Letters made of what they are printed with: a fixed grid of one mark (a slanted dash, a capsule, a disc, a box, a concave
four-point star, filled or as an outline) where each cell's mark is on, dim or off. The grid's tones come from data (rows
of digits: a letter bitmap transcribed off the reference, a line printer's cells) or from a layer read at each cell's
centre (a word set in a font and sampled). Built for arena-10025454 (De la Lorraine, an alphabet of condensed capitals
made of one slanted dash on an 11 x 9 grid per letter, the rest of each cell in dim dashes) and arena-11579709 (LEO GEMINI
ARIES set in star outlines touching tip to tip, some on half steps); the lane's tag `mark-grid-from-mask` names the move
for others (the 1873 newspaper letters built from small type, the line-printer map, a dot grid under a letter).

## The process
A signboard or a dot-matrix display: a fixed array of identical elements, each switched to a level. Nothing moves to
form a letter; the letter is which elements light. A pixel asks the cells around it (as many as the mark can reach past
its own cell) for their tone and for its distance to their mark; the strongest lit mark wins, with an antialiased edge
`edge` px wide. The mark is one signed distance (a parallelogram leaning `lean` px, a capsule at an angle, an ellipse, a
box, a square less four corner discs for the star), so outlines are the same distance taken as a band. In rows mode the
tones are packed four to a word into the shader (generated per document); in sample mode each cell reads the layer once
at its centre and switches between `off` and `on` at `level`. Tones scale the ink in display values when `gamma` is srgb
(the default: a video frame or a 2D tool lays its edges that way), so a quarter-tone dim dash is a quarter of the white.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "alphabet of slanted dashes on a grid, letters lit bright, background dashes dim"` →
  templates/thread-on-copy, generators/text, templates/dash-fray, templates/tower-screen, generators/grid, passes/halftone,
  templates/font-periods, templates/kunst-tunnels. `"grid of one mark sampling a mask layer per cell"` → passes/amiga,
  passes/errorDiffuse, generators/grid, passes/stipple, plugins/rule/perforate, templates/line-printer-map,
  templates/weave-field. `"ascii pass mark atlas cell"` → passes/amiga, line-printer-map, passes/copyGeneration,
  font-periods, passes/errorDiffuse, plugins/effect/dye-grain, systems/glyphs. What each lacks:
  templates/dash-fray (one upright box per cell on a measured lattice, lit by keyed bands: its `dashAt` is axis-aligned and
  its lighting is band edges, not a picture; no slant, no per-cell data), passes/halftone and passes/errorDiffuse (screens
  of dots sized or dithered by brightness, not one mark switched per cell), systems/shape `repeat: { grid }` (copies of one
  shape, every copy the same tone: no per-copy tone from data or a layer), systems/pixels (square art pixels only),
  templates/line-printer-map (characters of a font per cell through glyphs: right for a printer, wrong for one drawn mark),
  generators/grid (rules, not marks).
- The researcher's verdict for arena-10025454 proposed an inline shader with `#include <shapes>` capsules; the same move is
  needed at once by arena-11579709 (stars) and is tagged `mark-grid-from-mask` across the lane, so it is a plugin.

## Cost
One full-screen pass. Per pixel: (2 rx + 1)(2 ry + 1) cells (the mark's reach in cells: 3 x 5 for a leaning dash, 5 x 5
for a star on a half-pitch grid), each a word read (rows) or one texture read (sample) and one distance. A 95 x 9 dash
grid at 960 x 720 is well under a millisecond. Tones up to 65536 cells per system, as a private array in the shader (one
system per block of rows with its own origin).

## Refuses
- Marks that differ per cell in shape, size or angle (one mark per system: use two systems).
- Overlap order: where marks of neighbouring cells overlap, the brighter one wins (no stacking, no blending of two inks).
- Animation of the tones themselves: rows are fixed data; a layer that changes (sample mode) or `visible` drivers on
  several systems are how cells switch over time. The lattice, edge, ink and levels are live (drivers).
- A lattice that is not rectangular (rows shifted by a fraction, a hexagonal grid): set one system per shifted block.
