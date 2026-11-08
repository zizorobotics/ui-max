# rule/perforate

## What it makes
A sheet or mass of dust torn into round holes: a swiss-cheese of see-through holes, each with a dense lip of grains
piled at its rim, that open, hold and close as a driver says. Built for arena-27848686 (frames 10–16: the box of grey
dust pocked with rows of oval holes; frames 54–58 and 82–99: the big mass with a few round holes), and meant for any
perforated sheet of grains (lace-like dust, a slab with tunnels such as arena-13903673).

## The process
Punching a sheet. Across the mass lies a field of cylinders, all along one `axis` (toward the camera by default): the
plane across the axis is cut into square cells of `cell` world units and each cell holds one punch, jittered from the
cell's centre, present with probability `density`, its radius `radius` × `cell` varied per punch by `vary`. Every frame,
after the grains have moved (post phase: a constraint, so no step carries a grain into a hole), a grain inside a punch is
pushed out across the axis toward the punch's rim (`strength` 1: all the way, a hard edge; lower: a soft edge that takes
a few frames) and loses the velocity that would carry it back in. The grains it moves pile up at the rim, so each hole
gets a lip that the shadow lights; nothing is painted, the holes are where the dust is not. `kill` 1 removes the grains
instead (a clean cut, no lip). `depth` limits the punches to a slab along the axis (the front sheet only), and `offset`
moves the whole field (drive it to let the holes travel with the mass).

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "sheet of dust torn into round holes"`: `templates/smoke-fibres` (0.715 on this
  reference; its own note lists "the swiss-cheese sheet of frames 9–17" as missed), `templates/smoke-rings-lit`,
  `rules/morph`, `rules/vortexRing`, `emitters/sphere`: masses, rings and shapes, no holes.
- `node tools/library.mjs search "perforate punch holes swiss cheese"`: only the smoke templates and two unrelated
  templates (talk-normal, lace-relief: a lace photograph in a shader).
- `node tools/library.mjs search "worley cellular push particles out of spheres"`: `rules/collideParticles`,
  `rules/contain`, `rules/morph`, `emitters/shell`: walls and shapes, no field of holes.
- `node tools/library.mjs search "hole"`: `rules/repel`, "a hole opened in a cloud": one push from one point, a single
  round hollow, not a field of through-holes; `rules/sphereCollide` keeps grains outside one sphere. Twenty `repel` or
  `sphereCollide` rules could place twenty holes by hand, but not a jittered field that opens and closes as one driver,
  and repel's force-based push leaves the edge soft.
- `plugins/rule/sway` is the only plugin (a travelling push). The researcher's gap tag for this reference
  (`smoke-choreography`) names this exact addition: "a hole-punch rule (kill or push grains inside driven spheres placed
  by noise, so a sheet tears into round holes)".

## Cost
Per particle per frame: one basis, one flat loop of 9 cells (three hashes and a length each), at most one push. No
neighbour grid, no textures, no extra passes. At 4M grains it adds well under a millisecond to the simulate pass.

## Refuses
No holes along a curved surface's own normal (one straight axis for the whole field: tilt it with `axis`); no ragged or
torn hole shapes (round, varied in size only; pair it with `curlFlow` or `jitter` to rough the lips); no growth of its
own (the size is `radius`, driven by keys); it never adds grains, it only moves or removes them.
