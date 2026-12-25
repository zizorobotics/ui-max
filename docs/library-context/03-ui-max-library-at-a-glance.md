# The library at a glance

## Think of it as a kitchen
- **Atoms are the pantry and the basic techniques.** A particle rule is a technique like "simmer", an emitter is where
  something goes into the pan, a finishing pass is a glaze. There are 170, all made by the engine's builders (file 4).
- **Templates are proven recipes,** stored in `recipes/`. Each is a whole piece written as data, tested against one
  reference and scored. There are 91.
- **Plugins are new techniques a cook invented** and wrote down for everyone. There are 19, all made by bots (file 1).
- **Pieces are the dishes served.**
- **Notes are the margin notes** in the cookbook: what went wrong and how it was fixed. There are 35.

A bot cooks from a recipe when one fits, then mixes recipes, then changes values, then works from the pantry, and
invents a new technique only when nothing else will do.

## Each part, strong and weak
| part | count | strong | weak or unused |
|---|---|---|---|
| systems | 11 | custom shaders (106 uses), drawn strokes (69), type (53), flat shapes (51), particles (34) | lit 3D meshes (2 uses), scattered heaps (3) |
| particle rules | 47 | smoke and flow: drag, curl flow, morphing into shapes, vortex rings, containment, jitter, flicker | 32 never used in a template, among them flocking, collisions, colour and size over life, spawning on death |
| emitters | 10 | spheres, boxes, points, lines, shells, discs, rings | torus, cone and image-shaped emission never used |
| shades | 7 | soft and smoke sprites | all seven are particle sprites: no surface material at all |
| strokes generators | 22 | text in a stroke font (26 uses), circles, music notation, rays, rings | stars, spirals, roses, Lissajous figures and polygons never used |
| finishing passes | 37 | blur (82 uses), paper (38), bloom, film grain, colour grade, 1-bit, photocopy, collage | VHS, glitch, CRT, scanlines, halftone, toner and misregistration exist but no template uses them |
| fields | 13 | physarum trails | fluid and automata used once each; reaction-diffusion and the field operations never used in a document |
| bitmap patterns | 17 | | only one used |
| distance-field shapes | 6 | boxes, capsules | torus, cylinder, ellipsoid unused |

## Templates
- **Strongest vibes, by eye:** pixel craft 99, 1-bit & stipple 89, flat editorial 88, noir line 84, type as matter 83.
- **Weakest:** dust & smoke 57, signal & glitch 61, scan & relief 62, colour bloom 66.
- **Best per vibe:**
  - pixel craft: `house-props`, `woven-rug`;
  - 1-bit & stipple: `snork-carve`, `swelling-dots`;
  - flat editorial: `disc-bites`, `kunst-tunnels`;
  - noir line: `two-pins`, `ring-wave`;
  - type as matter: `star-specimen`, `gooey-letter`;
  - colour bloom: `orb-run`;
  - chrome & bevel: `shard-ring`, `salmon-seal`;
  - toner & grit: `stretched-plant-dyes`;
  - op & warp: `half-ring-turns`;
  - scan & relief: `graded-wash`;
  - dust & smoke: `spark-orb`;
  - signal & glitch: `crt-swirl`.
- **All 91 are Section A.** No template exists yet for an interface, a glossy look or a web page.

## What the notes teach
The 35 notes come down to a few lessons:
- **Measure the reference before tuning.** Read its pixel pitch, palette, line widths, motion and timing first. A guess
  about how something moves is usually wrong.
- **Fit the renderer's own model to the reference.** Write it as a small numerical twin and let a solver place the
  shapes, rather than placing them by hand.
- **Ask what made the original.** A lamp or the paint? A stack of copies or a moving scanner bar? A screen or
  continuous tone? The answer picks the technique.
- **Colour-space traps.** Edges drawn in display space need sRGB coverage. A blur's radius is not its sigma.
- **Pixel art:** structure first, then the hand's breaks. A website shrinks pixel art with its own filter.
- **Dither:** one screen per material, and the Bayer lattice cannot move.
- **Engine traps:** reserved shader words, derivatives that must stay outside branches, the pivot of extruded type,
  dash patterns on circles.
