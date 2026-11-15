# Section B research, bot 07: the terminal channel (57 items)

Judged 57 of 57 against the engine as it is (manual `docs/engine-for-bots.md`, `node tools/library.mjs list` and searches,
no GPU). One file per item in `items/`, 27 gif traces in `traces/` (analyze.py, every gif). The channel is called terminal
but holds little text mode: 9 Evangelion screens, 9 film and motion FUIs, 7 plots and maps, 5 early computer-graphics
screens, 5 terminal or bitmap GUIs, 5 Y2K print pieces, 2 game menus, 1 real HUD, and 14 pieces with no interface (11
a-like, 3 off-target).

**Verdicts: now 4, close 21, partly 32, not-yet 0. Mean expected score 56.3.**

The mean runs higher than the user's 0–20 guess because a third of the slice is flat graphic design, plots and Eva cels:
flat shapes, lines and set type are what the engine already does well (KUNST 88, the noir-line plates 94). The real
screens score lower: the 17 interfaces outside the anime family average 49, the 3 war rooms 42, the 3 hologram pieces 36.
Nothing is not-yet: every item has a process the foundation can draw, and the misses are capabilities (layout, bitmap
type, readouts) or content (traced drawings, footage, faces). Several partly scores sit at 30–40, where content carries the
picture.

## Counts by vibe (the item's first vibe)

| vibe | n | now | close | partly | mean | calibration marked |
|---|---|---|---|---|---|---|
| plot & schematic | 9 | 0 | 7 | 2 | 66.2 | 7 |
| flat editorial (A, a-like) | 8 | 2 | 0 | 6 | 54.5 | 4 |
| vector flash | 8 | 0 | 6 | 2 | 59.8 | 2 |
| drawn console | 7 | 0 | 6 | 1 | 63.4 | 6 |
| phosphor text | 6 | 0 | 0 | 6 | 47.3 | 4 |
| wireframe cyber | 5 | 0 | 1 | 4 | 52.2 | 1 |
| war room | 3 | 0 | 0 | 3 | 42.3 | 3 |
| hologram glow | 3 | 0 | 0 | 3 | 36.3 | 0 |
| cockpit readout | 2 | 0 | 0 | 2 | 48.0 | 2 |
| menu grid | 2 | 0 | 1 | 1 | 58.0 | 2 |
| type as matter (A, a-like) | 1 | 1 | 0 | 0 | 86 | 0 |
| noir line (A, a-like) | 1 | 1 | 0 | 0 | 86 | 0 |
| 1-bit & stipple (A, a-like) | 1 | 0 | 0 | 1 | 35 | 0 |
| surveillance frame (off-target) | 1 | 0 | 0 | 1 | 55 | 0 |

By family: plot-schematic 7 (mean 67.4), anime-screen 9 (63.1), game-menu 2 (58.0), vector-y2k 5 (55.6), cyber-wire 5
(52.2), terminal-dos 5 (48.2), film-fui 9 (47.7), hud-cockpit 1 (40), a-like 11 (58.5), off-target 3 (53.7).

Convention: for a-like items `vibe` holds the Section A vibe (the same as `a_vibe`), so the aggregator groups them under
A's names and they do not swell a Section B vibe. Off-target items carry their nearest B vibe.

## Top gaps (points summed over the items they cap)

