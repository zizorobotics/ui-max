# Section B research, bot 02: generators (2 of 2)

Slice `research/feasibility-b/slices/bot-02.json`: 50 items from the Are.na channel generators-h1p7uuqd1gu (48 videos,
1 gif, 1 link preview). One item file each in `research/feasibility-b/items/` (all 50, `"bot": 2`, `"section": "B"`;
`python research/feasibility-b/aggregate.py --brief` reads all of them, none unreadable), one trace
(`research/feasibility-b/traces/arena-32746311.json`, the only gif). Two to six sampled frames per video were read.
No GPU, no builds, nothing written outside my own files. 2026-11-09.

## Counts

| verdict | items | mean expected score |
|---|---|---|
| now | 0 | – |
| close | 14 | 64.4 |
| partly | 34 | 46.1 |
| not-yet | 2 | 32.0 |
| **all** | **50** | **50.7** |

Levels: inline 35, foundation 15 (no recipe, mix or values: nothing of Section B has a template yet). Confidence:
medium 44, low 6, high 0. People 5, a-like 1, off-target 0.

Per vibe (the draft's vocabulary): **panel & slider** 50 items (one also `phosphor text`: 41351498), 14 close, 34
partly, 2 not-yet, mean 50.7. The vibe does not discriminate inside this channel; the two splits below do.

Split by what the canvas does (my `vibe_new`, written in every item file):

| canvas kind | items | close | partly | not-yet | mean |
|---|---|---|---|---|---|
| type tool | 19 | 7 | 12 | 0 | 52.6 |
| pattern tool | 9 | 3 | 6 | 0 | 49.2 |
| image-to-marks | 8 | 0 | 8 | 0 | 44.0 |
| shader playground | 8 | 2 | 6 | 0 | 53.0 |
| brand tool | 5 | 2 | 2 | 1 | 57.4 |
| (app-workspace, no canvas kind) | 1 | 0 | 0 | 1 | 30 |

Split by the panel (bot 01's proposal, applied to my half; not written in the item files): **sketch panel** 35 items,
mean 50.9; **brand console** 13 items, mean 51.0; neither 2 (41018152 has no UI, 43374109 is InDesign).

### Why this slice lands near 50, not 0–20
Same reading as bot 01: these are code-art canvases in clean vector web panels. The canvases are flat shapes, gradients,
set type, mark lattices and one-formula shaders, which `shape`, `glyphs`, `strokes` and one `shader` system already
draw. What holds the scores down is the panel: 10–40 rows per tool placed box by box, about 8 points per item. Then
photographs or footage on a third of the items, stand-in faces on type up to 450 px, and the states a video steps
through. My scores assume a bot keys the two or three states the sampled frames show and generates the panel's shape
and glyph items from a measured table with a small script. A bot that places every widget by hand in 30 minutes lands
about 10 lower on the dense panels (35782285, 35782292, 40353119, 42287294, 43374107).

## Top gaps (items affected × points)

| rank | tag | items | points (sum) | kind | smallest addition |
|---|---|---|---|---|---|
| 1 | `slider-panel` | 42 | 353 | engine | a **panel system**: rows as data (folder, slider + value, number field, dropdown, toggle, checkbox, segmented control, button, swatch + hex, swatch grid, icon grid, gradient-stop bar, text block, colour-picker popup) on a row grid, values from drivers so knob and number move with the canvas. Its skins are data too: lil-gui / dat.GUI dark, ControlP5 (with its pixel face), native HTML form, light playground card, mono brutalist, brand card (colours, radius, font, row pitch). The same addition as bot 01's panel generator. |
| 2 | `photo-content` | 14 | 225 | content | stand-ins only (plus `video-footage` 20, `cover-art` 12, `model-content` 5: one item each). Four carry people: 41245786, 41392491, 42484660, 43374172 |
| 3 | `typeface-missing` | 31 | 119 | content | per-letter face choice by measured error (Arial, Segoe UI, Consolas, Bahnschrift cover most UI text). The costly ones are display faces set huge: 41018152 (Bricolage Grotesque), 40838601, 41833320 (a flared serif no installed face has). Add `arabic-type` 20 (35782293) and `modular-glyphs` 14 (38411291). |
| 4 | `layout-grid` | 10 | 80 | engine | a **layout system**: columns, rows, gutters, spans, nested cells; split points that ease and recurse (DIA's accordion 35782292, kielm's exponential grid 35782294, the stretch grid 35782286); cells become glyph boxes, shape items or image rects; text blocks that wrap |
| 5 | `window-chrome` | 19 | 53 | engine | presets as shape data: macOS window, Safari, Chrome, Arc, Windows 10, Windows Terminal tabs, the Finder open dialog, a TouchDesigner dialog, InDesign's workspace |
| 6 | `motion-fit` | 6 | 32 | analysis | analyze.py reads gifs and stills only. A frames-folder mode that tracks blobs and strips per frame would key tile waves, strip offsets and ball paths: 35782287, 41258134, 26800100, 26800088, 32746311, 43373876 |
| 7 | `gesture-paths` | 2 | 21 | content | a hand's drags place the canvas (26800072, 43374172): trace each ribbon or slice off the frames |
| 8 | `ascii-render` | 3 | 16 | engine | a document ascii step: cell size, tone steps (threshold, glyph, ink, paper), edge glyphs by gradient direction (40808895, 42287294, 42287296) |
| 9 | `projection-map` | 2 | 16 | engine | a raymarch or instances material that samples a layer through a second camera (DIA Mapping 35782285, 35782286) |
| 10 | `bitmap-font` | 4 | 15 | engine | small pixel faces at 1 : 1: ControlP5's labels (26800072), 4–6 px cell letters (40838548, 40838551), a terminal face on its cell pitch (41351498) |

One engine group spans several one-item tags: **marks on a lattice read from a layer**. It counts 14 items and 69
points: `ascii-render` 16, `field-marks` 13, `cell-raster` 11, `rounded-cells` 9, `weave-marks` 6, `tile-remap` 5,
`colour-halftone` 5, `run-bars` 4. Its smallest addition is an extension of `system/mark-grid`:
- the mark per cell chosen from tone steps (a glyph, a disc, a capsule, a stitch) with its own ink and paper;
- angle and scale per cell from formulas or a layer;
- stagger;
- marks that join inked neighbours (rounded cells, capsules);
- colour by band;
- edge marks.

It covers 35782287, 35782293, 35782295, 35782296, 40353119, 40808895, 40808896, 41351498, 41392491, 42287294, 42287296,
42287318, 42287320 and 42287323.

Single-item gaps, each with its addition in the item file:
- `png-glitch` 14 (41710864: PNG row filters carrying byte errors with wraparound; the `glitch` pass does not make the
  wrapped contour bands);
- `ornament-strokes` 10 (40478945: a flourish generator and a 4-fold mirror on strokes);
- `wave-field` 8 (40476223);
- `wall-mask-collide` 8 (41351498);
- `rect-growth` 8 (41018146);
- `page-of-text` 8 (43374109);
- `shatter-shards` 6 (26800078);
- `text-envelope` 6 (41833320);
- `readout-numbers` 6 (41351498);
- `waveform-scope` 6 (36018024);
- `glitch-content` 6 (41710864);
- `metaball-field` 4 (32746311);
- `textured-mesh` 4 (43374114);
- `menu-list` 3 (38411291);
- `japanese-type` 3 (17908611);
- `text-content` 3 (43374106);
- `gradient-space` 2 (26800082);
- `icon-content` 1 (17908611).

Not tagged but everywhere: 45 of the 48 videos step through several UI states (presets, re-throws, open folders, a
file dialog). Bot 01 coined `ui-state-timeline` for it; I folded its cost into each score and named the states frame by
frame in each note.

## Corrections to `docs/vibes-b.md`

1. **Split `panel & slider`; it covers all 50 items.** Two axes, both useful:
   - **By the panel**: bot 01's split, and I agree. **Sketch panel** (stock or bare widgets: lil-gui, dat.GUI,
     ControlP5, native inputs, Processing, a terminal, a studio's raw tool): 35782285, 35782286, 35782287, 35782292,
     35782293, 35782294, 35782295, 35782296, 40353119, 40353121, 40476223, 40808197, 40838548, 40838551, 40838601,
     41018146, 41018147, 41245786, 41253312, 41258134, 41351498, 17908611, 26800100, 26800097, 26800088, 26800072,
     32746311, 41710864, 42287294, 42287296, 42287318, 42287320, 42287323, 43374106, 43374172. **Brand console**
     (bespoke, polished, case-study films): 36018024, 38411291, 40478945, 40808895, 40808896, 41392491, 41833320,
     26800082, 26800078, 42484660, 43373876, 43374107, 43374114. Bot 01's half is mostly brand consoles and mine mostly
     sketch panels, so the channel splits about evenly.
   - **By the canvas**: my `vibe_new`, which decides which Section A atoms a build uses.
     - **type tool**: set type transformed by one process (stretched into cells, sliced, waved, tiled, projected,
       woven, glitched, dealt onto a grid). 19 items: 35782285, 35782286, 35782287, 35782292, 35782294, 35782295,
       35782296, 38411291, 40353119, 40353121, 40808197, 40838548, 40838551, 40838601, 41018152, 26800100, 41710864,
       41833320, 43373876. It uses glyphs, warp, shaders over a text layer: Section A's type as matter and flat
       editorial.
     - **pattern tool**: a rule or a brush fills the canvas with repeated primitives, crops or stamps on a grid or along
       drags. 9 items: 17908611, 40478945, 40808896, 41018146, 41018147, 41245786, 26800072, 42287320, 43374172. It uses
       shapes, strokes and pixels: flat editorial, noir line, pixel craft.
     - **image-to-marks**: an uploaded picture redrawn as cells, glyphs, dots, bars or stitches. 8 items: 35782293,
       40808895, 41392491, 42287294, 42287296, 42287318, 42287323, 43374106. It uses mark-grid, line-printer-map and
       pixels: 1-bit & stipple, pixel craft, type as matter.
     - **shader playground**: one formula, simulation or 3D render steered by the panel. 8 items: 36018024, 40476223,
       41253312, 41258134, 41351498, 26800097, 26800088, 43374114. It uses one shader system: colour bloom, op & warp.
     - **brand tool**: an identity's mark, pattern or cover generator. 5 items: 26800082, 26800078, 32746311, 42484660,
       43374107. It overlaps bot 01's brand console, so merge it there and keep four canvas kinds.

   Recommendation: the panel axis is the Section B vibe (the UI's feel); the canvas axis cuts the build lanes, each
   lane pairing one Section B panel skin with Section A atoms. This is bot 01's correction 3 (an `a_vibe` per
   generator) at a coarser grain.
2. **Rewrite the mechanics.** The panel is not always a column beside the canvas. It can be:
   - docked top right (lil-gui, dat.GUI: 35782285, 35782292, 32746311, 41253312);
   - a form sidebar (40353119, 40808895, 42287294, 41833320);
   - a strip along the bottom (26800078, 26800100);
   - floating cards (41018147, 43373876);
   - a text column in a terminal (41351498);
   - a few buttons only (40838601, 35782295).

   Drop "the drip-lobes feel": it names a Section A piece, and bot 01 found it fits sketch panels only. Add one line:
   the panel usually prints the canvas's exact parameters (hex colours, counts, angles), which makes these references
   unusually checkable.
3. **Window chrome belongs to generator-panel too.** 19 of my 50 are screen recordings inside OS or browser chrome:
   Safari, Chrome, Arc, macOS windows, Windows 10, Windows Terminal, TouchDesigner, InDesign, Finder dialogs. Add
   `window-chrome` to the family's mechanics and a screen word **`screen-recording`**: the cursor, the OS around the
   app, H.264 re-encoded at 480–900 px (26800088, 40808197). Bot 01's **`mockup`** screen word fits 41018146 (the
   tote photo), 41833320 (a window over a landscape), 42287318 (blurred crops round the window) and 43374114 (a
   mock-up tool).
4. **Proposed family `app-workspace`**: production software at work, the app's own chrome and documents rather than a
   panel made for the piece. One item here (43374109, an InDesign script run). TouchDesigner (26800097) and Windows
   Terminal (41351498) lean the same way but keep a generator canvas. If other channels have none, fold it into
   generator-panel.
5. **The a-like boundary.** 41018152 is a presentation slide around a type experiment, its menu hidden: no
   interface, so a-like (type as matter). I left its `vibe` as panel & slider because nothing else fits; read
   `a_vibe`.
6. **Link previews of a tool's own page are that interface**, as bot 01 found: 17908611 (the Sashiko generator page)
   is judged as generator-panel. Keep `off-target` for articles, shops and landing pages.
7. **Element and screen words.** Add: button, toggle, checkbox, field (text, number, hex), dropdown, tab, segmented
   control, colour-picker, swatch-grid, dial, progress, folder. I used most of them; the draft has no word for a
   button.
8. **People rule.** 42287320 is a blocky pictogram of a man walking a dog. I flagged it true by the letter of the
   rule; say whether pictograms count.
9. **Motion.** Bot 01's `state cut` (a preset or re-throw swaps the canvas at once) against `live` (continuous change
   under a slider) holds here as well. Most of my videos show both.

