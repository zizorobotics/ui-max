# Section B research, bot 03: game ui (1 of 2), 42 items

Bot 03 judged every item of `slices/bot-03.json` against the engine as it is today (no builds, no GPU), one file per item in
`items/`, five gif traces in `traces/` (`arena-7380628`, `arena-7359469`, `arena-7380627`, `arena-7380556`, `arena-7380584`).
Channel: game ui (Are.na `game-ui-c0prhfi4imq`). Every item file carries `"section": "B"`.

## Verdicts and scores

| verdict | items | share |
|---|---|---|
| now | 0 | 0 % |
| close | 1 | 2 % |
| partly | 27 | 64 % |
| not-yet | 14 | 33 % |

Mean expected score: **36.5** (sum 1535 over 42). Pyramid level: foundation 36, inline 6 (the perspective boards and the
photographed CRT). Highest: `arena-10675138` 60 (a flat switchboard panel), `arena-10676022` 55 (MGSV results table),
`arena-10675543` 52 (Valhalla skill tree). Lowest: `arena-10676218` 8, `arena-10676514` 10, `arena-2928771` 12 (gameplay and
title frames whose interface is a few words over a render).

### By vibe (first vibe of each item)

| vibe | items | close | partly | not-yet | mean |
|---|---|---|---|---|---|
| menu grid | 31 | 0 | 17 | 14 | 33.4 |
| war room | 6 | 1 | 5 | 0 | 47.3 |
| drawn console | 2 | 0 | 2 | 0 | 37.5 |
| hologram glow | 1 | 0 | 1 | 0 | 50 |
| skin bitmap | 1 | 0 | 1 | 0 | 50 |
| vector flash | 1 | 0 | 1 | 0 | 40 |

By family: game-menu 36 (mean 37.1), anime-screen 2 (37.5), player-skin 1 (50), vector-y2k 1 (40), off-target 2 (16.5),
a-like 0.

What the numbers say: two different caps. Where a sharp game render or a hero fills the frame (gameplay frames, character
screens), content caps the score at 8-40 whatever the engine does with the HUD. Where the interface is the picture (sheets,
tables, panels, or menus over a blurred backdrop a stand-in can hold), the cap is authoring count: no layout system, no list or
table generator, one text per glyphs system; those land at 40-60. The 14 pieces with no scene under them average 43 (the two
presentation boards fall to 22-25 under sheer content); the 26 over a scene or around a figure average 34.5. Menu grid's 33
averages both populations, which is one reason to split it (below).

## Top gaps (items affected, points summed over the slice)

