# Bot 04: 1-bit & stipple (40 references)

Research only, 2026-11-07. One file per reference in `items/arena-<id>.json` (`"bot": 4`); 12 traces written to
`traces/` (the 11 gifs that had none, plus arena-1873825 for its screen period). No GPU, no builds.

## First: the brief's analyzer command writes into `collection/`

`python tools/analyze.py arena-<id> -o research/feasibility/traces/arena-<id>.json` does **not** honour `-o`. In
`tools/analyze.py` `main()`, an `arena-` target takes the manifest branch, which always writes `<dir>/trace.json` in
`collection/`; only a file-path target reads `a.out`. I used the file-path form, which honours `-o` and writes nothing else:

`python tools/analyze.py collection/arena/<dir>/original.gif -o research/feasibility/traces/arena-<id>.json`

At the end of my run, `git status` shows seven new untracked `trace.json` files in `collection/` that other bots' runs
left: 1890062, 981117, 162609, 1005854, 195583, 179929, 179932 (none in my slice; I did not touch them). The integrator
should remove them and fix either the brief or `main()` (honour `-o` in the manifest branch).

## Counts

40 references: **now 9, close 14, partly 15, not-yet 2; mean expected score 61** (gifs 17 at 58.5, stills 22 at 63,
one embed at 64). Levels: foundation 20, inline 16, recipe 2, values 2.

All 40 lead with 1-bit & stipple, so the split below is by their second vibe tag:

| with | refs | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| 1-bit & stipple alone | 9 | 5 | 0 | 3 | 1 | 65 |
| type as matter | 7 | 1 | 4 | 2 | 0 | 62 |
| flat editorial | 6 | 0 | 3 | 3 | 0 | 59 |
| paper & ink | 4 | 1 | 0 | 3 | 0 | 60 |
| op & warp | 3 | 1 | 2 | 0 | 0 | 70 |
| pixel craft | 3 | 0 | 1 | 2 | 0 | 51 |
| toner & grit | 3 | 0 | 1 | 2 | 0 | 53 |
| dust & smoke | 2 | 0 | 1 | 0 | 1 | 44 |
| signal & glitch | 1 | 0 | 1 | 0 | 0 | 70 |
| chrome & bevel | 1 | 1 | 0 | 0 | 0 | 88 |
| colour bloom | 1 | 0 | 1 | 0 | 0 | 64 |

That is below the vibe's estimate of 66 in `docs/vibes.md`. The core of the vibe is in good shape: dither, stipple
and screens on forms the engine draws (torus, rings, waves, lattices, pixel art) land at 80–90. The slice is pulled
down by references whose subject is a photograph, a 3D scan or a page of text.

## Gaps, ranked by points (items x points)

| gap | refs | points | smallest addition |
|---|---|---|---|
| `photo-content` | 7 | 148 | a public-domain photo pack in the collection (portraits, statues, architecture, machinery, reptiles, engravings); plus a ruling on taking the source from the reference's own frame (see below) |
| `mesh-import` | 2 | 65 | an OBJ/PLY/glTF loader feeding instances, particle emitters (points on the mesh) and `bakeSDF`, plus a few public-domain scans and figures |
| bitmap patterns as data outside shaders (`macpaint-patterns` 3, `weave-screen` 2, `pattern-mapped-mesh`, `shape-pattern-fill`, `pattern-posterize`, `texture-screen`, `pattern-by-mask`) | 8 | 56 | one family of additions: shape `fill: { pattern \| screen }`; a `screen: '<pattern>' \| '@layer'` option on errorDiffuse / amiga / threshold; a `patternize` post (tone bands to patterns); printLit style `pattern` per face; the 38 MacPaint 8x8 fills plus zigzag and weave in `<pattern>` |
| tracing tools (`vector-trace`, `traced-mask` 2, `boxes-merge`) | 3 | 40 | a trace tool: a figure-ground region to shape polygons (contours with holes, simplified), or to a clean hole-filled mask PNG for text3d and image systems |
| halftone family (`module-halftone` 2, `halftone-solid` 3, `dot-cell-screen`, `multi-ink-halftone`) | 7 | 35 | `halftone` testing the 4 nearest cells so full ink is solid (today it tops out at ~91 % with white corner specks); shape `repeat` grid with `scaleBy: '@layer'` (any module as a halftone dot); per-ink screens |
| `drawn-illustration` | 2 | 31 | content (Memphis interiors, a rough drawn face); a tracer helps |
| `typeface-missing` | 8 | 29 | mostly fine with stand-ins; check that Stencil and Arial Rounded are installed; condensed and extended grotesques fall back to Bahnschrift and stretched Arial |
| pixel-grid reading (`pixelgrid-to-doc` 3, `pixel-art-from-scan`, `fractional-grid-reader`, `jpeg-1bit-cleanup`, `soft-pixel-grid`) | 6 | 29 | `pixelgrid.py --doc` writing a ready `pixels` sprite; fractional `--k`; cell-mean sampling for JPEG; a drifting grid for scanned printouts; the analyzer's `pixel_grid` on a thresholded copy |
| dot-matrix (`dot-matrix-font`, `dot-matrix-print` 2) | 2 | 24 | built-in 8x8 / 9-pin bitmap fonts in the pixels system; a strokes printer pen (dots at a fixed pitch along a path) |
| SDF forms as data (`shape-choreography`, `hollow-extrusion`, `print-on-forms-doc`, `crumpled-mesh`, `layer-camera`) | 4 | 36 | an `sdf` document system (primitives, keyed params, smooth unions, morph lists) with a `print` option (stipple, hatch, outline in object space); text3d `invert` plus `side.ramp` along depth |