## Calibration candidates (no people)

18 items carry `calibration_candidate: true`. The five best for **panel & slider**:
- 26800082, RedRadix (74): one repeated gradient bar and a six-slider card, every value on its knob.
- 41253312, spiral playground (66): one formula, two printed hex colours, sixteen visible parameters.
- 35782285, DIA Mapping (42): the lil-gui archetype, a docked panel beside a live canvas. It scores low but is the
  most typical.
- 36018024, Forest Carbon (50): a whole designed app, for calibrating the layout system.
- 17908611, Sashiko (68): a still page, an exact rule-made canvas, a plain form column.

Alternates: 32746311 (Mouthwash, a gif with a trace), 35782287 (ControlP5), 43373876, 40838601.

Per canvas kind:
- **type tool**: 40838601 (70), 43373876 (66), 35782294 (60), 35782287 (60), 35782292 (48: the panel prints rows,
  columns, offsets, ease and four hex colours).
- **pattern tool**: 17908611 (68), 40808896 (62).
- **shader playground**: 41253312 (66), 41351498 (52, a text-mode tool), 36018024 (50).
- **brand tool**: 26800082 (74), 32746311 (66), 26800078 (58), 43374107 (55).
- **image-to-marks**: none is clean, since every one depends on a source picture. The best of the kind is 42287294
  (50: a 3D bell, step colours printed as hex).

