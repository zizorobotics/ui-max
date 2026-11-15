# Section B feasibility, bot 09: sci-fi-hud and cyber interfaces and lines

Research bot 09, 2026-11-09. I judged all 55 items of `slices/bot-09.json` (29 sci-fi-hud, 26 cyber interfaces and
lines) against the engine as it is, by eye, after the brief, `docs/vibes-b.md`, the manual sections it names, the
library list and searches, and both contact sheets. I ran `tools/analyze.py` on all 32 gifs (traces in
`traces/arena-<id>.json`) and on no stills. No GPU tool, no browser, no web. No command was refused. One file per item
in `items/`; `"section": "B"`, `"bot": 9` on each.

## Counts

| verdict | items | share |
|---|---|---|
| now | 5 | 9 % |
| close | 7 | 13 % |
| partly | 32 | 58 % |
| not-yet | 11 | 20 % |

**Mean expected score 46.5** (sci-fi-hud 44.7, cyber interfaces and lines 48.6). **Interface items alone (without the
10 a-like and 3 off-target items): 45.** The highest rung that covers each one: foundation 37, inline 11, values 6, mix 1.

This is well above the 0–20 the user expects for Section B, and it is honest for this slice. These two channels are
mostly **line art**: wireframes, perspective grids, contour maps, plates and plots. The strokes system already does
those exactly (pixel-exact coverage, world-space wire, rays, circles, dashes, and single-stroke letters for vector
fonts). Ten items are Section A pieces in disguise (mean 63). The things the user is right about are here too, but they
cost points, not whole items:
- no layout system
- no HUD symbology
- no readouts
- no contour or surface generators
- the content under the interface (footage, painted backgrounds, cels, faces)

Bitmap type at 1 : 1 and lists barely occur in this slice. Few pieces depend on them.

By family:

| family | items | mean |
|---|---|---|
| anime-screen | 21 | 42.6 |
| film-fui | 11 | 42.5 |
| a-like | 10 | 62.8 |
| cyber-wire | 4 | 64.3 |
| off-target | 3 | 14.0 |
| plot-schematic | 2 | 47.5 |
| vector-y2k, game-menu, terminal-dos, hud-cockpit | 1 each | 55, 35, 40, 45 |

## By vibe (the first vibe of each item)

| vibe | items | now | close | partly | not-yet | mean | mean without a-like / off-target |
|---|---|---|---|---|---|---|---|
| drawn console | 11 | 0 | 1 | 8 | 2 | 40.6 | 40.6 |
| plot & schematic | 9 | 3 | 2 | 4 | 0 | 63.8 | 48.3 (4) |
| wireframe cyber | 9 | 2 | 2 | 4 | 1 | 60.1 | 60.1 (7) |
| cockpit readout | 8 | 0 | 0 | 4 | 4 | 29.0 | 34.2 (6) |
| war room | 7 | 0 | 0 | 6 | 1 | 40.7 | 45.0 (6) |
| hologram glow | 5 | 0 | 0 | 2 | 3 | 33.8 | 35.7 (3) |
| phosphor text | 3 | 0 | 2 | 1 | 0 | 56.7 | 52.5 (2) |
| menu grid | 2 | 0 | 0 | 2 | 0 | 42.5 | 42.5 |
| vector flash | 1 | 0 | 0 | 1 | 0 | 55 | 55 |

The vibes split cleanly by what carries them:
- **Wireframe cyber is the readiest** (10293825, a two-point perspective grid, is two `rays` items at 92; the EVA
  swept tubes 62; an 80s CG flythrough 60).
- **Cockpit readout is the poorest.** Every real HUD here sits on footage or a painting (`footage-under-ui`), and the
  symbology itself has no generator.
- **Hologram glow** loses to faces and to the plane-in-space shot.

## Gaps, ranked by points lost across the slice (items × points)

