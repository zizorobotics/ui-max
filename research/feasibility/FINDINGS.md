# Findings: what the feasibility research says to do next (2026-11-07)

Ten research bots judged all 389 on-target references against today's engine, without building or rendering
(`BRIEF.md`, one file per reference in `items/`, the generated tables in `README.md`, each bot's report in
`bot-NN.md`). These are predictions by eye, calibrated on the measured anchors, not build results.

## Where the collection stands
- Mean expected score **60** for a 30-minute build (59 weighted by the vibe shares in `docs/vibes.md`, against the 64 %
  the per-vibe estimates give). Now 74 (19 %), close 154 (40 %), partly 131 (34 %), not yet 30 (8 %); 117 references
  (30 %) are expected at 70 or more.
- 226 references need the foundation assembled and 127 need inline WGSL; only 35 reuse, mix or retune a recipe. The
  library is still thin: most of the collection has no near recipe.
- Strong: pixel craft 87 (transcription), noir line 70 (the diagram plates 88), flat editorial 66 (pure flat pieces 76),
  paper & ink 65 (printed figures 76, Cardew's Treatise 78).
- Weak: signal & glitch 47 (footage ~31, photographs ~45), toner & grit 48, chrome & bevel 46, dust & smoke 52 (bead
  renders, grains on surfaces and macro depth of field, not choreography), colour bloom 56 (mostly 3D renders,
  photographs and tool recordings).
- Off the vibes table's estimates: signal & glitch 66 → 47, colour bloom 72 → 56, flat editorial 85 → 66, dust & smoke
  62 → 52, toner & grit 58 → 48; pixel craft 62 → 87, scan & relief 40 → 53.

## One decision moves the most points: may a piece use the reference itself?
Three gaps are the same question. Photographs inside the piece (`photo-content`, 60 references, 919 points lost);
tracing line art, figures and silhouettes from the reference (`trace-to-strokes`, 64 references, 712 points); copying
pixel art pixel by pixel (the twelve demoscene logos: 40–52 by process, ~92 by transcription). Today it is inconsistent:
pixel art is transcribed (the house sheet, 1.000), letters are traced into masks (`letters-possessed`), recipes load
other references as stand-in photos, and two gifs hold their own undithered source photo in frame 001.

Recommendation: allow geometry and content taken from the reference (traced lines and masks, transcribed pixels, the
reference's own photograph or footage as a source layer), as the side door the manual already names, and keep every
process (paper, toner, dither, motion, light) in the engine. A piece records `"source": "reference"` for what it took,
so a score with borrowed content is never mistaken for a process score, and a remix knows what to swap. Photographs of
real people and products stay stand-ins.

## Engine and tool work, by points across the collection
1. **A tracer** (`trace-to-strokes`, 64 references, 712 points, 37 of them paper & ink): turn a region of the
   reference into strokes paths (centre lines with width, dash pattern, arrowheads) or shape outlines, printed as
   document data, as `hand.py` does for handwriting and `pixelgrid.py` for pixel art. Measuring hundreds of marks by
   hand is what caps printed diagrams and scores today.
2. **Fonts** (`typeface-missing`, 93 references, 430 points): a document `fonts` key that loads font files from the repo,
   a small open-licence pack (grotesk with weights, slab / Clarendon, blackletter, Bodoni-like, CJK, Cyrillic, a
   Victorian slab captured from the 1873 Brooklyn Eagle pages), and the installed faces listed in the manual.
3. **Content packs** if stand-ins stay the rule: public-domain photographs and engravings (60 references), footage as
   a frame-sequence source in documents (16 references, 283 points), map data (2).
4. **Particles in documents**: emitters and morph on any surface (a WGSL distance, a height field, a path; 15
   references), a lit `bead` shade that writes depth (12), depth of field (13; none exists and the manual is silent),
   image and layer emitters (code-only today), particles hidden by solids (no depth attachment in documents).
5. **Meshes**: an OBJ/PLY/glTF loader feeding instances, particle emitters and `bakeSDF` (13 references, 173 points).
6. **Frame history in documents**: `ctx.history` / `slitscan` / `trail` exist in code pieces only; a document history
   system with a time-displacement and a `mosh` step covers slit-scan, datamosh and delay pieces (7 references).
7. **Type**: text on a path (5), per-glyph wear for letterpress (7), a mark grid sampled from a layer and `asciiPass` as
   a document step (8), skew for glyphs, face textures on `text3d` (5).
8. **Analysis**: the staves detector fires on dither, halftone, weaves, pixel art, grids and rows of type (seen on 20+
   references; it sends bots to the `staff` generator); curl and fan hints on hatching; no `timing` for gifs over 120
   frames; `convergence` misses a one-point-perspective room; a per-region motion map for lagged schedules (7);
   notation read off fitted staves (7); words grouped and read off a page with their boxes (8); `pixelgrid.py` with a
   fractional pitch, more than 16 colours and a two-colour threshold for JPEGs (3+).
9. **Shapes and print**: `<pattern>` fills on shapes, per-copy `each` / `per` formulas on shapes, `halftone` that can
   print solid ink, `misregister` per layer.

## Manual fixes (features that exist but bots cannot find)
- Strokes: `dash` is per system; arrow options (`arrowSize`, `arrowAngle`, `arrowFill`), none partway along a path, none
  in `space: "world"`; per-point `colors`; `set({ paths })` rebuilds geometry; a dotted line is a short dash with round caps.
- Glyphs: `align: "justify"`, per-glyph overrides (`glyphs: [{ offset, rotate, scale, color, opacity }]`), `outline`,
  `fill`, `glow`, `palette`, `stretch`, `mode: "bitmap"`, `softness`; motion `arc`.
- The finishing kit's parameters: `glitch`, `vhs`, `crt`, `scanlines`, `pixelate` (`shape: "circle"`).
- Code-only features, named as such: `ctx.history` / `slitscan` / `trail`, `printLit`, `asciiPass` / `glyphAtlas`, the
  texture emitter and `imageForce2D`, raymarched `sdf` scenes, `advect`.
- Limits stated plainly: document particles ignore depth; no depth of field; instances share one size and take only
  `colorJitter`; shapes have no pattern fill and no per-copy formulas; `reaction` cannot drift; `stipple` `gamma: 0`.
- By vibe: noir line's diagram plates borrow `kunst-tunnels`' captions; op & warp's routes (`warp` then threshold,
  `hatch` with `field: "phase"`, even-odd polygons, shape `rays`, strokes `each`); dust & smoke's cap is form (surfaces,
  beads, depth of field) more than choreography; signal & glitch's cap includes footage and photographs; the `amiga`
  colour dither for 1-bit; screenshots of PDF figures take no paper step (`gamma: "srgb"`, display flat).
- Surface what exists: the captured test hands in `hands/tests/`, `sketches/line-geometry/406-dot-swirl` (no recipe).
- Taste data: `arena-1240483` (Agnes Martin) is tagged 1-bit & stipple + signal & glitch and is neither.

## First build wave
The "now" list in `README.md` (74 references; 25 at 88–100), mostly pixel transcriptions from `house-props-doc` and
noir line plates from `kunst-tunnels`/`ring-wave`. Build a mixed first wave to test the research itself: per vibe the
best one or two plus one mid "close", so the predictions are checked against measured results before the whole
collection runs.

## Housekeeping
The brief's analyzer command wrote seven untracked `trace.json` files into `collection/` (1890062, 981117, 162609,
1005854, 195583, 179929, 179932): `analyze.py` ignored `-o` for an arena id. Fixed in `tools/analyze.py`. Their
copies are in `traces/`; when the build phase starts, every trace moves next to its reference (where build bots look),
which settles them.
