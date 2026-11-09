# rule/frilled-skin

## What it makes
A crumpled ball of fine grains with frilled, coral-like leaves that ripple while it turns, lit through its own opacity so
the leaves shade and shadow each other (arena-12646541: a gold-grey particle render lit from the upper left). Meant for any
dust held to a form that is no primitive: coral, lettuce, a brain-like ball, a crumpled sheet of sand, a frilled bloom.

## The process
Grains settle on a skin and stay there: the rule places every grain each frame in closed form, so the form is exact from
frame 0 and nothing drifts off it. Each grain has its own direction from the centre (from its seed); the skin's radius
along it is the base `radius` pushed out by `amp` times a ridged multifractal of that direction (`octaves` ridged layers,
`freq`), read through a domain warp (`warp`, `warpFreq`) so the crests curl instead of running straight, plus low
`lumps` that make an irregular blob rather than a ball. A ridged noise is high only along thin crests, so a radius pushed
out by it stands up in thin walls: the leaves. A `fill` share of the grains sits lower down its leaf (height × u^`fillPow`)
so leaves read as solid sheets rather than outlines, a `core` share fills a solid ball under the frills (it is what makes
the far side of the lamp go dark), and `thick` gives the skin a depth. The noise drifts with time (`speed`: the frills
ripple) and the whole skin turns about `axis` (`turn`). Lit by the particle shadow (premultiplied, sorted by depth, the
smoke shade), the leaves shade and shadow each other.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "crumpled ball of grains with frilled coral ridges lit from the side"`:
  `templates/smoke-rings-lit`, `templates/smoke-fibres`, `templates/smoke-holes`, `templates/smoke-ball`, `rules/morph`
  (lit dust masses on a sphere, a box, a torus: no frills).
- `node tools/library.mjs search "grains settle on a frilled rippling surface displaced sphere"`: `sdf/sphere`,
  `emitters/sphere`, `rules/sphereCollide`, `rules/spawnOnDeath`, `rules/morph`, `emitters/shell`: morph knows six
  primitives and no displacement.
- `node tools/library.mjs search "ridged noise displacement morph skin sdf"`: `rules/sdfCollide` and `rules/sdfAttract`
  (they need a baked 3D distance texture from a mesh: there is no mesh of a frilled ball), `rules/noiseDisplace` (moves
  positions through noise each frame: a wobble, not a form), the `sdf/*` primitives.
- `node tools/library.mjs search "frilled skin ridged displaced sphere particles on a surface"`: the same entries. The
  researcher's gap tag `particles-on-sdf` asks for a frilled skin as data; the manual's plugin example is this name.
- The piece first did it as an inline post rule (`frill`); the gap tag names it, so it is a plugin.

## Cost
Per grain per frame: three noise reads for the warp, up to six for the ridges, one for the lumps, six hashes. At 1.6M
grains the simulate pass ran about 0.4 ms on the master tier.

## Refuses
It does not simulate anything (the grains go where the formula says; no collisions, no flow), makes no holes or overhangs
other than the leaves' own folds, takes no mesh, and draws nothing itself: the look is the particle system's shade and
shadow.
