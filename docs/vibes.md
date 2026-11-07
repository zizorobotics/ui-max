# Vibes

Families (`docs/families.md`) group the collection by medium and subject. Vibes group it by feel, and they cut
across families: a dither ring and a xerox print share a vibe, a chrome logo and a Swiss poster do not. A bot
picks a vibe before it picks a process, and the comparer should be able to tell which vibe a frame has.

Read from every family sheet, the calibration set and the bonus pack on 2026-11-04. Tone and chroma are counted
over all 389 on-target pieces (manifest); grain, detail and motion come from the 77 traces.

## The thirteen vibes

| vibe | the feel | what the eye sees (mechanics) | where it lives | today |
|---|---|---|---|---|
| **noir line** | precise, cosmic, instrument-like, quiet | thin bright lines on black; radial and concentric forms; wireframes; sparse (foreground 5–16 %); little or no grain; slow rotation | line-geometry (14 of 24 dark), the noir half of score-diagram (~16), fourth-wall wire sheet | straightforward |
| **paper & ink** | hand-made, scholarly, warm, patient | black ink on cream or aged paper; uneven line weight, bleed, tremor, slight skew; handwriting and lettering; the scan's fibre | score-diagram (69 of 89 light), plotter drawings, notation | needs the stroke helper and a paper compositor |
| **toner & grit** | punk, urgent, cut with a knife | high contrast, clumped toner, streaks, threshold edges, misregistration, collage seams, cut-and-paste layers, photocopy generations | xerox-print, zine-flyer (18 of 21 light), Sheridan colour xerox | mostly straightforward; collage compositor and scan sources missing |
| **1-bit & stipple** | crisp, engraved, patient, digital-handmade | pure two tones; pattern carries the shading (ordered dither, error diffusion, hatching, stipple that follows form); pixel grid; pulsing or rotating forms | dither-1bit (25 of 33 are gifs), the dotted letters of type-ascii, bonus "EN", "dither.gif" | straightforward for ordered dither; error diffusion, hatching and form-following stipple need additions |
| **pixel craft** | deliberate, game-like, drawn pixel by pixel | hand-placed pixels, 1-bit sprites and portraits, scenes with props, grid-locked outlines | pixel-1bit (13) | technically straightforward; the drawing itself is the work |
| **signal & glitch** | electric, nervous, broken machine | scanlines, chroma bleed, horizontal tearing, slit-scan streaks, pixel sorting, datamosh smears, test cards, thermal palettes; phosphor colours on black (25 of 32 dark) | glitch-signal, bonus thermal crowd | straightforward; pixel sorting and datamosh are additions |
| **dust & smoke** | soft, volumetric, slow, organic | granular matter: dust streams, sand, smoke, point clouds, bursting sculptures; dark ground (32 of 47), warm gold or grey; motion blur and scattering | particle-matter, the smoke letters of type-ascii | straightforward (this is the engine's current default accent) |
| **colour bloom** | dreamy, smooth, saturated-but-soft | banding-free gradients, blurred colour, marbling, latex and liquid sheen, rainbow visualisers; grain that varies with tone | chroma-field (7 of 23 high-chroma, the most colourful family) | straightforward |
| **chrome & bevel** | 90s render, shiny, loud, plastic | raytraced metal letters, bevels, environment reflections, airbrushed scenes, checkered planes in space; 14 of 16 dark | chrome-logo | needs environment reflections and text extrusion |
| **flat editorial** | restrained, modern, cartoon-flat | solid colours, hard edges, white space, grids, scattered or kinetic type; rays and blocks (Kamekura); no texture at all | editorial-poster (10 of 15 light), parts of type-ascii | mostly straightforward; typographic layout is thin |
| **op & warp** | dizzying, rhythmic, scaly | repeated bands and stripes, moiré, warped grids, contour mazes, sliced and banded tubes and knots, rotating-square spirals; black and white | line-geometry warps, fourth-wall (all six), "Os font", differential line | mostly straightforward; the line field bending around a solid needs a normal output from the SDF pass |
| **type as matter** | letters as stuff, not words | letters built from dots, smoke, particles, newsprint columns; warped and kinetic type; ASCII portraits | type-ascii (41), bonus "THANKS2000", generative-type2 | straightforward for dots, smoke, ASCII and warps; per-glyph layout and letter geometry missing |
| **scan & relief** | a whisper, tactile, faint | light on light, lace and relief under raking light, low contrast, paper grain, faded texture | the quiet half of xerox-print (Lai, Munari, Smith, Martin) | needs heightfield normals; otherwise straightforward |

Motion vibes cut across all of these: **drift** (slow rotation, orbit), **pulse** (rings and dither that breathe),
**tear** (glitch jitter, scrolling scan), **flow** (fields, smoke), **burst** (kinetic type, explosions). Space vibes too:
flat 2D, deep 3D, and the fourth-wall ambiguity where a solid and its line field do not agree.

## What each vibe asks of the engine

- **noir line**: hairline quality. Hardware lines are one pixel and aliased; the stroke helper (even width, antialiased, joins) makes the plotter and diagram lines read as drawn.
- **paper & ink**: a *paper compositor* (paper tone, fibre, vignette, slight skew, ink bleed as blur-then-threshold) and the stroke helper with pressure and tremor. The content itself is the bot's drawing.
- **toner & grit**: a *collage compositor* (hard masks with torn or cut edges, offset layers, drop shadow, misregistration per channel) and a one-line way to load a scan as a texture.
- **1-bit & stipple**: a blue-noise or error-diffusion approximation, a hatch and line-screen pass, and stipple driven by a lit source (lit material → dither) so dots follow form.
- **pixel craft**: nearest sampling, palette quantisation and integer scaling exist; the pipeline is a low-resolution Canvas2D drawing upscaled.
- **signal & glitch**: a per-row pixel-sort pass and a flow-driven smear for datamosh; palette maps for thermal looks.
- **dust & smoke**: soft particles against depth, mesh and point-cloud emission.
- **colour bloom**: nothing new.
- **chrome & bevel**: an environment map (procedural or image) in the lit material, and glyph outlines as geometry (text → distance field → extrusion).
- **flat editorial**: typographic layout (lines, kerning, columns) and 2D vector shapes with crisp edges (the 2D SDF functions exist).
- **op & warp**: a normal/depth output from the SDF pass so a line field can bend around a form; everything else is bands, repetition and displacement.
- **type as matter**: per-glyph positions from the atlas, letter outlines as geometry.
- **scan & relief**: normals from a heightfield texture in the lit material.

## What every vibe asks of the comparer
Edge hardness (gradient histogram), structure orientation (linear versus swirling), palette count and saturation,
grain spectrum, foreground share and motion type. With those, "too soft for a gritty reference" is a number.

## How close a bot gets, per vibe
The yardstick: a bot, one reference, twenty to thirty minutes, a result that holds up next to the original by the
comparer and by eye. Shares are of the 389 on-target pieces. "Before day 2" is the estimate made from the repo on
2026-11-04 (weighted 53%, rounded down to 50 because the comparer could not measure edge hardness, orientation or
palette, and nothing could move without hand-written frame code). The honest ceiling is about 90: pixel craft, hand
lettering and dense hand-drawn scores are authoring, not process.

"Measured" is one reference per vibe (the calibration set's medium piece unless it misfit), recreated by a fresh bot from
the manual alone in a 30-minute box or 8 rounds, scored by eye: the first try, then the same reference after the fix round
built for what the first try lacked. "Now" is the estimate for the vibe as a whole, from those measurements and the
easy and hard pieces around them (end of the day-2-to-5 build, 2026-11-04).

| vibe | share | before day 2 | measured: first try → after fixes | now | what caps it now |
|---|---|---|---|---|---|
| dust & smoke | 13% | 70 | 40 → 50 → 55 (lit smoke mass; then as fibres) | 62 | glowing additive dust is 70+; lit masses now read as fibrous smoke (streaks, grain, veils); the cap is choreography: curtains, torn sheets, a mass that grows |
| colour bloom | 6% | 75 | 70 (orb bleeding on paper) | 72 | marbled and liquid fields; the dye process is data now (paper run, shapes) |
| signal & glitch | 8% | 70 | 50 → 65 (slit-scan smear) | 66 | pixel sorting and datamosh; the seams' folds and colour placement |
| noir line | 8% | 65 | 93 → 94 (swaying rings) | 76 | the easy end measured; wireframe terrain and dense diagrams cost more |
| op & warp | 4% | 65 | 55 → 60 (capsule lattice) | 64 | the reference's exact flow can't be recovered; contact shadows only via ssao |
| flat editorial | 5% | 60 | 88 (KUNST poster, after the shape system) | 85 | typefaces not on this machine; measuring many fragments |
| 1-bit & stipple | 10% | 55 | 55 → 55 (heap of pattern shreds) | 66 | shreds read as swatches, not rags; lit forms through a screen are near 0.87 |
| type as matter | 8% | 55 | 45 → 45 (warped type with an echo) | 58 | a row that twists like a ribbon but keeps its block |
| toner & grit | 11% | 45 | 45 → 55 (blue riso zine) | 58 | the reference's own photographs (stand-ins hold the region map near 0) |
| scan & relief | 2% | 40 | 30 (lace on a photo) | 40 | the photograph is the subject |
| paper & ink | 19% | 30 | 60 → 66 → 69 (score with a fan; then its lettering written); 86 (a handwritten diagram in its own captured hands) | 62 | writing under ~6 px can't be captured or read (stand-ins); joined writing captures with slips; rhythms picked unless transcribed |
| pixel craft | 3% | 15 | 98 by transcription → 1.000 as data (house sheet) | 62 | irregular art is still transcription |
| chrome & bevel | 4% | 15 | 25 → 38 (Amiga chrome) | 45 | a fluent hand: letters are placed stroke by stroke |

Weighted by share: **before day 2 52 %** (the estimate); **measured first try 57 %**, **after the fixes 64 %**
(63.6 on the same thirteen references; 62 % before the fibre round on dust & smoke and the written lettering on paper &
ink); **now 64 %** for the vibes as a whole (62 before those two rounds: dust & smoke 60 → 62 with the fibres; paper & ink
55 → 58 with the lettering, then 58 → 62 with handwriting captured from the picture, an estimate from one new reference at
86). The target was 70 %. The estimates were high wherever the content is authored (lettering, notation, photographs,
fibrous material) and low where it is process (flat editorial, pixel craft as data, noir line). What would close most of
the gap, by weight × distance: paper & ink (19 %: lettering is written and handwriting captured now; notation read off a
scan, tiny writing), dust & smoke (13 %: the material is in; lit masses now need their choreography as data: curtains,
sheets torn into holes, a mass that grows), toner & grit (11 %: a pack of public-domain photographs to stand in), 1-bit &
stipple (10 %: shreds that look torn, not cut), type as matter (8 %: per-row ribbon twists).

Day 2, as it lands:
- **Drivers** (`drivers.js`, `curves.js`): pulsing, bursting and keyframed motion is now one value in the document
  instead of frame code, for every vibe; the drawn-curve shapes also serve stroke paths. About two points overall.
- **Strokes & paper** (`strokes.js`, `paper.js`; builder A): exact-coverage lines from paths, SVG path data, 19 generators and
  drawn-curve smoothing, with the hand (tremor, pressure, taper) and draw-on; ink on a sheet (wick, dry pen, Beer–Lambert crossings,
  fibre, age, skew). The easy score-diagram reference (arena-670775) came back in about 25 minutes at 0.93 (0.90 under the comparer's
  stricter regional term); by eye the lines are right and the labels too heavy (a font stands in for the old-style serif). Estimates:
  paper & ink 30 → ~62, noir line 65 → ~75; side effects op & warp +3, 1-bit & stipple +2, flat editorial +2.
- **Toner & grit, 1-bit & stipple** (`print.js`, `image.js`; builder C): one-line scans, a collage compositor (cut, torn, keyed and
  text layers, shadows, riso inks, misregistration, toner per layer), exact error diffusion on the GPU (all classic kernels, bit-exact
  with a CPU reference, tiles for animation), blue noise, hatching that follows form, stipple in screen and object space. Recreations:
  a dithered turning ring (arena-14871647) 0.90 in about 25 minutes; the hard zine collage (arena-4083612) 0.865 in about 45 minutes
  (photo content was a stand-in). Estimates: 1-bit & stipple 55 → ~72, toner & grit 45 → ~62.
- **Type & chrome** (`text.js` layout and glyph layer, `textsdf.js`, environment in `shading.js` / `sdf.js`, `glint`,
  `amiga`): builder D recreated the easy chrome-logo reference (INTERFERENCE, arena-32412084) at 0.951 and an editorial
  poster (arena-179933) at 0.975, both verified as pure documents. By eye the poster is near a facsimile; the logo holds
  except its hand-drawn letterforms (a font stands in; a mask of the letters is the route). Estimates: chrome & bevel
  15 → ~55, flat editorial 60 → ~75, type as matter 55 → ~65, pixel craft 15 → ~20.
- **Lettering** (`lettering.js`, the strokes `text` generator; 2026-11-04): titles, labels, annotations and dynamics are
  written with a pen instead of set in a font: single-stroke capitals, lowercase, digits, punctuation, accents and music signs
  (treble, bass and percussion clefs, sharp, flat, natural) in architect / hand / dynamics styles, a seeded hand per letter,
  pressure, a broad nib and serifs, fitted to a box measured in the reference within a pixel; `clef` on staves. Re-measured on
  the two paper & ink recipes: the score with a fan 66 → **69** by eye (0.913 either way: the comparer barely sees 3–6 px
  letters; the title block now reads as the reference's Leroy capitals, the panels carry their annotations and every staff its
  clef), four-elements 0.918 → 0.915 (region 0.888 → 0.889: labels at the print's size and place, lighter and more geometric
  than its bold old-style face; the comparer's colour term counts their fringe as a third grey). Paper & ink 55 → 58.
- **Handwriting** (`tools/hand.py`, `tools/hand.mjs`, `pen.js`, the `text` generator's `hand` and `movement`; 2026-11-05): a
  bot finds the lines of writing in a reference, reads them, and captures the writer's hand from the picture: slant, letters
  cut by matching the ink's pen-down marks to the transcription, every letter's centre line traced, the instances that agree
  kept (hand.json: real letters, the writer's lines, pen and joins). The text generator writes any words with it, as a pen in
  motion (sigma-lognormal movements, seeded errors, thinner where fast). Three hands from two collection pictures
  (`hands/`); written back into their own word boxes they score F 0.83 / 0.72 / 0.55 on centre lines (typical instances 0.84
  / 0.79 / 0.60; the base style at the same measures 0.72 / 0.75 / 0.48). The handwritten taste-rings diagram (arena-1548651)
  as a document in 3 rounds: **86** by eye (0.928, region 0.92, `taste-rings-hands`). Paper & ink 58 → 62 (an estimate).
  Capture fixes after testing on seven unseen hands (2026-11-07, `hands/tests/README.md`): grain smoothed over, coloured ink
  read by its colour, rules and arrow lines cut, no part of a letter dropped; the library hands now check 0.85 / 0.76 / 0.60
  (typical 0.85 / 0.84 / 0.63) and the taste-rings recipe verifies at 0.949 (region 0.923).
- **Inputs and the runtime guard** (`inputs.js`, `guard.js`): pointer, scroll and audio as frame uniforms and driver
  time bases, scriptable as data so a bot can capture scroll- and pointer-driven pieces; per-tier budgets, a frame
  watchdog and a loop check, so bots can run unattended. No vibe moves by itself; the web delivery (scroll-driven
  pieces) and unattended runs depend on it.

## Calibration round (measured)
Fresh bots, one reference each (the calibration set's medium piece unless it misfit the vibe), the manual and nothing
else, a 30-minute box or 8 capture-and-compare rounds. The score is by eye: would someone who knows the reference accept
it as a recreation. Pieces in `sketches/calibration/`, notes per bot in the run's notes folder, recipes in `recipes/`.

| vibe | reference | score | compare | what capped it | fixed since |
|---|---|---|---|---|---|
| dust & smoke | arena-27848686 (grey smoke mass, lit) | 40 | 0.78 | no self-shadowing in particle clouds; no vortex rings or shape morphs | self-shadowing, smoke rings, morphs, soft walls: re-measured **50** (0.698 vs E's 0.666 on today's comparer, `smoke-rings-lit`); then the material: fibres along the real motion with exact sub-pixel coverage (`mode: "streak"`), the shadow's `grain` and `thin`, a birth density by noise: re-measured **55** (0.715, `smoke-fibres`, 18 rounds in 12 minutes from `smoke-rings-lit`): it reads as lit fibrous smoke, not paper; the cap is now the choreography (curtains, swiss-cheese sheets, the late mass) |
| colour bloom | arena-2122734 (dark orb bleeding on paper) | 70 | 0.965 | no dye/bleed process in documents (a hand-written shader did it) | `paper` runs, pools, fans and bleeds per ink: one drawn circle + one paper step scores 0.846 (the shader 0.923 on the same comparer), `chemigram-run` |
| signal & glitch | arena-263741 (slit-scan colour drag) | 50 | 0.763 | no drag/smear pass: the texture was guesswork in WGSL | `drag` with tears: re-measured **65** (0.782, `noise-smear`) in a 13-minute box; still off: the seams' S-folds, colour placement |
| op & warp | arena-2886122 (lattice of capsules combed by a flow) | 55 | 0.86 | no instanced meshes in documents; no shadows or ambient occlusion | `instances` as a document system plus `ssao`: re-measured **60** (0.840, `glossy-lattice-cube`, 28 rounds in 17 minutes) |
| pixel craft | arena-4351144 (house and props sheet) | 98 | 1.000 | nothing in the box, but it was transcription; a grid reader and a pixels system would make it data | the sheet as pure data (`pixels`: bonds as rules, mirrors, copies; 0 pixels different, `house-props-doc`); `pixelgrid.py` reads grids and sprites |
| scan & relief | arena-34106289 (Smith, lace and face) | 30 | 0.894 | the subject is a photograph; documents couldn't load images then | images in documents (C), `relief` |
| type as matter | arena-9601242 ("Yep. Okay!", warped type with a red/blue echo) | 45 | 0.834 | type can't bend: rows twist like ribbons in the original, a hand-written noise warp swirls instead | `warp` + echo (one step, crisp distance glyphs), `deform` and sliced sides: re-measured **45** (0.826, `letters-yep-okay`, H's picture without the WGSL); a ribbon twist that keeps the row's block is still missing |
| chrome & bevel | arena-32412052 ("POSSESSED", Amiga chrome) | 25 | 0.848 | a bot can't author hand-drawn letterforms: a trace gives blobs, a font the wrong hand; 2–3 env tones, not 4–6 airbrushed bands | brush strokes into a layer extruded as chrome, `grow`, env `stops`: re-measured **38** (0.858, `letters-possessed`); the P is still a traced blob |
| noir line | arena-841677 (20 rings swaying with a lag) | 93 | 0.956 | the easy end of the vibe; twenty rings needed twenty strokes systems (no per-path motion); linear coverage reads heavier than Processing lines; dither lifted the black | per-path motion (`each`, `per`, formulas) and `gamma: "srgb"`: re-measured **94** (0.983, `ring-wave`, one system and one formula); dither leaves 0 and 1 alone |
| paper & ink | arena-195587 (score with a fan of ruled lines) | 60 | 0.891 | the content is notation, drawn by hand in Python (staves, notes, beams); the fan's convergence point was found by a custom script | `staff`, `notes`, `rays`, `dots` and the analyzer's `convergence`: re-measured **66** (0.913, `fan-notes`, 29 KB instead of 172); then the lettering written with the strokes `text` generator on measured boxes (Leroy-style title block, annotations, dynamics, a percussion clef per staff): **69** (0.913, region 0.793, `fan-written`, 7 rounds); the signature is printed, not cursive (11 px: too small to capture); rhythms picked. A second paper & ink reference, the handwritten taste-rings diagram (arena-1548651), written by the two hands captured from it: **86** (0.928, region 0.92, `taste-rings-hands`, 3 rounds; its hands captured again after the capture fixes: 0.949, region 0.923) |
| 1-bit & stipple | arena-5152581 ("Lambeaux", a heap of pattern shreds) | 55 | 0.868 | no bitmap pattern fills, no scatter of many shapes; a layer can't be dithered on its own | `<pattern>` (17 fills), `scatter`, `finish` layers: re-measured **55** (0.849 in round 1 with no shader code, `lambeaux-scatter`); still swatches more than rags; shreds torn from a dithered photo sheet scored lower (0.827: flat photo blotches where the reference keeps fine pattern bits) |
| toner & grit | arena-1868947 (blue riso zine spread) | 45 | 0.570 | the reference's photos are not in the collection (stand-ins); the copier texture took 4 rounds (tone spaces disagree after a blur) | `copyGeneration` (the texture in round 1), labels on measured boxes, `space`: re-measured **55** (0.648, `telescope-copy`); the stand-in photos cap it near 60 |
| flat editorial | arena-174106 (KUNST poster: blocks, tunnels, a held frame, a cut, quarter turns) | 88 | 0.989 | stand-in typefaces; shapes and glyphs blend only in linear light; the trace ignored the gif's held frame; measuring by hand was half the time | measured last, after the shape system landed: a near facsimile in 6 rounds (`kunst-tunnels`) |

Compare scores from H's runs on are under the comparer with the regional term (builder B); earlier ones are not comparable
with them.

## Using this
Pick the vibe first, then the process, then the finishing; the design note of a piece names all three and what the
piece refuses to do (no bloom on a toner piece; no grain on a flat poster). The first calibration round should take
one reference from each vibe rather than six from one family, so the engine's accent, if it has one, shows up early.
