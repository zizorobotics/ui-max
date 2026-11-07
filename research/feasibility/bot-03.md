# Bot 03: dust & smoke (43 references)

Research only, no GPU. Every reference was looked at; the 13 gifs without a trace were analysed into
`research/feasibility/traces/` (file-path form of analyze.py, see the first manual note); the 6 existing traces were read
in place. One file per reference in `research/feasibility/items/`.

## Counts and mean expected score

| vibe (any position) | refs | now | close | partly | not-yet | mean expected |
|---|---|---|---|---|---|---|
| **dust & smoke** (primary for all 43) | 43 | 0 | 17 | 20 | 6 | **52** |
| colour bloom (second vibe) | 8 | 0 | 2 | 6 | 0 | 51 |
| noir line | 5 | 0 | 3 | 2 | 0 | 58 |
| scan & relief | 2 | 0 | 0 | 2 | 0 | 46 |
| flat editorial | 2 | 0 | 1 | 1 | 0 | 55 |
| 1-bit & stipple | 1 | 0 | 1 | 0 | 0 | 66 |
| type as matter | 1 | 0 | 1 | 0 | 0 | 64 |

By verdict: close mean 64, partly 48, not-yet 31. Pyramid level: inline 30, foundation 10, values 2, recipe 1.

The slice is not the smoke the recipes were built on. It splits into four groups:
- **Glowing additive dust** (galaxy wisps, spark orb, grain veils, glitter stream, fire disc): 60–72. The engine's strong suit.
- **Lit dust and sand** (copper/teal plume, sand burst, copper-to-lilac swirl, dust column, sand coral, the calibration
  smoke mass): 55–68. `smoke-fibres` carries the material; form and choreography cap it.
- **Bead renders** (C4D/Octane-style glossy or matte balls on sculpted sheets, often with macro focus): 12 references,
  44–66, most 48–52. They need three things the engine lacks as data: a lit bead look, particles on an arbitrary
  surface, and depth of field.
- **Captured content** (film plates, a blast photograph, point-cloud scans, people seen by a depth sensor, a modelled
  sneaker): 28–38.

So the vibe estimate of 62 in `docs/vibes.md` is high for this slice. Its stated cap, choreography, binds only 3 of 43
here. Form binds most of them: what shape the grains sit on, and what they look like up close.

## Top gaps (items × points)

| gap | refs | points | smallest addition |
|---|---|---|---|
| `particles-on-sdf` | 15 | 81 | `morph` shapes and emitters take a WGSL distance function (`"sdf": "fn map(p) -> f32 {…}"`) and displaced primitives (noise amp/freq/ridged); emitter shapes `heightfield` (xz box, y from fbm or a layer), `lathe` (radius profile) and `path` (points); instances `at: { sdf, count }` with `orient: "surface"` |
| `lit-beads` | 12 | 74 | a stock particle shade `bead`: a sphere impostor lit by the shadow's light (diffuse, specular, roughness, emissive by aux, optional translucency) that writes depth so `ssao` applies; one recipe |
| `photo-content` | 6 | 71 | content. Two of the six are scans: a point-cloud loader (PLY/XYZ with colour) as an emitter would help if scans existed. Plates: a public-domain landscape/sky pack |
| `depth-of-field` | 10 | 68 | `focus: { distance, range, maxBlur }` on particle systems (the circle of confusion grows each sprite into a soft disc and lowers its alpha), plus a `dof` post step from the frame's depth for text3d, instances and sdf |
| `mesh-import` | 7 | 61 | an OBJ/GLB loader; emitters and instances on a mesh's surface or in its volume (bakeSDF reachable from documents) |
| `video-footage` | 3 | 38 | content: a plate pack as an `image` backdrop is the most it can get |
| `sculpt-form` | 7 | 35 | content: no fix (a specific sculpture or fold layout is placed by eye) |
| `smoke-choreography` | 3 | 25 | a hole-punch rule (kill or push grains inside noise-placed driven spheres) and a release front (morph-held grains freed where a driven noise front passes) |
| `colour-by-form` | 5 | 22 | birth colour (and size) by `colorBy: { height, sdfDepth, curvature, axis, stops }`; a `colorByDisplacement` rule (distance from the stored home) |
| `instance-variation` | 3 | 16 | instances `sizeJitter`, `rotate: "random"`, `palette` + `paletteBy` as emitters have |
| `image-emit-doc` | 3 | 12 | document particle systems accept `@image` / `@layer` resources, so `shape: "texture"` and `imageForce2D` work as data |
| `particle-depth-occlusion` | 2 | 11 | document particles take `depthTest: true` and draw against the depth that text3d, instances or sdf wrote |

