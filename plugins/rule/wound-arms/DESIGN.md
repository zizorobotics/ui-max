# rule/wound-arms

## What it makes
A disc of dust whose density lies in trailing spiral arms: the clumps and gaps of a noise laid long ago, wound by the
disc's own turning into arcs that curl round the centre, tighter inside than out. Built for arena-13917008 (a tilted
galaxy of blue threads whose arms are piled-up threads around a white core) and meant for any spiral of dust: galaxy
discs, a whirlpool of sparks wrung into banded arms (arena-13419164), drains, cyclones seen from above.

## The process
Time, applied at birth. A disc that turns faster inside than out (a flat rotation curve: every radius moves at the same
speed, so a ring of radius r turns by `wind / r` radians over the disc's past) shears whatever pattern its dust started
with into trailing spiral arms. Instead of simulating that past, the rule runs it backwards in closed form when each grain
is born: it takes the grain's place in the disc (radius and angle about `axis`, through `center`), turns it back by
`wind / r` (never more than `wind / rmin` near the centre), and reads the starting pattern there (fBm noise of `scale`,
moved by `offset`). Where the noise was dense the grain keeps its colour, where it was thin it keeps `floor` of it
(`lo` / `hi` set the edges of the arms), so the arms are made of the same grains as the gaps, only denser and brighter.
It also gives the disc a thickness (`thick`, swelling toward the centre over `bulge`; `keep` is the share of the
emitter's own height that survives) and a brightness that falls with radius (`fall`, over a `base`). The disc then keeps
turning the same way under the piece's own rules (`orbit`, `vortex` or an inline rotation curve), so the arms go on
winding where the rule left them. `wind` > 0 winds trailing arms for a disc that turns right-handed about `axis` (the
sense `orbit` and `vortex` use); `target` 1 thins the colour's alpha instead of its light (occluding smoke).

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "spiral galaxy of glowing threads"`: `generators/spiral` (a drawn Archimedean or log
  spiral line, strokes only), `rules/gravityWell` (inverse-square pull: orbits need hand-set tangential speeds, and a
  disc of them shows no arms), `shades/soft`, `fields/curlOf`. No arms.
- `node tools/library.mjs search "dust orbiting a centre differential rotation arms"`: `rules/orbit` (every radius at one
  speed: no shear), `rules/vortex` (a force that shears, but from an even disc it winds nothing visible within a loop of
  74 frames, and it does not slow at the centre), `rules/attract`, `emitters/disc`.
- `node tools/library.mjs search "spiral arms density wave disc"` and `"paletteBy spiral pitch arms"`:
  `generators/spiral`, `emitters/disc`, `rules/density` (neighbour counts), `rules/birthColor`, `emitters/texture`. The
  emitter palette lays colour by noise or at random, not wound about a centre (the researcher's gap tag `spiral-arms`
  asks for exactly this: "a birth density by a spiral pattern … or an inline emit rule").
- The piece first did it as an inline emit rule (`wound`); the gap tag names it and arena-13419164 needs the same arms,
  so it is a plugin.

## Cost
Once per grain, at birth: one basis, one atan2, one fBm of 4 octaves, a few multiplies. Nothing per frame.

## Refuses
It does not move grains in time (the turning is the piece's rules), does not make leading arms other than by a negative
`wind`, draws no bar and no fixed number of arms (the arms are as many as the noise's clumps: lower `scale` for fewer,
broader ones), and paints nothing between grains.