| gap | items | points | kind | the smallest addition |
|---|---|---|---|---|
| `footage-under-ui` | 9 | 265 | content | none: stand-ins (sets, props, paintings, broadcast video); the HUD alone is a 70+ piece |
| `photo-content` | 5 | 200 | content | none: faces, drawn people, a car interior |
| `text-content` | 11 | 66 | content | transcribe from the clearest frame; counters and codes follow formulas |
| `trace-to-strokes` | 7 | 66 | content | `tools/trace.py` on the clearest frame (figures, emblems, formulas, silhouettes) |
| `layout-grid` | 11 | 61 | engine | a layout system: columns, rows and anchors that shapes and glyphs snap to; row templates repeated from a table; callouts (a box anchored to a point by a leader) |
| `reticle-ladder` | 8 | 57 | engine | a hud generator: tapes, ladders, numbered tick scales, reticles and brackets, dials with needles, compass roses, horizon balls, target boxes from tracked points, in 2D or world space |
| `surface-plot` | 5 | 52 | engine | a heightfield / sweep generator: z = f(x, y) or a section swept along a path, drawn as wire, contour slices or striped surface under the document camera |
| `typeface-missing` | 12 | 46 | content | squared techno faces, condensed DIN caps, dot-screened serifs; stand-ins exist (Bahnschrift, Arial Narrow, Times) |
| `map-graticule` | 5 | 46 | engine | a strokes generator `contour` (iso-lines of a field layer or formula) and a map generator (bundled low-res coastlines, rivers, borders in a projection) |
| `texture-kind` | 4 | 45 | content / analysis | the gif's own field: read edges or levels off the frames (dash-fray's way) |
| `cel-trace` | 2 | 40 | tool | segment a flat-colour cel into colour regions (shape polygons) plus its ink lines (strokes) |
| `tiny-writing` | 8 | 36 | content | stand-ins at measured boxes |
| `screen-in-space` | 4 | 36 | engine | an image-system `plane` mode (a layer on a 3D quad through the document camera) plus a depth-of-field blur by distance |
| `simulation-field` | 2 | 27 | analysis | fit a field to traced contours, or invert a colour map through its own colour bar |
| `mesh-content` | 2 | 25 | content | load a mesh file (OBJ, GLB) into bakeSDF or instances from a document |
| `data-charts` | 5 | 24 | engine | a chart generator: radar, pie and ring dials, line-with-nodes, bar rows, stream bands, axes with tick labels and a colour bar, from tables |
| `build-on` | 5 | 22 | engine | a `sequence` driver: element ids with start times that set visible, trim and slide together; type-on in reading order with a cursor |
| `readout-numbers` | 4 | 19 | engine | a readout driver: a formatted number (`+ 00000000`, `00:00:000`) written into a glyphs item each frame |

Smaller, one or two items each:
- `japanese-type` 12: confirm a CJK system face in glyphs
- `window-chrome` 12
- `menu-list` 13
- `screen-finish` 10: a "monitor" finish (scanlines, mask, soft glow) and a "capture" finish (composite blur, chroma smear)
- `bitmap-font` 10
- `waveform-scope` 10
- `schematic-wires` 8: nodes on a grid and orthogonal wires between named ports
- `segment-display` 6
- `pattern-fill` 7: shape fill from `<pattern>`
- `gif-palette` 4: a k-means palette with Floyd–Steinberg, as gif encoders do
- also: `silhouette-fit`, `camera-solve`, `unseen-frames`, `field-lines` (warp with a pinch), `double-stroke`,
  `text-on-path`, `chroma-fringe`, `relief-lamps`, `paint-texture`, `page-fold`, `flat-solids`, `ascii-doc`

**The engine additions that pay most here, in order:**
1. **layout-grid**
2. **reticle-ladder** (a hud generator)
3. **surface-plot** (heightfields and sweeps as lines)
4. **contour and map generators**
5. **screen-in-space**

The first two are the brief's own guesses. The third and fourth are new: this slice's line art needs generators for
*fields seen as lines*, which nothing in the library has. Today a bot hand-writes those as inline shaders or as paths
from a script.

