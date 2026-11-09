# system/raymarch

## What it makes
A raymarched distance-field scene as a document system: the piece writes its scene as WGSL (`fn map(p: vec3f) -> vec2f`,
optionally `fn material(id, p, n) -> Material`, both usually `"file:…"`), and the system draws it through the
document's camera into the image or a layer, lit by a sun given as azimuth and elevation (soft shadows) and up to three
point lights, with ambient occlusion, writing the shared depth so `ssao` and later 3D systems composite with it. Built
for arena-1965622 (thousands of thin folded walls on a triangular lattice rising into mounds under a low sun), where
the scene is `sketches/particle-matter/1965622-folded-walls/walls.wgsl`; it closes the research's `sdf-system` gap.

## The process
A camera looks at a world that exists only as a distance: from every pixel a ray steps forward by the distance to the
nearest surface until it touches one (sphere tracing), the surface's normal is the distance's slope there, and the
light is found the way a photographer's sun finds it: a second ray toward the sun stops at anything in the way (a soft
penumbra from how near it passed), and the open sky the surface can see sets how much ambient reaches it. A sun is a
lamp so far away that its rays are parallel: the system places one at `distance` along the azimuth and elevation and
gives it the brightness that lights a surface facing it with `intensity`. The scene is the piece's own process (a
tiling's walls extruded by a mound field, a lattice of studs, folded paper); the system only stages and lights it.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "thin folded walls on a triangular lattice rising into mounds under a low sun"`:
  flow-lattice-cube, glossy-lattice-cube (instances of capsules: lit meshes on a lattice, not walls on a tiling's edges),
  bison-ridge, banded-wash: nothing that extrudes a tiling.
- `node tools/library.mjs search "raymarched distance field scene soft shadows ambient occlusion"`: shades/soft,
  fields, relief (a heightfield under a lamp, 2D: no cast shadows, no walls), ssao (occlusion from an existing depth),
  sdf/box (a primitive for morph), dither-ring (a raymarched torus, but as a code piece): the raymarcher (`sdfPass`,
  lib/engine/sdf.js) is in the foundation, yet no document system reaches it, so every raymarched reference has been a
  code piece with its own camera, light and pass wiring.
- `node tools/library.mjs search "cell extrusion tiling edges height field walls"`: trailField, flowField, weave-field,
  reaction, lace-relief: nothing.
So the plugin is the missing system type, not a new raymarcher: it wraps `sdfPass` unchanged and adds the sun.

## Cost
Whatever the scene costs: one full-screen pass of `steps` marches per pixel, plus a shadow march (up to 96 steps) per
light per hit and 5 occlusion taps. The walls scene (27 walls per distance, 200 steps) draws 500 x 640 in ~15 ms on the
RTX 5090. No textures beyond the target and the shared depth; all loops are the engine's bounded ones and the scene's
own (the walls' flat 3 x 3 loop).

## Refuses
It does not raymarch anything the piece did not write (no stock scenes), does not tone map (the document's display does),
does not reflect or read an environment (sdfPass's `env` and `reflections` stay with code pieces for now), and does not
accept a `material` inside the scene string (it would clash with the default one: give it on its own).
