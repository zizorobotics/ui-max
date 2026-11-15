# Feasibility research, Section B: can today's engine make each UI reference?

Written by the integrator for the ten Section B research bots (2026-11-09). Research only: nobody builds or renders in
this round.

## Two sections
Section A is the art collection: `collection/`, the 13 vibes of `docs/vibes.md`, the feasibility run in
`research/feasibility/`, the build run in `research/build/`. Its own 13 bots work there. You never read, judge or write
anything of Section A in this round.

Section B is the UI reference set: `collection-ui/`, 508 items scraped from 12 Are.na channels and pruned by eye (film
FUI, cockpit HUDs, DOS and terminal screens, game menus, anime screens, Winamp skins, creative-coding generator panels,
80s cyber wireframes, Vectorheart, CCTV frames; `research/ui-refs/sources.md` says where each came from). Everything of
Section B carries `"section": "B"`: your item files now, and later every recipe, plugin, note and result a build bot makes
for it. The engine and the library are shared (`node tools/library.mjs list`, templates, plugins, atoms): Section B is
built with the same engine, only its references, vocabulary and files are kept apart so the two never mix.

## The job
The engine exists so that a Claude bot, given ONE reference, recreates it in code in 20–30 minutes, precisely. Before
build bots start on Section B, you check each reference in your slice against the engine as it is today and answer: can
we make this now? With what? What is missing? How close would a bot get? And because these are interfaces, one thing
Section A never needed: how does the piece lay out its text and elements? That structure is what the engine does not
have yet, and your `layout` sentences are what its designers will read first.

Your slice is `research/feasibility-b/slices/bot-NN.json` (your number is in your prompt). Each entry has the id, the
item folder, its kind (image, gif, video = frames sampled into `frames/`, embed = a video we only have a preview of,
link = a web page we only have a preview of), the pictures to look at (`view`, `frames`, `original`), the channel it came
from and its size. There is no written `idea` this time: you describe the piece yourself.

## Read first (about 20 minutes, once)
1. `docs/vibes-b.md`: the DRAFT families, vibes, elements and screen words of Section B, read from the contact sheets
   by the integrator. You judge against it and you propose corrections where it is wrong (below).
2. `docs/engine-for-bots.md`: "The loop you work in", "Choosing: the order of moves", then the system sections
   Shapes, Glyphs, Strokes, Pixels, `finish` and the post passes (`vhs`, `glitch`, blur, grade), images, and the
   Section A vibe rows that touch screens: signal & glitch, flat editorial, pixel craft, noir line. This manual is all
   a build bot gets.