The first four are engine work, and they are what moves the bead renders from ~50 to ~65. The cheapest wins are
`image-emit-doc` and `particle-depth-occlusion`: both are plumbing that already exists in code pieces.

## Five most ready to build first
1. `arena-13917008` galaxy of thin wisps: **72**. Values from `ring-ink`: a tilted disc, orbit plus a low curl, additive streaks, bloom.
2. `arena-13419164` spark orb wrung into a spiral: **68**. Additive glow sparks. Morph and vortex strengths as keys (`ring-ink` + `smoke-rings-lit`).
3. `arena-5630819` sand burst as one brushstroke: **68**. `smoke-fibres` material, an emitter whose centre is driven along the hook, frozen.
4. `arena-23225891` grain veils lit at the creases: **68**. Additive sheets twisted by smooth vortices, `lens` chroma.
5. `arena-13916983` copper/teal smoke plume: **66**. `smoke-fibres` with `shadow.color` copper and `shadow.ambient` teal (two-hue light is already data).

Next in line at 66: `arena-18740526` (sand to lilac smoke round a vortex-ring hollow), `arena-31705903` (dust column
filling in), `arena-13916938` (equal yellow balls: instances lattices plus ssao). `arena-27848686` is the calibration
reference itself: `smoke-fibres` as is gives the measured 55.

## Not recreation material
- `arena-12579853`, `arena-12646571`: VFX over live-action desert footage. The plate and the real rock are most of the
  frame; only the sand is ours.
- `arena-1317981`: a photograph of a real quarry blast. The fractured stone is the subject.
- `arena-5915492`: a scanned garden point cloud (a web project). The scan is the work.
- `arena-8311285`: a photogrammetry scan of a guardian-lion statue. The style is trivial and the statue is everything.
- `arena-26380262`: visitors seen by a depth sensor, with their photographs. The style is easy; the people are not ours.
- `arena-31703529`: a modelled sneaker lifting off a dune. Without the product model it is only falling sand.
- Borderline but buildable as a look: `arena-24467087` (filmed practical fire, 60) and `arena-20318433` (an AI image
  with no process of its own, 50).

## What in the manual or the brief was unclear, wrong or missing
1. **Brief, wrong:** `python tools/analyze.py arena-<id> -o …` ignores `-o`. The arena-id branch (tools/analyze.py,
   `main`) always writes `<item dir>/trace.json` into `collection/`. Only the file-path form honours `-o`, so I used
   `python tools/analyze.py collection/…/original.gif -o research/feasibility/traces/arena-<id>.json`. Seven untracked
   `trace.json` files from other slices are now in `collection/` (git status), probably from this trap. None are mine.
2. **Manual, missing:** document particle systems can bind only field systems as `resources` (document.js
   `fieldTexture`). So the texture emitter and `imageForce2D`, both listed under Particles, are code-piece only. Smoke
   letters, a traced silhouette or a glyph as an emitter all need a code piece for that reason alone.
3. **Manual, missing:** document particles draw with no depth attachment, so text3d, instances and sdf never occlude
   them. A bot mixing a solid emblem with grains finds this out by capture. ParticleSystem has `depthTest`, but setting it
   in a document does nothing because the draw pass has no depth.
4. **Manual, missing:** there is no depth of field anywhere, and no line saying so or how to fake it (a per-sprite
   circle of confusion in an inline rule, or a tilt-shift blur by screen y in a shader system). A third of this slice is
   macro renders.
5. **Manual, missing:** there is no lit bead look and no example custom `fn shade` for a lit sphere. Bead renders are
   the most common sub-look of the vibe here (12 of 43).
6. **Manual, worth one line each:** `shadow.ambient` and `shadow.color` take colours, so two-hue lighting (warm lit,
   cool shade) is data. The `kill` rule takes a WGSL condition, which gives an exact clip such as a sphere's arc.
   `colorRamp` has three stops.
7. **Instances, missing:** colour is one `color` plus `colorJitter` (no palette, no noise patches). There is no size
   jitter and no random turn. `at.image` places on a plane only. All three come up for blocks, nails and beads.
8. **Dust & smoke "where to start", misleading for this slice:** "the cap: choreography". For 40 of 43 references the
   cap is form (grains on an arbitrary surface or a mesh) and the macro bead look.
9. **Trace:** on the letterboxed desert film the analyzer reported three five-line staves (false positives from the
   horizon and the bars). The vibe guess put dust & smoke first for only 4 of the 13 gifs I traced. Both desert films
   and the fire disc came out as colour bloom, the sneaker as scan & relief and the punched block as type as matter. It
   reads dust only when the grains are bright on black.

No shell-guard refusals. No GPU tools run. git used read-only (`git status`).
