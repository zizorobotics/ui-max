# Section B research, bot 10: Vectorheart, anime interfaces, unsecured CCTV, Tools for Generative Design

Bot 10, 2026-11-09. 55 items judged against the engine as it is (no builds, no GPU), one file each in
`research/feasibility-b/items/`. I ran 17 analyzer traces, one per gif, into `research/feasibility-b/traces/` (CPU only).
Stills got no trace because their judgement needed no number. The shell guard refused nothing.

## Verdicts and scores

| | items | now | close | partly | not-yet | mean expected |
|---|---|---|---|---|---|---|
| **all** | **55** | **2** | **12** | **32** | **9** | **48** |
| vector flash | 21 | 0 | 6 | 13 | 2 | 48 |
| drawn console | 12 | 1 | 4 | 4 | 3 | 49 |
| surveillance frame | 10 | 1 | 0 | 5 | 4 | 43 |
| panel & slider | 10 | 0 | 2 | 8 | 0 | 51 |
| menu grid | 1 | 0 | 0 | 1 | 0 | 45 |
| plot & schematic | 1 | 0 | 0 | 1 | 0 | 50 |

- **By channel:** Vectorheart 23 items, mean 48. Anime interfaces 12, mean 49. CCTV 10, mean 43. Tools for Generative
  Design 10, mean 51.
- **By family:** vector-y2k 14 (48), anime-screen 12 (49), cctv-osd 10 (43), generator-panel 10 (51), a-like 5 (48),
  game-menu 2 (37), plot-schematic 1 (50), off-target 1 (72).
- **Pyramid level:** foundation 32, inline 17, values 4, recipe 2.
- **Spread:** scores run from 22 to 85. Without the off-target page the mean is still 48.

**Why my mean is well above the 0–20 the user expects.** My slice is light on dense interfaces:

- 20 of the 23 Vectorheart items are flat-vector video posters (YouTube or Vimeo thumbnails, 480 px or smaller). Flat
  fills and set type are what the engine does best. A soft, small poster is also easier to match than the video it
  stands for.
- The anime boards are flat cels with bold type: exactly the brief's "may be close" case.
- Half the CCTV frames are mostly dark tone and noise.

Where my slice is a real interface, it lands lower:

- text-dense flash sites: 38–52
- the Sidonia medical display: 42
- dat.GUI and lil-gui tools: 40–50
- photographs under an OSD stamp: 22–35

Treat the poster scores as low to medium confidence. They judge a thumbnail, not the piece.

## Gaps, ranked by points lost across the slice

Points are summed over the items that list each tag.

| gap | items | points | kind | smallest addition |
|---|---|---|---|---|
| `photo-content` | 12 | 208 | content | Stand-in photos. Only tone-dominated frames (the night CCTV frames, the webcam blob) can be fitted. |
| `illustration-content` | 8 | 152 | content | Anime cels, flash mascots and drawn hardware are drawings. Trace the line art if the reference policy lends it. |
| `typeface-missing` | 14 | 73 | content | Arial Black, Bahnschrift, Consolas or Times stand-ins fitted by box. Custom wordmarks are authored as strokes. |
| `footage-under-ui` | 4 | 72 | content | Procedural stand-ins: a tunnel shader, a lattice, a ship, a race track. |
| `slider-panel` | 6 | 52 | engine | A **panel system**: rows as data (label, kind, value, min, max, folder) on a row grid. Themes: dat.GUI, lil-gui, p5 DOM, flat web, dark bar. Values drivable so the canvas reads them. |
| `icon-art` | 6 | 39 | content | Pictograms and small icons as shape paths, ideally a small ISO-signage set. |
| `layout-grid` | 8 | 36 | engine | A **layout system**: columns, rows, spans and alignment, plus row rules (heights as a function of the index, repetitions to fill a width). |
| `screen-finish` | 8 | 32 | engine | A **camera finish**: sensor gain noise with a row component, highlight clip and halo, chroma fringe, jpeg blocks. Also a painted-lamp glow and an LCD grid. |
| `readout-numbers` | 5 | 24 | engine | A readout element (driver → formatted number in a glyphs box), a seven-segment generator, and segmented bar meters. |
| `warp-match` | 3 | 24 | analysis | Fit the warp or reaction field on the CPU before a capture. |
| `perspective-layer` | 4 | 23 | engine | A four-corner (homography) option on the image system: anime screens seen at an angle. |
| `japanese-type` | 5 | 21 | content | CJK system faces (Yu Gothic, MS Gothic) through glyphs, if canvas reaches them. |
| `field-display` | 2 | 20 | engine | A document system that draws a reaction or automaton field through a palette. Today only a code piece can. |
| `window-chrome` | 6 | 19 | engine | A window element with OS and browser themes: macOS traffic lights, Chrome tab strip, flash-site frames. |
| `menu-list` | 3 | 18 | engine | Menu rows, button bars and card lists with a selected state. |
| `bitmap-font` | 6 | 17 | engine | An OSD font set at 1 : 1 (DVR and webcam faces, white with outline, black on a strip). |
| `fisheye-lens` | 2 | 11 | engine | Barrel or fisheye remap on a layer or the frame. |