| # | gap | items | points | kind | smallest addition |
|---|---|---|---|---|---|
| 1 | `footage-under-ui` | 20 | 288 | content | stand-ins only (a blurred photo, a dark corridor, a void grid); or build the HUD alone over a flat ground. A small set of scene stand-ins in the library would serve every play-hud item |
| 2 | `menu-list` | 25 | 165 | engine | list, table, card-grid and tab-bar generators: rows as data with column widths and alignments, row templates with slots (icon, text, badge, value, checkbox), group headers, alternate fills, a selected index that drives the highlight shape, slant and per-row offset, a scroll offset |
| 3 | `character-art` | 13 | 154 | content | stand-ins only (traced flat silhouettes, or the reference's own crops under the reference policy) |
| 4 | `icon-set` | 23 | 108 | content | icons traced once with trace.py into shape paths, kept as one shared icon sheet per game; pixel icons as `pixels` sprites |
| 5 | `layout-grid` | 16 | 107 | engine | a layout system: a grid declared once (pitch, origin, gutters, tick style), safe-area anchors (corners), panels as cell spans with insets, components (a card designed once and instanced with its own text and state), text slots aligned in a cell |
| 6 | `text-content` | 16 | 75 | content | several {text, box} items in one glyphs system (today one per system, as far as the manual says), glyphs with maxWidth and lineHeight for paragraphs, and a run finder that prints every text run's box |
| 7 | `typeface-missing` | 13 | 57 | content | box-fitted stand-ins (Bahnschrift for DIN-like game caps, Century Gothic for rounded geometric faces, Arial, Segoe UI); custom faces (Wipeout's TDR face, Death Stranding's title) traced or written as shape data |
| 8 | `photo-content` | 8 | 54 | content | stand-in images in card slots (weapon and item renders, map thumbnails) |
| 9 | `japanese-type` | 4 | 32 | content | Yu Gothic (L/R/M/B) and MS Gothic are installed: add them to the manual's font list; custom kanji faces (Sidonia) only by tracing each glyph once |
| 10 | `gauge-bar` (new) | 8 | 31 | engine | a gauge generator in shapes: track (line or arc), value, gradient, segments with gap, caps, a marker, a bound label, a hatched fill option |
| 11 | `perspective-plane` (new) | 5 | 30 | engine | place a layer on a quad in 3D under the document camera, or by four corner points (Elite's cockpit panels, the presentation boards, the iDroid's turned half) |
| 11 | `map-graticule` | 6 | 30 | engine | a minimap generator (clipped plan, compass ring with letters, markers, view cone) and a dot-globe generator masked by a land map |
| 13 | `bitmap-font` | 2 | 25 | engine | a bitmap-font system: glyph pixel rows transcribed once (pixelgrid.py), set by a string at a scale, quarter-turn rotation |
| 14 | `ui-transition` (new) | 5 | 23 | engine | enter and exit keys per layer (from, to, ease, delay, stagger) as a transition vocabulary over the existing drivers |
| 15 | `trace-to-strokes` | 4 | 18 | content | trace.py centre lines into strokes svg (weapon blueprints, the Valhalla constellation figures) |
| 16 | `hologram-glow` | 3 | 17 | engine | a ring-stack generator (per-ring dash, gap, width, glow) and a hologram shade for meshes (fresnel rim, scan stripes) |
| 17 | `ransom-type` (new) | 3 | 16 | engine | a per-glyph style list in glyphs (font, size, rotate, ink, box fill per letter): a ransom-note word as one item |

Also once each: `skin-art` 12 (Diablo III's painted frames), `waveform-scope` 10 over 3 items (bar charts and a honeycomb
meter), `screen-finish` 7 and `photo-of-screen` 6 (Wipeout on a CRT), `brush-fill` 4, `node-graph` 4.

The three engine gaps that would move the most items: **menu-list** (25 items), **layout-grid** (16) and **gauge-bar** (8).
Together they are what keeps the flat menus at 45-60 instead of 70+; none of them helps a gameplay frame, which stays capped
by its scene.

Tag use, for the integrator's merge: `footage-under-ui` when the environment is the content (game renders count as footage),
`character-art` when a figure is (render or drawing; faces inside small cards kept at a few points); `photo-content` for
renders inside card slots. New tags coined here: `character-art`, `icon-set`, `gauge-bar`, `perspective-plane`,
`ui-transition`, `ransom-type`, `photo-of-screen`, `brush-fill`, `node-graph`. The aggregator's ALIASES do not know them yet;
other bots may have said `portrait`, `icons`, `bar` or `homography` for the same things.

## Corrections to `docs/vibes-b.md`

1. **Add the vibe `play hud`** (9 items: `arena-10675062`, `arena-10675066`, `arena-10675187`, `arena-10675188`,
   `arena-10675562`, `arena-10675896`, `arena-10675898`, `arena-10676230`, `arena-10676514`): corner-anchored overlays over a
   live 3D scene (health and resource bars, minimap, objective line, waypoint markers, a reticle). It is neither a menu
   (`menu grid`) nor real instrument symbology (`cockpit readout`), and it behaves differently: the eight play-hud frames over a
   scene average 27, against 43 for the 14 pieces with no scene (the ninth, the gauge sheet `arena-10675187`, has no scene
   and scores 50).
2. **Split `ransom pop` out of `menu grid`** (Persona 5: `arena-7380628`, `arena-7380627`, `arena-7380556`,
   `arena-7380584`): loud red, black and white, ransom-note words of mixed faces each letter in its own box and turn, jagged
   slanted panels, halftone dots, drawn character art, every change animated. Its needs (per-glyph faces, transitions) are its
   own.
3. **`war room` lives in `game-menu` too**: MGSV's iDroid and results screens (`arena-5152155`, `arena-10676007`,
   `arena-10676009`, `arena-10676022`, `arena-10676053`) are exactly the calm, dense, one-hue institutional look. The draft
   lists war room under film-fui and terminal only.
4. **Widen `drawn console`** or add a sibling: Knights of Sidonia (`arena-10675014`, `arena-10675477`) is anime GUI but not
   cel-painted: white hairline panels on a declared grid, a custom squared kanji face, orange alert tags. Either widen the
   mechanics to "flat cel fills or white line panels" or add `kanji grid` (white-line panels on a strict grid, kanji labels,
   hazard stripes, one hue plus alert orange).
5. **Widen `player-skin` to `device-skin`** (`arena-7054217`, the Evangelion NERV phone launcher theme): any themed skin over
   a real device's software (player, phone launcher, desktop). And `skin-art` applies outside skins: Diablo III's painted UI
   (`arena-10675987`) is carried by its frame art.
6. **A candidate vibe `switchboard`** (`arena-10675138`, one item here; other channels may have more): a fictional machine's
   control board drawn flat (breakers, toggles, lock switches, knobs, ports, fuses) in two or three muted inks; calm, tactile,
   every control labelled. Keep it if other bots found more.
7. **Element words to add**: `tab` (tab bars with an active tab, in almost every game menu), `checkbox`, `badge`, `prompt`
   (button prompts along the bottom), `node-graph` (skill trees), `starfield`, `thumbnail` is already there. Screen word: the
   presentation boards (`arena-10675544`, `arena-10675564`) want `board` or `perspective` beside `clean-render`.

