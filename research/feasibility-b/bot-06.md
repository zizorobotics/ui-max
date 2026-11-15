# Section B research, bot 06: Digital Interfaces • DOS • HUD (57 items)

Judged 2026-11-09 against the engine as it is (`docs/engine-for-bots.md`, `node tools/library.mjs list`), the draft
vocabulary `docs/vibes-b.md` and the contact sheet `collection-ui/_sheets/digital-interfaces-dos-hud.png`. One file per
item in `research/feasibility-b/items/`; analyzer traces for all 28 gifs and one large still in
`research/feasibility-b/traces/` (29 traces). No GPU, no builds, git untouched.

## Counts

**Verdicts: now 2 · close 15 · partly 28 · not-yet 12. Mean expected score 47.3** (sum 2696 over 57).
Levels: values 8, foundation 47, inline 2 (nothing needs a plugin to reach its score; the gaps below would be plugins).

| vibe (first listed) | n | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| cockpit readout | 18 | 1 | 3 | 7 | 7 | 39.9 |
| drawn console | 13 | 0 | 6 | 4 | 3 | 51.4 |
| wireframe cyber | 7 | 0 | 1 | 6 | 0 | 47.6 |
| phosphor text | 6 | 1 | 2 | 3 | 0 | 61.5 |
| hologram glow | 4 | 0 | 0 | 3 | 1 | 39.0 |
| plot & schematic | 3 | 0 | 1 | 1 | 1 | 48.3 |
| war room | 2 | 0 | 0 | 2 | 0 | 40.0 |
| surveillance frame | 2 | 0 | 0 | 2 | 0 | 46.5 |
| vector flash | 1 | 0 | 1 | 0 | 0 | 72 |
| skin bitmap | 1 | 0 | 1 | 0 | 0 | 62 |

| family | n | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| hud-cockpit | 17 | 1 | 4 | 8 | 4 | 45.2 |
| anime-screen | 14 | 0 | 6 | 4 | 4 | 48.8 |
| film-fui | 8 | 0 | 0 | 7 | 1 | 41.6 |
| cyber-wire | 6 | 0 | 1 | 5 | 0 | 48.8 |
| terminal-dos | 5 | 1 | 2 | 2 | 0 | 64.8 |
| plot-schematic | 2 | 0 | 1 | 1 | 0 | 57.5 |
| game-menu | 1 | 0 | 0 | 1 | 0 | 40 |
| vector-y2k | 1 | 0 | 1 | 0 | 0 | 72 |
| off-target | 3 | 0 | 0 | 0 | 3 | 22.3 |

