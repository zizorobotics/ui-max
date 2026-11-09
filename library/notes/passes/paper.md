# paper: keep the document seed small (flat-editorial-1, 2026-11-08)

`paper` offsets its hashes by the frame's seed: `seed = U.seed + F.seed * 1.37`, then `hash12(px + vec2f(seed * 41.0,
seed * 7.0))` for the scanner noise and `fbm2(sp / … + vec2f(seed * 1.7, seed * 0.3))` for the mottle (lib/engine/paper.js,
PAPER_FS and sheet_texture). `F.seed` is the document's `seed`. With a piece seeded by its arena id (seed 1489014) the
noise offset is ~8.4e7, where an f32 holds only every 8th integer: the noise is constant along 8 px runs of a row and
shows as **fine horizontal streaks through every inked area** (and the mottle goes blocky). It looks like fibre; turning
`fibre` down does not remove it. Seeds below ~10 000 are safe (`"seed": 14` cleared it). The pass's own `seed` param is
added unscaled, so vary the throw with that one.

# paper as a riso ink (flat-editorial-1, 2026-11-08)

One-ink riso on a photographed sheet, in one step: draw the whole master dark on white into a layer, then
`{ "type": "finish", "src": "@ink", "blend": "multiply", "post": [["paper", { "invert": true, "tone": [1.1, 1.1, 1.1],
"ink": "#4853de", "fibre": 0.05, "mottle": 12, "noise": 0.045, "vignette": 0 }]] }` over the ground and the white cards.
A tone above white (linear 1.1) lets an overexposed photograph clip the paper to 255 while the ink keeps its grain;
the ink colour stays exact at full coverage (the dye is ink / tone). A photo on the same plate is screened finer than the
camera sees: screen it at twice its size (copyGeneration, 1 px cells) and lay it back at half size with an image system,
so each pixel averages four dots. `recipes/zine-flyer/palm-riso.json` does all of it.

# paper as a painting's washes, and a photographed painting's light (scan-relief-1, 2026-11-09)

Thin washes on gesso are dyes: draw each wash as a coverage mask in pure r, g or b (shape boxes on the measured edges,
`blend: "add"`, a feather for the soft ruled edge) and lay them with `inks` (`opaque: 0`). Where two soft edges overlap the
dyes multiply, so a band's faint dark seam comes for free. An ink can never be lighter than the tone in any channel
(the transmittance is clamped at 1): when a band is redder than the "white" around it, the white is not the ground: make
the tone brighter and paint the white as the blue wash at a quarter strength (`#890000` coverage = 0.25 linear).
`light: { angle, amount }` falls off **linearly** and in grey. A painting photographed under a lamp falls off on a curve
and warmer on its dark side (arena-1240484: 33 % at the top in linear light, quadratic from the bottom; 22 / 13 / 9 % in
r / g / b at the left, cubic): leave `light` out, fit the falloff on the reference's row and column means, multiply it as
a `shader` system (`blend: "multiply"`) after paper, and solve the inks under full light by dividing the measured colours
by it. A brush's uneven load: multiply a stroke field into the masks before paper and `drag` it (mean, along the strokes)
in a `finish` from the masks into a second layer. `recipes/xerox-print/banded-wash.json` does all of it.

# paper widens a pen by about 1 px (paper-ink-2, 2026-11-09)

With `bleed` 0.1 and `level` 0.32 (four-elements' settings) a 2.3 px strokes pen prints about 3.3 px wide: the scan's rules
were 2.5-2.8 px (arena-670775). Dump a cross-section of one rule on the scan and on your render (a column of grey values)
and set the pen about 1 px under the printed width; there 1.85 px took the strokes term from 0.93 to 0.98.

# paper: a graded wash is a density field, not a lamp (scan-relief-2, 2026-11-09)

Before fitting a lamp falloff to a photographed painting, look at a band that should share the light: on arena-1240485
(the other Agnes Martin) the field darkens 0.6x toward the top right while the cream band above it is flat across, so
the grading is the paint. Lay it as a wash whose DENSITY varies: fit the smoothed log colour of the field as
alpha_k + beta_k D(x, y) with D a cubic in u, v plus a few edge exponentials (a pooled line under a ruled stripe, a thin
rim at the edge the brush started from), then the even wash's ink is exp(alpha_k) on a tone of 1 and the grey wash's ink
is exp(beta_k) per unit density; D goes into the coverage (`g`) through a shader multiplied into the masks.
`sketches/xerox-print/1240485-two-squares/measure/fit.py` does the fit and `recipes/xerox-print/graded-wash` is the
template. Two notes: a `drag` mean after the load carries any edge term 10-15 px along the drag (shorten the rim's
width), and a fitted D extrapolates below 0 in the corners the fit did not sample: floor it (`dMin` 0.1), or the corner
turns to the pure first ink (cyan here).
