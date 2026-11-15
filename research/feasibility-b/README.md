# Feasibility, Section B: can today's engine make each UI reference?

Ten research bots judged the UI reference set (`collection-ui/`) against the engine as it is (no builds, no GPU; brief in `BRIEF.md`, one file per reference in `items/`, the vocabulary in `docs/vibes-b.md`). Judged 508 of 508. Mean expected score **47** by eye for a 30-minute build.

| verdict | references | share |
|---|---|---|
| now | 17 | 3 % |
| close | 113 | 22 % |
| partly | 292 | 57 % |
| not-yet | 86 | 17 % |

Pyramid level that covers it: foundation 358, inline 123, values 23, mix 2, recipe 2

## By vibe

| vibe | references | now | close | partly | not-yet | mean expected | 70+ | calibration candidates |
|---|---|---|---|---|---|---|---|---|
| panel & slider | 109 | 0 | 34 | 70 | 5 | 52 | 5 | 47 |
| menu grid | 69 | 0 | 6 | 34 | 29 | 36 | 2 | 19 |
| war room | 50 | 0 | 14 | 33 | 3 | 48 | 1 | 29 |
| drawn console | 45 | 1 | 17 | 19 | 8 | 49 | 8 | 27 |
| skin bitmap | 45 | 1 | 1 | 30 | 13 | 40 | 1 | 9 |
| cockpit readout | 42 | 2 | 7 | 20 | 13 | 40 | 3 | 17 |
| vector flash | 32 | 0 | 13 | 17 | 2 | 52 | 5 | 5 |
| hologram glow | 29 | 0 | 2 | 20 | 7 | 42 | 0 | 7 |
| plot & schematic | 25 | 5 | 10 | 9 | 1 | 63 | 13 | 11 |
| wireframe cyber | 21 | 2 | 4 | 14 | 1 | 54 | 3 | 12 |
| phosphor text | 16 | 1 | 5 | 10 | 0 | 56 | 3 | 10 |
| surveillance frame | 13 | 1 | 0 | 8 | 4 | 45 | 1 | 4 |
| flat editorial | 8 | 2 | 0 | 6 | 0 | 54 | 2 | 4 |
| ? | 1 | 0 | 0 | 1 | 0 | 48 | 0 | 0 |
| type as matter | 1 | 1 | 0 | 0 | 0 | 86 | 1 | 0 |
| 1-bit & stipple | 1 | 0 | 0 | 1 | 0 | 35 | 0 | 0 |
| noir line | 1 | 1 | 0 | 0 | 0 | 86 | 1 | 0 |

## By family

| family | references | mean expected |
|---|---|---|
| generator-panel | 108 | 51 |
| film-fui | 85 | 47 |
| game-menu | 80 | 39 |
| anime-screen | 58 | 48 |
| player-skin | 43 | 39 |
| a-like | 29 | 58 |
| vector-y2k | 22 | 51 |
| hud-cockpit | 19 | 45 |
| plot-schematic | 15 | 65 |
| cyber-wire | 15 | 54 |
| off-target | 13 | 30 |
| terminal-dos | 11 | 55 |
| cctv-osd | 10 | 43 |

## Vocabulary the bots proposed

