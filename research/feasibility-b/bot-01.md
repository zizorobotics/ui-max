# Section B research, bot 01: generators (1 of 2)

Slice `research/feasibility-b/slices/bot-01.json`: 50 items from the Are.na channel generators-h1p7uuqd1gu (41 videos,
3 gifs, 1 still, 5 link previews). One item file each in `research/feasibility-b/items/`
(all 50 written, `"bot": 1`, `"section": "B"`, checked for comma and quote slips), traces for the three gifs in
`research/feasibility-b/traces/`. No GPU, no builds, no edits outside my own files. 2026-11-09.

## Counts

| verdict | items | mean expected score |
|---|---|---|
| now | 0 | – |
| close | 18 | 65.4 |
| partly | 29 | 47.4 |
| not-yet | 3 | 23.7 |
| **all** | **50** | **52.4** |

Levels: foundation 27, inline 23 (no recipe, mix or values: nothing of Section B has a template yet). Confidence: medium
43, low 7, high 0. Traces used: 3 (the gifs); analyze.py reads gifs and stills, not mp4, so the videos were judged on
their sampled frames by eye.

Per vibe (the draft's vocabulary):

| vibe | items | close | partly | not-yet | mean |
|---|---|---|---|---|---|
| panel & slider | 49 | 18 | 28 | 3 | 52.5 |
| live (motion, on the videos and gifs) | 41 | 17 | 22 | 2 | 53.5 |
| a-like, type as matter | 1 | 0 | 1 | 0 | 48 |

Per vibe as I propose to split it (below): **sketch panel** 15 items, mean 49.7; **brand console** 34 items, mean
53.8; the four **brand-reel** items inside them average 29.

### Why this slice lands near 50, not 0–20
The user's 0–20 expectation fits the screens Section B is known for (bitmap type at 1 : 1, HUD symbology, CRT finish,
footage). The generator channel is something else: clean vector web panels in grotesk or system faces (Arial and Segoe
UI are close stand-ins at 10–20 px), no bitmap fonts (one exception, ControlP5), no screen finish, and canvases of flat
geometry, gradients and type that `shape`, `strokes`, `glyphs` and one `shader` system already draw well. What caps
them is authoring time (40–110 widgets per panel, placed box by box), the tools' states over a video, brand typefaces,
and the photographs a third of them carry. My numbers assume a bot turns `tools/boxes.py` output into glyph and shape
data with a small script, as Section A's caption.py did; a bot that places boxes by hand in 30 minutes lands about 10
lower on the dense panels (24442710, 24442688, 24442722, 24442840, 24442720).

## Top gaps (items affected × points)