| gap | items | points | kind | the smallest addition |
|---|---|---|---|---|
| `trace-to-strokes` | 15 | 176 | content | trace.py per viewport or per colour layer into strokes paths: wireframe vehicles and landers, CAD plans, a drawn hand, pictograms, wordmarks |
| `layout-grid` | 20 | 139 | engine | a layout system: panels (border, title strip, padding), columns, tables with spans, rows of buttons and repeated record templates, text slots aligned left / justified / bottom, so a screen is a short list of data |
| `bitmap-font` | 14 | 139 | engine | a bitmap-font system: glyph cells set on a character grid at 1 : 1, with stock faces (5 × 7, 8 × 8 C64 / CPC, 8 × 14 / 8 × 16 VGA with Cyrillic, an OSD face with a dark edge) and faces read once off a reference (pitch.py + resample.py) |
| `typeface-missing` | 26 | 138 | content | per-letter stand-ins by measured error today; better a tool that traces the letters a reference shows into a reusable glyph set (Eva's condensed caps, ZOE's and MGS's squared faces, the 1970s computer face) |
| `footage-under-ui` | 4 | 93 | content | stand-in photographs or a rendered stand-in scene |
| `photo-content` | 10 | 79 | content | stand-ins; marks and logos traced as geometry only |
| `readout-numbers` | 14 | 60 | engine | a readout system: a value from a driver, table or element (a marker's position, a circle's radius), formats (sign, zero padding, separators, units, hh:mm:ss), placed in a box or beside its element; with a typewriter mode (reveal by a time table, block cursor, newest letter lit) |
| `screen-finish` | 14 | 59 | engine | finish presets over the existing passes: photographed CRT (halo, convergence offsets per gun, softness, vignette), captured video of a cel (σ ~1.4 blur, chroma bleed, flicker), vector display (beam glow, misconverged copy), photographed LCD (subpixel grid, moiré, keystone) |
| `page-of-text` | 2 | 55 | content | transcription or measured stand-in lines |
| `map-graticule` | 6 | 45 | engine | a contour generator (level sets of a height layer as strokes, gaps for labels) and a map generator (graticule by projection, coastlines or traced streets, labels on leaders and along lines) |
| `window-chrome` | 4 | 37 | engine | a window-chrome generator: a window spec (rect, title, buttons, menu items, scroll bar) drawn in a theme's parts (1-bit workstation, SymbOS, Win 3.1, a modern flat panel with rulers and tabs) |
| `menu-list` | 7 | 31 | engine | a list system: rows or cells from data at a pitch, a selection style per player, tabs, checkboxes, scroll arrows |
| `hologram-glow` | 3 | 30 | engine | a hologram shade for meshes, heightfields or traced strokes: translucent fill, fresnel edges, additive sprites in depth, scan lines |
| `scan-geometry` | 1 | 30 | content | the scanned room of a point cloud (only a stand-in scene is possible) |
| `text-content` | 6 | 24 | content | transcription (all legible) |
| `reticle-ladder` | 6 | 21 | engine | a hud generator: dials with a needle or sector from a value, tapes with tick hierarchy and signed labels, corner brackets and gates |
| `waveform-scope` | 4 | 16 | engine | a scope or chart generator: a signal as a trace or dotted band in a frame, bars from a table, curve families |
| `tiny-writing` | 4 | 14 | content | seeded stand-in lines at the measured pitch |
| `japanese-type` | 2 | 10 | content | a CJK system face in glyphs, with an outline option for subtitles |
| `layer-in-3d` | 1 | 8 | engine | an image-system option to lay a layer on a plane in 3D and tile it on a lattice (Eva's EMERGENCY wall) |
| `surface-plot`, `point-scan` | 1 + 1 | 6 + 6 | engine | slice a heightfield into opaque profiles drawn back to front; emit points on a camera's ray grid over a distance field |

The engine gaps in order of what they would unlock in this slice: layout-grid, bitmap-font, readout-numbers, screen-finish,
map-graticule, window-chrome, menu-list. The first two cap almost every real screen; content gaps (tracing, footage,
faces) cap the film pieces whatever the engine gains.

An analysis gap that is not in the per-item tags: analyze.py's `staves` hint fires on nearly every UI reference (text
lines, tick rulers, title bars, stripe fills read as five-line staves: 15386898, 14600172, 294417, 182192, 3359396,
740487, 740492, 740481, 6128255, 23273038 …), and nothing measures type. A `text_lines` measure (cap height, baseline
pitch, left edges and column starts, character pitch and pixel pitch for mono and bitmap faces) would replace that noise
with the numbers a layout build needs first.

## Corrections to docs/vibes-b.md

1. **Add a family `mono-print` and a vibe `spec sheet`** (or keep them a-like but tag them): graphic design in the
   terminal idiom with no screen in it, labels, colophons, schedules, spec tables and document grids in mono, bitmap or
   grotesk type with pictograms and rules on paper white or one ink. Items: 15386898 (OKOK colophon), 13697216 (Zhaodai
   schedule), 3491979 (catalogue table), 29148398 (document grid), 22455506 (adaptor label). They are the cleanest tests
   for a layout system and a bitmap font, without footage or screen finish in the way.
2. **Add a vibe `bitmap desktop`**: an 8- or 16-bit GUI (windows with title bars, menus, icons, panes, a status line) in
   1-bit or a few colours, every pixel on the grid. Items: 1574327 (SymbOS), 243958 (Lisp machine SARG); 1949411 (a VGA
   console) sits between it and war room. `phosphor text` is text-mode in one phosphor; window chrome is a different need.
3. **Let `vector flash` live in film-fui too**: flat two-tone motion FUIs with hazard stripes, brackets and tiny labels
   (294417, 294415) feel like vector flash, not war room or hologram glow.
4. **Family by the screen's medium, not by real or fictional**: I put fictional text-mode screens in terminal-dos (535635
   Kung Fury's C64 screen, 14600172 a game's hacking terminal) and vector FUIs in film-fui (9970477 the Batmobile
   panel). Worth stating in the page.
5. **Anime screens and their vector rebuilds**: 31013303 and 31013343 are Illustrator rebuilds of 740487 (MAGI) and
   740492 (the psychic signal graph), seen in outline mode. Family anime-screen, vibe plot & schematic; pair them with
   their frames as measured ground truth.
6. **Elements to add**: button, tab, legend, checkbox, keypad, pane. **Screen words to add**: video-capture (cels and
   ads recorded off tape or broadcast: all the Eva gifs, 505667), hardcopy (a screen printed, 243958).
