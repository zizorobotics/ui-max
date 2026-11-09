# rule/let-go

## What it makes
Grains that let go of a shape they were held to: a ball of sparks that sheds a spray from one side, flings arms of sparks
off its rim as it spins, peels a whole sheet off one flank and later drips a tail from its underside. Built for
arena-13419164 (a ball of gold sparks that spins, wrings into a spiral with a crescent and banded arms, and spills a tail)
and meant for every dust form that comes apart: a sand heap thrown off a rock (arena-12579853), a perforated sheet whose
ragged edge drifts away (arena-13903673), a figure of beads whose head scatters into spray (arena-14558609).

## The process
A held shape is a kind of grain that a `morph` (or a spring home) keeps in place. This rule runs on that kind (give it
`only`) and turns grains into another kind (`to`, the index in the system's `kinds` list) one by one: a grain lets go the
frame its random tag (`misc.w`, fixed at birth) falls under `share` times a side weight, so driving `share` upward over the
loop lets a running total go, in a random order that never repeats a grain. The side weight is a smoothstep (`cone`) of
the grain's direction from `center` against `side`: the left limb first, then the rim on the right, then the underside.
`gate` lets only grains whose `misc.z` is high go (an emit rule can put a material noise there: then only patches let go,
and a spinning ball turns those patches into nozzles that draw separate arms, as a garden sprinkler does). At that moment
the grain keeps the speed it had (the spin), takes `kick` straight out and `tkick` along the turn about `axis`, grows by
`grow`, and may get a new `misc.z` (`bright`) for the piece's light rule. From then on the new kind's rules carry it
(gravity and drag `only` on it, an `attract` to orbit, a second `morph` `only` on it that gathers it back later). The
piece's spin and hold stay on the held kind, so the two populations part without any rule knowing about the other.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "glowing gold spark ball with a bright rim and dark swirls inside"`: `templates/galaxy-
  threads`, `templates/smoke-ball`, `templates/smoke-rings-lit`, `templates/strand-ring`: held or flowing masses, none
  that sheds grains.
- `node tools/library.mjs search "particles held to a sphere skin released into a vortex then gathered again"`:
  `systems/particles`, `rules/vortex`, `sdf/sphere`, `rules/vortexRing`, `emitters/sphere`, `rules/collideParticles`: the
  holding (`morph`) and the flows exist; letting go is all at once (a `morph` strength key) or never.
- `node tools/library.mjs search "morph sphere band strength keys spin about the view axis"`: `rules/morph` (its `strength`
  key releases every grain in the same frame, and its `damping` keeps sliding released grains along the surface even at
  strength 0, so a peeled sheet never leaves), `rules/vortex`, `emitters/sphere`.
- `node tools/library.mjs search "grains let go of a held shape and fly off by a rising share"` and
  `"switch particle kind release from morph"`: `rules/spawnOnDeath` (children at death: new grains, not the same grain
  carrying its speed), `rules/interact`, `emitters/point`. Nothing switches a grain's kind while it lives.
- The piece first did it as two inline update rules (sparks and a peeled sheet); the lane has three more references that
  shed grains from a held form, so it is a plugin.

## Cost
Per grain per frame: one normalize, one smoothstep and a compare; the grains that let go that frame add one cross product.
No loops.

## Refuses
It never takes a grain back (a running total: a falling `share` stops letting go, it does not regather; gather with a
`morph` `only` on the new kind), does not move grains itself beyond the one kick, does not pick grains by place on the
shape except through `side`, `cone` and `gate`, and needs `only` (without it a grain could be let go again by another
instance with another `to`).