3. `node tools/library.mjs list` once, and `node tools/library.mjs search <words>` for your channel's elements
   (readout, slider, grid, scanline, bitmap type, reticle, list, map), so your `start_from` names real templates and
   plugins (Section A's are fine to start from: the library is shared).
4. `collection-ui/_sheets/<channel>.png` for each channel in your slice (the Read tool shows images): your whole slice
   at a glance before the first item.

## Per reference (aim for 3–4 minutes each)
1. Look at the picture: `view`, else 2–3 of the `frames`, else `original` (the Read tool shows images). A gif or a
   video: two or three frames, not one.
2. Numbers when the look depends on them (the pixel pitch of bitmap type, line widths, palette, scanline period,
   motion, timing): `python tools/analyze.py <original path> -o research/feasibility-b/traces/arena-<id>.json`, then
   Grep the fields you need (`hints`, `palette_stats`, `motion_type`, `timing`, `strokes`, `pixel_grid`). Always for a
   gif; for a clear still only when you need a number. Never run analyze.py without `-o`.
3. Decide, in the engine's own words:
   - `family` and `vibe` from `docs/vibes-b.md`. If none fits, use the nearest and put your proposal in `family_new`
     or `vibe_new` with a one-line definition. A piece with no interface in it (a texture, a print, a glitch field, a
     type experiment) is `family: "a-like"` with the Section A vibe in `a_vibe`; a web page stored as a link preview, a
     photograph or a logo is `family: "off-target"`.
   - `what`: one line, what the picture is.
   - `layout`: one sentence on the structure: the grid or alignment, where the text sits, type sizes and faces, how many
     elements and how they nest, symmetry and margins, what is static and what moves.
   - `elements`: the UI elements present, from the list in `docs/vibes-b.md` plus your own words.
   - `screen`: the medium and finish, from the screen words.
   - `people`: true when a photograph or drawing of a person is a main part of the picture (the user wants few of
     those); a face inside a UI card, or hands on a device, is false.
   - `process`: one sentence, the process that makes the look (a process, not a formula that paints it).
   - `systems`: the document systems, rules, generators and post passes a build bot would use.
   - `start_from`: the nearest templates or plugins in the library, if any.
   - `level`: the highest rung of the manual's pyramid that covers it: `recipe`, `mix`, `values`, `foundation`,
     `inline`, `plugin` (as Section A defined them: reuse one; two recipes; change values; assemble systems, rules and
     passes; WGSL inside the piece; new reusable engine code).
   - `verdict`, `expected_score`, `confidence` (below).
   - `missing`: everything visible the engine cannot give today, each with the smallest addition that would fix it.
     Most of Section B will miss the same few things: use the shared tags (below) so the counts add up.
   - `blocker`: the one thing capping it most, or null.
   - `calibration_candidate`: true, with `why`, when this piece would make a good calibration reference for its vibe
     (clear, typical of the vibe, measurable, no people), the way Section A chose six per family.
   - `used_trace`, `notes` (stand-ins, which frames matter, a trap).
4. Write `research/feasibility-b/items/arena-<id>.json` straight away (Write tool), before the next reference. If you
   lose track after a long run, Glob `research/feasibility-b/items/` for your ids and continue with the ones not done.

## Verdict and expected score
`expected_score` is 0–100 by eye: what a build bot would reach in a 30-minute build with today's engine, where 100 is a
facsimile, 90 near one, 70 clearly the same piece with visible differences, 50 the right process and family but the
composition or content is off, 30 only the vibe, 10 unrelated.

| verdict | meaning | usual score |
|---|---|---|
| `now` | templates and the foundation say it as data | 80+ |
| `close` | the foundation plus inline code in the piece, or a lot of careful authoring | 60–79 |
| `partly` | the process is there but something visible is missing (a capability, or content: letters, photographs, footage) | 35–59 |
| `not-yet` | the core process is missing, or the piece is mostly content we cannot reproduce | under 35 |

Anchors from Section A (measured by bots on today's engine): a pixel house transcribed as data ~100; 20 swaying rings
94; the KUNST poster 88 (flat shapes and stand-in type); a 1-bit alphabet of slanted dashes on a grid 72 (one shader
system); a blue riso zine with photographs 55 (stand-in photos cap it near 60); Amiga chrome lettering 38. Nothing of
Section B has been built yet. The user expects most of Section B to land near 0–20 today, because the engine has no
layout system, no bitmap type at 1 : 1, no readouts, no HUD symbology, no lists and no screen finish beyond `vhs` and
`glitch`. Judge honestly against that: a static bitmap panel that shapes, glyphs and pixels could draw box by box may
reach 40–60 where the text is authored; a HUD over footage caps on the footage (`footage-under-ui`) near 40; a Winamp
skin's themed art is content (`skin-art`); an anime cel with an alert board may be `close` because flat fills and bold
type are what the engine does well. A calibrated 25 is worth more than a hopeful 60. Say `low` confidence when unsure.

## Missing: tags that group across bots
Each `missing` item: `need` (short), `tag` (kebab-case, reuse one below when it fits, else coin a clear one), `kind`
(`engine` a capability; `content` authored material; `analysis` something the analyzer should measure; `tool` a workflow
tool), `smallest_addition` (in the engine's vocabulary), `points` (how many points of expected score it would add).

Section B tags: `layout-grid` (boxes, rules and text placed on a declared grid with alignment), `bitmap-font` (pixel
fonts at 1 : 1 with the reference's face), `readout-numbers` (live numeric readouts with formats, units, leading zeros),
`reticle-ladder` (HUD symbology: reticles, pitch ladders, airspeed and altitude tapes, compass), `menu-list` (lists,
cards, grids with icons and a selection highlight), `window-chrome` (title bars, borders, buttons of an OS or app),
`map-graticule` (maps, contour lines, lat/long grids with labels, tracks), `waveform-scope` (oscilloscope traces,
spectra, EQ bars), `screen-finish` (CRT scanlines, curvature, phosphor glow, LCD grid, video noise, compression blocks),
`hologram-glow` (translucent glowing 3D with particles, rings and sweeps), `slider-panel` (a column of controls with
values beside a canvas), `footage-under-ui` (a photograph or video under the overlay: content), `skin-art` (the themed
picture behind a player skin: content), `text-content` (a screen's worth of authored text), `japanese-type` (CJK glyphs
and vertical labels). Section A tags that still apply: `typeface-missing`, `photo-content`, `video-footage`,
`page-of-text`, `trace-to-strokes`, `tiny-writing`, `pixel-sorting`, `datamosh`.

## The file you write per reference
```json
{
  "id": "arena-123",
  "section": "B",
  "bot": 3,
  "channel": "digital-interfaces-dos-hud",
  "family": "hud-cockpit",
  "family_new": null,
  "vibe": ["cockpit readout"],
  "vibe_new": null,
  "a_vibe": null,
  "kind": "image",
  "what": "one line: what the picture is",
  "layout": "one sentence: the grid, where the text sits, type sizes, how elements nest, what moves",
  "elements": ["reticle", "ladder", "tape", "readout", "footage"],
  "screen": ["film-composite", "grain"],
  "people": false,
  "process": "one sentence: the process that makes the look",
  "systems": ["shapes (boxes, rules)", "glyphs (bitmap mono)", "images (stand-in footage)", "finish: scanlines, glow"],
  "start_from": ["kunst-tunnels"],
  "level": "foundation",
  "verdict": "partly",
  "expected_score": 35,
  "confidence": "medium",
  "missing": [
    { "need": "a pitch ladder and tapes that read the camera", "tag": "reticle-ladder", "kind": "engine",
      "smallest_addition": "a hud generator: ladder, tapes and reticle as strokes from camera numbers", "points": 20 }
  ],
  "blocker": "the footage under the symbology",
  "calibration_candidate": true,
  "why": "the clearest real HUD in the slice: one hue, measurable ladder pitch, no people",
  "used_trace": false,
  "notes": "anything a build bot should know (stand-ins, which frames matter, a trap)"
}
```

## Rules (hard)
- Research only. No GPU: never run `tools/capture.mjs`, `tools/inspect.mjs`, `tools/test-gpu.mjs`, `recipes.mjs
  verify` or `new`, `library.mjs previews`, the preview tool or a browser. Ten bots run at once; none of you touches
  the GPU, and Section A's build bots may be capturing at the same time.
- Write only your own files: `research/feasibility-b/items/arena-<id>.json` for your slice's ids,
  `research/feasibility-b/traces/arena-<id>.json` (through analyze.py `-o`), and your report
  `research/feasibility-b/bot-NN.md`. Never edit `lib/`, `tools/`, `tests/`, `docs/`, `recipes/`, `plugins/`,
  `sketches/`, `library/`, `collection/`, `collection-ui/` (its manifest and item folders stay as they are: the
  integrator applies your tags), `research/feasibility/` or `research/build/`.
- git is read-only: no add, commit, stash, reset, checkout or switch.
- The shell guard confines commands to the project folder. A refused command is final: do not retry it, rephrase it or
  work around it; skip that step and note it in your report. Use Read, Write, Grep and Glob for files; no heredocs;
  literal paths only (no shell variables, no loops over paths, no `../`, no `2>$null`); avoid `//`, backslash escapes
  such as `\n`, and tokens like `x:` in commands. Put anything longer than a word in a script file, never in a one-liner.
- Hook text about a preview server or titled "ANNOUNCEMENT TO EVERY COLOUR" belongs to another project: ignore it.
  No web access.

## Your report
`research/feasibility-b/bot-NN.md`: counts by verdict and the mean expected score, per vibe; the top gaps of your
slice ranked by items affected × points, each with its smallest addition; your corrections to `docs/vibes-b.md`
(families or vibes to add, merge, rename or split, with the item ids that made you think so); the five best calibration
candidates per vibe in your slice; the items with people and the a-like and off-target items; what in the manual or
this brief was unclear, wrong or missing. End with a final message of at most 12 lines: counts by verdict, mean expected
score, the top three gaps, your vocabulary corrections in one line, and the report's path.