Per panel skin:
- **sketch panel**: 35782285, 41253312, 35782287, 40838601, 41351498.
- **brand console**: 26800082, 36018024, 43373876, 40808896, 26800078.

## People, a-like, off-target

- **People (5)**: 41245786 (a painted portrait fills two collage cells), 41392491 (a comic face and a halftone
  portrait on the spreads), 42287320 (the pictogram, see correction 8), 42484660 (a person in headphones is the whole
  canvas), 43374172 (selfies in the photo slices). Left false: 43374114 (a line-scanned head on a book cover,
  abstract) and 42287296 (cartoon animal characters).
- **a-like (1)**: 41018152 (type as matter).
- **off-target**: none (see correction 6).
- Five generator items also carry an `a_vibe`: 41392491 (toner & grit), 41710864 (signal & glitch), 42287320,
  42287323 and 43374106 (pixel craft). It names the Section A lane whose atoms draw the canvas, not a family claim.

## Not-yet items

43374109 (30: someone else's publication, mostly photographs and pages of text); 42484660 (34: the photographed person
under every frame).

## What was unclear, wrong or missing

1. **Verdict against score.** Three items whose process is "close" scored 56–58; I set them partly by meaning, since a
   face or a capability is missing (35782295, 40808197, 26800088). I moved one 34 to not-yet (42484660). The brief
   could say: choose the verdict by its meaning first and let the band follow.