What already carries this slice (worth keeping in the manual's Section B notes):
- strokes in world space (wire globes, laser grids, receding ladders)
- `rays` and convergence (perspective grids)
- the strokes `text` generator's architect style (the single-stroke labels of WarGames-era vector displays)
- glyphs fitted to measured boxes
- `pixels` with frames (exact transcription of a pixel gif)
- `warp` (lines bending round a moving pinch)
- `gradientMap` thermal and quantize (false-colour and posterized displays)
- `vhs` (taped early CG)
- the **dash-fray** template, whose own kind recurs here almost unchanged (arena-1513761)

## Corrections to `docs/vibes-b.md`

1. **Split drawn console. Add the vibe `cel monitor`:** a 90s anime's computer screen, CG panels and typeset tables
   composited onto the cel (bevelled frames, 3D surface plots, bar charts, dense small text, big digits, film grain or a
   fine screen texture). Quieter and denser than drawn console's urgent flat alert boards. Items: 185120, 3628090,
   3628092, 3628088, 204126 (Ghost in the Shell and kin).
2. **Add the vibe `hairline build`, or name it as war room's motion variant:** one-hue hairlines on black (rings with
   ticks, small panels of waveforms and labels, leader lines and slack curves) that build on piece by piece round a
   centre. No footage, no glow: the FUI-reel look. Item: 193905 (and the dot-grid screens inside the BLIND page,
   809380).
3. **The plot-schematic family against the brief's a-like rule.**
   - The conflict: the draft lists "Chladni and world-line diagrams" under plot-schematic, but the brief sends prints
     with no interface to a-like. I followed the brief: Chladni (883069), the world-line (1180204), a compass
     construction (1686895), hand-drawn set diagrams (1323144) and Walter Russell's plate (1704092) are a-like, with
     noir line or paper & ink in `a_vibe`. They score 60–85 today by Section A's plate method.
   - My proposal: plot-schematic keeps charts and plots with interface traits (axes, legends, declared grids, labels
     as data). That is OMA's peak-hours chart (507155) and a matplotlib frame (218247).
4. **anime-screen is a medium, not a look.** Its 21 items here spread over six vibes, and most of them carry cel
   content (drawn props, painted backgrounds, drawn people). Keep the family, but add `cel` to the elements and the
   screen words, and plan the cel-trace tool for it.
5. **`vector-y2k` / vector flash: a calm variant.** 294416 is a flat duotone brand ident in FUI dress (panels, a wide
   techno face typed on, a logo written on). I filed it under vector flash with the proposal `flat motion ident`; merge
   it into vector flash unless other bots see more broadcast packages.
6. **New elements for the list:**
   - `callout`: a label or box on a leader to a point (26897779, 3628092, 3628088, 193905)
   - `scale`: a numbered tick scale, distinct from a moving tape (16612210, 9471429, 10515493, 10515546)
   - `chart`: radar, pie, line, stream (740393, 507155, 10515469)
   - `schematic`: nodes and wires (10515532)
   - `timecode`
   - `cel`
