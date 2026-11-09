# The build run so far

Result files in `results/` (one per reference, written by the bots), combined by `aggregate.py`. 35 references built of 389.

| lane | built | predicted (mean) | reached by eye (mean) | compare overall (mean) | 70+ | rounds (mean) | minutes (mean) | searches per ref |
|---|---|---|---|---|---|---|---|---|
| 1-bit & stipple | 3 of 40 | 71 | 85 | 0.963 | 2 | 4.3 | 14 | 4.7 |
| chrome & bevel | 2 of 14 | 64 | 74 | 0.921 | 1 | 6.5 | 45 | 7.0 |
| colour bloom | 3 of 14 | 64 | 58 | 0.840 | 1 | 7.7 | 20 | 5.0 |
| dust & smoke | 3 of 43 | 64 | 58 | 0.770 | 0 | 6.7 | 58 | 5.0 |
| flat editorial | 3 of 37 | 72 | 88 | 0.970 | 3 | 5.7 | 19 | 3.3 |
| noir line | 3 of 37 | 71 | 74 | 0.933 | 1 | 4.7 | 18 | 4.0 |
| op & warp | 3 of 21 | 66 | 75 | 0.889 | 1 | 4.0 | 43 | 4.3 |
| paper & ink | 3 of 84 | 71 | 75 | 0.935 | 2 | 7.0 | 14 | 5.0 |
| pixel craft | 2 of 13 | 87 | 98 | 0.992 | 2 | 2.5 | 12 | 4.5 |
| scan & relief | 3 of 9 | 65 | 65 | 0.833 | 1 | 6.3 | 46 | 4.0 |
| signal & glitch | 2 of 33 | 60 | 54 | 0.711 | 0 | 3.0 | 50 | 4.5 |
| toner & grit | 2 of 19 | 58 | 74 | 0.845 | 1 | 8.5 | 22 | 6.0 |
| type as matter | 3 of 25 | 69 | 73 | 0.815 | 2 | 4.0 | 62 | 4.0 |

## Per reference

