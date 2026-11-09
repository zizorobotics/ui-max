# The build run so far

Result files in `results/` (one per reference, written by the bots), combined by `aggregate.py`. 76 references built of 389.

| lane | built | predicted (mean) | reached by eye (mean) | compare overall (mean) | 70+ | rounds (mean) | minutes (mean) | searches per ref |
|---|---|---|---|---|---|---|---|---|
| 1-bit & stipple | 6 of 40 | 77 | 89 | 0.964 | 5 | 4.7 | 14 | 4.3 |
| chrome & bevel | 5 of 14 | 56 | 70 | 0.875 | 2 | 7.2 | 25 | 5.6 |
| colour bloom | 6 of 14 | 67 | 66 | 0.880 | 4 | 6.5 | 18 | 4.7 |
| dust & smoke | 6 of 43 | 65 | 57 | 0.773 | 0 | 7.3 | 36 | 4.5 |
| flat editorial | 6 of 37 | 78 | 88 | 0.965 | 6 | 5.3 | 15 | 3.2 |
| noir line | 6 of 37 | 81 | 84 | 0.962 | 4 | 4.0 | 13 | 4.0 |
| op & warp | 6 of 21 | 68 | 69 | 0.888 | 1 | 6.0 | 29 | 4.0 |
| paper & ink | 6 of 84 | 71 | 75 | 0.917 | 4 | 7.3 | 11 | 4.3 |
| pixel craft | 6 of 13 | 91 | 99 | 0.981 | 6 | 1.7 | 7 | 4.0 |
| scan & relief | 6 of 9 | 64 | 62 | 0.856 | 2 | 7.0 | 31 | 3.5 |
| signal & glitch | 6 of 33 | 63 | 60 | 0.787 | 1 | 4.8 | 24 | 3.7 |
| toner & grit | 5 of 19 | 61 | 75 | 0.859 | 3 | 7.8 | 15 | 4.8 |
| type as matter | 6 of 25 | 72 | 83 | 0.879 | 5 | 3.8 | 38 | 3.7 |

## Per reference