- family `mono-print: graphic design in the terminal idiom (bitmap or monospace type, pictograms, rules, spec tables) laid out as print, web or brand motion on paper white or one flat colour, with no screen in it` (5)
- family `design-spec` (3)
- family `hardware-panel: a photograph of a real control panel, dashboard or cockpit where the screen is one part of the hardware` (2)
- family `brand-reel` (1)
- family `app-workspace` (1)
- family `device-skin: widen player-skin to any themed skin over a real device's software (a media player, a phone launcher, a desktop): fixed widget slots, tiny type, the theme's colours and art carry it` (1)
- family `hardware-panel: a photograph of a real control panel, dashboard or cockpit where the screen is one part of the hardware (backlit legends, knobs, switches, gauges round a display)` (1)
- family `medical-overlay (or fold into hardware-panel): real instrument symbology projected over a live medical image, a surgical microscope's guidance ring` (1)
- family `device-display: the fluorescent or lcd panel of a consumer device (vcr, hi-fi deck, car stereo, camera): fixed segments, level meters, boxed mode labels, icons and kanji` (1)
- family `infographic: isometric explanatory drawings with numbered markers, callout lists, a title band and an inset map, flat shaded (h5's remind me, popular mechanics)` (1)
- vibe `fan-art skin: a character or franchise illustration fills one or more windows and the controls are a thin overlay in its colours; the art carries it, not the scheme` (29)
- vibe `type tool` (19)
- vibe `instrument console: operator screens of real machinery (sonar waterfalls, radar discs with rings and sweeps, filled readout boxes, button grids, bar gauges, audio desks) in one phosphor hue on black, flat and realistic` (16)
- vibe `pattern tool` (9)
- vibe `play hud: corner-anchored overlays over a live 3d scene (health and resource bars, minimap, objective line, waypoint markers, a target reticle); the scene under it is content` (9)
- vibe `game hud` (9)
- vibe `image-to-marks` (8)
- vibe `shader playground` (8)
- vibe `dial cluster: flat concentric gauges (rings, arc segments, tick rings, nested polygons) with tagged readouts in two or three hues on black; the designed-instrument look of film cockpits` (7)
- vibe `brand tool` (5)
- vibe `spec sheet: deadpan product-label typography, mono or bitmap caps on a character grid, pictograms, generous white` (5)
- vibe `cel monitor: a 90s anime's computer screen, cg panels composited onto the cel: bevelled teal frames, 3d surface plots and bar charts, dense small text, big digits, a fine dither or scanline texture over all` (5)
- vibe `ransom pop: loud red, black and white; ransom-note words of mixed faces each letter in its own box and turn, jagged slanted panels, halftone dots, drawn character art, every change animated (persona 5)` (4)
- vibe `station terminal` (4)
- vibe `worn signal: a simple interface seen through a failing video signal (horizontal banding, chroma split, noise, rolling dark bars, lost-feed panes)` (3)
- vibe `game map` (2)
- vibe `sensor scan: a 3d subject as a depth sensor sees it (point clouds, contour slices with stair-stepped edges, low-poly wire), crisp and unglowing` (2)
- vibe `bitmap desktop: an 8- or 16-bit gui (overlapping windows with title bars, menus, icons, a taskbar) in 1-bit or a few colours, every pixel on the grid` (2)
- vibe `switchboard: a fictional machine's control board drawn flat (breakers, toggles, lock switches, knobs, ports, fuses) in two or three muted inks on a dark plate; calm, tactile, every control labelled` (1)
- vibe `spec sheet` (1)
- vibe `bitmap ui` (1)
- vibe `floating widgets: unboxed widgets (a wire globe, rings, scans, lists, a mesh organ) floating on black, tied by leader lines and tiny labels, two accent hues (teal and amber); the guardians dossier look` (1)
- vibe `alert board: urgent, bold condensed capitals in red or orange boxes and brackets, warning triangles, hazard stripes, blinking; the feel of drawn console without the hand-drawn medium` (1)
- vibe `paper interface: a few flat navy marks and tiny mono labels on a grainy pale paper ground, slightly misregistered like a print; quiet where vector flash is loud` (1)
- vibe `flat motion ident: a broadcast or brand package in fui dress; flat panels in two or three tones, a wide square techno face typed on, a logo written on, no glow and no grain` (1)
- vibe `hairline build: one-hue hairlines on black (rings with ticks, small panels of waveforms and labels, leader lines and curves joining them) that build on piece by piece round a central target; no footage, no glow` (1)
- vibe `play hud: readouts and bars pinned to the corners over a live 3d game scene (lap timers, position, speed), between cockpit readout and menu grid` (1)

## Elements and screens, counted

elements: label 474, readout 321, icon 222, rule 201, box 200, list 161, button 159, slider 146, menu 145, footage 137, grid 135, bar 128, window 124, table 114, canvas 113, logo 98, title-bar 95, cursor 90, reticle 88, wireframe 81, portrait 71, gauge 70, map 61, spectrum 55, swatch 53, alert 49, scrollbar 42, card 40, skin-art 40, particles 39

screens: clean-render 257, none 173, glow 148, web 108, blur 97, film-composite 90, jpeg 89, bitmap 77, grain 61, drawn 55, photo-of-screen 34, crt 32, print 25, lcd 12, scanlines 10, curvature 8, moiré 3

## Gaps, ranked by points lost across the set