**Why the mean sits above the 0–20 the user expects.** This channel is mostly line work, boards and text on black, which
the engine draws well (strokes, shape, glyphs, bloom). What pulls an item down is content, not capability: the 24 items
carrying a photograph, footage or painted background (tags `footage-under-ui`, `photo-content`) average **31**; the
other 33 average **59**. The missing engine pieces (HUD generator, layout, bitmap fonts, readouts, screen finish) cost
5–15 points each and a lot of authoring time; none of them stops a piece outright. Two numbers lean on policy: 161620
(82) assumes a bitmap screen may be read off the reference with `tools/pixelgrid.py` and laid back as `pixels` data (as
Section A's pixel pieces are); with a typed stand-in face it is ~55. 214590 and 215322 assume `trace.py` on the
reference's line drawings; without tracing they drop ~15.

Ready first (now and close, by score): 161620 82, 3233171 80, 1642906 74, 1108182 74, 3737794 72, 5416964 72, 740483 70,
740482 70, 1437883 70, 83691 68, 4131902 68, 318484 66, 193405 66, 740485 64, 1026202 62, 956525 62, 4131911 60.

## Top gaps (ranked by the points summed over the items they affect)

| # | tag | items | points | kind | smallest addition |
|---|---|---|---|---|---|
| 1 | `footage-under-ui` | 17 | 463 | content | none in the engine: stand-ins. A grey/blue fbm cloud shader with side light would cover the five sky and IR-cloud HUDs (182210, 210719, 2544885, 4188254, 1515201) as a process stand-in |
| 2 | `photo-content` | 8 | 352 | content | none: photographs of pilots, eyes, dashboards and cockpits (368781, 3482408, 1523324, 2935320, 1169564, 3086740, 5128679, 989441) |
| 3 | `reticle-ladder` | 12 | 79 | engine | a `hud` strokes generator from numbers: tape (range, step, major/minor, labels, pointer box, rolling-digit window), ladder (pitch, roll, rung gap, bent ends, dashed negatives), dial/gauge (arc, range, ticks, labels on the arc, needle), compass arc, reticle, track gates, corner brackets. One generator serves both Hornet HUDs (210719, 4207497), the F-16 (1515201), the web HUD (4188254), the cloud HUD (182210), the FLIR (2544885), the car cluster (318484) and the black-on-white print (1108182) |
| 4 | `map-graticule` | 3 | 64 | content + engine | a coastline dataset (Natural Earth 1:110m as lat/long polylines) and a strokes `globe` generator with back-face culling (149863, 785957); a flat-shaded one-hue terrain for synthetic vision (1523324) |
| 5 | `screen-finish` | 14 | 59 | engine | a `monitor` finish for a screen filmed in its housing (bezel shading, glass curvature, phosphor glow, black level), a depth-of-field step (183137, 740386), a segment-display preset (unlit segments at a few percent), a bad-capture step (coarse resample, posterize, bloat, reseeded: 176730), a moiré step (3086740) |
| 6 | `mesh-wireframe` | 6 | 58 | engine | a strokes `mesh` generator: primitives or an OBJ drawn as edges in world space (box, cylinder, torus, tunnel, plane grid, displaced terrain, icosahedron), hidden-line option, oblique extrusion of 2D outlines (1510672, 2844303, 1026202, 1810452, 2272377, 740386) |
| 7 | `layout-grid` | 11 | 54 | engine | a layout system: columns with widths and gutters, panels with a header slot (3125207); tables with uneven columns, centred cells and inverse cells (1437883); lists along a vector step with index labels and a reveal order (5416964, 1198284); callouts (anchor, elbow, label box: 268537, 3125206); mirror about an axis (182210, 1810452); type on a circle (457823) |
| 8 | `typeface-missing` | 11 | 45 | content | measured stand-ins written down once: Eva's condensed Helvetica (Arial Narrow Bold / Bahnschrift condensed bold, grown), a Matisse-like bold Mincho, a Microgramma-like squared face, a HUD stroke font (the strokes text `architect` style is already close: use it); an outline (hollow) mode for strokes text and glyphs (Akira's double-line capitals, 2272377; 1026202) |
| 9 | `bitmap-font` | 5 | 36 | engine | bitmap fonts at 1:1: a font table in the `pixels` system or in glyphs (ROM faces at a cell size, a scanline-gap option, a loader for BDF/PSF), with text typed as strings (161620, 200155, 1437883, 4131902, 1510672) |
| 10 | `trace-to-strokes` | 3 | 35 | content | `tools/trace.py` exists; the cost is authoring time on soft cel lines (214590, 215322, 3482408) |
| 11 | `readout-numbers` | 6 | 34 | engine | a readout element: a number or time driver formatted (decimals, leading zeros, units, m:ss:cc) and drawn every frame in any face or a seven-segment face (740485, 83691, 3233171, 2844303, 740483, 1471040) |
| 12 | `layer-perspective` | 5 | 32 | engine | an image-system quad mapping (four corners, or a turn about x/y with perspective about an edge): windows that swing open (2272377), tilted panels and devices (740485, 1198284), a screen on a wall (1169564, 3482408) |
| 13 | `waveform-scope` | 6 | 28 | engine | a meter element (N segments at a pitch, colour zones, a level driver: 740483, 83691, 956525) and chart elements (a signal series with a scribble region, reseeded per frame: 740482; bars, pie, area with a gradient: 785957, 3125206) |
| 14 | `video-footage` | 5 | 26 | content | sample frames of every embed before a build (1510672, 1810452, 1810453, 1515201, 3737794) |
| 15 | `text-content` | 4 | 22 | content | transcribe legible screens (2272377, 1198284, 200155, 176730) |
| 16 | `world-labels` | 2 | 18 | engine | glyphs anchored to a world point and plane, projected with the camera (740386, 989441) |