2. **`vibe_new` "with a one-line definition".** aggregate.py counts raw strings, so I wrote short names in the files and
   put the definitions here. The integrator may need to normalise across bots.
3. **The analyzer on UI.** The gif's trace (32746311) read the dat.GUI rows as 17 five-line staves and found a fan of
   converging lines: both are false positives. A UI mode would read rows of equal pitch, slider tracks and label boxes
   into a layout JSON: the analysis twin of `slider-panel`, as bot 01's layout reader is of `layout-grid`.
   analyze.py has no mp4 mode, so 48 of my 50 were judged by eye on their sampled frames.
4. **The manual does not say whether a `system/raymarch` material can sample an image or a layer.** The book
   mock-up (43374114) and the projection mapping (35782285, 35782286) both need it.
5. **Fields in documents.** A document cannot show a field's texture, so wave-field and fluid playgrounds (40476223,
   41351498) are code pieces. That works, but a "draw a field through a shade" system would keep them documents.
6. **No wrapped text.** Panels carry paragraphs (17908611, 43374106, 41710864, 43374114). `glyphs` fits a box per
   line; a text block with a width and a line height would set a paragraph in one item.
7. **Tiny UI type.** Panel labels are 5–10 px. The manual warns that a 6 px label from a 40 px font loses its thin
   strokes; most panels are made of such labels. A hinted small-text mode, or pixel faces for ControlP5, is wanted.
