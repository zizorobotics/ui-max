# The build run so far

Result files in `results/` (one per reference, written by the bots), combined by `aggregate.py`. 9 references built of 389.

| lane | built | predicted (mean) | reached by eye (mean) | compare overall (mean) | 70+ | rounds (mean) | minutes (mean) | searches per ref |
|---|---|---|---|---|---|---|---|---|
| 1-bit & stipple | 0 of 40 | | | | | | | |
| chrome & bevel | 0 of 14 | | | | | | | |
| colour bloom | 0 of 14 | | | | | | | |
| dust & smoke | 3 of 43 | 64 | 58 | 0.770 | 0 | 6.7 | 58 | 5.0 |
| flat editorial | 0 of 37 | | | | | | | |
| noir line | 3 of 37 | 71 | 74 | 0.933 | 1 | 4.7 | 18 | 4.0 |
| op & warp | 0 of 21 | | | | | | | |
| paper & ink | 3 of 84 | 71 | 75 | 0.935 | 2 | 7.0 | 14 | 5.0 |
| pixel craft | 0 of 13 | | | | | | | |
| scan & relief | 0 of 9 | | | | | | | |
| signal & glitch | 0 of 33 | | | | | | | |
| toner & grit | 0 of 19 | | | | | | | |
| type as matter | 0 of 25 | | | | | | | |

## Per reference

| reference | lane | bot | verdict | predicted | by eye | compare | rounds | reused | made | took from the reference |
|---|---|---|---|---|---|---|---|---|---|---|
| `arena-19237636` | dust-smoke | dust-smoke-1 | close | 65.0 | 56.0 | 0.793 | 6 | 16 | particle-matter/glitter-lanes | yes |
| `arena-27848686` | dust-smoke | dust-smoke-1 | partly | 55.0 | 57.0 | 0.771 | 6 | 11 | particle-matter/smoke-holes, rule/perforate | yes |
| `arena-13917008` | dust-smoke | dust-smoke-1 | close | 72.0 | 62.0 | 0.747 | 8 | 10 | particle-matter/galaxy-threads, rule/wound-arms |  |
| `arena-841677` | noir-line | noir-line-1 | now | 94.0 | 94.0 | 0.984 | 3 | 4 | – |  |
| `arena-14255254` | noir-line | noir-line-1 | close | 65.0 | 68.0 | 0.890 | 8 | 7 | strand-ring |  |
| `arena-1417254` | noir-line | noir-line-1 | partly | 55.0 | 60.0 | 0.925 | 3 | 2 | generator/hull | yes |
| `arena-1205181` | paper-ink | paper-ink-1 | now | 88.0 | 90.0 | 0.958 | 5 | 7 | figure-screenshot | yes |
| `arena-2226792` | paper-ink | paper-ink-1 | close | 66.0 | 76.0 | 0.932 | 8 | 4 | trimmed-staves | yes |
| `arena-6854185` | paper-ink | paper-ink-1 | partly | 58.0 | 60.0 | 0.915 | 8 | 10 | – | yes |

## What the library gained

templates 6, plugins 3, inline 7, notes 3

## Gaps the bots hit