7. `plot & schematic` is the largest and strongest vibe here (data maps, instrument plots, star charts, digitiser and
   node diagrams, an HP surface plot): keep it whole, it already spans plotter output and contemporary data maps.

## Calibration candidates (no people), best five per vibe

- **plot & schematic**: 31373357 camera-coverage map (76), 2460808 node diagram (76), 22769214 polar star chart (74),
  15174775 weather plots (72), 928688 HP opaque planes (72); next 10232176 digitiser (72), 31013343 Eva graph rebuild (72).
- **drawn console**: 740490 EMERGENCY wall (70), 740487 MAGI defence screen (62), 740492 psychic signal graph (66),
  740484 PENETRATING board (70), 740481 A.T. FIELD status (72); next 740479 field-line graph (66).
- **vector flash**: 3465171 Platinum Design card (76), 294417 WEAPONS SYSTEMS panel (64); next 3465172 (78, its pair).
- **phosphor text**: 9970477 Batmobile diagnostic panel (58), 14600172 hacking terminal (52), 535635 C64 hack screen (48),
  243958 Lisp machine (46).
- **war room**: 740730 Martian rover chrome (42), 740726 Martian MAV console (40), 1949411 Soyuz VGA console (45).
- **wireframe cyber**: 182192 Hitchhiker's Guide globe and type-on (70).
- **cockpit readout**: 6128255 targeting-pod OSD (40, footage under it), 17732651 Air Max instrument panel (56).
- **menu grid**: 5609113 MGS2 sound menu (64), 33679412 ZOE versus select (52).
- **spec sheet (proposed)**: 15386898 OKOK colophon (55), 22455506 adaptor label (52), 29148398 document grid (50),
  13697216 Zhaodai schedule (45).

## People, a-like, off-target

- **People (2)**: 1574327 (SymbOS: two large dithered face photos in image-viewer windows) and 16632046 (Minority
  Report ID card with an actor's portrait). Both faces sit inside UI windows or cards, which the brief marks false, but
  each is a large photograph of a real person and a main area of the frame, so I flagged them; neither is a calibration
  candidate.
- **a-like (11)**: 15386898, 5984431, 13697216, 3491979, 25720956, 2249741, 29148398, 22455506 (flat editorial);
  14811870 (type as matter); 7094358 (noir line); 5866495 (1-bit & stipple).
- **off-target (3)**: 3359396 (a fictional team logo in WipEout style), 3193663 (a film title over footage), 3544211 (a
  web page link preview). 9970477 is a link too, but its preview is the interface itself, so it is judged as one.

## What was unclear, wrong or missing

1. **Transcription or build?** Pixel-exact screenshots (1574327 SymbOS, 1949411 VGA console, possibly the OKOK pixel
   face) could be transcribed whole with pixelgrid.py into one `pixels` system and land near 95 in 30 minutes, as the
   pixel-craft lane does. That copies the screen rather than building it. I scored the structured build and noted the
   transcription route in each file: the integrator should decide which counts for Section B.
2. **The `vibe` field of an a-like item** is not specified; I used the Section A vibe (see the convention above).
3. **The people rule** has two clauses that collide when a face in a UI card is also the largest area (two calls above).
4. **The manual names `outline` only for the code API** (`ctx.glyphLayer`); whether a document `glyphs` system takes an
   outline is not stated (2249741's SPACE and 23273038's agency name need it).
5. **No clip for strokes or glyphs**: rays cut by a square (7094358), a marquee inside a pill (15386898) and slots inside
   a ring need a layer plus an image crop today; a `clip` rect on any system would be simpler.
6. **Fonts**: the manual lists no CJK faces and does not say whether Consolas carries Cyrillic and Greek (it does on
   Windows, which 1949411 relies on); condensed caps have only Arial Narrow, Haettenschweiler and Bahnschrift condensed.
7. **Gif timing**: the slice's frames are samples, so timing comes from the trace's `fps_est`; 2460808 reads 100 fps
   (10 ms frames, which browsers clamp to 100 ms): check the gif's own durations.
8. The trace's `staves` hint is noise on UI references (see the analysis gap above).
9. I did not read the sibling notes in the shared folder: they are Section A's build notes, and the brief keeps Section A
   out of this round. No shell command was refused.

## Notes for the lane cut

- The Eva set (740479–740493) is one lane by itself: flat cels, condensed caps, captured-video softness, two vector
  rebuilds as ground truth. Six of seven are close today.
- The plots and maps (plot & schematic) are buildable now with strokes, shapes and set type; they are the quickest
  Section B wins and good tests for a readout system bound to data (2460808, 10232176).
- The real screens (terminal-dos, war room, bitmap desktop) wait on layout-grid and bitmap-font; build them after those
  exist, with 1949411 and 243958 as the calibration pair.