## Calibration candidates (no people)

17 of 42 marked. Best five per vibe:

- **menu grid**: `arena-10676610` (Astral Chain UI kit sheet: cards, lists, tables, bars on one flat sheet; 45),
  `arena-10675891` (Valorant buy grid: uniform cards, states, DIN caps that Bahnschrift matches; 45), `arena-10675561`
  (Peace Walker STAFF: bitmap type at 1 : 1 on the PSP grid at 4x, a list with a red row; 50), `arena-10675893` (Valorant
  timeline: real tables, a bar strip, a map plan; 42), `arena-7380556` (Persona save list: tilted slots, a selected row that
  changes form, a modal; 42). Alternates: `arena-10675187` (a sheet of twenty HUD gauges: the gauge generator's set; 50),
  `arena-10675543` (Valhalla skill tree over a starfield; 52), `arena-10675832` (Elite shipyard; 48).
- **war room**: `arena-10675138` (the switchboard panel; 60), `arena-10676022` (MGSV results table; 55), `arena-5152155`
  (MGSV combat deployment: dot globe, table, smoke; 45), `arena-10676009` (iDroid mission list and terrain map; 42).
- **drawn console**: `arena-10675477` (the Sidonia grid sheet: the only reference that declares its own layout grid, 200 px
  cells with + ticks: the ideal layout-system calibration; 35), `arena-10675014` (the same design turned 45 degrees; 40).
- **hologram glow**: `arena-10675026` (Astral Chain key visual: one-hue ring stack and streaks; 50).
- **skin bitmap**: `arena-7054217` (NERV phone skin; 50).
- **vector flash**: `arena-2928898` (Wipeout 3 menu on a photographed CRT; 40).

## People, a-like, off-target

People (14): `arena-10675062`, `arena-10675066`, `arena-7380628`, `arena-7359469`, `arena-7380627`, `arena-7380584`,
`arena-10675540`, `arena-10675895`, `arena-10675896`, `arena-10675898`, `arena-10676017`, `arena-10676218`, `arena-10676230`,
`arena-10676514`. I counted a player character seen from behind in a gameplay frame as a main part (Battlefront, Astral Chain,
Death Stranding), and Persona's drawn protagonist (`arena-7380627` is borderline: a cropped head and an arm). Faces inside UI
cards (Sidonia's comm windows, Valorant's roster, Elite's commander, Peace Walker's ID photo, the MGSV staff card) are false
by the brief's rule.

a-like: none.

Off-target (2): `arena-10675596` (a Behance cover for a Dark Forces UI redesign: planet and title, no interface) and
`arena-10676218` (the preview frame of a NieR:Automata UI-animation video: gameplay, no menus). Both are worth fetching
properly if the user wants them: the redesign's screens and NieR's beige menus would suit the engine well.
`arena-2928771` (Gravity Rush 2 title screen) and `arena-10676514` (an MGR video preview) are on the edge: game frames whose
interface is a prompt or a few corner clusters.

## Unclear, wrong or missing in the manual and the brief

- The manual's font list omits the installed CJK faces: Yu Gothic (L, R, M, B) and MS Gothic are in `C:\Windows\Fonts`
  (checked with Glob, read only). That turns `japanese-type` from a blocker into a stand-in for most Japanese labels. No Office
  faces are installed (no Agency FB, OCR A, Eurostile), so the usual sci-fi game faces have no stand-in beyond Bahnschrift.
- The manual does not say whether one `glyphs` system can hold several texts, or wrap a paragraph in a document (`layoutText`
  has `maxWidth` in code only). For UI this decides a lot: a menu has 50-300 labels. I judged as if it is one text per system.
- There is no way to place a layer in perspective: the image system turns, scales, crops and mirrors, but has no four-corner or
  3D-quad placement. Five items need it.
- `analyze.py` on the five gifs gave little for UI: motion `flow` on every menu transition, and the `staves` hint fired on
  Persona's list rows (a false positive like the captioned-figure case the manual names). UI wants other measures: the pitch
  of repeated rows and columns, text-run boxes, a panel slant, a grid's pitch and origin.
- The brief does not say what `expected_score` means for an off-target item (score the picture as stored, or the UI it
  points to). I scored the picture as stored.
- The brief's people rule does not cover the player's own character in a gameplay frame; I counted it as people when it is a
  main part (said above), so the integrator can recount if the user decides otherwise.
- The contact sheet (1290 x 7798 shown at 331 px wide) is too small to judge from; fine as an overview only.
- Process notes: the shell guard refused nothing; no GPU tool, preview or browser was used; the shared notes folder holds only
  Section A notes, which I did not read. Tallies in this report were made by hand from my 42 files (a stats script would have
  needed a file outside my allowed paths); `aggregate.py --brief` confirms 42 / 42 readable.
