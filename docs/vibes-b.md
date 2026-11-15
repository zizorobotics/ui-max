# Vibes, Section B: the UI reference set (settled 2026-11-09, late)

Section A is the art collection (`collection/`, `docs/vibes.md`, 13 vibes, the build run in `research/build/`).
Section B is the UI reference set in `collection-ui/`: 508 items scraped from 12 Are.na channels on 2026-11-09 and
pruned by eye (`research/ui-refs/sources.md`). The two sections share the engine and the library (atoms, templates,
plugins, notes); only the references, the vocabulary and the run files are kept apart, and everything made for
Section B carries `"section": "B"` (a recipe's `recipe.section`, a plugin's `plugin.json`, a note's front matter, a
result file). The Section A bots never touch Section B and the Section B bots never touch Section A. Work outside
both (a website or product UI, a game, a one-off design) is **Section other**: it lives in `projects/<project>/` (games
in `games/<project>/`), uses the same library, and tags only what it adds with `"section": "other"` and
`"project": "<project>"` (the project skill `.claude/skills/ui-max/` says how).

This page was a draft read from the contact sheets; ten research bots then judged every item against it
(`research/feasibility-b/`, one file per item, a report per bot, `README.md` the aggregate) and proposed corrections.
What follows is the vocabulary as settled from their reports and written into `collection-ui/manifest.json` (`family`,
`vibe`, `canvas`, `elements`, `screen`, `judge`, and the tags `people`, `candidate`, `a-like`, `off-target`). Sheets by
vibe and by family are in `collection-ui/_sheets/vibes/` and `collection-ui/_sheets/families/`.

## Families (by medium and subject)

A family is the medium and the subject, real or fictional alike: a fictional text-mode screen is `terminal-dos`, a
film's vector panel is `film-fui`, an 80s practical screen filmed on set goes by its look (to `cyber-wire` or
`terminal-dos`). A link preview that shows the interface itself is that interface; `off-target` is a web page's chrome,
an article, a shop, a photograph with no screen in it.