| gap | references | points (sum) | kind | vibes | the smallest addition most named |
|---|---|---|---|---|---|
| `footage-under-ui` | 91 | 2154 | content | menu grid 44, cockpit readout 16, war room 9 | a stand-in plate |
| `photo-content` | 76 | 1426 | content | panel & slider 25, menu grid 8, war room 8 | stand-in images in card slots |
| `layout-grid` | 153 | 895 | engine | war room 40, panel & slider 38, menu grid 20 | a layout system |
| `typeface-missing` | 162 | 751 | content, engine | panel & slider 63, menu grid 27, vector flash 13 | per-glyph face choice by measured error |
| `slider-panel` | 101 | 685 | engine | panel & slider 93, war room 8 | a panel generator with a dark skin |
| `skin-art` | 44 | 670 | content | skin bitmap 41, menu grid 2, vector flash 1 | stand-in frame art only (or the reference's crops under the reference policy) |
| `window-chrome` | 86 | 518 | engine | skin bitmap 42, panel & slider 32, phosphor text 3 | a player-skin template: the element map as data drawn by shape and pixels |
| `menu-list` | 113 | 506 | engine | menu grid 45, skin bitmap 42, war room 12 | a list system: rows as data with normal/current/selected colours |
| `bitmap-font` | 77 | 500 | engine, content | skin bitmap 43, phosphor text 10, surveillance frame 6 | a bitmap-font system reading the skin's glyph strips off the reference |
| `trace-to-strokes` | 50 | 442 | content, tool | panel & slider 9, drawn console 8, menu grid 8 | trace into shape paths |
| `text-content` | 62 | 279 | content, engine | war room 22, drawn console 9, menu grid 8 | several text items per glyphs system; rows as data in the list generators |
| `reticle-ladder` | 49 | 238 | engine | cockpit readout 30, war room 11, hologram glow 2 | a hud strokes generator |
| `map-graticule` | 25 | 231 | engine, content | war room 6, menu grid 6, wireframe cyber 5 | a minimap generator: a clipped plan, a compass ring with letters, markers at points, a view cone |
| `screen-finish` | 49 | 197 | engine | drawn console 11, wireframe cyber 8, phosphor text 6 | a captured-video finish preset |
| `readout-numbers` | 48 | 187 | engine | menu grid 10, drawn console 10, war room 8 | a text-grid system: lines of monospace text on a cell grid whose fields take formatted numbers from drivers, with an inverse-video highlight |
| `model-content` | 15 | 166 | content | hologram glow 6, cockpit readout 6, war room 2 | stand-in meshes with a glowing wire-and-shade material |
| `character-art` | 13 | 154 | content | menu grid 11, drawn console 1, war room 1 | stand-ins only, or the reference's own crops under the reference policy |
| `illustration-content` | 8 | 152 | content | drawn console 5, vector flash 3 | none in 30 minutes: an authored vector character is a drawing job; leave a silhouette stand-in |
| `waveform-scope` | 33 | 142 | engine | war room 17, drawn console 5, skin bitmap 3 | a waveform generator for strokes: samples (noise or an audio file) as a polyline, a spectrum as bars |
| `icon-set` | 32 | 139 | content | menu grid 17, war room 6, cockpit readout 5 | icons traced once into shape paths on a shared icon sheet |
| `tiny-writing` | 32 | 122 | content, engine | menu grid 8, vector flash 6, cockpit readout 4 | glyphs hinted at small sizes |
| `japanese-type` | 23 | 105 | content, engine | drawn console 7, menu grid 6, skin bitmap 3 | confirm a CJK system face in glyphs |
| `hologram-glow` | 16 | 97 | engine | hologram glow 11, drawn console 3, menu grid 2 | a hud ring-stack generator: radii, widths, dash patterns, arc spans and glow per ring as one strokes item |
| `icon-glyphs` | 18 | 85 | content | menu grid 17, plot & schematic 1 | an icon generator of pictograms as shape paths |
| `ui-state-timeline` | 13 | 79 | analysis, engine | panel & slider 13 | a states list on the layout: each state's open rows and values, keyed transitions, a scripted cursor |
| `video-footage` | 9 | 71 | content | menu grid 2, wireframe cyber 2, panel & slider 1 | sample frames from the video before a build |
| `page-of-text` | 4 | 69 | content | flat editorial 2, panel & slider 1, vector flash 1 | transcribe the legible cards; tiny text at 13 % as grey bars |
| `icon-art` | 9 | 65 | content | vector flash 6, panel & slider 3 | stand-in icons as shaded shape data (radial gradients, a highlight); or a raymarched star rendered once into a layer and stamped as an image |
| `mesh-wireframe` | 6 | 58 | engine, content | wireframe cyber 4, drawn console 1, hologram glow 1 | a strokes generator 'mesh' that draws a primitive's or an OBJ's edges in world space (box, cylinder, torus, tunnel, plane grid), with hidden |
| `surface-plot` | 6 | 58 | engine | wireframe cyber 3, plot & schematic 1, drawn console 1 | a strokes or shape generator: slice a height function or table into N profiles, fill each to a baseline and draw back to front |
| `game-art` | 7 | 49 | content | menu grid 4, plot & schematic 2, war room 1 | a traced stand-in of the mark |
| `texture-kind` | 4 | 45 | content, engine | war room 2, hologram glow 1, phosphor text 1 | none: the kind of texture, not the picture |
| `cel-trace` | 2 | 40 | tool | drawn console 1, cockpit readout 1 | a tool that segments a flat-colour cel into colour regions as shape polygons and its ink lines as strokes (trace.py for the lines, k-means r |
| `screen-in-space` | 4 | 36 | engine | hologram glow 2, cockpit readout 1, plot & schematic 1 | an image-system 'plane' mode that lays a layer on a 3D quad through the document camera, plus a depth-of-field blur by distance |
| `type-on-path` | 5 | 35 | engine | panel & slider 5 | a path option on glyphs: set text along a circle or any drawn path, letters turned to the tangent, repeat to fill |
| `depth-contour` | 6 | 33 | engine | hologram glow 3, war room 2, cockpit readout 1 | a contour finish: iso-lines of a layer's depth or luma at n levels, aliased or anti-aliased, on a chosen cell size (marching squares in one  |
| `motion-fit` | 6 | 32 | analysis | panel & slider 6 | measure tile offsets per frame from the video (a column-over-time image per tile row) before writing the formula |
| `layer-perspective` | 5 | 32 | engine | drawn console 2, cockpit readout 1, phosphor text 1 | an image-system option that maps a layer onto a 3D quad (rotate about x or y with perspective, origin on an edge), driver-animated |
| `gauge-bar` | 8 | 31 | engine | menu grid 7, skin bitmap 1 | a gauge generator in shapes: track (line or arc), value, gradient stops, segments with gap, end cap shapes, a marker and a bound label |
| `perspective-plane` | 5 | 30 | engine | menu grid 4, war room 1 | an image-system option to place a layer on a quad in 3D under the document camera (or by four corner points) |

## Calibration candidates (no people), by vibe

**panel & slider**
- `arena-33550051` 75.0: the panel's nine sliders are the drawing's own parameters and the drawing is exact stroked geometry in a stepped two-col
- `arena-35710798` 74.0: a three-slider card whose values are the drawing's own parameters (count, gap, smooth) beside exact flat geometry in two
- `arena-26800082` 74.0: the cleanest brand generator in the slice: one repeated gradient shape and a plain six-slider card, flat colours, every 
- `arena-24442727` 72.0: nearly all exact flat geometry: slab letters cut by slits, eight sliders and eleven swatches, almost no text; measurable
- `arena-40838601` 70.0: the simplest generator in the slice: one name, three lines, whole-cell spacing, black on white in a window; every letter
- `arena-24443107` 68.0: exact geometry (an isometric cube lattice in one grey with white seams) with words mapped onto faces and a bare prototyp
- `arena-31692680` 68.0: letters made of one repeated mark (a slanted bar) on a sheared grid, white on black, almost no UI; dash-alphabet and eff
- `arena-17908611` 68.0: a still generator page with an exact, rule-made canvas (bits in, stitches out) and a plain form column; every edge measu

**menu grid**
- `arena-10818777` 74.0: a clean list menu: one face, a fixed pitch, one selected row with a glow, a backdrop that feathered masses can carry, no
- `arena-10771697` 70.0: a whole state matrix of one list button: exact boxes, measurable pitch and colours, the selection vocabulary of the vibe
- `arena-10818781` 66.0: a whole menu with no footage: a tile lattice with connectors, dimmed and selected states, a stats panel and a paragraph,
- `arena-5609113` 64.0: a flat game menu in one colour on black: tags, a selection, a timer, a state diagram; measurable, no people
- `arena-10676613` 62.0: the cleanest flat menu in the slice: limited 7-colour palette, hard edges, readable text, cards and a selection state, n
- `arena-10771705` 60.0: a monochrome stats table with value bars: regular pitch, right-aligned columns, few colours, readable, no people
- `arena-10675543` 52.0: a skill tree as a constellation over a starfield, no people: node positions, three line colours and the glow are measura
- `arena-10771702` 52.0: the clearest results table in the slice: a regular row pitch and fixed columns, readable data, two team colours, no peop

**war room**
- `arena-10771995` 76.0: a typographic spec on a quiet ground: every line measurable, fonts named on the sheet, tracking and sizes given as numbe
- `arena-4287986` 68.0: the clearest naval console in the slice: flat, green on navy and black, every box measurable, readable readouts, no peop
- `arena-4287987` 66.0: a flat naval console with every part procedural (rings, sectors, dot scatters, smooth curves) and readable labels; green
- `arena-4287989` 66.0: the classic sonar waterfall: a procedural texture with measurable tracks (bearing, width, gain), one hue, readable tags,
- `arena-4287998` 66.0: the clearest gauge-and-button panel in the slice: big readable labels, bar gauges and dials with measurable values, one 
- `arena-4287992` 65.0: a plan display with a heat-ramped return layer: discs, rings, turned labels and capsule blobs through a gradient map, al
- `arena-4287991` 64.0: a sector sonar: polar grid, speckle returns and a bracketed target, all procedural and measurable; one hue plus cyan, no
- `arena-4288001` 64.0: the grey waterfall with drifting tracks: a procedural texture with measurable tracks, a flat console around it, readable

**drawn console**
- `arena-10515761` 82.0: the simplest bold alert plate: one box, one line of caps, measurable grain, no people; a floor for drawn console
- `arena-1642906` 74.0: flat rounded bars on a scale with boxed condensed labels: everything measurable, two frames, no people
- `arena-5416964` 72.0: a flat cel board: orange ground, black bars and numbered tags on two diagonal pitches, a clear blink-out sequence; measu
- `arena-740481` 72.0: a lattice of one symbol with labels, framed by tabs and rulers: Eva's status-board grammar at its simplest; no people
- `arena-740483` 70.0: the clearest board in the slice: flat bars in a measured ramp, condensed red type, three identical rows, no people
- `arena-740482` 70.0: an instrument plot drawn as a cel: one orange trace, a teal grid and scales, all measurable; the scribble is a process, 
- `arena-740490` 70.0: the iconic Eva alert wall: one panel, one lattice, one perspective, two colours; measurable and without people
- `arena-740484` 70.0: the boxed alert word wired to a list: Eva's drawn-console grammar in one small orange frame; no people

**skin bitmap**
- `arena-10819162` 88.0: a whole pixel UI on an exact 2 px grid (trace: pixel_grid size 2, phase 0, score 1.0): the Section A pixel route applies
- `arena-956525` 62.0: a consumer VFD panel in one frame: segment meters, boxed labels and kanji, measurable and flat, no people; the subtitle 
- `arena-15210290` 55.0: the flattest skin of the slice (main 240 exact colours, equalizer 196, top 16 covering 96-97 %): pure pixel art at 1 : 1
- `arena-15210376` 52.0: a pure hardware skin with no art at all: chrome buttons, recessed wells, tiny caps captions and a violet accent, the ski
- `arena-7054217` 50.0: a dense Eva-orange device skin on one grid with corner ticks: flat, two inks, measurable rules and type, no people; typi
- `arena-15210356` 50.0: no people and no licensed art: the theme is stars and neon arcs the engine draws (strokes with bloom, outlined stars), o
- `arena-15210357` 50.0: no people, no licensed art: an abstract radial light burst (one inline shader) behind a classic bevelled blue-chrome fra
- `arena-15210362` 47.0: no people and no licensed art: a hyperspace ground made of rays converging on a flare plus glowing dots, behind a dark v

**cockpit readout**
- `arena-3233171` 80.0: the simplest OSD in the slice: Arial-like white type, a crosshair and brackets on black, ticking numbers; exact and meas
- `arena-1108182` 74.0: HUD symbology as pure black line on white: every tick, label and box measurable with boxes.py, no footage, no people
- `arena-83691` 68.0: a real instrument display at its simplest: one green (plus a red redline) on black, every segment measurable, a power-up
- `arena-4287881` 66.0: the clearest dial cluster in the slice: flat, three hues on black, radii and sweeps measurable, few readable labels, no 
- `arena-318484` 66.0: a real cluster on pure black: two clean dials with measurable tick pitch, a gear column and telltales, nothing photograp
- `arena-4288003` 64.0: the classic radar sweep: rings, radials, a sweep with decaying returns, an alert box and readouts; one hue on black, mea
- `arena-4287885` 63.0: a flat chart instrument with every part measurable (ray angles, ring radii, a regular dot matrix), warm duotone, few rea
- `arena-4288006` 62.0: a marine radar with an LCD finish: a clutter disc, ship symbols and two columns of glowing buttons and sliders, all read

**vector flash**
- `arena-3465171` 76.0: Y2K vector print at its plainest: two inks, isometric blocks, condensed caps and pictograms, all measurable; no people
- `arena-3737794` 72.0: flat marks and tiny labels in one ink on a toned sheet: every box measurable, little content, no people; the quiet end o
- `arena-294417` 64.0: two flat inks, straight geometry, small and measurable: a clean flat-FUI reference with hazard stripes and brackets
- `arena-294416` 55.0: flat two-tone panels with typed-on labels: exact boxes, a measurable palette, one wide face; tests layout, type-on motio
- `arena-2928898` 40.0: the Wipeout menu face on a real CRT, no people: tests a custom geometric face and a photographed-screen finish whose sca

**hologram glow**
- `arena-4287865` 66.0: the simplest hologram element in the slice: one ring of one hue, measurable radius and tile sizes, no text, no people
- `arena-4287869` 60.0: the glow side of the vibe without content: a core, nested contour loops, rays and dotted rings on a gradient, all proced
- `arena-4287925` 56.0: a procedural hologram: a web of cells drawn by particle density on a curved sheet, measurable cell sizes, no people, the
- `arena-4287921` 55.0: the clearest particle hologram with panel chrome: a measurable helix and rings, one hue family, no people, no footage
- `arena-10675026` 50.0: a one-hue blue ring HUD with measurable ring radii, one stripe angle and an additive glow, no people: typical of the glo
- `arena-4287868` 50.0: a clean 3D hologram set with no people and no footage: one hue, measurable perspective from the cube edges, typical of t
- `arena-740834` 50.0: the clearest hologram-glow still in the slice: two hues on black, measurable readouts and baselines, three distinct data

**plot & schematic**
- `arena-10771691` 85.0: flat primitives on an exact tile grid, every edge measurable, two type sizes, no people; a quick proof of shapes and gly
- `arena-10771707` 84.0: exact construction geometry on a plain ground: measurable line positions and pen widths (trace: grey median 1.14 px, red
- `arena-31373357` 76.0: a clean data map: additive gradient discs, thin lines, tilted tags, every centre and radius measurable; no people
- `arena-2460808` 76.0: a clean two-colour data sketch where marks and numbers are the same data: the readout-binding test; no people
- `arena-22769214` 74.0: a clean magenta graticule with lettering-guide labels and sized dots: the map-graticule calibration, measurable everywhe
- `arena-928688` 72.0: a single clear computer-graphics plot on black, measurable slice by slice, the photographed-CRT finish in its plainest f
- `arena-15174775` 72.0: three clean instrument plots (sun path, wind arrows, isobars) with readouts and compass labels, all vector, measurable, 
- `arena-31013343` 72.0: a black-on-white plot of an anime screen: one grid, two axes, a few labels and bands, every edge measurable with boxes.p

**wireframe cyber**
- `arena-10293825` 92.0: exact geometry in one hue: two origins and two ray counts say the whole picture; the cleanest wireframe-cyber still in t
- `arena-182192` 70.0: the canonical wire globe and type-on caption on black: few elements, measurable lines and timing, no people
- `arena-1026202` 62.0: a static vector composition in pure primaries on black: every mark measurable (lattice pitch, bundle spacing, triangle),
- `arena-16612210` 62.0: pure wireframe cyber: one pale hue on black, a swept-tube bundle that is all formula, a measurable scale; no people
- `arena-1599508` 60.0: an archetypal early CG flythrough: few flat colours, straight camera, measurable horizon and box sizes, the tape finish 
- `arena-1471040` 56.0: a clean polar grid display: rings and spokes in two hues, measurable radii and spoke count, labels on boxes, no people
- `arena-591296` 55.0: a clean wire surface in one hue on black: measurable mesh pitch and frame, a classic wireframe-cyber motif; no people
- `arena-740739` 52.0: flat colours, a measurable slice spacing and horizon, procedural from end to end; tests a heightfield-as-lines system; n

**phosphor text**
- `arena-161620` 82.0: the archetype of phosphor text: an exact 2 px grid, two colours, a ROM font, a cursor and a bar; measurable to the pixel
- `arena-10818714` 72.0: the best diegetic retro screen in the slice: six flat colours (trace: #1c0000 ground, #f2e2d5 type, #7e261d and #5b0b07 
- `arena-1437883` 70.0: the archetype of a text-mode menu: one hue, a ruled table, centred labels and inverse selections, legible and measurable
- `arena-4131902` 68.0: the instrument screen at its clearest: exact chart geometry from formulas, legible readouts and soft keys in one green, 
- `arena-204126` 65.0: one hue on black, a measurable row pitch, glyph size and dot-screen pitch; the GITS digit wall is the archetype of digit
- `arena-9970477` 58.0: an amber one-hue panel with a gridded plan view and a coded status table: clean, measurable, no people
- `arena-14600172` 52.0: a compact animated terminal with every phosphor-text element at once (panels, log, cell grid, scan) on a 500 × 281 frame
- `arena-535635` 48.0: the 8-bit text-mode test: one blue, one face, a window and a vector grid, readable and measurable; no people

**surveillance frame**
- `arena-26013520` 85.0: the 'no signal' placeholder of surveillance frame: three shapes and one line of type, exact edges, no people
- `arena-26013522` 56.0: a typical night surveillance frame: noise, clipped lights and a 1 : 1 OSD strip, mostly tone so measurable, no people
- `arena-26465534` 55.0: a night CCTV frame that is nearly all measurable tone and noise, one OSD line and a few lights, no people
- `arena-2544885` 45.0: the clearest burned-in OSD in the slice: thin white stroke type in fixed corner blocks and vertical stacks over grey IR,

**flat editorial**
- `arena-15386898` 55.0: the clearest black-on-white mono label in the slice: two tones, a handful of measurable lines, one motion
- `arena-22455506` 52.0: the plainest spec-sheet label: one ink, ruled boxes, grotesk type and pictograms, measurable edge by edge, no people
- `arena-29148398` 50.0: the layout grid itself drawn as the picture: hairline columns and rows with text hung on them, a direct test for a layou
- `arena-13697216` 45.0: a clean, measurable ruled table of mono type in one ink: the best test in the slice for a layout system with merged cell

## Readiest to build

- `arena-10293825` wireframe cyber, 92, high: A two-point perspective grid: two fans of thin white rays from vanishing points at the left and right of a bla (from fan-notes)
- `arena-4340703` wireframe cyber, 90, medium: A coarse pixel rendering of Michelangelo's David turning on black: green cells with white highlights and loose (from house-props-doc, bayer-torus)
- `arena-10819162` skin bitmap, 88, medium: A pixel-art mobile game's character card (Soviet-themed, Cyrillic text): a riveted green-grey device frame wit (from house-props-doc, woven-rug)
- `arena-14811870` type as matter, 86, high: A modular-type specimen: an 8, an A, a 1, a 3 and the numerals 62 each drawn by swapping marks inside a grid o (from dash-alphabet, plugins/system/mark-grid)
- `arena-7094358` noir line, 86, high: An identity animation for Clube de Criação: four starburst marks of about ten thin black rays, each clipped to (from fan-notes, two-pins)
- `arena-10771691` plot & schematic, 85, high: A GDC talk slide, 'Icon Specs' (Art Direction for AAA UI): seven grey tiles each showing one icon primitive (a (from kunst-tunnels, disc-bites)
- `arena-2249741` flat editorial, 85, high: SPACE FOR THOUGHT: a fixed field of about 50 small white plus marks on black; each frame a different hairline  (from kunst-tunnels, two-pins)
- `arena-1180204` plot & schematic, 85, high: A 1-bit textbook figure: a column of spheres pinched together, a 'World-Line' wandering through them (solid in (from bell-plate, two-pins)
- `arena-26013520` surveillance frame, 85, high: a camera viewer's 'No Images!' placeholder: a blue outlined video-camera icon struck through by a red X above  (from disc-bites, kunst-tunnels)
- `arena-10771996` cockpit readout, 85, low: The opening frame of a game UI motion style guide video ('SOF motion style guide'): on a warm near-black field (from kunst-tunnels)
- `arena-10771707` plot & schematic, 84, medium: A GDC talk slide, 'Golden Ratio Grid': a construction grid of thin grey rules and corner-to-corner diagonals o (from two-pins, bell-plate)
- `arena-10515761` drawn console, 82, high: an anime alert frame: a single orange-red bar reading SIMULATION TERMINATED, with 'Forcibly terminated this pr (from kunst-tunnels, talk-normal)
- `arena-161620` phosphor text, 82, medium: A green text-mode screen: "INTRUDER" in spaced capitals top left, SCAN MODE / LEVEL =32F4 top right over two c (from house-props-doc, line-printer-map)
- `arena-883069` plot & schematic, 80, high: Chladni's 1787 plate Tab. IX: twenty numbered squares (107-126) of nodal-line patterns, engraved, in a double  (from hundred-patterns, two-pins)
- `arena-3233171` cockpit readout, 80, medium: A plain white-on-black targeting readout in Latin-Cyrillic capitals (CYCTEMA PHK 90, PTE ^56.001, KYPC: BOCTOK (from kunst-tunnels, talk-normal)
- `arena-5984431` flat editorial, 80, medium: The BRIC (Brooklyn Information & Culture) logo animation: four lines of white bold grotesk caps on black open  (from kunst-tunnels, talk-normal)
- `arena-1686895` plot & schematic, 80, medium: A white compass construction on black graph paper: a family of semicircles growing from one point on an axis N (from two-pins, bell-plate)
- `arena-3465172` vector flash, 78, medium: The companion Platinum Design card: the same isometric building cluster in flat orange on white, mirrored to t (from kunst-tunnels, palm-riso)
- `arena-10771995` war room, 76, medium: Destiny 2's UI typography spec (Bungie): a type hierarchy of headers, HUD, non-active and active text, each a  (from talk-normal, kunst-tunnels)
- `arena-3359396` vector flash, 76, medium: A fictional racing-team logo in the WipEout manner (MAGCC, Mirage Anti-Gravity Excellence Centre): two slanted (from kunst-tunnels, hundred-patterns)
- `arena-31373357` plot & schematic, 76, medium: A surveillance-coverage map around Washington Square Park: thin grey streets on black, about 14 overlapping tr (from kunst-tunnels, ring-wave)
- `arena-3465171` vector flash, 76, medium: A Platinum Design site-launch postcard (2001), printed in orange and dark brown: flat orange isometric buildin (from kunst-tunnels, palm-riso)
- `arena-2460808` plot & schematic, 76, medium: A generative node diagram in white on royal blue: circles of different radii joined by thin lines, each tagged (from two-pins, ring-wave)
- `arena-1323144` plot & schematic, 76, medium: Four hand-drawn white-on-black diagrams of the same six elements: two nested set (Venn) drawings labelled 1-6  (from taste-rings-hands, hundred-patterns)
- `arena-33550051` panel & slider, 75, medium: The Sustainable Entertainment Alliance logo generator: a dark green app with a panel of nine icon-labelled sli (from half-ring-turns, kunst-tunnels)

## People (76), a-like (29), off-target (13)

people: `arena-24442736`, `arena-34097674`, `arena-41245786`, `arena-41392491`, `arena-42287320`, `arena-42484660`, `arena-43374172`, `arena-10675062`, `arena-10675066`, `arena-7380628`, `arena-7359469`, `arena-7380627`, `arena-7380584`, `arena-10675540`, `arena-10675895`, `arena-10675896`, `arena-10675898`, `arena-10676017`, `arena-10676218`, `arena-10676230`, `arena-10676514`, `arena-10679850`, `arena-10679857`, `arena-10681707`, `arena-10771704`, `arena-4287870`, `arena-4287918`, `arena-4287917`, `arena-135092`, `arena-368781`, `arena-457823`, `arena-1021204`, `arena-1810452`, `arena-3125206`, `arena-3086740`, `arena-5128679`, `arena-1574327`, `arena-16632046`, `arena-15210248`, `arena-15210252`, `arena-15210255`, `arena-15210262`, `arena-15210264`, `arena-15210268`, `arena-15210272`, `arena-15210274`, `arena-15210277`, `arena-15210283`, `arena-15210286`, `arena-15210288`, `arena-15210293`, `arena-15210297`, `arena-15210300`, `arena-15210302`, `arena-15210303`, `arena-15210306`, `arena-15210310`, `arena-15210311`, `arena-15210323`, `arena-15210335`, `arena-15210337`, `arena-15210346`, `arena-15210347`, `arena-15210397`, `arena-15210398`, `arena-254193`, `arena-769279`, `arena-1471026`, `arena-6840231`, `arena-5740252`, `arena-4340703`, `arena-12121894`, `arena-26897776`, `arena-10515721`, `arena-10515613`, `arena-10515588`

a-like: `arena-24442725` (type as matter), `arena-41018152` (type as matter), `arena-4287871` (op & warp), `arena-15386898` (flat editorial), `arena-5984431` (flat editorial), `arena-13697216` (flat editorial), `arena-14811870` (type as matter), `arena-3491979` (flat editorial), `arena-25720956` (flat editorial), `arena-2249741` (flat editorial), `arena-29148398` (flat editorial), `arena-5866495` (1-bit & stipple), `arena-22455506` (flat editorial), `arena-7094358` (noir line), `arena-769279` (colour bloom), `arena-1323144` (paper & ink), `arena-883069` (noir line), `arena-1104661` (scan & relief), `arena-1180204` (noir line), `arena-1686895` (noir line), `arena-1471026` (op & warp), `arena-1704092` (paper & ink), `arena-4340703` (pixel craft), `arena-1513761` (signal & glitch), `arena-12121845` (chrome & bevel), `arena-12121992` (flat editorial), `arena-12122100` (op & warp), `arena-12122101` (flat editorial), `arena-12122104` (type as matter)

off-target: `arena-10675596`, `arena-10676218`, `arena-10729602`, `arena-457823`, `arena-2935320`, `arena-1169564`, `arena-3359396`, `arena-3193663`, `arena-3544211`, `arena-809380`, `arena-919541`, `arena-158394`, `arena-12122028`

## Progress per bot

```
bot-01   50/ 50  report  generators (1 of 2)
bot-02   50/ 50  report  generators (2 of 2)
bot-03   42/ 42  report  game ui (1 of 2)
bot-04   42/ 42  report  game ui (2 of 2)
bot-05   58/ 58  report  FUI+ (film interfaces)
bot-06   57/ 57  report  Digital Interfaces • DOS • HUD
bot-07   57/ 57  report  terminal
bot-08   42/ 42  report  WINAMP skins
bot-09   55/ 55  report  sci-fi-hud + cyber interfaces and lines
bot-10   55/ 55  report  Vectorheart + anime interfaces + CCTV + Tools for Generative Design
```
