# Feasibility: can today's engine make each reference?

Ten research bots judged the collection's on-target references against the engine as it is (no builds, no GPU; brief in `BRIEF.md`, one file per reference in `items/`). Judged 389 of 389. Mean expected score **60** by eye for a 30-minute build. What to do about it: `FINDINGS.md`.

| verdict | references | share |
|---|---|---|
| now | 74 | 19 % |
| close | 154 | 40 % |
| partly | 131 | 34 % |
| not-yet | 30 | 8 % |

Pyramid level that covers it: foundation 226, inline 127, recipe 18, values 16, plugin 1, mix 1

## By vibe

| vibe | references | now | close | partly | not-yet | mean expected | 70+ |
|---|---|---|---|---|---|---|---|
| paper & ink | 84 | 20 | 38 | 25 | 1 | 65 | 33 |
| dust & smoke | 43 | 0 | 17 | 20 | 6 | 52 | 1 |
| 1-bit & stipple | 40 | 9 | 14 | 15 | 2 | 61 | 12 |
| flat editorial | 37 | 11 | 17 | 7 | 2 | 66 | 19 |
| noir line | 37 | 17 | 11 | 7 | 2 | 70 | 19 |
| signal & glitch | 33 | 0 | 12 | 12 | 9 | 47 | 2 |
| type as matter | 25 | 2 | 13 | 10 | 0 | 60 | 7 |
| op & warp | 21 | 2 | 13 | 6 | 0 | 62 | 5 |
| toner & grit | 19 | 0 | 7 | 9 | 3 | 48 | 0 |
| chrome & bevel | 14 | 0 | 1 | 12 | 1 | 46 | 1 |
| colour bloom | 14 | 1 | 7 | 5 | 1 | 56 | 4 |
| pixel craft | 13 | 10 | 2 | 0 | 1 | 87 | 12 |
| scan & relief | 9 | 2 | 2 | 3 | 2 | 53 | 2 |

## Gaps, ranked by points lost across the collection

