# systems/shader: four traps and one trick (signal-glitch-2, 2026-11-09)

- **The WGSL library already defines `TAU` and `PI`.** A `const TAU = …` of your own does not compile, and the capture
  only says `CAPTURE FAILED: Waiting failed: 120000ms exceeded`, with no page error. Use the library's.
- **A keys driver with `wrap: true` must not have a key at t = 1.** It stops the page with `wrap needs a period longer
  than the points' span (period 1)`. Run the capture without `| tail` once to see the `[page error]` line.
- **`i.pos.xy` is the pixel centre.** A row or a grid measured off a reference in pixel indices (row 3.20 = between
  pixels 3 and 4) sits at fragment y 3.70: add 0.5 to measured phases, or the lattice lands half a pixel off. On the dash
  screen of arena-1513761 that halved the per-pixel error.
- **Tone first when the region map swings.** compare's region follows the mean luma closely: on a dark-ground screen it
  went 0.67 → 0.07 → 0.80 as the mean went 0.30 → 0.17 → 0.276 against 0.274. Measure the mean luma and the lit and
  dark shares against the reference before changing anything else.
- **`patch` is a reserved word in WGSL** (as are `layout`, `filter`, `target`, `set`, `meta`, `pass`, `smooth`): a param
  named `patch` fails with `'patch' is a reserved keyword` at the line of the generated uniform struct (op-warp-2).
- **Derivatives need uniform control flow.** `dpdx` / `fwidth` inside an `if` that depends on the pixel does not
  compile: compute the coordinate everywhere and multiply by a 0/1 mask afterwards (`plugins/system/tube` does this for
  its stripes, with a second coordinate whose atan2 seam sits on the other side, so the derivative never sees the jump).
- **Trick: a line screen as the level sets of a phase.** Lines that bend, pinch and fold without ever breaking:
  `phase = (x + push(x, y, t)) / period`, ink where `fract(phase) < duty`, coverage from the distance to the band edge in
  phase units over `length(vec2f(dpdx(phase), dpdy(phase)))` (times a sharpness: 4 for a gif's 0.8 px edges).
  `recipes/dither-1bit/grain-screen.json` (op-warp-2).
- **Trick: a coarse field as data.** `"images": { "field": { "url": "field.png", "srgb": false } }` keeps the bytes as
  numbers; `"inputs": { "field": "@field" }` then `textureSample(field, linear, p / F.res)`. A hue field stored as a
  vector scaled by saturation (r = 0.5 + 0.5 s cos 2πh, g = 0.5 + 0.5 s sin 2πh, b = value) can be blended between
  keys and turned by a driver without crossing grey (`recipes/glitch-signal/crt-swirl.json`).
