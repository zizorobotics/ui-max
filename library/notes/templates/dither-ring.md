# dither-ring: its own reference measures better as bayer-torus (1-bit-stipple-2, 2026-11-09)

dither-ring (0.865, region 0.70) is the mwrc dither gif (arena-14871647) said by eye. Measured off the gif's own cells,
`templates/bayer-torus` reaches 0.936 (region 0.90; 97.5 % of its 77 x 77 x 54 cells). What dither-ring gets wrong:
- **The screen's offset.** The gif uses the standard 8 x 8 Bayer matrix shifted two cells in x and y; `errorDiffuse`'s
  `bayer` kernel reads `bayer8(cell)` from cell 0, 0 and has no offset, so the lattice opens in other cells (the region
  map's main loss). Screen inline (a 64-entry table in the shader) or start from bayer-torus.
- **The camera.** The gif is a perspective render (camera distance ~6.45 at view 2.26): the near side of the turned
  ring is wider. dither-ring's orthographic rays miss by a cell or two at the silhouette in the oblique views.
- **The centre.** The small render is centred on a pixel, half a cell up and left of the grid's middle.
- **The softness.** Not a blur: a nearest export shrunk by a one-pixel tent (`effect/pixel-upscale`, kernel export,
  radius 1, on the measured grid pitch 7.786 x 7.7925, origin 0.243, -0.0075).
How to find these on another small dithered render: `sketches/dither-1bit/14871647-bayer-torus/` (measure.py: the grid
and the cells; screen.py: the matrix and offset by the fewest neighbour pairs where a higher threshold is lit and a lower
one dark; fit.py: the primitive, camera and light against the cells in numpy).