Smaller: `plot-axes` 3 items / 14 (axes with ticks and number formats, Smith/polar/log chart grids, 3D axes),
`plot-data` 2 / 14, `tiny-writing` 4 / 14 (5–7 px labels: glyphs hinted at small sizes), `menu-list` 2 / 14 (a card
wall on a sphere, an alert-card template), `icon-set` 2 / 11 (ISO 2575 telltales, aircraft and OS symbols as SVG paths),
`japanese-type` 3 / 10, `hologram-glow` 3 / 9 (a per-layer tinted glow for drawn-screen lines), `terminal-buffer` 2 / 8
(a line buffer that types, scrolls and blinks a cursor), `fingerprint` 1 / 5, `window-chrome` 1 / 3, `sequence-timing`
1 / 3 (analysis: which element changes on which frame), `hex-pattern` 1 / 2.

Engine-only order for the designers: reticle-ladder 79, screen-finish 59, mesh-wireframe 58, layout-grid 54,
bitmap-font 36, readout-numbers 34, layer-perspective 32, waveform-scope 28.

## Corrections to `docs/vibes-b.md`

1. **Split `hud-cockpit`: add `instrument-panel`.** hud-cockpit should keep symbology over the outside view (HUD, FLIR,
   gunsight, helmet: 182210, 210719, 4207497, 1515201, 2544885, 1116286, 4188254, 1108182, 3233171). Real instrument
   and device displays and photographs of the hardware round them are a different medium: car clusters and VFD dashes
   (83691, 318484), a VCR's fluorescent panel (956525), dashboards and cockpit glass photographed (3482408, 2935320,
   1523324), a surgical-microscope overlay (5128679). I proposed it item by item as `hardware-panel`,
   `device-display` and `medical-overlay`; one family, `instrument-panel`, covers all three.
2. **Add the vibe `segment glow`**: fixed segments lit on black (seven-segment digits, bar meters, boxed mode legends,
   icons) in VFD cyan-green, LCD grey or EL orange; 80s consumer electronics, friendly and miniature. 83691, 956525,
   318484, and the digits of 740485 and 2844303. It sits between cockpit readout and skin bitmap: Winamp skins copy
   exactly these panels (956525 is the missing link).
3. **Rename `drawn console` to `alert board`** (urgent, bold condensed capitals in red or orange boxes and brackets,
   warning triangles, hazard stripes, countdown digits, blinking) and let the family `anime-screen` carry the
   hand-drawn medium. The feel turns up outside anime (1810453, the RL Grime CORE CRITICAL cards), and some anime
   screens in this slice are not alert boards at all: Akira's windows (2272377) and the Patlabor boot screen (193405)
   read as phosphor text and vector line, and the cockpit pans (1813590, 97390) are painted art.
4. **Add the vibe `paper interface`**: a few flat marks and tiny mono labels in one ink on a grainy toned sheet, slightly
   misregistered; the quiet end of the flat vector language (3737794). Vector flash is loud; this is not.
5. **`film-fui` = the digital era only.** The 80s practical screens filmed on set (a CRT in a prop housing) go by their
   look: 1471040 (polar warp-field grid) and 2844303 (wire terrain) to `cyber-wire`, 1437883 (the Aliens sentry table)
   to `terminal-dos`. film-fui keeps the composited and 3D work (183137, 740386, 3125207, 3125206, 989441, 1198284,
   1810453).
6. **Screen words to add**: `vfd` (vacuum-fluorescent: 83691, 956525), `video` (a recorded or dubbed video signal: HUD
   tapes, FLIR, VHS dubs, distinct from film-composite: 210719, 4207497, 1515201, 2544885, 956525), `painted` (a painting
   of an interface: 239722), and the finish `dof` (183137, 740386).
7. **Elements to add**: `button` and `tab` (soft keys, mode buttons, touch-screen keys, tabbed pages: 183137, 740485,
   176730, 3482408, 2935320, 1471040).
8. **People rule, eyes**: four items are close-ups of eyes (457823 drawn, 3125206 and 3086740 photographed, 5128679 in
   surgery) and one is a wire human body (1810452). I marked them people: true when the eye or body is the subject, and
   false when an eye only opens a UI loop (268537) or a hand is the scanned object (214590). The draft should say which
   way an eye goes: iris scans are a FUI trope.

## Calibration candidates (no people), five best per vibe