| reference | lane | bot | verdict | predicted | by eye | compare | rounds | reused | made | took from the reference |
|---|---|---|---|---|---|---|---|---|---|---|
| `arena-32412179` | 1-bit-stipple | 1-bit-stipple-1 | now | 90.0 | 100.0 | 1.000 | 2 | 3 | snork-carve | yes |
| `arena-5152579` | 1-bit-stipple | 1-bit-stipple-1 | close | 64.0 | 63.0 | 0.907 | 8 | 4 | weave-field, effect/weave-screen | yes |
| `arena-2034792` | 1-bit-stipple | 1-bit-stipple-1 | partly | 58.0 | 92.0 | 0.981 | 3 | 3 | bison-ridge | yes |
| `arena-32412198` | chrome-bevel | chrome-bevel-1 | close | 76.0 | 82.0 | 0.981 | 5 | 6 | shard-ring, effect/ramp-dither | yes |
| `arena-32412051` | chrome-bevel | chrome-bevel-1 | partly | 52.0 | 66.0 | 0.861 | 8 | 4 | tipped-letters | yes |
| `arena-4000934` | colour-bloom | colour-bloom-1 | now | 74.0 | 72.0 | 0.938 | 7 | 5 | scan-clip, effect/scan-grain | yes |
| `arena-29855773` | colour-bloom | colour-bloom-1 | close | 68.0 | 50.0 | 0.764 | 8 | 6 | – | yes |
| `arena-9602191` | colour-bloom | colour-bloom-1 | partly | 50.0 | 52.0 | 0.819 | 8 | 6 | – | yes |
| `arena-19237636` | dust-smoke | dust-smoke-1 | close | 65.0 | 56.0 | 0.793 | 6 | 16 | particle-matter/glitter-lanes | yes |
| `arena-27848686` | dust-smoke | dust-smoke-1 | partly | 55.0 | 57.0 | 0.771 | 6 | 11 | particle-matter/smoke-holes, rule/perforate | yes |
| `arena-13917008` | dust-smoke | dust-smoke-1 | close | 72.0 | 62.0 | 0.747 | 8 | 10 | particle-matter/galaxy-threads, rule/wound-arms |  |
| `arena-25070182` | flat-editorial | flat-editorial-1 | now | 93.0 | 95.0 | 0.996 | 2 | 3 | disc-bites |  |
| `arena-1489014` | flat-editorial | flat-editorial-1 | close | 66.0 | 80.0 | 0.947 | 9 | 9 | palm-riso | yes |
| `arena-474341` | flat-editorial | flat-editorial-1 | partly | 56.0 | 88.0 | 0.967 | 6 | 6 | hundred-patterns (with trace.py and stock.wgsl in its folder) | yes |
| `arena-841677` | noir-line | noir-line-1 | now | 94.0 | 94.0 | 0.984 | 3 | 4 | – |  |
| `arena-14255254` | noir-line | noir-line-1 | close | 65.0 | 68.0 | 0.890 | 8 | 7 | strand-ring |  |
| `arena-1417254` | noir-line | noir-line-1 | partly | 55.0 | 60.0 | 0.925 | 3 | 2 | generator/hull | yes |
| `arena-1160619` | op-warp | op-warp-1 | now | 85.0 | 97.0 | 0.942 | 4 | 5 | half-ring-turns |  |
| `arena-35125526` | op-warp | op-warp-1 | close | 62.0 | 63.0 | 0.786 | 4 | 3 | stamp-tube, system/stamp | yes |
| `arena-1205215` | op-warp | op-warp-1 | partly | 52.0 | 66.0 | 0.938 | 4 | 5 | cafe-wall-figure | yes |
| `arena-1205181` | paper-ink | paper-ink-1 | now | 88.0 | 90.0 | 0.958 | 5 | 7 | figure-screenshot | yes |
| `arena-2226792` | paper-ink | paper-ink-1 | close | 66.0 | 76.0 | 0.932 | 8 | 4 | trimmed-staves | yes |
| `arena-6854185` | paper-ink | paper-ink-1 | partly | 58.0 | 60.0 | 0.915 | 8 | 10 | – | yes |
| `arena-4351144` | pixel-craft | pixel-craft-1 | now | 100.0 | 100.0 | 1.000 | 1 | 4 | – | yes |
| `arena-4351174` | pixel-craft | pixel-craft-1 | close | 74.0 | 97.0 | 0.983 | 4 | 3 | woven-rug, effect/pixel-upscale | yes |
| `arena-1240484` | scan-relief | scan-relief-1 | now | 84.0 | 85.0 | 0.924 | 5 | 7 | banded-wash |  |
| `arena-3923764` | scan-relief | scan-relief-1 | close | 60.0 | 63.0 | 0.890 | 6 | 12 | thread-on-copy | yes |
| `arena-1965622` | scan-relief | scan-relief-1 | partly | 52.0 | 47.0 | 0.686 | 8 | 4 | folded-walls, system/raymarch | yes |
| `arena-999878` | signal-glitch | signal-glitch-1 | close | 64.0 | 55.0 | 0.693 | 3 | 4 | band-stairs |  |
| `arena-6319988` | signal-glitch | signal-glitch-1 | partly | 57.0 | 52.0 | 0.729 | 3 | 6 | tower-screen | yes |
| `arena-5328999` | toner-grit | toner-grit-1 | close | 62.0 | 90.0 | 0.944 | 9 | 5 | stretched-plant-dyes, effect/dye-grain | yes |
| `arena-1868947` | toner-grit | toner-grit-1 | partly | 55.0 | 57.0 | 0.746 | 8 | 4 | – |  |
| `arena-3284909` | type-as-matter | type-as-matter-1 | now | 88.0 | 96.0 | 0.900 | 3 | 2 | font-periods | yes |
| `arena-1092219` | type-as-matter | type-as-matter-1 | close | 62.0 | 75.0 | 0.857 | 6 | 4 | line-printer-map | yes |
| `arena-9600294` | type-as-matter | type-as-matter-1 | partly | 58.0 | 48.0 | 0.687 | 3 | 4 | system/ribbon | yes |