8. **Multi-state videos.** As bot 01 says, the brief does not say whether a video is scored over its whole length. I
   scored the states the frames show.
9. **Tallies.** No project folder may hold a bot's script and the guard keeps commands inside the project, so the
   counts are hand tallies. They were cross-checked with Grep (14 close, 2 not-yet, 19 type tool, the other kinds) and
   with aggregate.py --brief, which reads all 50 files.
10. **The shared notes folder** holds only Section A's notes; I did not read them.

## The 50 items

| id | piece | canvas kind | verdict | score | blocker |
|---|---|---|---|---|---|
| arena-35782285 | DIA Mapping (lil-gui) | type tool | partly | 42 | no panel system |
| arena-35782286 | DIA tools reel | type tool | partly | 38 | two tools in one montage |
| arena-35782287 | Processing tile 'A' (ControlP5) | type tool | close | 60 | per-tile displacement read off the video |
| arena-35782292 | DIA Accordion | type tool | partly | 48 | panel and the accordion's easing |
| arena-35782293 | Arabic calligraphy as bars | image-to-marks | partly | 45 | the calligraphy is content |
| arena-35782294 | kielm STG V.EXPOGRID | type tool | close | 60 | spacing function fitted from glyphs |
| arena-35782295 | woven type poster | type tool | partly | 56 | the thread colouring rule |
| arena-35782296 | Metaballs type (p5) | type tool | close | 62 | the field's falloff |
| arena-36018024 | Forest Carbon sound visualisation app | shader playground | partly | 50 | no layout system |
| arena-38411291 | Muse Group modular type | type tool | partly | 44 | the modular alphabet |
| arena-40353119 | Inscript Waterfall | type tool | partly | 50 | form sidebar, waterfall timing |
| arena-40353121 | Inscript Waterfall, photo fill | type tool | partly | 45 | the photograph in the dots |
| arena-40476223 | Indra's Net wave field | shader playground | partly | 44 | emergent simulation, 20-row card |
| arena-40478945 | Eternal Research ornament generator | pattern tool | partly | 40 | the ornament grammar |
| arena-40808197 | Sinus Gradient NIKE rows | type tool | partly | 58 | the stand-in face |
| arena-40808895 | Superhuman SUPERDOTS (ASCII) | image-to-marks | partly | 46 | the unknown source picture |
| arena-40808896 | Superhuman SUPERFLOW | pattern tool | close | 62 | flow formulas read off the marks |
| arena-40838548 | studiostudio grid poster (U) | type tool | partly | 48 | panel and cell letters |
| arena-40838551 | studiostudio grid poster (W) | type tool | partly | 48 | panel and cell letters |
| arena-40838601 | studiostudio ART.ENGLISH | type tool | close | 70 | the stand-in face |
| arena-41018146 | Horizontal and Vertical Growth + tote | pattern tool | partly | 38 | half the frame is a product photo |
| arena-41018147 | Circle Square Triangle | pattern tool | partly | 50 | the dark panel |
| arena-41018152 | Javathustra output slide (a-like) | type tool | close | 60 | the stand-in face |
| arena-41245786 | The Folded World collage | pattern tool | partly | 35 | other people's pictures, a portrait |
| arena-41253312 | spiral shader playground | shader playground | close | 66 | the panel |
| arena-41258134 | metaballs shader playground | shader playground | close | 62 | panel and the balls' paths |
| arena-41351498 | terminal fluid simulation | shader playground | partly | 52 | the emergent pour |
| arena-41392491 | Paper Halftone Dots launch film | image-to-marks | partly | 40 | screened pictures, with people |
| arena-17908611 | Hitomezashi Sashiko generator (link) | pattern tool | close | 68 | thirty text runs by hand |
| arena-26800100 | /GMW_1 type tunnel (ControlP5) | type tool | close | 62 | the walls' wobble |
| arena-26800097 | TouchDesigner GLSL Replicator | shader playground | partly | 42 | the photograph |
| arena-26800088 | gradient generator (Chrome) | shader playground | partly | 58 | the field's random folds |
| arena-26800082 | RedRadix mark generator | brand tool | close | 74 | the panel by hand |
| arena-26800078 | OneFootball pattern tool | brand tool | partly | 58 | the fracture's throw |
| arena-26800072 | Entropy Grower backgrounds | pattern tool | partly | 48 | the hand's drags |
| arena-32746311 | Mouthwash Brand.ai logo tool (gif) | brand tool | close | 66 | panel and the recorded mouse |
| arena-41710864 | png glitchy typewriter | type tool | partly | 38 | no PNG-glitch process |
| arena-41833320 | Huntington Expressive Type Generator | type tool | partly | 44 | landscape photo and brand face |
| arena-42287294 | ASCII tiles, 3D bell | image-to-marks | partly | 50 | sidebar and tile renderer |
| arena-42287296 | ASCII tiles, cartoon clip | image-to-marks | partly | 36 | the cartoon footage |
| arena-42287318 | Embroidery Type Tool Nro. 4 | image-to-marks | partly | 40 | the butterfly photograph |
| arena-42287320 | GRIDMETHOD drawing | pattern tool | close | 64 | the drawing is a hand's content |
| arena-42287323 | GRIDMETHOD image mode | image-to-marks | partly | 45 | the unknown source picture |
| arena-42484660 | MASSIVE Music generator | brand tool | not-yet | 34 | a photographed person |
| arena-43373876 | strip-shift type tool | type tool | close | 66 | the strips' offsets |
| arena-43374106 | Coding Hydraulic Tiles | image-to-marks | partly | 50 | the flower photographs |
| arena-43374107 | mlink Generative Tool | brand tool | partly | 55 | the long panel |
| arena-43374109 | InDesign script run (Tony Cokes book) | – (app-workspace) | not-yet | 30 | someone else's publication |
| arena-43374114 | book mock-up tool | shader playground | partly | 50 | cover art and sidebar |
| arena-43374172 | 365 Everyday | pattern tool | partly | 38 | personal photographs, selfies |