Coined tags that appear once each, all at 15 points or fewer:

- `ribbon-sweep-3d`
- `outline-render` (toon edges for 3D)
- `row-stretch-type`
- `isometric-drawing`
- `voxel-noise`
- `glyph-erosion`
- `draw-on-ribbon`
- `transcription`
- `cel-paint`
- `offset-contours` (chamfered)
- `block-spread`
- `orbit-arcs`
- `material-match`
- `screen-recording`

`preview-only` (tool, 0 points) marks the **20 embeds and links of Vectorheart that we hold only as a poster**. It
counts them; it does not change their scores.

**The engine gaps, in order, for the designers:**

1. Panel system (`slider-panel`)
2. Layout system (`layout-grid`)
3. Camera finish (`screen-finish`)
4. Readouts and segment digits (`readout-numbers`)
5. Perspective layer (`perspective-layer`)

Field display, window chrome, menus and the OSD fonts follow.

## Corrections to `docs/vibes-b.md`

1. **vector flash covers two different things.** Split it:
   - *Flash sites* are interfaces: windowed stages, nav columns, 4–6 px pixel labels, custom wordmarks (12121731,
     12121734, 12122005, 12121893, 12121702).
   - *Motion-graphics posters* are video stills of flat vector forms with no interface. Most are a-like
     (12121655, 12122064, 12122026, 12121882, 12121845, 12121992).

   Keygen installers (12122092) belong next to player skins: themed bitmap art under a few hotspots.
2. **Add an `infographic` family or vibe:** isometric explanatory drawings with numbered markers, a callout list, a
   title band and an inset map, flat shaded (12122006 Röyksopp *Remind Me*, partly 12122049). plot-schematic is the
   nearest family, but the feel is narrative and warm, not plotted.
3. **game-menu needs a `play hud` vibe:** readouts and bars pinned to the corners over a live 3D scene, between cockpit
   readout and menu grid (12121766 Wipeout 3). The menu itself (12122088) is menu grid as written.
4. **drawn console should separate two cases:**
   - *UI is the frame* builds close: MAGI 26897801, countdown 26897796, alert 10515761, lamp wall 10515590, instrument
     board 10515684.
   - *UI over a cel* caps on drawing: 26897802, 10515613, 10515588, 26897806, and 10515721's foreground.

   Modern digital anime composites (10515761, 10515618, 10515721) are not "drawn". Use film-composite, or add a screen
   word `digital-cel`.
5. **cctv-osd changes:**
   - No screen word fits a webcam frame: add `camera` (sensor noise, blown highlights, demosaic fringe, compression).
   - Add elements `osd`, `privacy-mask` (26465627), `ptz-pad` and `zone-box` (viewer overlays, 26121273).
   - Error placeholders (26013520 *No Images!*) belong here too.
6. **generator-panel spans panel-first and canvas-first.**
   - *Panel-first* tools put whole control columns in view: 9600275, 9602123, 9602191, 9601857, 6479956.
   - *Canvas-first* tools show a few bare sliders or a palette over kinetic type: 9600294, 9601242, 9602196.
   - It also covers button palettes (4106768 Sandspiel), so the definition should say *sliders, buttons, fields and
     swatches*.

   I kept all three canvas-first items in generator-panel and named the canvas's Section A vibe in `a_vibe` for the
   build lane.
7. **Elements to add:** button, checkbox, textarea, toggle, field, segment-digits, stat-bar, hex-grid.

## Calibration candidates (no people)

**drawn console** (five):

