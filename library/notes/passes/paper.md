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