## What the library gained

templates 27, plugins 11, notes 17, tools 1, plugin_updates 1, inline 7, tools_for_the_integrator 3, files 5

## Gaps the bots hit

| gap | references | points | the need most named |
|---|---|---|---|
| `photo-content` | 5 | 42 | the engraving: taken from the gif's own frame 0 under the reference policy (borrowed content, said in source) |
| `typeface-missing` | 10 | 33 | the pixel font's square A, N and G (the pen writes its own); a bitmap-font atlas from pixel rows would carry it |
| `local-motion-map` | 3 | 15 | the masses' drift per frame: done here by fitting the renderer's own ellipses per frame (scan-clip/fit.py); an analyze.p |
| `figure-drawing` | 2 | 14 | the character's head: a stand-in cartoon face of ellipses and pen lines (the reference's character is not copied) |
| `motion-choreography-guess` | 1 | 12 | the ribbons drawn in frames 18-60 (a second haiku band, more racetrack, more tapes) and session B's first middle band (f |
| `smoke-choreography` | 1 | 8 | still missing after the holes: the box's hanging curtains (frame 8), the late frames' big soft mass that fills the frame |
| `path-from-picture` | 1 | 8 | the ribbons' centre lines traced by eye (about 10 px off; my racetrack loop is the furthest out): a tool that skeletoniz |
| `hand-shaded-pixels` | 2 | 7 | the artist's own dither inside a facet (runs, irregular texture) rather than a regular Bayer between two range entries;  |
| `field-recovery` | 1 | 6 | the field's own hue patches and curving veins (blotch placement is free noise here; the gif's patches are larger and mor |
| `fake-3d-extrusion` | 1 | 6 | the walls drawn as rounded tubes with highlights along the letter (the original's are hand-drawn fake 3D); an extrusion  |
| `rd-busy-lobes` | 1 | 6 | the reference's dense, re-forming lobes with outlines everywhere (its tool steps the pattern hard every frame with the m |
| `follow-lanes` | 1 | 6 | spline-following particles: each grain kept on one of several drawn guide curves with its own offset, drifting along it  |
| `volume-softness` | 1 | 6 | the reference's mass is a fuzzy volume with a lit surface; the fibre skin reads as crisp folded sheets once the morph le |
| `filament-texture` | 1 | 6 | the reference's threads are finer and longer, with bright knots, like a density field advected for a long time; ours are |
| `motion-tracking` | 1 | 6 | identity through close passes: circles whose centres come within ~10 px for several frames swap names; re-naming by labe |
| `stamp-in-perspective` | 1 | 6 | copies seen in perspective (the stamp is the head's outline turning in 3D, so far passes show thick black crescents); sy |
| `region-trace` | 1 | 6 | a tool that turns a tone region of the reference into a mask and its runs or polygons (trace.py here is a piece-local ve |
| `composition` | 1 | 6 | the reference keeps a dark block left of centre for most of the loop; a hashed layout cannot place it (region 0.0) |
| `stream-sculpt` | 1 | 5 | the stream is a 3D ribbon with a belly that bulges toward the viewer and folds; ours is a flat 2D fan of lanes, so the l |
| `column-fall` | 1 | 4 | the reusable process: a layer whose columns fall into their gaps at a speed until they land, the gaps and landings found |
| `soft-slab` | 1 | 4 | a soft mass with a straight edge and a corner (the pink slab and the green notch in the middle frames): ellipses round i |
| `thin-rims` | 1 | 4 | the reference's hollow forms have thin orange rims around wide dark ground; summed Gaussians give broad orange plateaus  |
| `rd-advect` | 1 | 4 | a reaction-diffusion field with a flow, shown in a document: done here as an automaton rule in a code piece; a document  |
| `colour-along-path` | 1 | 4 | generated paths cannot carry a colour per point: collectPaths (lib/engine/strokes.js:1035) builds a generator's paths wi |
| `centreline-trace` | 1 | 4 | the spine read by eye (32 points); a tool that traces a tube's centreline from the picture would place it within a few p |
| `thread-strand` | 1 | 4 | thread as a physical strand: a twist highlight along it, a soft cast shadow that follows the light, loops lying on loops |
| `drawing-transcription` | 1 | 4 | the trace splits printed stitches from real thread only by length, brightness and smoothness: part of the bottom-right t |
| `cell-extrusion` | 1 | 4 | now an inline scene (walls.wgsl: a tiling's walls by cell heights, 27 walls a flat loop); as a generator it would want o |
| `layer-slices` | 1 | 4 | a layer (or footage with a history) cut into strips that each play at their own delay, as data; here the source is proce |
| `measure-many` | 1 | 4 | a columns mode for boxes.py: the vertical bands of a picture with their x ranges and per-band colour change heights (the |
| `colour-plate-solve` | 1 | 4 | a tool that solves a colour print into its ink densities (separate_cmy.py in the piece is that, hardcoded to this scan): |
| `standin-search` | 1 | 4 | a library tool that searches the collection (and a public-domain pack) for the stand-in crop whose masses follow a box o |
| `palette-keys` | 1 | 3 | the analyzer's mean colour per frame as keys a grade or a gain can follow (done by hand in measure.py) |
| `per-glyph-3d-transform` | 1 | 3 | one text3d per letter works (six systems, 0.3 ms) but each needs its own cropped mask and a position correction; text3d  |
| `tip-threads` | 1 | 3 | the head's converging threads and three flares: fast grains as fibres while slow grains stay crisp one-pixel points (str |
| `stock-texture` | 1 | 3 | a pebble-grain board: the inline shader's lit noise is a little more regular than the real leather-like cells; a cellula |
| `per-point-displacement` | 1 | 3 | move the points of one stroke by a field (here dx = cos(y / 128.5) * A(r) cos(TAU (phase - lag(r)))): the reference's ri |
| `strand-flow` | 1 | 3 | a generator for long-exposure particle paths in a band (emit along a ring or path, a smooth per-path lane across a measu |
| `fine-texture` | 1 | 3 | the print's mottled grey (sub-pixel ledger lines and accidentals under the JPEG) is ruled lines here: detail 0.88 |
| `joined-script` | 1 | 3 | the captured hand writes nine glyphs wrong (F V I J K L N . -); a recapture with more lines, or per-letter repair in han |
| `rotated-box-measure` | 1 | 3 | measure.py here does it (phrases snapped to lettering marks in a corridor); as a tools/ command it would serve every let |
| `jpeg-blocks` | 1 | 3 | a JPEG step (8 x 8 DCT blocks, chroma subsampling) for references that are small JPEGs of photographed work: the referen |
| `path-traced-light` | 1 | 3 | the reference is a path-traced render: bright inter-reflected floors and deep contact shadows; sdfPass has one bounce of |
| `measured-layout` | 1 | 3 | a mound field read off the picture (a depth or height estimate from shading) instead of eight blobs by eye |
| `event-transcription` | 1 | 3 | the seams and the frames where each column cuts, read by a tool: the five epochs (frames 2, 16, 32, 37, 56) came from a  |
| `nearest-cutdown` | 1 | 2 | the analyzer finding that a gif is a nearest-neighbour cut-down of a larger grid (here 640 x 480 to 593 x 445: the 3.71  |
| `adaptive-palette-dither` | 1 | 2 | a gif encoder's adaptive palette with error diffusion (flat areas on a palette colour stay clean, gradients dither); err |
| `ui-chrome` | 1 | 2 | the panel as data (bars and labels on measured rows): drawn here on a canvas in the code piece |
| `type-decode` | 1 | 2 | the title assembles from fragments (bottom bars and arcs first); a strokes trim write-on stands in |
| `light-keys` | 1 | 2 | the lamp's direction per frame from the reference's shading; here its brightness is measured and the direction set by ey |
| `rotation-curve` | 1 | 2 | orbit and vortex lack a speed profile (solid-body core, flat outside); an inline rule stands in. A `profile` on orbit wo |
| `outline` | 1 | 2 | the reference's disc frays at its edge; ours ends on a clean ellipse (the disc emitter) |
| `paper-seed-precision` | 1 | 2 | the paper pass's noise and mottle hashes take F.seed x 1.37 x 41 as an offset: a document seed in the millions loses f32 |
| `tangent-merge` | 1 | 2 | where two lines run into each other at a small angle (the petal tile's centre, fan tips) the skeleton cuts a short cross |
| `hull-outline` | 1 | 2 | closed by generator/hull (this run). Still missing in documents: a generator whose inputs move per frame (a document's g |
| `dash-anchor` | 1 | 2 | a dash pattern anchored to a moving outline: rebuilt each frame the dashes start at the loop's top point and crawl when  |
| `capture-cap` | 1 | 2 | a 150-frame gif against the 120-frame capture cap: compare.py's region, palette and strokes compare different moments (m |
| `lcd-subpixel-text` | 1 | 2 | the caption is macOS live text with LCD subpixel smoothing (blue fringes on right edges, orange on left); a finishing st |
| `outline-lettering` | 1 | 2 | THEATRICAL FILMS is hollow outline lettering (a double contour): a text option that strokes the letter's outline instead |
| `head-detection` | 1 | 2 | round 8 laid false arrowheads along FEEDS RECORD… and PUBLICIZES… (thick letter parts survive the erosion): drop head bl |
| `lamp-falloff` | 1 | 2 | paper's light is linear and grey; a photographed painting falls off on a curve and warms toward the dark side: an expone |
| `satin-stitch` | 1 | 2 | a machine satin stitch as a stroke style: dense zigzag thread with sparkle and needle holes along its edge; here a flat  |
| `encoder-shimmer` | 1 | 1 | a gif encoder's re-dither of changed pixels as a finishing step (grey re-thrown where the frame changed, held where it d |
| `signature` | 1 | 1 | the RL monogram is a scribble placed by eye |
| `comparer-pixel-grid` | 1 | 1 | compare.py reads a 2 px grid in the gif (pixel 0.25 at weight 0.5), yet its grain is only slightly stronger within 2 x 2 |
| `spiral-arms` | 1 | 1 | made: rule/wound-arms (the arms from the first frame); left: the arms' exact layout is noise, not the reference's |
| `shape-clip` | 1 | 1 | a clip or mask key in the shape system (a shape drawn only inside another): today the intersection is computed into a pa |
| `palette-snap` | 1 | 1 | a finishing step that snaps display values to a listed palette (inline here as gif.wgsl); posterize only does even level |
| `tiny-writing` | 1 | 1 | the sign's words (~4 px) cannot be read: stand-in words with the text generator |
| `italic-at-6px` | 1 | 1 | Times italic glyphs fitted to 6 px boxes come out heavier than the scan's letters |
| `layer-blur-alpha` | 1 | 1 | post.blur writes alpha 1, so a finish system cannot soften one layer; an alpha-keeping blur (or a 'soften' finishing ste |
| `show-through` | 1 | 1 | the faint mirrored headline from the back of the page across the bottom third is not made |
| `pixels-scale-xy` | 1 | 1 | the pixels system takes one scale for both axes; the rug's are 2.73418 and 2.73349, so the drawing drifts up to 0.15 px  |
| `pixelgrid-to-doc` | 1 | 0 | pixelgrid.py writing a ready pixels sprite (runs per row, merged rows) for a large irregular region; transcribe.py in th |
| `fluent-letterforms` | 1 | 0 | new words in this melting hand (remixes only): letters drawn as strokes into a layer and thresholded, then carved |
| `weave-screen` | 1 | 0 | a screen with the gif's own woven cell that keeps each pixel's colour: made as effect/weave-screen (checked) |
| `line-tracing` | 1 | 0 | closed for printed line drawings by trace.py (recipes/line-geometry/hundred-patterns/): it belongs in tools/ next to han |
| `pixelgrid-scan` | 1 | 0 | pixelgrid.py reading a fractional pitch: pitch.py's periodogram of sub-pixel 0.5 crossings (per axis) and resample.py's  |
| `line-art-trace` | 1 | 0 | the sprig drawn once and repeated by the passes as process (what the researcher planned); here the plates carry it as co |
| `embed-no-file` | 1 | 0 | analyze.py, compare.py <piece> (ref arena-id) and recipes.mjs verify stop on an embed whose manifest file is null (only  |
| `char-grid-transcription` | 1 | 0 | reading a printed character grid: done by a script in the recipe (rows from the first-column marks, column phase from th |
| `mark-grid-from-mask` | 1 | 0 | not needed here: the transcription carries every cell |
| `text-on-path` | 1 | 0 | type along a free path keeping its side, stripes and ramps along a band, draw-on by arc length: now plugins/system/ribbo |

## What misled the bots

- `arena-32412179`: Nothing misled. Two traps of my own, both caught before the template: hole filling as the 'silhouette' took the O's and R's counters as carve (8239 px, 42 % of the ink), so the silhouette is the ink closed by one art pixel only (carve 890 px); and onebit's ink is linear (an array), so #eeeeee is [0.
- `arena-5152579`: The verdict's colour screen (errorDiffuse mono 0 bayer, or amiga with a palette) quantises the field's colour, while the gif keeps each pixel's own thrown ink: confetti, not a coarse colour dither. The trace's staves hint (the weave rows read as staves; the lane notes say ignore it). compare.py's st
- `arena-2034792`: The verdict: 'copies of the print stretched upward under a peak profile', 'drag strands masked by a growing peaks layer'. Nothing is stretched or copied: the peaks are the columns that never move (the legs run up into the body there), the valleys are columns that fell, and what looked like mirrored 
- `arena-32412198`: start_from kunst-tunnels: a flat poster, nothing of it carried (the emblem is a lit object). amiga's global nearest-colour snap would band the penumbra in a crystal shade (the plugin's reason). Costs: shape fills take at most 16 stops (one capture); WGSL reads 'a < b, c > d' inside a constructor as 
- `arena-32412051`: text3d turns a mask about the middle of its depth, not its face: a letter tipped back 24 degrees drops its face by (depth/2) sin(24) (8 px here); compare's region map called it 'ours lighter, shape or placement differs' (round 7, region 0.671 → 0.782 once corrected). A round bevel of 0.03 eats 8 px 
- `arena-4000934`: The verdict's 'post: silver' and 'pixelScale 2 (the gif's 2 px grid)': silver throws coloured salt on saturated colour (round 1: 0.849, detail 0.64; note left in library/notes/passes/silver.md) and the gif has no clean 2 px grid. compare.py's palette metric flips between 11 and 12 k-means clusters w
- `arena-29855773`: The verdict's 'post: gradientMap with the trace's gradient_stops': those stops are the clip's mean colours sorted by luma (dark to coral), not the heat ramp; the ramp had to be read off a hollow form. errorDiffuse per channel at 11 levels lifted every colour (display levels written as linear mixes) 
- `arena-9602191`: The verdict's 'ctx.reaction ... plus an advect of its state (fields op)': the reaction class has no flow step and a document cannot show its texture, so it is a code piece, and the advect is simplest as a share of the cell above inside an automaton rule. The tool's own slider value (feedRate 0.0118)
- `arena-19237636`: The researcher's process (a swarm attracted toward a driven tip point): the trace's motion is -1 px/frame, the glitter drifts LEFT away from the tip, so the head throws grains back and they brake, not converge. Streak mode at frame 0 with a post-phase reposition draws the emit-to-lane jump as max-le
- `arena-27848686`: Matching the mass's size by eye with a much closer camera (round 2, with a held big sphere for the late mass) scored 0.565 with region 0: the reference's mass is big but mostly dim, so a big bright mass ruins the time-averaged image; size and brightness have to move together. The template's end fade
- `arena-13917008`: The researcher's systems list (orbit or vortex plus curlFlow): orbit has one speed at every radius (no arms), the vortex force never slows at the centre and empties the core into a ring (round 5), and curlFlow at mix 0.25 dissolves wound arms within 20 frames. The ink estimate for thinner fibres: ha
- `arena-25070182`: The verdict calls the hairline white; it is #dcdcdc, the discs' own grey (boxes.py colours shows no white). Nothing else: the start_from template (kunst-tunnels) is a style match only, so the piece was assembled from the foundation rather than derived.
- `arena-1489014`: copyGeneration as the riso step (round 1, 0.858): a copier screen at pixel scale erodes small type and turns the photo into clumps; a riso master is finer than this photograph, so type wants smooth coverage and the photo a screen at 2x averaged back. A table column fitted as one block takes the wide
- `arena-474341`: The verdict expected each tile to be authored with generators (rings, rays, hatch) at 56: tracing the drawing itself is the faster and far closer route, under the reference policy. Thinning cuts corners and smoothing rounds them: square frames needed corner snapping plus miter joins. A one-sided gra
- `arena-841677`: The template's note says the fitted amplitudes 'ran 15 % high' and corrects them with sway 0.85. They do not run high on the row they were measured on (the reference's centre-row amplitudes equal the table's); the reference's sway shrinks away from the centre row (0.89 at 60 px, 0.59 at 120 px), and
- `arena-14255254`: The researcher's first route (particles with a ring emitter, trailField deposit with decay 1) would lose the colour: a trail field keeps one channel. ring-ink is a generic dust ring, not a start for thin strands. AgX and a 6-level bloom at 0.55 (ring-ink's look) turned the first capture into pastel 
- `arena-1417254`: The 13 frames in the reference's frames/ folder are samples, not the gif's first frames (frame 0 of the gif differs from frames/001.png): extract the gif's own frames before measuring. The verdict's 'circle positions as keys per frame' undersells the work: 201 frames × 9 circles had to be tracked, a
- `arena-1160619`: The trace's k-means palette (#484848 8.6 %, #d4d4d4 8 %) hid that the gif has no light grey at all (a histogram of all frames: 0..86 and 255); a 0.5-crossing circle fit on that palette-quantised gif was biased ~0.5 px (a CPU model of the drawing fitted pixel by pixel fixed centre, radii, pen and the
- `arena-35125526`: The verdict says 'ellipses about 110 x 60': the stamped outline is the head's own silhouette (a chin notch shows on every copy), and the researcher's 3-4 px spacing is ~8-11 px on the picture (3.6 px turned the tube grey: round 1). The silhouette is not the same spine offset (round 3 drew it so; the
- `arena-1205215`: Nothing in the library misled. My own first try did: a global blur (the trace's 'blur radius <= 0.3') softened the pen lines to 0.41 hardness; additive grain greyed the photographs' solid blacks. Both moved into the photo compositor.
- `arena-1205181`: The blur pass drops a layer's alpha: round 2 came out solid black (note left: library/notes/passes/blur.md). The trace's staves hint reads the six caption lines as a five-line staff (13.55 px spacing): ignore it on captioned figures. Softening the whole figure costs compare.py's colour and edges ter
- `arena-2226792`: Ruling the real five lines per row (2.7 px) left white gaps between rows that the print does not show (round 1: 0.747 with a heavy blur); at this size the staves read as an even grey with lighter bands. A post blur of 0.6 smeared the dots: the print's dots are sharp while its lines are unresolved, s
- `arena-6854185`: hands/tests/disney-chart.json's broken letters were only partly listed in the README (F); V, I, J, K, L, N and the dot showed up in the render. The compare tool's thicker/thinner delta after round 2 came from bleed 0.6 + blur 0.35 stacking on a 2.1 px pen (0.823): the print's 2.4 px line is a 1.8 px
- `arena-4351144`: Nothing. The capture is written as renders/frame_000.png (three digits), not frame_0000.png: my diff script guessed the name wrong once.
- `arena-4351174`: post.blur is the wrong finish for upscaled pixel art (linear light: white-on-black edges brighten; it measured worse than no blur). The verdict's 'post: blur 0.3' would have cost a round. The fold looked like the rug's structure and is only half of it: the right part is a 90-row repeat, which is why
- `arena-1240484`: The verdict's 'faint vertical brush streaks (fbm stretched x 1 : y 20)': the reference's wash, contrast-stretched, is horizontal brushwork in patches plus JPEG 8 x 8 blocks. boxes.py line v 200 found no band edges at all (light-on-light bands under its threshold): a numpy row profile did it. relief 
- `arena-3923764`: The verdict's card colour (#d6ad78) is darker than the scan's card (#eecb96 at the bottom, darker toward the top under the scan's light). telescope-copy's settings (cell 4.5, soften [0.8, 2.2], edge 0.35) gave coarse blobs at this scan's resolution: the first round read the field at 96-150 against 5
- `arena-1965622`: The verdict's 'walls zigzag by a per-cell hash' and per-vertex heights: the look is cell extrusion (a height per cell, the wall takes the taller), with folded tops. My first light was too weak (inverse-square: a far sun needs intensity x distance squared, which the plugin now does for you), and tall
- `arena-999878`: The verdict says the bands sink; they rise (trace dy -1, measured -1 to -3 px a frame). Its post line 'blur 1.2 vertical feel' cost round 1 its edges (hardness 0.41 vs 0.86): the reference's edges are hard, the softness is in the bands' graded tops. The trace's 15 'staves' are band edges, ignore. Th
- `arena-6319988`: The trace's grain (0.073 at 1.5 px) is the window texture, not film grain: silver at 0.35 in round 1 buried the windows. compare's 'grain' and 'ink' deltas keep asking for more silver and less ink on this picture; they measure the window cells. A half-pitch pane grid looked natural but puts the mull
- `arena-5328999`: The lane file's inks (red ~#e8262a, cyan ~#2a9ad6) and the trace's 'no grain' hint: the red is two dyes and the ground is grainy. copyGeneration (a toner) is the vibe's first tool but the wrong physics for a dye-transfer copier: its solid specks mixed with white cannot make a rose tint. The research
- `arena-1868947`: telescope-copy's contrast 1.6 and exposure 0.38 are tuned to Warhol's white face on black; with any other stand-in they print solid. The measured crops for the small insets scored higher than the recipe's but read as blurry patches, not faces: for a 330 x 150 inset the eye wants a face, so the recip
- `arena-3284909`: The verdict's '94 ellipses and 6 polygons fitted to the boxes': a box cannot carry the tilt of twelve italic periods (turned ellipses) nor the kinked sides of four of the six square periods (two italic pentagons, one chamfered octagon twice). analyze.py fails on this embed (file null), so there is n
- `arena-1092219`: My own count: the first row has 45 full stops, not 44, and a 6.837 px pitch slid a whole column across the row and wrecked the first clustering; measure the count, not the span. Lucida Console (the obvious plain-zero mono) is far too heavy and wide for a line printer's face at 10 px. The verdict's '
- `arena-9600294`: The four samples in frames/ are not in time order and frames 90 and 114 hold different outer bands: without the gif's own frames the sessions look like one drawing. The shape system's field output looked like the way to a band's coordinates, but its distance is not signed across an open path. Two of