| gap | references | points (sum) | kind | vibes | the smallest addition most named |
|---|---|---|---|---|---|
| `photo-content` | 60 | 919 | content | signal & glitch 14, toner & grit 10, paper & ink 8 | a public-domain skull engraving or photo in a stand-in pack, screened with errorDiffuse or halftone into the grid cell |
| `trace-to-strokes` | 64 | 712 | tool, content | paper & ink 37, toner & grit 9, flat editorial 7 | a centre-line tracer for scanned line art (like hand.py's letter tracing) that prints strokes paths with width, dash pattern and arrowhead p |
| `typeface-missing` | 93 | 430 | content, engine | flat editorial 20, paper & ink 16, noir line 14 | a bundled open-licence grotesk loadable by glyphs |
| `video-footage` | 16 | 283 | content | signal & glitch 8, dust & smoke 3, colour bloom 2 | a stand-in footage pack loadable as a frame sequence in documents |
| `fluent-letterforms` | 20 | 212 | content, engine | paper & ink 6, chrome & bevel 5, 1-bit & stipple 3 | Century Gothic with grow and a few strokes for the swash; or a traced mask of the word |
| `mesh-import` | 13 | 173 | content, engine | dust & smoke 7, 1-bit & stipple 2, signal & glitch 2 | a mesh loader plus an emitter on a mesh's surface |
| `depth-of-field` | 13 | 90 | engine | dust & smoke 10, paper & ink 1, noir line 1 | a per-particle focus option |
| `tiny-writing` | 26 | 88 | content | paper & ink 18, op & warp 3, toner & grit 2 | none needed: set any Times line and crop it at the frame edge |
| `particles-on-sdf` | 15 | 81 | engine | dust & smoke 15 | morph shapes take a displacement (noise amp, freq, ridged, speed) or a WGSL distance string, so a frilled skin is data |
| `lit-beads` | 12 | 74 | engine | dust & smoke 12 | a particle shade 'bead' (lit sphere impostor writing depth) |
| `page-of-text` | 8 | 73 | content, analysis | type as matter 5, paper & ink 2, 1-bit & stipple 1 | boxes.py labels: group marks into words, OCR them (or let the bot read crops) and print glyphs items with their measured boxes |
| `notation-transcription` | 7 | 71 | analysis, tool | paper & ink 5, 1-bit & stipple 1, noir line 1 | an analyzer pass that reads note heads, stems and accidentals on fitted staves into notes generator music strings |
| `frame-history` | 7 | 54 | engine | signal & glitch 7 | a timeDisplace post step / history system in documents: N past frames kept, each pixel reads frame t - delay(x, y) from a layer or a formula |
| `mark-grid-from-mask` | 8 | 53 | engine | type as matter 8 | a `sample: "@layer"` option on shape `repeat: { grid }` (per-copy opacity/scale from the layer at the copy's centre), or asciiPass exposed a |
| `local-motion-map` | 7 | 41 | analysis | op & warp 4, colour bloom 3 | analyze.py: per-cell motion over time (where the frame changes, when, and the local rotation) so a lagged schedule can be read off |
| `pixelgrid-scan` | 3 | 41 | tool | pixel craft 3 | pixelgrid.py with a fractional k and a fitted rotation (or a --box mode that resamples one sprite's ink box to a given art size), so printed |
| `letterpress-wear` | 7 | 38 | engine | paper & ink 7 | a glyphs 'wear' option: per-glyph seeded grow/erode and dropout |
| `painted-illustration` | 3 | 36 | content | chrome & bevel 3 | none in 30 minutes: crude SDF stand-ins per letter; a library of SDF material presets (pitted stone, crater, sponge, tentacle) would raise t |
| `sculpt-form` | 7 | 35 | content | dust & smoke 7 | none: folds placed by eye |
| `face-texture` | 5 | 33 | engine | chrome & bevel 5 | text3d `face: { pattern / "@layer", scale }` (a texture on the front faces in face space), here a maze from a tiny automaton or a shader lay |
| `map-data` | 2 | 32 | content | signal & glitch 1, scan & relief 1 | a public-domain content pack: Natural Earth coastlines as SVG paths for the shape/strokes systems and one DEM tile as an image for relief |
| `joined-script` | 10 | 31 | content, engine | paper & ink 7, toner & grit 2, noir line 1 | capture with tools/hand.py (few letters: expect slips) or the base style hand |
| `text-on-path` | 5 | 28 | engine | paper & ink 4, type as matter 1 | glyphs (or strokes text) laid along a circle or path: radius, start angle, step, rotate to tangent |
| `smoke-choreography` | 3 | 25 | engine | dust & smoke 3 | a release rule: particles held by morph are freed where a driven front (height + noise) has passed them, with a wind kick |
| `ribbon-twist` | 1 | 25 | engine | type as matter 1 | a per-row twist warp: glyph rows as distance layers turned about each row's horizontal axis (or text3d deform twist per line, keeping the ro |
| `fake-3d-extrusion` | 4 | 25 | analysis | chrome & bevel 4 | measure the extrusion vector from two front/back corner pairs and set rotate and depth from it; an orthographic camera option for text3d |
| `ui-chrome` | 4 | 25 | content | op & warp 2, colour bloom 2 | shapes and small glyphs for the panels (Segoe UI stand-in), slider knobs on keys drivers |
| `wire-surface` | 3 | 24 | engine | noir line 2, paper & ink 1 | strokes generator surface: { rect, rows, cols, height: formula of (u, v) or wells: [[u, v, depth, radius]], project: oblique / camera } emit |
| `marbling` | 4 | 24 | engine, content | dust & smoke 2, scan & relief 1, colour bloom 1 | none: a seeded flow gives the same family; a recorded flow cannot be recovered from the gif |
| `pattern-fills` | 5 | 24 | engine | 1-bit & stipple 4, toner & grit 1 | the 38 MacPaint 8x8 patterns as <pattern> ids plus a worley 'crackle' and a 'terrazzo' fill |
| `colour-by-form` | 5 | 22 | engine | dust & smoke 5 | a birth colour ramp over the placement's SDF depth or curvature (colorBy: 'depth' / 'curvature' with stops) |
| `volume-fluid-3d` | 2 | 22 | engine | dust & smoke 1, noir line 1 | an emitter shape 'billow' (a cluster of fbm-displaced spheres, puffs on puffs, along a path) so a plume's structure is data |
| `pencil-grain` | 3 | 18 | engine | paper & ink 3 | strokes grain: { amount, scale } modulating coverage by a paper-tooth noise (hand.json already records pen.grain) |
| `image-sampled-color` | 3 | 18 | engine | paper & ink 3 | strokes colorFrom: '@image' with sample: 'start' / 'mean' / 'point' (per vertex colour), so the paths stay data and the palette comes from a |
| `instance-variation` | 3 | 16 | engine | dust & smoke 3 | instances take sizeJitter [min, max], rotate: 'random', and a 'rock' mesh (a noise-displaced low-poly icosphere seeded per instance) |
| `module-halftone` | 2 | 16 | engine | 1-bit & stipple 2 | shape repeat grid with scaleBy: '@layer' (and a falloff curve), so a glyph distance layer drives module size as data |
| `object-tracking` | 2 | 16 | analysis | flat editorial 2 | an analyzer mode that tracks N same-coloured blobs on a grid and prints per-object offset keys, ready for per tables or keys drivers |
| `char-grid-transcription` | 2 | 16 | tool | type as matter 2 | tools/chargrid.py: given pitch and origin, classify each cell's ink against a small set of characters and print the rows as text for a glyph |
| `glyph-line-formulas` | 3 | 16 | engine | type as matter 3 | `each` formulas on glyphs systems reading line, lines, letter, letters (offset, rotate, scale), as the strokes text generator already has |
| `env-airbrush-bands` | 3 | 16 | engine | chrome & bevel 3 | env stops with per-band hardness and a bevel-only highlight band |

## Ready to build first

- `arena-4351144` pixel craft, 100, high: A 1-bit game asset sheet: a house in handheld-RPG cheat view, tiled roof from above over a porch with posts, r (from house-props-doc)
- `arena-4351112` pixel craft, 97, high: 1-bit pixel art: a two-legged walking robot with a visored head, backpack and a raised arm cannon trailing a c (from house-props-doc)
- `arena-4351117` pixel craft, 97, high: 1-bit pixel art: a tree with a twisting black trunk, its crown a pile of white rectangular blocks outlined in  (from house-props-doc)
- `arena-4351120` pixel craft, 97, high: 1-bit pixel art: an upright wolf-headed beast with clawed hands spread and snout raised howls at a small hollo (from house-props-doc)
- `arena-4351135` pixel craft, 97, high: A 1-bit sprite sheet, white on black, inside a double-line frame with title plates '1 bit characters' and 'pml (from house-props-doc)
- `arena-4351166` pixel craft, 97, high: A 1-bit 128 x 128 pixel portrait of an anime-style young space pilot with a bob haircut and a striped band ove (from house-props-doc)
- `arena-4351170` pixel craft, 96, high: 1-bit pixel art: a tight crop of Genos from One Punch Man, head bowed on black; shaggy white hair drawn with b (from house-props-doc)
- `arena-36922306` pixel craft, 95, high: A 1-bit pixel sheet of about thirty rounded-corner cards packed into a mosaic, each a landscape in white line  (from house-props-doc)
- `arena-841677` noir line, 94, high: Code animation: about 20 thin white concentric circles on black form a disc, gaps shrinking toward the rim whe (from ring-wave)
- `arena-25070182` flat editorial, 93, high: Twelve circles in three rows of four on black (after Cassell's Popular Science, 1906): each a pale grey disc o (from kunst-tunnels)
- `arena-50121193` noir line, 93, high: Five white bell curves on one baseline, centred on a vertical axis, from a tall narrow spike to a low wide swe (from kunst-tunnels)
- `arena-24977579` noir line, 92, high: A white wave of two and a half cycles with straight flanks above a row of about 55 thin vertical lines that cr (from kunst-tunnels)
- `arena-24977581` noir line, 92, high: A pale grey disc cut by one thick and one thin black ring, a dotted halo, then five thin white concentric circ (from ring-wave)
- `arena-29235038` noir line, 92, high: A cube in oblique projection divided into a ten-by-ten-by-ten grid in white line on black, one small unit cube (from kunst-tunnels)
- `arena-32412095` pixel craft, 92, medium: A demoscene pixel logo on beige: a grey circled-A anarchy symbol crossed by crosshair construction lines, 'ANA (from house-props-doc)
- `arena-24914941` noir line, 91, high: A large sphere drawn only in white dashes (outline, meridian, equator) crossed by solid axes and a tilted diam (from kunst-tunnels)
- `arena-25006611` noir line, 91, high: A thick white circle split by a dashed horizontal diameter; eight thin straight chords cross it at shallow sla (from kunst-tunnels)
- `arena-179933` flat editorial, 90, high: A Kab/Usine concert poster: a giant condensed N and O at the two edges holding a tiny serif WAVE, a thick rule (from talk-normal)
- `arena-25014376` noir line, 90, high: A circle broken into arcs with about 18 arrows on its rim, pressing in at top and bottom and pulling out at th (from kunst-tunnels)
- `arena-28239883` noir line, 90, high: Two points on a dashed horizontal axis: solid white circles of several sizes all pass through both points, whi (from kunst-tunnels)
- `arena-32412179` 1-bit & stipple, 90, medium: a demoscene pixel logo, 'SNORK' in tall melting light-grey letters on black, one colour only, folds and drips  (from house-props-doc)
- `arena-1205181` paper & ink, 88, high: Screenshot of a paper figure: in a double-line frame, three thick black rings round a small circle 'S', labell (from four-elements)
- `arena-1205184` paper & ink, 88, high: Screenshot of a paper figure 'Perception of a Square': a square 'Object' sends three arrows to a circle 'Brain (from four-elements)
- `arena-1912104` paper & ink, 88, high: Scan of a printed page: three five-line staves form a large empty triangle, crossing at each corner where smal (from fan-notes)
- `arena-174106` flat editorial, 88, high: The KUNST sale poster gif: six black blocks on pale grey, each setting its words by its own rule (nested squar (from kunst-tunnels)

## Not yet (30)

- `arena-5684412` noir line, 15.0: the reference is footage of a machine; the drawing on the card is a small part of the frame
- `arena-18709806` flat editorial, 18.0: the subject is a photograph of real people
- `arena-489960` signal & glitch, 18.0: footage plus a process the engine lacks; nothing here survives a procedural stand-in
- `arena-271317` noir line, 20.0: the subject is a specific scanned head; the engine has no mesh import and the collection no scan
- `arena-1985594` signal & glitch, 20.0: the content is a trained model's imagery; there is no process to recreate it
- `arena-1414985` 1-bit & stipple, 22.0: the subject is a detailed snake head in several skins: content, not process
- `arena-4279939` signal & glitch, 22.0: the content is street footage; there is nothing procedural to recreate
- `arena-2868005` 1-bit & stipple, 25.0: no bust: the subject is a 3D scan the engine cannot load or model
- `arena-572625` flat editorial, 25.0: the content is custom lettering, one design per word
- `arena-22564883` scan & relief, 25.0: a press photograph: only the studded shell is a process
- `arena-1371884` toner & grit, 25.0: the subject is one photographed face; a stand-in face is a different picture
- `arena-8311285` dust & smoke, 28.0: the subject is a scanned real statue; the engine cannot load or invent it
- `arena-162609` signal & glitch, 28.0: the subject is live footage; a procedural jumper gives the process and only a cartoon of the content
- `arena-2823074` signal & glitch, 28.0: the subject is filmed dance; a capsule figure carries the streaks, not the body
- `arena-4147437` signal & glitch, 28.0: the subject is a filmed face; a blob face with block smears reads as a generic glitch fade
- `arena-4957490` signal & glitch, 28.0: a scan of a real object with a printed label; process alone gives a ribbed blob
- `arena-1371812` toner & grit, 28.0: the whole picture is photographs of particular people; stand-ins give only the process and the grey
- `arena-4083594` toner & grit, 28.0: most of the sheet is two dense found illustrations
- `arena-4083603` paper & ink, 30.0: the piece is a graffiti drawing: letters and city are hand content the engine cannot author
- `arena-31703529` dust & smoke, 30.0: the subject is a modelled sneaker; without the model the piece is only falling sand
- `arena-5915492` dust & smoke, 30.0: the subject is a real garden captured by a scanner; the engine has no point-cloud import
- `arena-1005854` signal & glitch, 30.0: the subject is live footage of a face; a procedural bust only carries the slicing and the palette
- `arena-27635060` signal & glitch, 30.0: half the figure is geographic data (a world map, a DEM) that the engine has no source for
- `arena-32412060` chrome & bevel, 30.0: every letter is a hand-painted illustration of a different material
- `arena-6319978` colour bloom, 30.0: the subject is a photographed person: without the photo only the warm melted vibe can be made
- `arena-1240494` pixel craft, 30.0: 85 % of the picture is a snapshot we do not have
- `arena-34106289` scan & relief, 31.0: the subject is a photograph
- `arena-1317981` dust & smoke, 32.0: it is a photograph: the subject is real fractured stone; a CG stand-in keeps only the composition
- `arena-12579853` dust & smoke, 33.0: live-action footage: the desert plate and a real rock are most of the picture; the engine can only make a CG stand-in
- `arena-12646571` dust & smoke, 34.0: live-action footage: the plate and the rock are most of the frame

## Progress per bot

```
bot-01   42/ 42  report  paper & ink (1 of 2)
bot-02   42/ 42  report  paper & ink (2 of 2)
bot-03   43/ 43  report  dust & smoke
bot-04   40/ 40  report  1-bit & stipple
bot-05   37/ 37  report  flat editorial
bot-06   37/ 37  report  noir line
bot-07   42/ 42  report  signal & glitch + scan & relief
bot-08   39/ 39  report  type as matter + chrome & bevel
bot-09   35/ 35  report  op & warp + colour bloom
bot-10   32/ 32  report  toner & grit + pixel craft
```