| reference | lane | bot | verdict | predicted | by eye | compare | rounds | reused | made | took from the reference |
|---|---|---|---|---|---|---|---|---|---|---|
| `arena-32412179` | 1-bit-stipple | 1-bit-stipple-1 | now | 90 | 100.0 | 1.000 | 2 | 3 | snork-carve | yes |
| `arena-5152579` | 1-bit-stipple | 1-bit-stipple-1 | close | 64 | 63.0 | 0.907 | 8 | 4 | weave-field, effect/weave-screen | yes |
| `arena-2034792` | 1-bit-stipple | 1-bit-stipple-1 | partly | 58 | 92.0 | 0.981 | 3 | 3 | bison-ridge | yes |
| `arena-14871647` | 1-bit-stipple | 1-bit-stipple-2 | now | 86 | 90.0 | 0.936 | 4 | 3 | bayer-torus | yes |
| `arena-5966399` | 1-bit-stipple | 1-bit-stipple-2 | now | 84 | 95.0 | 0.977 | 6 | 4 | speck-ring | yes |
| `arena-250298` | 1-bit-stipple | 1-bit-stipple-2 | now | 82 | 96.0 | 0.982 | 5 | 3 | swelling-dots | yes |
| `arena-32412198` | chrome-bevel | chrome-bevel-1 | close | 76 | 82.0 | 0.981 | 5 | 6 | shard-ring, effect/ramp-dither | yes |
| `arena-32412051` | chrome-bevel | chrome-bevel-1 | partly | 52 | 66.0 | 0.861 | 8 | 4 | tipped-letters | yes |
| `arena-32412096` | chrome-bevel | chrome-bevel-2 | partly | 52 | 60.0 | 0.688 | 8 | 4 | ice-board | yes |
| `arena-32412053` | chrome-bevel | chrome-bevel-2 | partly | 50 | 72.0 | 0.942 | 7 | 3 | salmon-seal | yes |
| `arena-32412129` | chrome-bevel | chrome-bevel-2 | partly | 48 | 68.0 | 0.902 | 8 | 5 | crumble-tag | yes |
| `arena-4000934` | colour-bloom | colour-bloom-1 | now | 74 | 72.0 | 0.938 | 7 | 5 | scan-clip, effect/scan-grain | yes |
| `arena-29855773` | colour-bloom | colour-bloom-1 | close | 68 | 50.0 | 0.764 | 8 | 6 | – | yes |
| `arena-9602191` | colour-bloom | colour-bloom-1 | partly | 50 | 52.0 | 0.819 | 8 | 6 | – | yes |
| `arena-2122734` | colour-bloom | colour-bloom-2 | close | 72 | 76.0 | 0.967 | 5 | 3 | orb-run | yes |
| `arena-47743789` | colour-bloom | colour-bloom-2 | close | 70 | 72.0 | 0.898 | 6 | 3 | stick-heap | yes |
| `arena-47743793` | colour-bloom | colour-bloom-2 | close | 70 | 76.0 | 0.895 | 5 | 5 | – | yes |
| `arena-19237636` | dust-smoke | dust-smoke-1 | close | 65 | 56.0 | 0.793 | 6 | 16 | particle-matter/glitter-lanes | yes |
| `arena-27848686` | dust-smoke | dust-smoke-1 | partly | 55 | 57.0 | 0.771 | 6 | 11 | particle-matter/smoke-holes, rule/perforate | yes |
| `arena-13917008` | dust-smoke | dust-smoke-1 | close | 72 | 62.0 | 0.747 | 8 | 10 | particle-matter/galaxy-threads, rule/wound-arms |  |
| `arena-13419164` | dust-smoke | dust-smoke-2 | close | 68 | 62.0 | 0.891 | 8 | 12 | particle-matter/spark-orb, rule/let-go | yes |
| `arena-5630819` | dust-smoke | dust-smoke-2 | close | 68 | 48.0 | 0.702 | 8 | 6 | rule/path-birth | yes |
| `arena-12646541` | dust-smoke | dust-smoke-2 | close | 62 | 55.0 | 0.737 | 8 | 6 | particle-matter/frilled-ball, rule/frilled-skin |  |
| `arena-25070182` | flat-editorial | flat-editorial-1 | now | 93 | 95.0 | 0.996 | 2 | 3 | disc-bites |  |
| `arena-1489014` | flat-editorial | flat-editorial-1 | close | 66 | 80.0 | 0.947 | 9 | 9 | palm-riso | yes |
| `arena-474341` | flat-editorial | flat-editorial-1 | partly | 56 | 88.0 | 0.967 | 6 | 6 | hundred-patterns (with trace.py and stock.wgsl in its folder) | yes |
| `arena-179933` | flat-editorial | flat-editorial-2 | now | 90 | 93.0 | 0.967 | 6 | 4 | – |  |
| `arena-174106` | flat-editorial | flat-editorial-2 | now | 88 | 88.0 | 0.989 | 1 | 6 | – |  |
| `arena-179934` | flat-editorial | flat-editorial-2 | close | 77 | 85.0 | 0.922 | 8 | 6 | tali-bam (with shear.wgsl in its folder), effect/shear |  |
| `arena-841677` | noir-line | noir-line-1 | now | 94 | 94.0 | 0.984 | 3 | 4 | – |  |
| `arena-14255254` | noir-line | noir-line-1 | close | 65 | 68.0 | 0.890 | 8 | 7 | strand-ring |  |
| `arena-1417254` | noir-line | noir-line-1 | partly | 55 | 60.0 | 0.925 | 3 | 2 | generator/hull | yes |
| `arena-50121193` | noir-line | noir-line-2 | now | 93 | 94.0 | 0.990 | 7 | 4 | bell-plate | yes |
| `arena-25014376` | noir-line | noir-line-2 | now | 90 | 94.0 | 0.991 | 1 | 5 | tide-arrows | yes |
| `arena-28239883` | noir-line | noir-line-2 | now | 90 | 95.0 | 0.994 | 2 | 5 | two-pins | yes |
| `arena-1160619` | op-warp | op-warp-1 | now | 85 | 97.0 | 0.942 | 4 | 5 | half-ring-turns |  |
| `arena-35125526` | op-warp | op-warp-1 | close | 62 | 63.0 | 0.786 | 4 | 3 | stamp-tube, system/stamp | yes |
| `arena-1205215` | op-warp | op-warp-1 | partly | 52 | 66.0 | 0.938 | 4 | 5 | cafe-wall-figure | yes |
| `arena-205264` | op-warp | op-warp-2 | now | 78 | 64.0 | 0.892 | 8 | 4 | grain-screen |  |
| `arena-2185654` | op-warp | op-warp-2 | close | 66 | 60.0 | 0.916 | 8 | 3 | slat-currents | yes |
| `arena-549724` | op-warp | op-warp-2 | close | 62 | 66.0 | 0.851 | 8 | 3 | striped-knot, system/tube | yes |
| `arena-1205181` | paper-ink | paper-ink-1 | now | 88 | 90.0 | 0.958 | 5 | 7 | figure-screenshot | yes |
| `arena-2226792` | paper-ink | paper-ink-1 | close | 66 | 76.0 | 0.932 | 8 | 4 | trimmed-staves | yes |
| `arena-6854185` | paper-ink | paper-ink-1 | partly | 58 | 60.0 | 0.915 | 8 | 10 | – | yes |
| `arena-670775` | paper-ink | paper-ink-2 | now | 86 | 90.0 | 0.944 | 7 | 4 | four-elements-bookman | yes |
| `arena-195587` | paper-ink | paper-ink-2 | close | 69 | 70.0 | 0.916 | 8 | 5 | – | yes |
| `arena-195585` | paper-ink | paper-ink-2 | close | 60 | 62.0 | 0.840 | 8 | 7 | graph-glissandi | yes |
| `arena-4351144` | pixel-craft | pixel-craft-1 | now | 100 | 100.0 | 1.000 | 1 | 4 | – | yes |
| `arena-4351174` | pixel-craft | pixel-craft-1 | close | 74 | 97.0 | 0.983 | 4 | 3 | woven-rug, effect/pixel-upscale | yes |
| `arena-4351120` | pixel-craft | pixel-craft-2 | now | 97 | 100.0 | 1.000 | 1 | 5 | – | yes |
| `arena-4351166` | pixel-craft | pixel-craft-2 | now | 97 | 100.0 | 1.000 | 1 | 5 | – | yes |
| `arena-4351170` | pixel-craft | pixel-craft-2 | now | 96 | 98.0 | 0.963 | 1 | 5 | – | yes |
| `arena-4351190` | pixel-craft | pixel-craft-2 | close | 80 | 98.0 | 0.941 | 2 | 6 | effect/pixel-upscale: a new kernel, export-cubic (keysCdf and exportCubicWeights in JS, pu_C and pu_ecw in WGSL), 2 new tests (10 pass), DESIGN.md and summary updated, gate passed 19:01; status set back to checked for re-review (the default and the other three kernels are unchanged) | yes |
| `arena-1240484` | scan-relief | scan-relief-1 | now | 84 | 85.0 | 0.924 | 5 | 7 | banded-wash |  |
| `arena-3923764` | scan-relief | scan-relief-1 | close | 60 | 63.0 | 0.890 | 6 | 12 | thread-on-copy | yes |
| `arena-1965622` | scan-relief | scan-relief-1 | partly | 52 | 47.0 | 0.686 | 8 | 4 | folded-walls, system/raymarch | yes |
| `arena-1240485` | scan-relief | scan-relief-2 | now | 83 | 82.0 | 0.939 | 7 | 6 | graded-wash |  |
| `arena-2601514` | scan-relief | scan-relief-2 | close | 63 | 61.0 | 0.889 | 8 | 9 | crater-net | yes |
| `arena-25926722` | scan-relief | scan-relief-2 | partly | 45 | 36.0 | 0.806 | 8 | 5 | slid-copy, effect/scan-sweep |  |
| `arena-999878` | signal-glitch | signal-glitch-1 | close | 64 | 55.0 | 0.693 | 3 | 4 | band-stairs |  |
| `arena-6319988` | signal-glitch | signal-glitch-1 | partly | 57 | 52.0 | 0.729 | 3 | 6 | tower-screen | yes |
| `arena-1513761` | signal-glitch | signal-glitch-2 | close | 66 | 68.0 | 0.863 | 8 | 6 | dash-fray | yes |
| `arena-263741` | signal-glitch | signal-glitch-2 | close | 66 | 63.0 | 0.785 | 5 | 6 | – | yes |
| `arena-3900170` | signal-glitch | signal-glitch-2 | close | 62 | 70.0 | 0.866 | 6 | 7 | crt-swirl | yes |
| `arena-859600` | signal-glitch | signal-glitch-2 | close | 62 | 55.0 | 0.787 | 4 | 6 | window-trails | yes |
| `arena-5328999` | toner-grit | toner-grit-1 | close | 62 | 90.0 | 0.944 | 9 | 5 | stretched-plant-dyes, effect/dye-grain | yes |
| `arena-1868947` | toner-grit | toner-grit-1 | partly | 55 | 57.0 | 0.746 | 8 | 4 | – |  |
| `arena-5339068` | toner-grit | toner-grit-2 | close | 66 | 58.0 | 0.748 | 8 | 3 | sliced-caps | yes |
| `arena-4083612` | toner-grit | toner-grit-2 | close | 60 | 78.0 | 0.900 | 8 | 7 | – | yes |
| `arena-5329014` | toner-grit | toner-grit-2 | close | 60 | 90.0 | 0.955 | 6 | 5 | – | yes |
| `arena-3284909` | type-as-matter | type-as-matter-1 | now | 88 | 96.0 | 0.900 | 3 | 2 | font-periods | yes |
| `arena-1092219` | type-as-matter | type-as-matter-1 | close | 62 | 75.0 | 0.857 | 6 | 4 | line-printer-map | yes |
| `arena-9600294` | type-as-matter | type-as-matter-1 | partly | 58 | 48.0 | 0.687 | 3 | 4 | system/ribbon | yes |
| `arena-1515156` | type-as-matter | type-as-matter-2 | close | 78 | 92.0 | 0.938 | 5 | 4 | gooey-letter | yes |
| `arena-10025454` | type-as-matter | type-as-matter-2 | close | 72 | 90.0 | 0.917 | 4 | 2 | dash-alphabet, system/mark-grid | yes |
| `arena-11579709` | type-as-matter | type-as-matter-2 | close | 72 | 95.0 | 0.976 | 2 | 2 | star-specimen, system/mark-grid (the star's waist: the corner circle through both tips and a chosen waist) | yes |

## What the library gained

templates 56, plugins 20, notes 32, tools 8, plugin_updates 1, inline 12, tools_for_the_integrator 3, measure_tools 13, files 21

## Gaps the bots hit

| gap | references | points | the need most named |
|---|---|---|---|
| `photo-content` | 8 | 76 | the engraving: taken from the gif's own frame 0 under the reference policy (borrowed content, said in source) |
| `typeface-missing` | 22 | 64 | the title's rounded geometric face; Century Gothic stands in |
| `local-motion-map` | 5 | 37 | the masses' drift per frame: done here by fitting the renderer's own ellipses per frame (scan-clip/fit.py); an analyze.p |
| `hand-shaded-pixels` | 4 | 15 | the artist's own dither inside a facet (runs, irregular texture) rather than a regular Bayer between two range entries;  |
| `figure-drawing` | 2 | 14 | the character's head: a stand-in cartoon face of ellipses and pen lines (the reference's character is not copied) |
| `smoke-choreography` | 2 | 13 | still missing after the holes: the box's hanging curtains (frame 8), the late frames' big soft mass that fills the frame |
| `fluent-letterforms` | 3 | 12 | new words in this melting hand (remixes only): letters drawn as strokes into a layer and thresholded, then carved |
| `map-data` | 1 | 12 | Phobos's own relief (its craters, the striated middle, the bright plains): generic craters stand in |
| `motion-choreography-guess` | 2 | 12 | the ribbons drawn in frames 18-60 (a second haiku band, more racetrack, more tapes) and session B's first middle band (f |
| `fake-3d-extrusion` | 2 | 11 | the walls drawn as rounded tubes with highlights along the letter (the original's are hand-drawn fake 3D); an extrusion  |
| `line-tracing` | 3 | 11 | closed for printed line drawings by trace.py (recipes/line-geometry/hundred-patterns/): it belongs in tools/ next to han |
| `tiny-writing` | 4 | 10 | the sign's words (~4 px) cannot be read: stand-in words with the text generator |
| `knot-shape` | 1 | 8 | the gif's knot is more crowded in the middle than the classic trefoil or a (2, 3) torus knot at any tilt I tried (silhou |
| `notation-transcription` | 1 | 8 | the rhythms of the staves the calibration left picked (block A staves 2-3 and most of B and C): semi-legible at 4x under |
| `path-from-picture` | 1 | 8 | the ribbons' centre lines traced by eye (about 10 px off; my racetrack loop is the furthest out): a tool that skeletoniz |
| `segment-detect` | 2 | 7 | closed here by capsules.py; what it still misses: a stick seen only in short pieces between others (a thin violet one at |
| `joined-script` | 2 | 7 | the captured hand writes nine glyphs wrong (F V I J K L N . -); a recapture with more lines, or per-letter repair in han |
| `colour-plate-solve` | 2 | 7 | a tool that solves a colour print into its ink densities (separate_cmy.py in the piece is that, hardcoded to this scan): |
| `field-recovery` | 1 | 6 | the field's own hue patches and curving veins (blotch placement is free noise here; the gif's patches are larger and mor |
| `translucent-material` | 1 | 6 | ice that shows what lies behind it, bent: sdfPass shades opaque surfaces only; done here inside material() by marching t |
| `rd-busy-lobes` | 1 | 6 | the reference's dense, re-forming lobes with outlines everywhere (its tool steps the pattern hard every frame with the m |
| `follow-lanes` | 1 | 6 | spline-following particles: each grain kept on one of several drawn guide curves with its own offset, drifting along it  |
| `volume-softness` | 1 | 6 | the reference's mass is a fuzzy volume with a lit surface; the fibre skin reads as crisp folded sheets once the morph le |
| `filament-texture` | 1 | 6 | the reference's threads are finer and longer, with bright knots, like a density field advected for a long time; ours are |
| `sheet-section` | 1 | 6 | the band reads as a folded sheet seen at an angle (a lit top face, a dark underside, an edge-on line down the hook); pat |
| `motion-tracking` | 1 | 6 | identity through close passes: circles whose centres come within ~10 px for several frames swap names; re-naming by labe |
| `stamp-in-perspective` | 1 | 6 | copies seen in perspective (the stamp is the head's outline turning in 3D, so far passes show thick black crescents); sy |
| `region-trace` | 1 | 6 | a tool that turns a tone region of the reference into a mask and its runs or polygons (trace.py here is a piece-local ve |
| `composition` | 1 | 6 | the reference keeps a dark block left of centre for most of the loop; a hashed layout cannot place it (region 0.0) |
| `drag-seam-folds` | 1 | 6 | the seams are thick S-folds with rainbow lips that bend the streaks round them; the drag's tears give a dark zigzag crac |
| `object-track` | 1 | 6 | the path of the hidden copies: the stack hides all but the newest, and its stripes (which copy edges show, how far apart |
| `silhouette-trace` | 1 | 6 | the caps' own embossing (letters, arcs, centre marks) cannot be borrowed (products) and the drawn stand-in lacks its bol |
| `stream-sculpt` | 1 | 5 | the stream is a 3D ribbon with a belly that bulges toward the viewer and folds; ours is a flat 2D fan of lanes, so the l |
| `fold-pattern` | 1 | 5 | the reference's leaves are crisper, more opaque and deeper-shadowed, with a ragged outline of big protruding leaves; our |
| `slat-lean-without-squash` | 1 | 5 | the gif's slats often lean while keeping their height; the axis model ties lean to flattening (a separate in-plane field |
| `event-transcription` | 2 | 5 | the seams and the frames where each column cuts, read by a tool: the five epochs (frames 2, 16, 32, 37, 56) came from a  |
| `column-fall` | 1 | 4 | the reusable process: a layer whose columns fall into their gaps at a speed until they land, the gaps and landings found |
| `soft-slab` | 1 | 4 | a soft mass with a straight edge and a corner (the pink slab and the green notch in the middle frames): ellipses round i |
| `thin-rims` | 1 | 4 | the reference's hollow forms have thin orange rims around wide dark ground; summed Gaussians give broad orange plateaus  |
| `rd-advect` | 1 | 4 | a reaction-diffusion field with a flow, shown in a document: done here as an automaton rule in a code piece; a document  |
| `colour-along-path` | 1 | 4 | generated paths cannot carry a colour per point: collectPaths (lib/engine/strokes.js:1035) builds a generator's paths wi |
| `centreline-trace` | 1 | 4 | the spine read by eye (32 points); a tool that traces a tube's centreline from the picture would place it within a few p |
| `frame-to-frame-phase` | 1 | 4 | the gif steps its lines by irregular amounts between frames (-1.5, +0.37, +1.1 px...) while the field changes in place;  |
| `stripe-roll-as-pulse` | 1 | 4 | compare reads the gif's motion as a pulse (motion 0.53) though the stripes roll at the gif's speed and phase down the to |
| `jpeg-blocks` | 2 | 4 | a JPEG step (8 x 8 DCT blocks, chroma subsampling) for references that are small JPEGs of photographed work: the referen |
| `thread-strand` | 1 | 4 | thread as a physical strand: a twist highlight along it, a soft cast shadow that follows the light, loops lying on loops |
| `drawing-transcription` | 1 | 4 | the trace splits printed stitches from real thread only by length, brightness and smoothness: part of the bottom-right t |
| `cell-extrusion` | 1 | 4 | now an inline scene (walls.wgsl: a tiling's walls by cell heights, 27 walls a flat loop); as a generator it would want o |
| `layer-slices` | 1 | 4 | a layer (or footage with a history) cut into strips that each play at their own delay, as data; here the source is proce |
| `measure-many` | 1 | 4 | a columns mode for boxes.py: the vertical bands of a picture with their x ranges and per-band colour change heights (the |
| `row-fray` | 1 | 4 | rows that come loose under a band edge: inline here (frayAt: loose row m hangs at m*py + c*(m*py)^2, waves by a noise gr |
| `colour-placement` | 1 | 4 | partly met here by a measured table across the slant (region 0.314 -> 0.374); the rest is the mean of saturated streaks  |
| `line-field-texture` | 1 | 4 | the fingerprint ridges: inline here as lines in a frame twisted about the centre, broken into segments by a sine and a n |
| `standin-search` | 1 | 4 | a library tool that searches the collection (and a public-domain pack) for the stand-in crop whose masses follow a box o |
| `video-ghosts` | 1 | 4 | the frame's motion ghosts (half-bright overlapping dashes inside D, M, N and beside B and C) come out as dim single dash |
| `palette-keys` | 1 | 3 | the analyzer's mean colour per frame as keys a grade or a gain can follow (done by hand in measure.py) |
| `per-glyph-3d-transform` | 1 | 3 | one text3d per letter works (six systems, 0.3 ms) but each needs its own cropped mask and a position correction; text3d  |
| `face-texture` | 1 | 3 | the granite's hand-retouched speckle and the marble's soft clouds: fbm in the material gets the grain direction and pale |
| `stroke-paint` | 1 | 3 | the paint inside each stroke: the reference's stroke ends are painterly (density varies along each stroke, the dense ban |
| `tip-threads` | 1 | 3 | the head's converging threads and three flares: fast grains as fibres while slow grains stay crisp one-pixel points (str |
| `arm-threads` | 1 | 3 | the reference's arms are thin chains of sparks curling out 250 px; ours are a scatter: smaller nozzles (a narrower gate) |
| `stock-texture` | 1 | 3 | a pebble-grain board: the inline shader's lit noise is a little more regular than the real leather-like cells; a cellula |
| `per-point-displacement` | 1 | 3 | move the points of one stroke by a field (here dx = cos(y / 128.5) * A(r) cos(TAU (phase - lag(r)))): the reference's ri |
| `strand-flow` | 1 | 3 | a generator for long-exposure particle paths in a band (emit along a ring or path, a smooth per-path lane across a measu |
| `shape-per-copy-motion` | 1 | 3 | a path's motion is R S (rotate after scale), so a slat turned about an in-plane axis (a shear) is approximated by the re |
| `fine-texture` | 1 | 3 | the print's mottled grey (sub-pixel ledger lines and accidentals under the JPEG) is ruled lines here: detail 0.88 |
| `rotated-box-measure` | 1 | 3 | measure.py here does it (phrases snapped to lettering marks in a corridor); as a tools/ command it would serve every let |
| `jpeg-codec` | 1 | 3 | a finishing step that encodes and decodes the picture as a JPEG at a quality (libjpeg's tables, 8 x 8 DCT, 4:2:0 chroma) |
| `path-traced-light` | 1 | 3 | the reference is a path-traced render: bright inter-reflected floors and deep contact shadows; sdfPass has one bounce of |
| `measured-layout` | 1 | 3 | a mound field read off the picture (a depth or height estimate from shading) instead of eight blobs by eye |
| `crater-field` | 1 | 3 | now an inline height shader (craters.wgsl in recipes/score-diagram/crater-net); as a generator it would take counts per  |
| `tone-trace` | 1 | 3 | an outline tracer for a flat region with its edge colours (measure/net.py does it: largest non-white region, Moore trace |
| `copy-smear` | 1 | 3 | the reference's long diagonal white smears (the print dragged while pressed, not only between steps): a slide along a cu |
| `cell-glyph-screen` | 1 | 3 | a screen of one repeated glyph cell (a dash per cell) on a measured lattice with a per-row drift: written inline here (d |
| `streak-softness` | 1 | 3 | the reference's streaks are broad and smooth with white grain over them; ours stay stringy under a mono silver grain tha |
| `spiral-gradient` | 1 | 3 | met here as measured content, not as a process: the swirl's hue field is four coarse keys off the gif; a procedural swir |
| `colour-field-keys` | 1 | 3 | a way to say 'this field of hues, cycling' as data: a key-framed colour field whose keys blend as hue vectors (never thr |
| `camera-flicker` | 1 | 3 | the gif changes everywhere every frame (6000-8000 px of 90000: a hand-held camera and the gif's dither), ours only where |
| `dithered-print-texture` | 1 | 3 | the reference's photos were a fine ordered-dither print before they were copied (a 2 px diagonal checker in the mid-grey |
| `gif-palette-fringe` | 1 | 3 | the gif encoder's yellow and blue fringe colours and the faint dither in its white (compare colour 0.65, detail 0.76) |
| `nearest-cutdown` | 1 | 2 | the analyzer finding that a gif is a nearest-neighbour cut-down of a larger grid (here 640 x 480 to 593 x 445: the 3.71  |
| `screen-offset` | 1 | 2 | errorDiffuse's bayer lattice is anchored at cell 0, 0 with no offset or matrix param; the gif's screen sits two cells of |
| `render-model` | 1 | 2 | 2.5 % of cells still differ, most in the near edge-on views (the gif's dark lens through the middle): not the tone curve |
| `wave-profile-fit` | 2 | 2 | the dip's path and depth per frame: measured here by a rank-one split of the polar density (polar.py), carried as tables |
| `stipple-positions` | 1 | 2 | the stipple pass places its own jittered grid; it cannot take a table of centres (the gif's dots are blue-noise-like, ne |
| `raymarch-env` | 1 | 2 | system/raymarch has no env or mirror bounces: the polished tiles and the ice reflect nothing |
| `adaptive-palette-dither` | 1 | 2 | a gif encoder's adaptive palette with error diffusion (flat areas on a palette colour stay clean, gradients dither); err |
| `ui-chrome` | 1 | 2 | the panel as data (bars and labels on measured rows): drawn here on a canvas in the code piece |
| `brush-edge` | 1 | 2 | done here as data inside the shader (strokes [x0, x1, end] for the emulsion and [x0, x1, end, tail] for the pink, bristl |
| `type-decode` | 1 | 2 | the title assembles from fragments (bottom bars and arcs first); a strokes trim write-on stands in |
| `light-keys` | 1 | 2 | the lamp's direction per frame from the reference's shading; here its brightness is measured and the direction set by ey |
| `rotation-curve` | 1 | 2 | orbit and vortex lack a speed profile (solid-body core, flat outside); an inline rule stands in. A `profile` on orbit wo |
| `outline` | 1 | 2 | the reference's disc frays at its edge; ours ends on a clean ellipse (the disc emitter) |
| `surface-lanes` | 1 | 2 | the reference's ball surface is streaky lanes of sparks swirling along it; ours is fBm patches wound by the spin |
| `particles-on-sdf` | 1 | 2 | made: rule/frilled-skin (a frilled skin as data); a general WGSL distance string for morph is still missing |
| `paper-seed-precision` | 1 | 2 | the paper pass's noise and mottle hashes take F.seed x 1.37 x 41 as an offset: a document seed in the millions loses f32 |
| `tangent-merge` | 1 | 2 | where two lines run into each other at a small angle (the petal tile's centre, fan tips) the skeleton cuts a short cross |
| `export-edges` | 1 | 2 | the gif's edges are a resampled export (a 2 px ramp plus a halo to 248-255); a light sharpen gives the halo but not the  |
| `hull-outline` | 1 | 2 | closed by generator/hull (this run). Still missing in documents: a generator whose inputs move per frame (a document's g |
| `dash-anchor` | 1 | 2 | a dash pattern anchored to a moving outline: rebuilt each frame the dashes start at the loop's top point and crawl when  |
| `capture-cap` | 1 | 2 | a 150-frame gif against the 120-frame capture cap: compare.py's region, palette and strokes compare different moments (m |
| `tube-in-perspective` | 1 | 2 | system/tube is orthographic (exact as a union of discs); a near camera would need a raymarch |
| `lcd-subpixel-text` | 1 | 2 | the caption is macOS live text with LCD subpixel smoothing (blue fringes on right edges, orange on left); a finishing st |
| `outline-lettering` | 1 | 2 | THEATRICAL FILMS is hollow outline lettering (a double contour): a text option that strokes the letter's outline instead |
| `head-detection` | 1 | 2 | round 8 laid false arrowheads along FEEDS RECORD… and PUBLICIZES… (thick letter parts survive the erosion): drop head bl |
| `lamp-falloff` | 1 | 2 | paper's light is linear and grey; a photographed painting falls off on a curve and warms toward the dark side: an expone |
| `satin-stitch` | 1 | 2 | a machine satin stitch as a stroke style: dense zigzag thread with sparkle and needle holes along its edge; here a flat  |
| `paint-wash` | 1 | 2 | a wash fill whose density is a field: today a shader with a fitted polynomial (wash.wgsl) and the fit script (measure/fi |
| `persistent-layer` | 1 | 2 | met for this case without one: a lap of copies in closed form (the most recent copy covering a pixel wins); a never-clea |
| `sheet-edges` | 1 | 2 | the strips' black ends along the bottom and the brighter paper patches the scan shows (cover 0: the paper is one green) |
| `encoder-shimmer` | 1 | 1 | a gif encoder's re-dither of changed pixels as a finishing step (grey re-thrown where the frame changed, held where it d |
| `light-fit` | 1 | 1 | a reusable fit of a lit primitive's light, camera and phase to a reference's cells (fit.py does it for this torus in num |
| `screen-clump` | 1 | 1 | errorDiffuse's random kernel is per-pixel white noise with no correlation knob; the gif's grain clumps slightly (done in |
| `two-speed-fronts` | 1 | 1 | the growth front runs 9.97 px a frame, the shrink front 9.81; one speed for both leaves ours ~1 % light in the shrink fr |
| `signature` | 1 | 1 | the RL monogram is a scribble placed by eye |
| `comparer-pixel-grid` | 1 | 1 | compare.py reads a 2 px grid in the gif (pixel 0.25 at weight 0.5), yet its grain is only slightly stronger within 2 x 2 |
| `dye-run-profile` | 1 | 1 | closed by the fit: the core's V, the indigo's absorbance, the run widening, the fast cyan front (stronger on the left);  |
| `spiral-arms` | 1 | 1 | made: rule/wound-arms (the arms from the first frame); left: the arms' exact layout is noise, not the reference's |
| `path-emitter` | 1 | 1 | made: rule/path-birth |
| `shape-clip` | 1 | 1 | a clip or mask key in the shape system (a shape drawn only inside another): today the intersection is computed into a pa |
| `arrowhead-notch` | 1 | 1 | strokes heads are an open V or a filled triangle; the plate's heads are filled and swept back into a notch (Illustrator' |
| `dash-align` | 1 | 1 | strokes repeats a dash pattern as given; a vector tool's 'align to corners' (a whole number of periods per segment betwe |
| `palette-snap` | 1 | 1 | a finishing step that snaps display values to a listed palette (inline here as gif.wgsl); posterize only does even level |
| `italic-at-6px` | 1 | 1 | Times italic glyphs fitted to 6 px boxes come out heavier than the scan's letters |
| `layer-blur-alpha` | 1 | 1 | post.blur writes alpha 1, so a finish system cannot soften one layer; an alpha-keeping blur (or a 'soften' finishing ste |
| `show-through` | 1 | 1 | the faint mirrored headline from the back of the page across the bottom third is not made |
| `lettering-greek` | 1 | 1 | the hand-lettered title ΠΙΘΟΠΡΑΚΤΑ (twice) is skeleton fragments: the lettering has no Greek capitals |
| `pixels-scale-xy` | 1 | 1 | the pixels system takes one scale for both axes; the rug's are 2.73418 and 2.73349, so the drawing drifts up to 0.15 px  |
| `slice-and-slide` | 1 | 1 | done inline (caps.wgsl: cut and slide arrays); as an engine option (an image or post `slices { cuts, slides }`) any laye |
| `letter-cell-boxes` | 1 | 1 | the barely whiter cells (3 levels of red over the ground) are too faint to measure cleanly: set as each letter's stars p |
| `pixelgrid-to-doc` | 1 | 0 | pixelgrid.py writing a ready pixels sprite (runs per row, merged rows) for a large irregular region; transcribe.py in th |
| `weave-screen` | 1 | 0 | a screen with the gif's own woven cell that keeps each pixel's colour: made as effect/weave-screen (checked) |
| `upscale-softness` | 1 | 0 | the gif's soft resampled cell edges: closed by effect/pixel-upscale (export tent, radius 1) on the measured grid |
| `template-update` | 1 | 0 | talk-normal is this reference's template (0.939, region 0.775); this piece's values (per-letter boxes, faces, grows, the |
| `shape-motion` | 1 | 0 | the template's drift param sways every fragment; the O as shapes does not sway with it (the reference is a still, so not |
| `type-shear` | 1 | 0 | closed as a plugin: effect/shear slants a layer (or the frame) by skew [ax, ay] about an origin, the shape system's conv |
| `pixelgrid-scan` | 1 | 0 | pixelgrid.py reading a fractional pitch: pitch.py's periodogram of sub-pixel 0.5 crossings (per axis) and resample.py's  |
| `scan-sweep` | 1 | 0 | closed by effect/scan-sweep (checked): steps, slides, the bar's average, the lid round the print's rounded corners |
| `line-art-trace` | 2 | 0 | the sprig drawn once and repeated by the passes as process (what the researcher planned); here the plates carry it as co |
| `embed-no-file` | 1 | 0 | analyze.py, compare.py <piece> (ref arena-id) and recipes.mjs verify stop on an embed whose manifest file is null (only  |
| `char-grid-transcription` | 1 | 0 | reading a printed character grid: done by a script in the recipe (rows from the first-column marks, column phase from th |
| `mark-grid-from-mask` | 3 | 0 | not needed here: the transcription carries every cell |
| `text-on-path` | 1 | 0 | type along a free path keeping its side, stripes and ramps along a band, draw-on by arc length: now plugins/system/ribbo |
| `distance-smooth-union` | 1 | 0 | the verdict's smin of a glyph distance and the lattice: built (shape output field + melt.wgsl) and fitted, but the refer |
| `elastic-animation` | 1 | 0 | one frame only: the letters' lattices are measured as they stand, not driven (the plugin's origin and pitch take drivers |
| `letter-bitmap-transcription` | 1 | 0 | solved by correlation: the stars found and put on their letters' lattices in one script, no transcription by eye |

## What misled the bots

- `arena-32412179`: Nothing misled. Two traps of my own, both caught before the template: hole filling as the 'silhouette' took the O's and R's counters as carve (8239 px, 42 % of the ink), so the silhouette is the ink closed by one art pixel only (carve 890 px); and onebit's ink is linear (an array), so #eeeeee is [0.
- `arena-5152579`: The verdict's colour screen (errorDiffuse mono 0 bayer, or amiga with a palette) quantises the field's colour, while the gif keeps each pixel's own thrown ink: confetti, not a coarse colour dither. The trace's staves hint (the weave rows read as staves; the lane notes say ignore it). compare.py's st
- `arena-2034792`: The verdict: 'copies of the print stretched upward under a peak profile', 'drag strands masked by a growing peaks layer'. Nothing is stretched or copied: the peaks are the columns that never move (the legs run up into the body there), the valleys are columns that fell, and what looked like mirrored 
- `arena-14871647`: The verdict's 'tune only the light vector and the start phase': the larger errors were the screen's offset (which errorDiffuse cannot express), the orthographic camera and the render's centre. 'Drop the blur for a pure two-colour gif': the gif is not two-colour; its edge greys are an export tent's, 
- `arena-5966399`: The verdict's 'animate 1 (a new grain each frame)' (it hedged: the specks hold still). The idea that the gap is a lit torus with a circling light (dither-ring's own process): the density is separable in radius and angle, which a lit torus is not. My round 4 (a zero-mean neighbour mix to keep the thr
- `arena-250298`: The verdict's stipple numbers: spacing ~15 px on a jittered grid (the gif's dots are evenly spread with nearest neighbour 10.3 px), size ~20 (the flooded radius is 11), and 'dot positions will differ, which the eye forgives' (they do, at 0.950; the gif's own place them exactly). The trace's two tone
- `arena-32412198`: start_from kunst-tunnels: a flat poster, nothing of it carried (the emblem is a lit object). amiga's global nearest-colour snap would band the penumbra in a crystal shade (the plugin's reason). Costs: shape fills take at most 16 stops (one capture); WGSL reads 'a < b, c > d' inside a constructor as 
- `arena-32412051`: text3d turns a mask about the middle of its depth, not its face: a letter tipped back 24 degrees drops its face by (depth/2) sin(24) (8 px here); compare's region map called it 'ours lighter, shape or placement differs' (round 7, region 0.671 → 0.782 once corrected). A round bevel of 0.03 eats 8 px 
- `arena-32412096`: The verdict's route (text3d per letter, a text3d floor) would have drawn each letter in its own pass: no letter shadows on the board, no see-through, and the floor is an endless plane with flat props. The engine's camera keys have no roll, so the board carries the tilt (a 4 degree horizon). Which wa
- `arena-32412053`: A parallel sweep fit of the face mask over the whole emblem (best: 18 px to the left, IoU 0.82) suggested one turned extrusion; rounds 1-2 built that and showed the left letter's walls on the wrong side. Per-letter sweeps in column bands hit their search limits (other letters' walls in the band). Th
- `arena-32412129`: The verdict's walls 'down-right' and a sweep fit (8, 10 px) suggested a turned extrusion of the faces; the faces' darker half is shading, not walls, so the turned faces alone came out fragmented (round 1, region 0.69). A glossy face (roughness 0.3) read as wet gel (round 4, region 0.64). blocks.py's
- `arena-4000934`: The verdict's 'post: silver' and 'pixelScale 2 (the gif's 2 px grid)': silver throws coloured salt on saturated colour (round 1: 0.849, detail 0.64; note left in library/notes/passes/silver.md) and the gif has no clean 2 px grid. compare.py's palette metric flips between 11 and 12 k-means clusters w
- `arena-29855773`: The verdict's 'post: gradientMap with the trace's gradient_stops': those stops are the clip's mean colours sorted by luma (dark to coral), not the heat ramp; the ramp had to be read off a hollow form. errorDiffuse per channel at 11 levels lifted every colour (display levels written as linear mixes) 
- `arena-9602191`: The verdict's 'ctx.reaction ... plus an advect of its state (fields op)': the reaction class has no flow step and a document cannot show its texture, so it is a code piece, and the advect is simplest as a share of the cell above inside an automaton rule. The tool's own slider value (feedRate 0.0118)
- `arena-2122734`: The template's known misses said 'a neck under the orb: lower kMax to about 6'; the fit went the other way (kMax 68, kIn 0.42): the core does narrow, in a V, and what was wrong was its sharp edge and the indigo's absorbance (epsB 3.6, 3.1, 1 sent the end to 4, 4, 68 where the print is 31, 13, 99; th
- `arena-47743789`: Plain squared error in a greedy shape fit rewards fat shapes that average colours; cap the radius and truncate the loss. My stopping rule (a share of the residual) fired after 16 sticks once the loss was truncated, since the gains shrink with it. The title's anti-aliased rim slipped past a near-whit
- `arena-47743793`: The verdict's 'a white title shows only where it crosses the sticks': it shows everywhere, through its shadow. The fitter's pale sticks under the title looked like real sticks until the shadow was measured. compare's softening hint again (blur ~0.5) went against scale; no blur kept. The palette metr
- `arena-19237636`: The researcher's process (a swarm attracted toward a driven tip point): the trace's motion is -1 px/frame, the glitter drifts LEFT away from the tip, so the head throws grains back and they brake, not converge. Streak mode at frame 0 with a post-phase reposition draws the emit-to-lane jump as max-le
- `arena-27848686`: Matching the mass's size by eye with a much closer camera (round 2, with a held big sphere for the late mass) scored 0.565 with region 0: the reference's mass is big but mostly dim, so a big bright mass ruins the time-averaged image; size and brightness have to move together. The template's end fade
- `arena-13917008`: The researcher's systems list (orbit or vortex plus curlFlow): orbit has one speed at every radius (no arms), the vortex force never slows at the centre and empties the core into a ring (round 5), and curlFlow at mix 0.25 dissolves wound arms within 20 frames. The ink estimate for thinner fibres: ha
- `arena-13419164`: rules/morph: its damping slows the speed away from the band even at strength 0, so a sheet let go from the ball slid along its surface instead of leaving (round 3: no crescent); key damping with strength. A thick band (-0.18) lets the shell lag a moving centre (grains inside the band are never pulle
- `arena-5630819`: The researcher's recipe (a sphere emitter driven along the hook, frozen at a frame) would have needed a simulation and a frame choice; laying the grains in closed form at birth needs neither. A vec4-list param's default sets its capacity: a short default silently drops the later points (the plugin's
- `arena-12646541`: The researcher's light from the top left (y 0.8) lit our top and left the right side black; the reference's lamp is lower and more frontal. A thick fill (the leaves filled to the base) and a big core read as haze and hid the frills (rounds 2-3). A strong warp (0.55) made radial spikes (round 8: spok
- `arena-25070182`: The verdict calls the hairline white; it is #dcdcdc, the discs' own grey (boxes.py colours shows no white). Nothing else: the start_from template (kunst-tunnels) is a style match only, so the piece was assembled from the foundation rather than derived.
- `arena-1489014`: copyGeneration as the riso step (round 1, 0.858): a copier screen at pixel scale erodes small type and turns the photo into clumps; a riso master is finer than this photograph, so type wants smooth coverage and the photo a screen at 2x averaged back. A table column fitted as one block takes the wide
- `arena-474341`: The verdict expected each tile to be authored with generators (rings, rays, hatch) at 56: tracing the drawing itself is the faster and far closer route, under the reference policy. Thinning cuts corners and smoothing rounds them: square frames needed corner snapping plus miter joins. A one-sided gra
- `arena-179933`: The template's (us) box was 8 px high (measured [436, 404, 452, 414]; the ink is at [433.9, 413.9, 449.1, 422.1]) and its listing was one Arial line where the poster sets seven Times fragments. Impact, the verdict's stand-in for the lowercase, is the weaker one for t a k n r m a: squeezed Arial Blac
- `arena-174106`: Nothing. The capture range matters: the gif is 15 frames (a 5 s hold, then 14 frames of 100 ms), and the template lines its frames 49-63 up with them one to one; compare.py averages frames without their durations, so --frames 49:64 is the comparable capture.
- `arena-179934`: The verdict's 'TALI in spaced condensed italics' suggested an italic face: Arial Narrow Bold Italic fitted to each letter's box lost its slant (a box fit stretches the glyph, so a taller box makes the italic more upright: the L leaned 0.12 against the poster's 0.236). An italic here is a skew of the
- `arena-841677`: The template's note says the fitted amplitudes 'ran 15 % high' and corrects them with sway 0.85. They do not run high on the row they were measured on (the reference's centre-row amplitudes equal the table's); the reference's sway shrinks away from the centre row (0.89 at 60 px, 0.59 at 120 px), and
- `arena-14255254`: The researcher's first route (particles with a ring emitter, trailField deposit with decay 1) would lose the colour: a trail field keeps one channel. ring-ink is a generic dust ring, not a start for thin strands. AgX and a 6-level bloom at 0.55 (ring-ink's look) turned the first capture into pastel 
- `arena-1417254`: The 13 frames in the reference's frames/ folder are samples, not the gif's first frames (frame 0 of the gif differs from frames/001.png): extract the gif's own frames before measuring. The verdict's 'circle positions as keys per frame' undersells the work: 201 frames × 9 circles had to be tracked, a
- `arena-50121193`: The verdict's 'Gaussians of equal area': the plate's bells are neither. A x sigma falls 9 % from the spike to the swell, and a plain Gaussian sits 3 px off the spike's flanks, so those cuts were dropped and the flank came out a pixel narrow until the assignment followed a free-exponent bell (p 1.65-
- `arena-25014376`: The verdict and the trace read the pen as ~2.3-2.6 px; it is 3.18 (integrated coverage). The trace's 21 rays over 360 degrees are 20, every 15 degrees except at +-15 from the horizontal, and the horizontal pair reaches 119.2 px where the others reach 117.6. The arrows are not strokes arrows: their h
- `arena-28239883`: The verdict's 'dashed Apollonian circles round each point computed by a script': the dashed circles are not Apollonian (d^2 - r^2 runs from 31 000 to 38 000 where a coaxal family keeps it constant; the inner one is centred on the pin itself), so computing them from the pins would have put them sever
- `arena-1160619`: The trace's k-means palette (#484848 8.6 %, #d4d4d4 8 %) hid that the gif has no light grey at all (a histogram of all frames: 0..86 and 255); a 0.5-crossing circle fit on that palette-quantised gif was biased ~0.5 px (a CPU model of the drawing fitted pixel by pixel fixed centre, radii, pen and the
- `arena-35125526`: The verdict says 'ellipses about 110 x 60': the stamped outline is the head's own silhouette (a chin notch shows on every copy), and the researcher's 3-4 px spacing is ~8-11 px on the picture (3.6 px turned the tube grey: round 1). The silhouette is not the same spine offset (round 3 drew it so; the
- `arena-1205215`: Nothing in the library misled. My own first try did: a global blur (the trace's 'blur radius <= 0.3') softened the pen lines to 0.41 hardness; additive grain greyed the photographs' solid blacks. Both moved into the photo compositor.
- `arena-205264`: The verdict's '~130 lines, 2-3 px wide' (the gif has ~165 lines at 3.03 px, black 1.7 px, white 1.2 px) and its field guess (amp ~6 px, freq x ~0.02): a fine field at that strength scribbles. The trace's '(-3, -3) px a frame translate' is half right: the field drifts ~3 px down a frame, but the line
- `arena-2185654`: The verdict's 'each slat tilts by its own angle' (in-plane rotate alone) misses that slats also narrow, flatten and collapse to lines; '~2 px pens' (1.2 px, with neighbours' edges side by side making the 2 px). My own first model swung theta about 0: cos is even, so the squash beat at twice the loop
- `arena-549724`: The verdict's 'two or three white stripes' and 'a (2, 3) torus knot' (five stripes fit, and the classic trefoil fits the silhouette better); my own eye on the tube's thickness (I read 36 px radius off a zoom; the column profile and the fit said 46.5). A first fit with the stripes left in the mask sa
- `arena-1205181`: The blur pass drops a layer's alpha: round 2 came out solid black (note left: library/notes/passes/blur.md). The trace's staves hint reads the six caption lines as a five-line staff (13.55 px spacing): ignore it on captioned figures. Softening the whole figure costs compare.py's colour and edges ter
- `arena-2226792`: Ruling the real five lines per row (2.7 px) left white gaps between rows that the print does not show (round 1: 0.747 with a heavy blur); at this size the staves read as an even grey with lighter bands. A post blur of 0.6 smeared the dots: the print's dots are sharp while its lines are unresolved, s
- `arena-6854185`: hands/tests/disney-chart.json's broken letters were only partly listed in the README (F); V, I, J, K, L, N and the dot showed up in the render. The compare tool's thicker/thinner delta after round 2 came from bleed 0.6 + blur 0.35 stacking on a 2.1 px pen (0.823): the print's 2.4 px line is a 1.8 px
- `arena-670775`: Nothing in the library; the verdict's 'bold old-style' led to Bookman Bold first, which is far heavier than this print (0.881): the print's weight sits at Bookman regular. The comparer's 'add tremor' hint (wobble 2.12 vs 0.14) did not move with a heavier tremor weight.
- `arena-195587`: One ray's cross-section said the print's rays carry twice the template's ink; raising the opacities darkened the saturated core and the blocks instead (0.891, 1.26x the ink). A re-fit without uniqueness collapsed the dense bundle onto its strongest lines (0.883). The comparer's 'fewer rays / ref cur
- `arena-195585`: tools/trace.py on the whole drawing: at level 0.5 it lost the hairlines (0.41x the ink), at 0.25 it turned the crossing mesh into a web of cells that scores 0.795 because the ink sits in the right places, but reads wrong. The comparer's raster estimate of the fill ran lighter than paper + blur print
- `arena-4351144`: Nothing. The capture is written as renders/frame_000.png (three digits), not frame_0000.png: my diff script guessed the name wrong once.
- `arena-4351174`: post.blur is the wrong finish for upscaled pixel art (linear light: white-on-black edges brighten; it measured worse than no blur). The verdict's 'post: blur 0.3' would have cost a round. The fold looked like the rug's structure and is only half of it: the right part is a 90-row repeat, which is why
- `arena-4351120`: Nothing in the library; the trace's 'curl / flow field' hint is the beast's outline (ignored, as the verdict said). capture.mjs needs index.html in the folder (copied from sketches/_template's shape): the first capture printed its usage line and stopped.
- `arena-4351166`: The verdict's '(x + y) % 2 checker': the hair is a 75 % staggered dot screen (odd rows solid, even rows every other cell, the phase flipping every 4 rows). A where rule from the verdict would have been wrong on half the hair's cells; read the pattern off the cells first. Not a library entry, so no n
- `arena-4351170`: compare.py's colour score on a JPEG of 1-bit art: it counts the JPEG's edge greys as a third level (0.683), the whole of the gap to 1.0. Nothing in the library misled.
- `arena-4351190`: Assuming the rug's tent fits every site: the shrink filter is a measurement per source (the Instagram rug a tent, pxlflx's 480 px post a bicubic). The verdict's 'post: blur 0.3' (shift 1's note on passes/blur already says why not). The '3 flat grey levels' hint is the JPEG, as the verdict said.
- `arena-1240484`: The verdict's 'faint vertical brush streaks (fbm stretched x 1 : y 20)': the reference's wash, contrast-stretched, is horizontal brushwork in patches plus JPEG 8 x 8 blocks. boxes.py line v 200 found no band edges at all (light-on-light bands under its threshold): a numpy row profile did it. relief 
- `arena-3923764`: The verdict's card colour (#d6ad78) is darker than the scan's card (#eecb96 at the bottom, darker toward the top under the scan's light). telescope-copy's settings (cell 4.5, soften [0.8, 2.2], edge 0.35) gave coarse blobs at this scan's resolution: the first round read the field at 96-150 against 5
- `arena-1965622`: The verdict's 'walls zigzag by a per-cell hash' and per-vertex heights: the look is cell extrusion (a height per cell, the wall takes the taller), with folded tops. My first light was too weak (inverse-square: a far sun needs intensity x distance squared, which the plugin now does for you), and tall
- `arena-1240485`: The verdict's 'faint vertical brush streaks' again: the stretched field is horizontal brushwork with three or four vertical drags, and a plain noise for the drags makes a corrugation (round 4, column spread 5.4 against the reference's 4.4); only the noise's peaks (a signed power) read as drags. My e
- `arena-2601514`: The template sketch.js (sketches/_template) imports '../../lib/...': a piece in sketches/<family>/<id>/ needs '../../../lib/...' (my first capture timed out on the 404; recipes.mjs new writes the right depth, a hand copy does not). Craters with a d^2 - 1 bowl read as flat discs with a hard rim; a br
- `arena-25926722`: copyGeneration's random screen (round 1: the lid printed as speckle; analog xerography is continuous tone); a dark-wall facade style (round 4-5: black blocks, region 0.0-0.09); wide slides and bar (round 7: the narrow left steps burnt out white); the verdict's 'image systems at 5-6 offsets combined 
- `arena-999878`: The verdict says the bands sink; they rise (trace dy -1, measured -1 to -3 px a frame). Its post line 'blur 1.2 vertical feel' cost round 1 its edges (hardness 0.41 vs 0.86): the reference's edges are hard, the softness is in the bands' graded tops. The trace's 15 'staves' are band edges, ignore. Th
- `arena-6319988`: The trace's grain (0.073 at 1.5 px) is the window texture, not film grain: silver at 0.35 in round 1 buried the windows. compare's 'grain' and 'ink' deltas keep asking for more silver and less ink on this picture; they measure the window cells. A half-pitch pane grid looked natural but puts the mull
- `arena-1513761`: The verdict's 'rows ~4 px apart' and 'dash cells ~6 x 3 px' are close but the lattice is a diagonal one (each row a quarter pitch on), which the trace reports as a 5.05 px cell at -45 degrees. Rows measured in pixel indices sit half a pixel above fragment coordinates (i.pos is the pixel centre): fix
- `arena-263741`: Lightening the silver grain to make the colour read saturated cost the grain and detail metrics (0.785 -> 0.700): the reference's grain is strong (0.106), only white rather than white and dark. The table alone holds the region means but not the saturation, since a bin's mean of olive, teal and purpl
- `arena-3900170`: The verdict's procedural recipe (hue = angle / TAU + twist * r + phase) does not fit the measured field: on a ring round the centre the hue spans only half the circle, the swirl is an S-shaped arm between two hue regions. My own ridge tilt measurement (top right turning from -24 to +19 degrees) made
- `arena-859600`: The superellipse in the |cos|^(2/n) form has an infinite slope at the axes, so copies spread apart there and the stripes went wrong; the polar form (|cos/rx|^n + |sin/ry|^n)^(-1/n) keeps them even. The verdict's 'the ring is already full in frame 001: pre-roll a lap' holds; its 'motion reads as flic
- `arena-5328999`: The lane file's inks (red ~#e8262a, cyan ~#2a9ad6) and the trace's 'no grain' hint: the red is two dyes and the ground is grainy. copyGeneration (a toner) is the vibe's first tool but the wrong physics for a dye-transfer copier: its solid specks mixed with white cannot make a rose tint. The research
- `arena-1868947`: telescope-copy's contrast 1.6 and exposure 0.38 are tuned to Warhol's white face on black; with any other stand-in they print solid. The measured crops for the small insets scored higher than the recipe's but read as blurry patches, not faces: for a 330 x 150 inset the eye wants a face, so the recip
- `arena-5339068`: The verdict's 6 x 8 regular grid: the columns are irregular (x 100, 305, 495, 685, 845, 1045) and the rows drift (pitch 228-268). The comparer prefers thin lacy rims (detail, strokes) while the eye wants heavier crown-cap rims; round 6's heavier rims raised region and lost overall. The last round's 
- `arena-4083612`: toner-mailer's layout (the window and the bottom bands are 300 px off). collage tone's defaults on a de-toned source: a blurred toner field holds its coverage as grey, and a threshold at level 0.5 with speckle 0.5 prints only about two thirds of it (every band 0.1 too light, round 1-2); speckle 0.8-
- `arena-5329014`: stretched-plant-dyes' grain 1.0 belongs to arena-5328999's grainy ground: here it lightened the magenta field (the take-up's spread in density becomes a lighter mean in transmittance) and tripled the grain (round 1, 0.837). The verdict's systems (shape polygons, misregister, drag) describe a build f
- `arena-3284909`: The verdict's '94 ellipses and 6 polygons fitted to the boxes': a box cannot carry the tilt of twelve italic periods (turned ellipses) nor the kinked sides of four of the six square periods (two italic pentagons, one chamfered octagon twice). analyze.py fails on this embed (file null), so there is n
- `arena-1092219`: My own count: the first row has 45 full stops, not 44, and a 6.837 px pitch slid a whole column across the row and wrecked the first clustering; measure the count, not the span. Lucida Console (the obvious plain-zero mono) is far too heavy and wide for a line printer's face at 10 px. The verdict's '
- `arena-9600294`: The four samples in frames/ are not in time order and frames 90 and 114 hold different outer bands: without the gif's own frames the sessions look like one drawing. The shape system's field output looked like the way to a band's coordinates, but its distance is not signed across an open path. Two of
- `arena-1515156`: The verdict's process (a smooth union of distance fields, 'tune smin k') is close but not the reference's: the gif's necks reach farther and stay thinner, as a blur and cut makes them. The blur pass's radius read as sigma (it is 1.69 r per pass): round 2 came out at sigma 7.2, dots shrunk, edges sof
- `arena-10025454`: The verdict's 'the first cells still scattered' and 'a seeded hash': A, B and C are not scattered, they are the same letters on stretched lattices (the film's title is Elastique); read on the global lattice they were noise (region 0.678 → 0.828 once each had its own grid). compare.py's screen line (
- `arena-11579709`: The verdict's 'some on half steps for diagonals': no star is on a half step once each letter has its own lattice; a lattice shared by a whole word left 2-3 px residuals and looked like half steps. 'About 350 star positions': 285.