7. **New screen words:** `cel`, `tape` (videotape: 1599508), `gif-dither` (the encoder's palette dither: 10515607).
8. **cyber-wire also holds prints.** The CD inlay (591296), the disc (776010) and a bare perspective grid (10293825) are
   not interfaces but are cyber-wire's own motifs. I kept them there. Say so in the family's definition, or send them
   to a-like.

## Calibration candidates (no people), up to five per vibe

- **wireframe cyber**:
  - 10293825 (92): two-point perspective grid
  - 16612210 (62): EVA swept wire tubes on a scale
  - 1599508 (60): 80s CG flythrough off tape
  - 591296 (55): CD inlay wire surface
  - 740739 (52): The Martian terrain slices
  - also 776010, 10515573
- **drawn console**:
  - 26897791 (62): anime chevron board with codes
  - 4501383 (52): Evangelion contour map
  - 10515532 (50): power-unit schematic
  - 10515493 (50): AT-field phase plot
  - 26897779 (45): Gunbuster wire globe with callouts
- **war room**:
  - 3628090 (48): GITS codon-table screen
  - 740395 (45): Mazer Rackham HUD text
  - 193905 (45): hairline build
  - 1992136 (42): WarGames big boards; calibrate on one panel
- **cockpit readout**:
  - 153744 (45): flat-vector cockpit sheet, the best test for a hud generator
  - 9471429 (35): Evangelion scope
  - 10515546 (35): anime gun-camera tapes
  - the last two over paintings
- **phosphor text**:
  - 204126 (65): GITS digit wall
  - 2868004 (40): ASCII video
- **hologram glow**: 740834 (50): Simian data forms
- **menu grid**: 740393 (50): Ender's Game scoreboard
- **plot & schematic**: 507155 (45): OMA peak hours
- **vector flash**: 294416 (55): FH4 BIOS ident

## People, a-like, off-target

**People (6):**
- 254193: an anime woman under a wire scan
- 769279: face fragments
- 1471026: a bald mannequin bust with contours
- 6840231: a drawn nude in thermal colours
- 5740252: a face scan
- 4340703: Michelangelo's David as pixels

The bust and the statue are my call (see below).

**a-like (10):**
- 769279: colour bloom
- 1323144: paper & ink
- 883069: noir line
- 1104661: scan & relief
- 1180204: noir line
- 1686895: noir line
- 1471026: op & warp
- 1704092: paper & ink
- 4340703: pixel craft
- 1513761: signal & glitch

**Off-target (3):**
- 809380: BLIND's Rogue One page, a link preview
- 919541: a photograph of an 80s concept car's dashboard
- 158394: a browser screenshot of an F1 broadcast

## What was unclear, wrong or missing

1. **a-like against plot-schematic** (above): the brief and `docs/vibes-b.md` disagree on diagram plates.
2. **`vibe` for a-like and off-target items is not specified.** I gave each the nearest Section B vibe, as the brief says
   for anything else. That puts them in the per-vibe means: the aggregator should read means by family, or skip a-like
   and off-target in its by-vibe table. My table above shows both.
3. **Frame samples.** Nine gifs had one sampled frame or none: 185120, 769279, 1104661, 26897779, 10515532, 26911932,
   182175, 10515573 (none: judged from the original), 1180204 (a still gif). Their motion is the trace's word, not my
   eye's. Several of the "what moves" notes are therefore low confidence.
4. **The manual is silent on three things that exist** in `lib/engine/text.js`:
   - `asciiPass` and `glyphAtlas` (luma per cell to a glyph: the ASCII video 2868004 is that pass, but only in a code
     piece)
   - `textTexture({ pixelated })`, which hardens canvas text to one bit (a crude bitmap look)
   - `DISPLAY_FONTS` and `fontAvailable()`, which name Agency FB, Bebas Neue and Eurostile as worth trying
   The manual's font list has no CJK face and no squared techno face. Section B needs one definitive list of what
   loads, CJK included, before `typeface-missing` and `japanese-type` can be judged exactly.
5. **The analyzer misreads interfaces.**
   - the `staves` hint fires on stacked rules (294416)
   - `motion_type` says flow for type-ons and cuts (294416, 182174), rotate for a scroll (26897791), still for a type-on
     (740395)
   - A Section B analyzer wants: cut detection between frames, scroll speed per layer, text-line boxes, rule and box
     detection, and the palette per element.
6. **People rule:** statues and mannequin heads are not covered. I marked both true; the user may disagree.
7. **Collages and link previews.** A collage of six stills (1992136) and a web page of three stills (809380) were scored
   as whole pictures. Calibrate on one panel.
8. **The three Ghost in the Shell gifs** (3628088, 3628090, 3628092) are one scene: build them as one piece with three
   cuts.