| rank | tag | items | points (sum) | kind | smallest addition |
|---|---|---|---|---|---|
| 1 | `slider-panel` | 45 | 249 | engine | a **panel generator**: rows from a list (header, slider + value box, interval slider, number field, dropdown, toggle, checkbox, segmented buttons, swatch grid, gradient swatch, icon tile, list row, button, scrubber), drawn as shapes and glyphs, values from drivers, with **skins**: Tweakpane, dat.GUI, ControlP5, native browser, Storybook controls, Adobe panel, and a bespoke skin (colours, radii, fonts, row pitch) |
| 2 | `photo-content` + `footage-under-ui` | 11 + 2 | 191 + 43 | content | stand-in photographs and clips only; four of the eleven are device or hands shots around the tool (brand-reel, below) |
| 3 | `typeface-missing` | 28 | 160 | content | per-glyph face choice by measured error for UI text (cheap: most is Arial-close); the expensive ones are brand display faces (Cohere 24442718, SF Symphony 24442739 and 24442742, EX Abstract 24946212 = 40 points alone): a variable-font loader for glyphs when a face is provided, else traced masks if the reference policy allows |
| 4 | `layout-grid` | 27 | 141 | engine | a **layout system** the panel generator stands on: a panel rect, columns, row pitch, gutters, sections with rules, label-left / control-right or label-over-control rows, anchored children; plus cell splitting and text flow for the canvases (Cohere 24442718 and 24442719) |
| 5 | `ui-state-timeline` | 13 | 79 | engine + analysis | a states list on the layout (each state's values, open rows, presets) with keyed transitions and a scripted cursor; and an analysis step that reads each state's values off the frames |
| 6 | `trace-to-strokes` | 10 | 68 | content | centre lines of the brand's own letters and paths traced from one frame per state (tools/trace.py) |
| 7 | `window-chrome` | 10 | 35 | engine | window-chrome presets as data: Safari, Chrome, macOS menu bar, Windows 10, Adobe panel, plus a flat device frame |
| 8 | `type-on-path` | 5 | 35 | engine | set type along a circle, a spiral, an isometric face or a 3D surface as one declaration (glyphs with a path, an affine, or a surface) |
| 9 | `icon-art` | 3 | 26 | content | traced pictograms and badge sets kept as icon data |
| 10 | `ribbon-twist` | 2 | 20 | engine | dashes of a wide pen turned about the path tangent, colour by face (Rio 24442725, 24442726) |

Panel work together (`slider-panel` + `layout-grid`) is 390 points over 47 of 50 items: the one engine addition that
moves this channel. Smaller engine gaps, one item each unless noted: `screen-perspective` (2: a four-corner homography
on the image system), `variable-type` (3), `ui-icons` (6, content), `soft-cells` 15 + `depth-of-field` 5 (24442720),
`glyph-outline-morph` 12 (35710795), `tangent-belt` 8 (24442722), `type-mosaic` 8 (27193681), `paper-curl` 8
(34097674), `lathe-wire` 6 (18468936), `voronoi-cells` 6 (35710798), `marks-along-path` 5 (24442749), `reeded-glass`
5 (24442728), `gradient-drag` 5 (24640222), `bitmap-patterns` 4 (4902946), `barcode-screen` 4 (27812493),
`hex-halftone` 3 (12425686), `bitmap-font` 10 (24442983, the one ControlP5 face), `waveform-scope` 4 (24442710),
`tiny-writing` 2 items.

New tags I coined, for the integrator to merge across bots: `ui-state-timeline` (a tool's states over a video: values,
open rows, gestures, re-throws), `ui-icons` (small UI icons as svg paths), `icon-art` (larger brand pictograms and
badges), `type-on-path`, `variable-type` (per-glyph font axes), `screen-perspective` (a flat UI or layer on a tilted
quad), `ribbon-twist`, and the one-item process tags above.

## Corrections to `docs/vibes-b.md`

1. **Split `panel & slider`** (49 of 50 items here, so it does not discriminate). The feel divides by the widgets:
   - **sketch panel**: stock widgets (Tweakpane, dat.GUI, ControlP5, p5 DOM, native range and radio inputs, Storybook
     controls, an app's own panel), small system or mono labels, a bare canvas: the raw creative-coding tool, closest
     to the user's grungy taste. Ids: 24442983, 24442715, 24442713, 34097674, 12425686, 18468936, 4864654, 31692680,
     24443107, 35710795, 24656042, 24449720, 24946212, 4902946, 4902956.
   - **brand console**: bespoke, polished brand-identity tools in case-study films (rounded cards, brand faces, presets,
     export buttons). Ids: the other 34 panel items (Cohere 24442718/19/20, AtkinsRéalis 24442688, SEA 33550051, QIMR
     35710798, NHM 24442840, V&A 34657460, Elica 35009514, Hongkong Land 35314499, Slug Club 24442727, MassArt
     29214479, Lobe 24442712, Philharmonie 24442710, Forskningsrådet 24442722, covariantflow 24442809, Quilt 29214492,
     AliExpress 27241688, OSESP 31692681 …).
   The draft's "drip-lobes feel" describes the sketch panels only; this channel is mostly brand consoles.
2. **Add family `brand-reel`** (or at least a screen word `mockup`): the tool filmed or rendered on a laptop, tablet or
   monitor, or laid over a photograph of hands. Ids: 24442713, 24442726, 32790926, 34097674 (mean 29: the device shot
   caps them, not the UI). The flat vector laptop of 34657460 and the drawn browser mocks of 24442710, 24442712,
   24442723, 24442736, 24442809 want the screen word `mockup`, not `photo-of-screen`.
3. **Give every generator item an `a_vibe` for its canvas.** A generator panel is a Section B frame around a Section A
   piece, so the build splits in two lanes: the panel (layout + widgets) and the canvas (Section A templates). My
   reading of the canvases (all 50): type as matter 24442725, 24442726, 24442739, 24442742, 24449720, 24442749,
   31692680, 24598218, 29214492, 4864654, 35710795, 24946212, 24442709, 27193679, 32790926; flat editorial 24442718,
   24442719, 24442727, 24656042, 34657460, 35314499, 24442715, 24442713, 27241688, 35710798, 24442983, 24443107,
   4902956; op & warp 33550051, 24442688, 24442840, 24442710, 24442723; colour bloom 24442809, 24640222, 35009514,
   31692681, 24442720, 24442736; noir line 18468936, 24442712, 29214479, 24442722; 1-bit & stipple 12425686, 4902946,
   27812493; signal & glitch 27193681, 24442728; chrome & bevel 24442690; scan & relief 34097674. (I filled `a_vibe`
   in the item files only where the canvas is the subject: 24442725, 24946212, 35710795.)
4. **Link previews of a tool's own page are that interface, not off-target.** 12425686, 18468936, 4902956, 4902946,
   4864654 are screenshots of the generator UIs themselves; I judged them as generator-panel and said so in each note.
   Keep `off-target` for previews of articles, shops and landing pages.
5. **Elements to add**: button, toggle, checkbox, field (text or number input), dropdown, tab, stepper, scrubber
   (timeline), plus hatch for line-screen fills. The draft has no word for a button.
6. **Motion**: `live` sits on 41 of 50; add **state cut** for a preset click or re-throw that swaps the canvas at once
   (24442739, 35710798, 24442718, 27241688), keeping `live` for continuous change while a slider is dragged
   (33550051, 24442809, 35009514).

## Calibration candidates (five best)

- **brand console**: 35710798 QIMR Voronoi cells (three sliders that are the drawing's parameters, exact two-colour
  geometry), 33550051 SEA brackets (nine sliders, stepped ramp), 24442809 covariantflow (the Advanced tab names the
  shader's own parameters), 35009514 Elica (one shader over a measurable grid), 24442710 Philharmonie (the archetype:
  canvas between two control panels). Alternates: 24442719, 35314499, 24442727.
- **sketch panel**: 24442983 Quantile (ControlP5 beside a mark field), 24442715 Stern Grove B (Tweakpane beside an
  exact emblem), 18468936 vase (native sliders beside a wire mesh), 4864654 Space Type (raw p5 widgets, type on a
  cylinder), 24443107 Squarespace cube (bare prototype panel, isometric faces). Alternates: 31692680, 27193679,
  24449720.
- **live**: 33550051, 24442809, 35009514 (continuous slider-driven change, measurable frame to frame).

## People, a-like, off-target

- People (true): 24442736 (a stock photograph of three people fills the canvas), 34097674 (hands arranging paper fill
  the backdrop). Hands on a device were left false: 24442713 (laptop and MIDI keyboard), 24442726 (iPad).
- a-like: 24442725 (Rio Carnaval identity motion, type as matter). Two generator items carry a type-as-matter
  `a_vibe` because the canvas is the subject: 24946212, 35710795.
- off-target: none (see correction 4).

## Not-yet items
24442713 (18: a handheld photo of hardware and hands), 24946212 (25: the EX Abstract face is the content),
32790926 (28: a reel of rendered devices and a website).

## What was unclear, wrong or missing

1. **Videos with many states.** The brief does not say whether a video is scored over its whole length or on its key
   states. I scored as if a bot keys the two or three states the sampled frames show; a whole-length compare would
   pull the long multi-state videos down (24442712, 24442722, 24442736, 32790926).
2. **analyze.py and mp4.** The brief says to trace when numbers matter, but analyze.py reads gifs and stills only, so
   no video in the slice has a trace (41 of 50). A frame-folder mode (read `frames/*.png`) would give palettes and
   motion for videos.
3. **No layout reader.** `tools/boxes.py` measures ink boxes, which covers panels in part; a reader that groups the boxes
   into rows, columns and pitches (a layout JSON) would make a 60-widget panel a 10-minute job and is the analysis
   twin of `layout-grid`.
4. **Link previews.** The off-target rule caught tool screenshots too (correction 4).
5. **No home for a tally script.** The write rules leave no project folder for a bot's own scripts, and the guard rules
   out `x:` tokens, so I could not run a script from the scratchpad. The counts above are hand tallies from Grep over
   the 50 files, cross-checked by tag counts.
6. **Element and screen words** lack the UI basics (correction 5) and a word for a mockup frame (correction 2).
7. **Fonts.** The manual lists no condensed serif and no variable fonts: the type tools here (SF Symphony, Mellon,
   EX Abstract, Symphosizer) need a face supplied with the piece or a traced mask, and the reference policy on lending
   a reference's own shapes is still open.

## The 50 items

| id | piece | kind | verdict | score | blocker |
|---|---|---|---|---|---|
| arena-24442710 | Philharmonie Luxembourg audio logo tool | video | partly | 50 | panels authored box by box |
| arena-24442712 | Lobe wordmark tool | video | close | 62 | many UI states keyed by hand |
| arena-24442983 | Quantile Designer (Processing, ControlP5) | gif | partly | 42 | bitmap labels, 27 s gesture loop |
| arena-24442713 | Stern Grove A, photographed laptop and MIDI | video | not-yet | 18 | photograph of hardware and hands |
| arena-24442715 | Stern Grove B, Tweakpane and emblem | video | close | 66 | no panel widgets |
| arena-24442688 | AtkinsRéalis Brilliance | video | partly | 54 | 45-element panel |
| arena-24442718 | Cohere cells as containers | video | partly | 55 | brand headline face |
| arena-24442719 | Cohere cells as words | video | close | 62 | no flow layout |
| arena-24442720 | Cohere 3D objects | video | partly | 33 | soft 3D cells and a dense panel |
| arena-24442690 | Freedomgrams label generator | video | partly | 48 | 3D numeral and cage |
| arena-24442722 | Forskningsrådet Dubins tool | video | partly | 50 | two dense editor panels |
| arena-24442723 | NOT WK drawing generator | video | partly | 45 | stamped emoji art |
| arena-24442709 | BEAMS repeat editor | video | partly | 50 | plaster-wall photograph |
| arena-24442725 | Rio Carnaval identity motion (a-like) | video | partly | 48 | ribbon twist |
| arena-24442726 | Rio Carnaval tool on an iPad | image | partly | 35 | hands-and-tablet photograph |
| arena-24442727 | Slug Club logo generator | video | close | 72 | – |
| arena-24442728 | On the Edge image tool | video | partly | 38 | footage |
| arena-24442736 | Brunswick Impact Filter Tool | video | partly | 40 | stock photograph of people |
| arena-24442739 | SF Symphony type tool | gif | partly | 52 | variable serif |
| arena-24442742 | SF Symphosizer | video | partly | 55 | variable serif |
| arena-24442749 | MFO font generator | video | close | 62 | – |
| arena-24442809 | covariantflow | video | close | 60 | the band's exact course |
| arena-24442840 | NHM pattern generator | video | partly | 50 | dense swatch panel |
| arena-24443107 | Squarespace cube control | video | close | 68 | – |
| arena-24449720 | Mellon variable in Illustrator | video | close | 66 | – |
| arena-24598218 | CM Supply spiral clones | video | partly | 56 | no repeat-with-formula for type |
| arena-24640222 | Gradientor | video | partly | 55 | drag gestures |
| arena-12425686 | Vector Halftone Maker (link) | link | partly | 38 | photograph and dat.GUI |
| arena-18468936 | vase generator (link) | link | close | 66 | – |
| arena-4902956 | p5studio (link) | link | partly | 55 | stone photograph |
| arena-4902946 | LoFi Poster Machine (link) | link | partly | 50 | photograph under the tiles |
| arena-4864654 | Space Type Generator (link) | link | partly | 55 | type on a cylinder |
| arena-24656042 | IBM TechXchange grid in Storybook | video | partly | 52 | pictograms |
| arena-24946212 | EX Abstract in Illustrator | gif | not-yet | 25 | the custom face |
| arena-27193679 | time-slice tool, animation input | video | partly | 52 | source animation |
| arena-27193681 | time-slice tool, video input | video | partly | 42 | source clip |
| arena-27812493 | Boundary Analytics barcode tool | video | partly | 45 | source image |
| arena-29214479 | MassArt M generator | video | close | 62 | – |
| arena-29214492 | Quilt | video | partly | 52 | type on a 3D surface |
| arena-31692680 | backslash.org slash type | video | close | 68 | – |
| arena-31692681 | OSESP Instrumento | video | close | 60 | random throws per frame |
| arena-32790926 | CenterSquare identity reel | video | not-yet | 28 | rendered devices |
| arena-33550051 | Sustainable Entertainment Alliance | video | close | 75 | – |
| arena-34097674 | GF Smith paper curl | video | partly | 35 | photograph of hands |
| arena-34657460 | V&A together motion | video | close | 64 | – |
| arena-35009514 | Elica key visuals | video | close | 66 | – |
| arena-35314499 | Hongkong Land patterns | video | close | 64 | – |
| arena-27241688 | AliExpress pattern generator | video | close | 60 | no perspective mapping |
| arena-35710795 | Ksawery Komputery type toy | video | partly | 42 | outline morph |
| arena-35710798 | QIMR Berghofer Voronoi cells | video | close | 74 | – |