Smaller: `variation-sheet` 12, `notation-transcription` 10, `torn-shreds` 10 (the calibration cap), `texture-content` 10,
`lattice-transcription` 8, `cloud-layout` 8, `flow-oriented-scatter` 8 (scatter shapes turned along a flow, with
density from a map).

## Ready to build first

1. `arena-32412179` SNORK melting logo: 90, transcription into a `pixels` system (the house-props-doc route).
2. `arena-4351192` 1-bit title screen with pipes: 88, transcription (k ~3; sample cell means against JPEG noise).
3. `arena-14871647` dithered torus: 86, the `dither-ring` recipe as is (its own reference).
4. `arena-5966399` stipple ring: 84, a soft ring with a keyed angular dip, `errorDiffuse` random at scale 1.
5. `arena-250298` stipple flood: 82, a radial wave tone into `stipple` with `gamma: 0` so every dot stays and only size moves.

Next in line: `arena-1240482` (Struycken grid, 82, needs a fractional-pitch sampler), `arena-1873825` (halftone
yin-yang, 80), `arena-1205216` (Mach's corner, 80), `arena-1528603` (David dither sweep, 80 if its frame 001 may be used).

## Not recreation material (or only partly)

- `arena-1414985` snake head: the subject is a detailed snake head in several skins, a photograph or engraving.
- `arena-2868005` bust point cloud: a 3D scan we neither have nor can model.
- `arena-4084275` dot-matrix magazine: mostly a page of German text in a printer font, plus pixel drawings.
- `arena-1944` MacPaint palette over Memphis rooms: a comparison sheet (a screen grab above two book illustrations), not a piece.
- `arena-4030148` 'EN' halo: a video with one frame on file; the frame is buildable (64), the motion is unknown.
- Photo-capped (layout and screen buildable, subject not): `4083589`, `4083609`, `5243525`, `5152585`, `3998082`.
- Depends on a policy: `1528603` and `2034792` carry their own source in frame 001 (the grey David photo; the bare bison
  engraving). With it they score 80 and 58; without it they fall to photo-content (~35 and ~30).

## Manual and tools: unclear, wrong or missing

1. **analyze.py ignores `-o` for manifest ids** (above). The brief's command rewrites `collection/`.
2. **The staves detector fires on dither, halftone and weave textures.** False 'five-line staves' in 1414985, 1873825,
   4340629, 5152539 (22 staves) and 5152578. A build bot that trusts the hints will reach for the `staff` generator.
   Suppress staves when the picture is 1-bit dithered or has a regular `screen`, or require bar lines or noteheads.
3. **`pixel_grid` misses upscaled, softened art**: 4340629 reports size 1 for ~6 px cells.
4. **`halftone` cannot print solid ink.** It tests only its own cell, so full black keeps ~9 % white corner specks.
   Neither the manual nor the hints say so.
5. **printLit is code-only.** The 1-bit section says "anything that turns wants printLit", but a document cannot reach
   it (no `print` option on instances or an sdf system). Document-first bots will not see the route.
6. **`stipple` with `gamma: 0`** keeps every candidate dot and lets size alone follow tone (a fixed dot set that swells).
   It is undocumented; the manual only says "more and bigger where darker".
7. **No rule on the reference as its own source.** Two references hold their undithered source in frame 001. The manual
   should say whether a piece may load it.
8. **Shapes have no pattern fill.** Hatched or patterned polygons go through the strokes `hatch` generator with
   `polygon`, or a shader with `<pattern>`. One line in the Shapes section would save a bot the search.
9. **`amiga` with `colors` is the colour ordered dither for Boillot-style pieces** (listed palette, bayer, cell), but it
   is only mentioned under chrome & bevel. The 1-bit section should point to it.
10. **pixelgrid.py's `--k` is an integer**, so photographed grids (Struycken, ~24.6 px) need a hand-written sampler.
11. **Taste data**: `arena-1240483` (Agnes Martin, White Flower) is tagged 1-bit & stipple + signal & glitch but is
    neither: a painted grid of white marks on umber.