| gap | references | points | the need most named |
|---|---|---|---|
| `smoke-choreography` | 1 | 8 | still missing after the holes: the box's hanging curtains (frame 8), the late frames' big soft mass that fills the frame |
| `follow-lanes` | 1 | 6 | spline-following particles: each grain kept on one of several drawn guide curves with its own offset, drifting along it  |
| `volume-softness` | 1 | 6 | the reference's mass is a fuzzy volume with a lit surface; the fibre skin reads as crisp folded sheets once the morph le |
| `filament-texture` | 1 | 6 | the reference's threads are finer and longer, with bright knots, like a density field advected for a long time; ours are |
| `motion-tracking` | 1 | 6 | identity through close passes: circles whose centres come within ~10 px for several frames swap names; re-naming by labe |
| `region-trace` | 1 | 6 | a tool that turns a tone region of the reference into a mask and its runs or polygons (trace.py here is a piece-local ve |
| `figure-drawing` | 1 | 6 | the cartoon spot drawings (content we may not copy): doodle stand-ins hold their ink and place, not their look; the regi |
| `stream-sculpt` | 1 | 5 | the stream is a 3D ribbon with a belly that bulges toward the viewer and folds; ours is a flat 2D fan of lanes, so the l |
| `colour-along-path` | 1 | 4 | generated paths cannot carry a colour per point: collectPaths (lib/engine/strokes.js:1035) builds a generator's paths wi |
| `tip-threads` | 1 | 3 | the head's converging threads and three flares: fast grains as fibres while slow grains stay crisp one-pixel points (str |
| `typeface-missing` | 2 | 3 | a thin geometric sans (Century Gothic-like); the architect pen on measured boxes stands in |
| `per-point-displacement` | 1 | 3 | move the points of one stroke by a field (here dx = cos(y / 128.5) * A(r) cos(TAU (phase - lag(r)))): the reference's ri |
| `strand-flow` | 1 | 3 | a generator for long-exposure particle paths in a band (emit along a ring or path, a smooth per-path lane across a measu |
| `fine-texture` | 1 | 3 | the print's mottled grey (sub-pixel ledger lines and accidentals under the JPEG) is ruled lines here: detail 0.88 |
| `joined-script` | 1 | 3 | the captured hand writes nine glyphs wrong (F V I J K L N . -); a recapture with more lines, or per-letter repair in han |
| `rotated-box-measure` | 1 | 3 | measure.py here does it (phrases snapped to lettering marks in a corridor); as a tools/ command it would serve every let |
| `type-decode` | 1 | 2 | the title assembles from fragments (bottom bars and arcs first); a strokes trim write-on stands in |
| `light-keys` | 1 | 2 | the lamp's direction per frame from the reference's shading; here its brightness is measured and the direction set by ey |
| `rotation-curve` | 1 | 2 | orbit and vortex lack a speed profile (solid-body core, flat outside); an inline rule stands in. A `profile` on orbit wo |
| `outline` | 1 | 2 | the reference's disc frays at its edge; ours ends on a clean ellipse (the disc emitter) |
| `hull-outline` | 1 | 2 | closed by generator/hull (this run). Still missing in documents: a generator whose inputs move per frame (a document's g |
| `dash-anchor` | 1 | 2 | a dash pattern anchored to a moving outline: rebuilt each frame the dashes start at the loop's top point and crawl when  |
| `lcd-subpixel-text` | 1 | 2 | the caption is macOS live text with LCD subpixel smoothing (blue fringes on right edges, orange on left); a finishing st |
| `outline-lettering` | 1 | 2 | THEATRICAL FILMS is hollow outline lettering (a double contour): a text option that strokes the letter's outline instead |
| `head-detection` | 1 | 2 | round 8 laid false arrowheads along FEEDS RECORD… and PUBLICIZES… (thick letter parts survive the erosion): drop head bl |
| `spiral-arms` | 1 | 1 | made: rule/wound-arms (the arms from the first frame); left: the arms' exact layout is noise, not the reference's |
| `layer-blur-alpha` | 1 | 1 | post.blur writes alpha 1, so a finish system cannot soften one layer; an alpha-keeping blur (or a 'soften' finishing ste |
| `show-through` | 1 | 1 | the faint mirrored headline from the back of the page across the bottom third is not made |

## What misled the bots

- `arena-19237636`: The researcher's process (a swarm attracted toward a driven tip point): the trace's motion is -1 px/frame, the glitter drifts LEFT away from the tip, so the head throws grains back and they brake, not converge. Streak mode at frame 0 with a post-phase reposition draws the emit-to-lane jump as max-le
- `arena-27848686`: Matching the mass's size by eye with a much closer camera (round 2, with a held big sphere for the late mass) scored 0.565 with region 0: the reference's mass is big but mostly dim, so a big bright mass ruins the time-averaged image; size and brightness have to move together. The template's end fade
- `arena-13917008`: The researcher's systems list (orbit or vortex plus curlFlow): orbit has one speed at every radius (no arms), the vortex force never slows at the centre and empties the core into a ring (round 5), and curlFlow at mix 0.25 dissolves wound arms within 20 frames. The ink estimate for thinner fibres: ha
- `arena-841677`: The template's note says the fitted amplitudes 'ran 15 % high' and corrects them with sway 0.85. They do not run high on the row they were measured on (the reference's centre-row amplitudes equal the table's); the reference's sway shrinks away from the centre row (0.89 at 60 px, 0.59 at 120 px), and
- `arena-14255254`: The researcher's first route (particles with a ring emitter, trailField deposit with decay 1) would lose the colour: a trail field keeps one channel. ring-ink is a generic dust ring, not a start for thin strands. AgX and a 6-level bloom at 0.55 (ring-ink's look) turned the first capture into pastel 
- `arena-1417254`: The 13 frames in the reference's frames/ folder are samples, not the gif's first frames (frame 0 of the gif differs from frames/001.png): extract the gif's own frames before measuring. The verdict's 'circle positions as keys per frame' undersells the work: 201 frames × 9 circles had to be tracked, a
- `arena-1205181`: The blur pass drops a layer's alpha: round 2 came out solid black (note left: library/notes/passes/blur.md). The trace's staves hint reads the six caption lines as a five-line staff (13.55 px spacing): ignore it on captioned figures. Softening the whole figure costs compare.py's colour and edges ter
- `arena-2226792`: Ruling the real five lines per row (2.7 px) left white gaps between rows that the print does not show (round 1: 0.747 with a heavy blur); at this size the staves read as an even grey with lighter bands. A post blur of 0.6 smeared the dots: the print's dots are sharp while its lines are unresolved, s
- `arena-6854185`: hands/tests/disney-chart.json's broken letters were only partly listed in the README (F); V, I, J, K, L, N and the dot showed up in the render. The compare tool's thicker/thinner delta after round 2 came from bleed 0.6 + blur 0.35 stacking on a 2.1 px pen (0.823): the print's 2.4 px line is a 1.8 px