- **drawn console / alert board**: 740483 (MENTAL TOXICITY bars), 740485 (the countdown), 740482 (the psychograph),
  2272377 (Akira's monitor windows), 193405 (Patlabor HOS boot); alternates 1642906, 5416964, 215322, 268537.
- **cockpit readout**: 210719 (the real Hornet HUD), 1108182 (symbology black on white), 3233171 (the plainest OSD),
  83691 (VFD dash power-up), 318484 (car cluster); alternates 182210, 4188254.
- **wireframe cyber**: 1026202 (vector frequency analyser), 1471040 (warp-field polar grid), 149863 (vector globe),
  2844303 (prop screen with wire terrain).
- **phosphor text**: 161620 (INTRUDER, an exact 2 px grid), 1437883 (UA 571-C sentry table), 4131902 (Smith chart).
- **plot & schematic**: 4131911 (1977 vector soil plot).
- **surveillance frame**: 2544885 (the Gimbal FLIR frame).
- **vector flash** (or the proposed paper interface): 3737794.
- **skin bitmap** (or the proposed segment glow): 956525.
- **war room**: 3125207 (the five-column biometric sheet: the slice's best layout-grid test).
- **hologram glow**: none clear enough (740386 needs 3D labels and depth of field; 1810453 is one preview frame).

## People, a-like, off-target

- **people (8)**: 135092 (an armoured figure running), 368781 (a pilot portrait), 457823 (a drawn eye close-up),
  1021204 (an anime operator girl), 1810452 (a wire human body), 3125206 (a photographed eye and a face thumbnail),
  3086740 (a photographed eye), 5128679 (an eye in surgery).
- **a-like (0)**. 239722 is a painting of a drone view, kept in hud-cockpit with `a_vibe: "scan & relief"` (a painting
  photographed is that lane's finish).
- **off-target (3)**: 457823 (an anime eye off a TV, no interface), 2935320 (a car-interior press photo), 1169564 (a
  CAVE projection room photographed). 3482408 and 1523324 are photographs too but their screens are the subject: kept in
  hud-cockpit with the instrument-panel proposal.

## What was unclear, wrong or missing

1. **Copying from the reference.** The scores of 161620, 214590 and 215322 depend on whether pixel transcription
   (`pixelgrid.py`) and tracing (`trace.py`) of the reference's own letters and drawings are allowed in Section B; the
   manual sanctions both for Section A, the brief does not say. If they are not, those scores drop 15–25 points.
2. **Changing text.** The manual does not say whether a `glyphs` item's text can take a driver. Every readout that ticks
   (3233171, 740485, 83691, 2844303) needs either one item per state switched by visible keys or an inline shader; I
   scored on that assumption.
3. **Link and embed rules.** "A web page stored as a link preview is off-target" should read "a web page's chrome":
   4188254's preview is itself a full HUD, so I judged it as one. Embeds give one frame of a moving piece: five items
   carry a `video-footage` gap of 5–6 points for that alone.
4. **Gifs without a frames folder** (215322, 740485, 1642906, 214590): the Read tool shows only the first frame, so
   motion was judged from the trace's timing and change numbers. A frames folder for every gif would help.
5. **No place for helper scripts.** My write rights stop at items, traces and the report, so the tallies above were
   counted by hand from the 57 files (`aggregate.py --brief` confirmed all parse). A `research/feasibility-b/work/bot-NN/`
   folder would let a bot check its own numbers.
6. **The analyzer on UIs.** The `staves` hint fires on readout rows, digit stacks and parallel line bundles (215322,
   149863, 2844303, 1026202); on 1026202 a five-line bundle really is drawable with the `staff` generator, but
   elsewhere it is noise. A UI note in the manual ("staves on a screen = rows of text") would save the next bot a look.
7. **Screen photographs.** The manual has no worked finish for a monitor filmed in its housing (the commonest screen in
   this channel); the `crt` pass's parameters (lines, beam, bloom, mask, curve) are only in `library.mjs show`.
8. **One number per piece hides where the loss is.** An item that is 90 % photograph scores 15 even when its UI layer
   would be exact. A second field, the UI layer's own expected score, would let the integrator separate "the engine
   cannot" from "the content is absent".
9. The shared notes folder held only Section A's build notes; I did not read them (the brief forbids Section A).