| family | items | the look | where it comes from |
|---|---|---|---|
| `generator-panel` | 108 | creative-coding and brand-generator tools: controls (sliders, buttons, fields, swatches) beside, over or under a canvas that changes live; often inside browser or OS chrome, sometimes filmed on a device (screen word `mockup`) | generators, Tools for Generative Design |
| `film-fui` | 85 | fictional interfaces designed for film and TV in the digital era: realistic instrument consoles, calm war rooms, loud holograms, designed dial clusters | FUI+ (Territory Studio: Guardians, Avengers, Hunter Killer, Le Chant du Loup), sci-fi-hud (Rogue One, Ender's Game, The Martian, BLIND), terminal |
| `game-menu` | 79 | game menus and in-game HUDs: inventories, loadouts, results tables, maps, save slots, selection highlights, diagonal cuts, card grids, diegetic retro computers | game ui (Metal Gear Solid, Persona 5, Elite Dangerous, Ace Combat 7, Alien: Isolation, Observation, Zone of the Enders, Valorant, Death Stranding, Astral Chain) |
| `anime-screen` | 58 | screens inside animation, a medium not a look: alert boards, countdown digits, scope circles, composited CG monitors, white-line grids with kanji; cel content under most of them | anime interfaces, cyber interfaces, terminal and DOS • HUD (the EVANGELION-UI gifs, GITS, Patlabor, Akira, Sidonia) |
| `device-skin` | 43 | a themed skin over a real device's software: Winamp 2's three 275 × 116 windows stacked (main, equalizer, playlist; 275 × 348 in all), a phone launcher, a pixel-art game UI; fixed widget slots, tiny type, the theme's colours and art | WINAMP, game ui |
| `vector-y2k` | 22 | the Designers Republic and flash-era language: flash sites with windowed stages and 4–6 px labels, cracktro and keygen screens, Wipeout menus; the motion-graphics posters with no interface are `a-like` | Vectorheart, terminal |
| `cyber-wire` | 15 | 80s–90s computer graphics: perspective grids, rotating wire globes and cubes, vector displays, circuit diagrams, columns of digits; bright primaries on black; its motifs on prints and discs too | cyber interfaces and lines, DOS • HUD, terminal |
| `hud-cockpit` | 13 | real symbology over the outside view: HUD, FLIR, gun camera, helmet and drone feeds; pitch ladders, tapes, reticles, compass; one hue | DOS • HUD, terminal, sci-fi-hud |
| `plot-schematic` | 12 | plots, maps and diagrams whose marks are data: axes, legends, graticules, contour lines, star charts, node diagrams, surface plots, isometric infographics; a hand-drawn plate with no data structure is `a-like` | terminal, sci-fi-hud, DOS • HUD |
| `terminal-dos` | 11 | text-mode and early-GUI screens: DOS, BIOS, oscilloscopes and Smith charts, sentry menus, 8- and 16-bit desktops, a game's hacking terminal | terminal, DOS • HUD |
| `cctv-osd` | 10 | surveillance frames: grainy or infrared video with blocky on-screen timestamps and camera names, fisheye, privacy masks, "no image" screens | favorites from unsecured cctv cameras |
| `design-spec` | 9 | slides and spec sheets from UI design talks (GDC, Bungie) and graphic design in the terminal idiom with no screen in it: layout grids, button-state matrices, type specs, labels, colophons, schedules; flat on light grey, navy or paper | game ui, terminal |
| `instrument-panel` | 7 | real instrument and device displays and the hardware round them: car clusters, VFD dashes, a VCR's fluorescent panel, cockpit glass photographed, a surgical-microscope overlay | DOS • HUD |
| `a-like` | 24 | a Section A piece in disguise: a texture, a print, a glitch field or a type experiment with no interface in it; its `vibe` is its Section A vibe | scattered (vector-y2k posters, plates, generator slides) |
| `off-target` | 12 | not code-art and not an interface: a web page's chrome stored as a link preview, a photograph, a logo | scattered |

## Vibes (by feel)

| vibe | items | the feel | what the eye sees (mechanics) | lives in |
|---|---|---|---|---|
| **sketch panel** | 60 | tool-like, unglamorous, live | stock or bare widgets (lil-gui, dat.GUI, ControlP5, p5 DOM, native inputs, a terminal): a docked column, a sidebar, a bottom strip or floating cards of sliders with values beside a canvas; small system or mono labels; the panel prints the canvas's exact parameters | generator-panel |
| **brand console** | 48 | polished, bespoke, case-study | brand-identity tools in films: rounded cards, brand faces, presets, swatch grids, export buttons, over a canvas of flat geometry, gradients or type; often in OS or browser chrome | generator-panel |
| **alert board** | 45 | urgent, graphic, animated | bold condensed capitals in red or orange boxes and brackets, warning triangles, hazard stripes, countdown digits, blinking; flat cel fills where drawn; two cases: the UI is the frame (builds close) or the UI sits over a cel (caps on the drawing); Sidonia's white-line kanji grids are its quiet cousin | anime-screen, game-menu, DOS • HUD |
| **menu grid** | 44 | designed, snappy, hierarchical | lists, cards and grids with icons and labels, a selection highlight, tabs and button prompts, diagonal cuts, numbers in tabular columns, a dark translucent panel over a blurred scene | game-menu |
| **war room** | 32 | calm, dense, institutional | panels of small type and lists, maps with graticules and tracks, status tables, muted greys and greens with one accent, thin rules; the calm command centre of films and of MGSV's iDroid; hairline builds and switchboards are variants | film-fui, game-menu, terminal |
| **cockpit readout** | 29 | authentic, procedural, cold, "from a film" | numbers and symbols in one hue over footage or black: ladders, tapes, reticles, compass, OSD text with a dark edge; stroked or bitmap type; little decoration; almost always footage under it | hud-cockpit, anime-screen, film-fui |
| **fan-art skin** | 29 | devoted, glossy, a shrine to a character | a character illustration or a photograph fills one or more skin windows and the controls are a thin overlay in its colours; the art carries it, not the scheme; most carry people or licensed characters | device-skin |
| **vector flash** | 26 | sharp, loud, Y2K | flat vector shapes with hazard stripes and diagonals, tiny technical labels and numbers, saturated flat colour, windowed stages, cracktro type and starfields; a quiet paper-grain end exists | vector-y2k, film-fui, terminal |
| **hologram glow** | 25 | loud, luminous, cinematic | translucent glowing 3D and particles with rings, sweeps and scanning lines; blue, orange and purple glow on dark; large type as a label; sensor scans (point clouds, contour slices) and floating widgets tied by leaders are its crisp variants | film-fui, anime-screen |
| **wireframe cyber** | 19 | electric, geometric, synthwave before the word | vector lines on black: perspective grids, wire globes, rotating cubes, circuit lines, digit rain, terrain slices; saturated primaries; CRT bloom or tape softness | cyber-wire, DOS • HUD, terminal |
| **play hud** | 19 | sporty, readable, in the game | corner-anchored overlays over a live 3D scene: health and resource bars, minimap, objective line, waypoint markers, lap timers, a reticle; a brand colour with white numbers; the scene under it is content | game-menu, vector-y2k |
| **plot & schematic** | 18 | exact, patient, drawn by a machine | ruled lines and construction geometry, plotter strokes, labels on leaders, graticules and contour lines, star charts, node diagrams, surface plots; white on black or black on white | plot-schematic, terminal, game-menu |
| **instrument console** | 16 | realistic, flat, one phosphor hue | operator screens of real machinery: sonar waterfalls, radar discs with rings and sweeps, filled readout boxes, button grids, bar gauges, audio desks; green or amber on black | film-fui (Hunter Killer, Le Chant du Loup) |
| **skin bitmap** | 15 | dense, miniature, decorated | a bitmap UI at 1 : 1 where the frame carries it: 1 px bevels or airbrushed chrome, 9 × 13 bitmap digits, a 5 × 6 marquee font, EQ sliders, a TrueType playlist in four colours; the colour scheme is the piece; a pixel-art game UI belongs here too | device-skin |
| **surveillance frame** | 13 | grainy, deadpan, found | low-resolution video with blocky white OSD text and a timestamp; sensor gain noise, blown highlights, infrared grey, fisheye, compression blocks; camera-offline placeholders | cctv-osd, hud-cockpit |
| **phosphor text** | 11 | dry, machine-honest, 1985 | text-mode screens: bitmap monospace type in one phosphor colour, block cursors, box-drawing rules, scanlines and curvature; DOS, BIOS, oscilloscope and sentry screens, Akira's windows | terminal-dos, anime-screen |
| **spec sheet** | 9 | deadpan, exact, on paper | UI design slides and spec sheets, type specs, layout grids, button-state matrices, labels and colophons: mono, bitmap or grotesk type on a character grid, pictograms, generous white or quiet navy; the cleanest tests for a layout system | design-spec |
| **dial cluster** | 7 | designed-instrument, film cockpit | flat concentric gauges: rings, arc segments, tick rings, nested polygons, tagged readouts in two or three hues on black | film-fui (Guardians' Milano) |
| **station terminal** | 5 | diegetic, retro, cold | a game's in-world computer: condensed small caps, rows of cells and elbow wires, bracketed panels, blueprints in thin lines, one cold or phosphor palette, CRT glow and fringe | game-menu (Alien: Isolation, Observation) |
| **cel monitor** | 5 | dense, composited, 90s anime | a computer screen composited onto the cel: bevelled teal frames, 3D surface plots and bar charts, dense small text, big digits, a fine dither or scanline texture over all | anime-screen (Ghost in the Shell) |
| **ransom pop** | 4 | loud, cut-out, animated | red, black and white; ransom-note words of mixed faces, each letter in its own box and turn; jagged slanted panels, halftone dots, drawn character art; every change animated | game-menu (Persona 5) |
| **segment glow** | 3 | friendly, miniature, 80s electronics | fixed segments lit on black: seven-segment digits, bar meters, boxed mode legends, icons; VFD cyan-green, LCD grey or EL orange; the bridge between cockpit readouts and skins | instrument-panel |
| **bitmap desktop** | 2 | 1-bit, workstation | an 8- or 16-bit GUI: overlapping windows with title bars, menus, icons, a status line, every pixel on the grid | terminal-dos |

The 24 `a-like` items carry Section A vibes (flat editorial 5, noir line 4, type as matter 4, op & warp 3, paper & ink 2,
and one each of scan & relief, chrome & bevel, signal & glitch, pixel craft, 1-bit & stipple, colour bloom); they may
move to Section A on the user's word.

**Canvas kinds** (the `canvas` field of a generator item; the Section A atoms its canvas needs, so a generator lane
pairs one panel vibe with one Section A lane): type tool 19 (glyphs, warp, shaders over a text layer: type as matter,
flat editorial), pattern tool 9 (shapes, strokes, pixels: flat editorial, noir line, pixel craft), image-to-marks 8
(mark-grid, line-printer-map, pixels: 1-bit & stipple, pixel craft), shader playground 8 (one shader system: colour
bloom, op & warp), brand tool 5 (brand console's own marks). Generator items may also carry `a_vibe` for the canvas.

Motion vibes cut across them: **sweep** (a scanning line or ring), **blink** (alerts that flash), **scroll** (text and
lists that move), **spin** (wireframes that rotate), **count** (digits that run), **live** (a canvas changing while a
slider moves), **state cut** (a preset or re-throw swaps the canvas at once), **type-on** and **build-on** (text and
panels that appear piece by piece), **cut** (a change of screen).

## Elements (the words for `elements`)
readout, label, list, table, menu, card, tab, tab-bar, button, prompt (a controller button glyph), toggle, checkbox,
field, textarea, dropdown, stepper, segmented, slider, scrubber, knob, dial, gauge, bar, stat-bar, segment-meter,
segment-digits, progress, tape, ladder, reticle, compass, scale, map, graticule, contour, waveform, spectrum, scope,
waterfall, sweep, chart, schematic, connector, node-graph, window, title-bar, pane, scrollbar, bracket, chamfer, bevel,
rule, box, diagonal, hazard-stripe, hatch, grid, hex-grid, cursor, icon, logo, badge, tag, legend, keypad, callout,
marker, inset, timestamp, timecode, osd, privacy-mask, zone-box, alert, wireframe, hologram, particles, starfield,
canvas, swatch, swatch-grid, colour-picker, folder, thumbnail, portrait, footage, picture, skin-art, cel, eq-curve,
barcode.

## Screen (the words for `screen`)
Medium: crt, lcd, vfd, film-composite, digital-cel, cel, drawn, painted, bitmap, 8-bit, print, hardcopy, slide,
board, web, screen-recording, mockup, photo-of-screen, clean-render, video, video-capture, tape, camera, montage,
letterbox. Finish: scanlines, glow, curvature, grain, jpeg, moiré, blur, dof, gif-dither, signal-loss, none.

## Rules the bots settled
- **People.** `people: true` when a photograph, drawing or rendered figure of a person is a main part of the picture:
  portraits, pilots, a player character seen from behind, a mannequin or statue, an eye when the eye is the subject.
  False: a face inside a UI card or window, hands on a device, a pictogram, an eye that only opens a UI. The user wants
  few of these; the calibration candidates exclude them.
- **a-like.** No interface in the picture: the family is `a-like` and the vibe is the Section A vibe (`a_vibe`), so
  Section B's counts stay honest. The user decides whether they move to Section A.
- **Link previews and embeds.** A preview that shows the interface (a tool's own page, a HUD image) is on-target; a
  page's chrome is `off-target`. An embed holds one poster frame of a moving piece: fetch its frames before building
  (`preview-only` in the item files).
- **Videos.** Judged and built on the two or three states the sampled frames show, not over the whole length.
- **The reference policy (proposed for Section B, pending the user's word).** Section A's policy carries over: a
  screen's own bitmap, glyph strips and line drawings may be transcribed or traced into data with `source` recorded
  (the pixel-craft route), and the by-eye score follows what the policy lends; photographs of people and products
  stay stand-ins; a licensed character or mark is never redrawn (neutral stand-ins of the same mass and colours).

## What Section B asks of the engine (from the aggregate's gaps, 508 items)
Engine, in order of items affected: a **layout system** (`layout-grid`, 153: named regions on a declared grid, columns
and rows at a pitch, panels with title strips, nested cells, anchors, mirror), **lists and tables** (`menu-list`, 113:
rows as data with states, tabs, cards, scroll), a **panel generator** (`slider-panel`, 101: rows of widgets from a list
with skins: lil-gui, dat.GUI, ControlP5, native, brand card; values from drivers), **window chrome** (`window-chrome`,
86: a player-skin template with Winamp 2's element map as data, OS and browser presets), a **bitmap-font system**
(`bitmap-font`, 77: glyph strips read off a reference at 1 : 1, ROM faces, an OSD face), a **HUD generator**
(`reticle-ladder`, 49: tapes, ladders, dials, compass, reticles, brackets from numbers), **readouts** (`readout-numbers`,
48: formatted numbers from drivers, seven-segment, typewriter), a **screen finish** (`screen-finish`, 49: filmed monitor,
captured video, vector display, LCD grid, camera noise, 8-bit), **plots and scopes** (`waveform-scope`, 33), **maps and
contours** (`map-graticule`, 25: contour generator, coastlines, minimap), **wire meshes and surface plots**
(`mesh-wireframe`, `surface-plot`, 12), a **layer in perspective** (`layer-perspective` and kin, ~19: four corners or a
3D quad), **hologram glow** (16), an **icon set** (`icon-set`, 32), **UI state timelines** (13), **gauges** (8), text
wrapping and letter spacing in glyphs, a `clip` on any system, a field drawn through a shade in a document.
Content, which no engine work moves: footage under the UI (91), photographs (76), skin art (44), typefaces (162:
mostly Arial, Segoe UI, Bahnschrift and Consolas stand-ins; the costly ones are brand display faces), traced drawings
(50), text to transcribe (62), characters (13), 3D models (15), illustrations (8).

## What the tools need before Section B builds
`tools/analyze.py`, `boxes.py`, `pixelgrid.py`, `pitch.py`, `resample.py` and `compare.py --ref` resolve `arena-<id>` in
`collection/` only: teach them `collection-ui/manifest.json` or pass paths. `analyze.py` has no mp4 mode (a frames-folder
mode would give videos palettes and motion); its `staves` hint fires on text rows, tick rulers and digit stacks (a UI
mode: text-line boxes, row and column pitch, panel rectangles, ring centres); `fps_est` reads 10 ms gif frames as 100
fps where browsers clamp to 10. The manual's font list lacks the installed CJK faces (Yu Gothic, MS Gothic, Meiryo),
says nothing of Cyrillic coverage, letter spacing, outline mode or wrapped paragraphs in `glyphs`, and has no perspective
placement of a layer. Gifs without a `frames/` folder show one frame to the Read tool. A bot needs a scratch folder for
its own tally scripts.

## Calibration
201 items are marked `candidate` (clear, typical, measurable, no people, on-target); the sheets by vibe sort each vibe
by expected score with the candidates flagged. The user picks the calibration pieces per vibe the way Section A chose
six per family; the lanes follow (`research/build-b/`).