| item | score | what it is |
|---|---|---|
| `arena-10515761` | 82 | SIMULATION TERMINATED: one bar, one line of caps, grain. The floor. |
| `arena-26897801` | 66 | MAGI: three flat inks, labelled panels, readout lines, a block takeover. |
| `arena-10515590` | 66 | Lamp wall: a straight-on panel grid, blink table, glows. |
| `arena-26897796` | 60 | Activity-time countdown: segment digits, plates, hazard stripes, tilted. |
| `arena-10515684` | 60 | Instrument board: four traces, radar, fan scope, keys. |

**surveillance frame** (only three qualify):

| item | score | what it is |
|---|---|---|
| `arena-26013520` | 85 | *No Images!* placeholder. |
| `arena-26013522` | 56 | Night gain noise, clipped lights, OSD strip. |
| `arena-26465534` | 55 | Night dome rim, lamp, one OSD line. |

`arena-26013351` (55, an LED billboard in a camera) is an alternate if a screen-in-camera reference is wanted.

**panel & slider** (five):

| item | score | what it is |
|---|---|---|
| `arena-9600275` | 44 | The `$` block-letter tool: the archetype of the vibe. |
| `arena-9602123` | 40 | Superposition: a dat.GUI column with every value legible. |
| `arena-9601857` | 62 | Post-Space: its slider bar prints the parameters. |
| `arena-9601218` | 50 | Space Type Generator: p5 sliders over a wave of type. |
| `arena-6479956` | 68 | Typephase: flat web controls. |

`arena-9602191` (52, drip-lobes, the vibe's own example) is an alternate. It is also a Section A reference.

**menu grid:** `arena-12122088` (45, the Wipeout HD ship select).

**vector flash:** none. Every candidate is a soft 480 px poster. With real frames, the flash sites 12121731, 12121734
and 12122005 would be the ones.

## People, a-like, off-target

People (5):

| item | who |
|---|---|
| `arena-12121894` | GMUNK's cartoon woman |
| `arena-26897776` | Wireframe body scan: a figure, not a portrait |
| `arena-10515721` | Sidonia: the foreground head takes a third of the frame. Cropped to the display, it would be a candidate. |
| `arena-10515613` | Eye close-up |
| `arena-10515588` | Akira bike rider |

Hands on a console (26897802) and a masked pilot photo in a keygen corner (12122092) are marked false.

A-like (5):

| item | what it is | Section A vibe |
|---|---|---|
| `arena-12121845` | Gantz Graf machine | chrome & bevel |
| `arena-12121992` | DEFORMAT type frame | flat editorial |
| `arena-12122100` | Heat Sensor sleeve | op & warp |
| `arena-12122101` | MTV illustration | flat editorial |
| `arena-12122104` | Computerlove block-letter poster | type as matter |

Off-target (1): `arena-12122028`, Joshua Davis's archive page for praystation (the flash piece itself is not stored).

## What was unclear, wrong or missing

- **Embeds are posters.** Vectorheart is 19 embeds and 1 link out of 23. The brief does not say whether the score is
  for the poster or the video. I scored the poster and tagged `preview-only`. Fetching the videos into `frames/`
  would change these scores.
- **The link rule misfires on Phase.** "A link preview is off-target" is wrong for `arena-6479956`: its preview is the
  tool itself, so I judged it on-target and said so in its notes.
- **Gif timing trap.** 10515590 and 10515588 have 10 ms frames, so analyze.py reports `fps_est` 100. Browsers play
  such frames at 100 ms, so the build fps is 10. The manual's timing section does not mention this clamp.
- **Sections overlap.** Three Tools items are Section A references the manual names: THIS & THEN (`system/ribbon`, 48),
  Yep. Okay! (`letters-yep-okay`, 45) and the audio visualizer (`chroma-field/9602191-drip-lobes`). I used only the
  manual's numbers and read nothing of Section A. The integrator should decide which section owns them.
- **Field conventions.**
  - The brief's `start_from` example uses bare names, while library ids carry `templates/` and `plugins/`. I used bare
    template names and full plugin ids.
  - The brief does not say what `vibe` should hold on an a-like item. I gave the nearest B vibe.
  - I also filled `a_vibe` on three canvas-first generator items. The aggregator only reads it on a-like items, so it
    is harmless there.
- **Missing from the manual.**
  - **Perspective placement.** The image system has rotate, scale and shear only, yet anime and FUI boards are often
    seen at an angle.
  - **CJK fonts.** The font list does not say whether glyphs can reach a CJK face.
  - **Field display.** A document cannot display a reaction or automaton field, which rules out two generator canvases
    as data.
- **Screen words.** None fits a webcam or IP-camera frame (see correction 5).
