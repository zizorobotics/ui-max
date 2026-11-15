# Section B research, bot 04: game ui (2 of 2), 42 items

Judged against the engine as it is on 2026-11-09, by eye, no builds and no GPU. One file per item in `items/`;
traces for five items in `traces/` (10676613, 10771707, 10818714, 10819162, 10819234; the video 10818539 could not
be traced, see below).

## Counts

| verdict | items | mean expected |
|---|---|---|
| now | 4 | 85.5 |
| close | 7 | 68.6 |
| partly | 14 | 41.4 |
| not-yet | 17 | 20.2 |
| **all** | **42** | **41.5** |

Higher than the user's guess of 0-20 for most of Section B, for one reason: this half of the channel holds four GDC
design slides, a Bungie type spec, a pixel-art UI and several flat menus with no game scene behind them. Where a
game scene or a photograph is behind the UI (30 of 42 items carry `footage-under-ui`), scores fall to 10-40 unless
the scene is defocused, and the scene is the cap every time.

By vibe (the first vibe in each file):

| vibe | items | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| menu grid | 33 | 0 | 5 | 13 | 15 | 35.4 |
| cockpit readout | 3 | 1 | 0 | 0 | 2 | 42.3 |
| plot & schematic | 3 | 2 | 0 | 1 | 0 | 71.3 |
| war room | 1 | 0 | 1 | 0 | 0 | 76 |
| phosphor text | 1 | 0 | 1 | 0 | 0 | 72 |
| skin bitmap | 1 | 1 | 0 | 0 | 0 | 88 |

The four `now` items: the Pioneer pixel UI 10819162 (88: an exact 2 px grid, the Section A pixel route unchanged),
the Icon Specs slide 10771691 (85), the SOF title frame 10771996 (85, but only a preview of a video), the Golden
Ratio Grid slide 10771707 (84). Levels: foundation 37, values 4, inline 1.

## Gaps, ranked by points summed over the items they cost

| gap | items | points | kind | the smallest addition |
|---|---|---|---|---|
| `footage-under-ui` | 30 | 864 | content | a stand-in plate; feathered colour masses (scan-clip's fitter) where the scene is defocused (10771697, 10818777, 10771702) |
| `menu-list` | 23 | 109 | engine | a list/table/card generator: rows from data at a pitch, columns with x, align and format, per-row state (idle, highlighted, selected, disabled, locked, new), radial and grid placements |
| `icon-glyphs` | 18 | 85 | content | an icon generator: pictograms as shape paths on a 24 px grid (button prompts, item and weapon silhouettes), or traced from the reference |
| `typeface-missing` | 18 | 75 | content | per-box stand-ins: Bahnschrift (DIN-based: Crysis, Ace Combat, Alien: Isolation), Bahnschrift condensed (Oswald titles), Arial (Neue Haas Grotesk), Century Gothic (Astral Chain), Courier New (Observation's slab mono) |
| `game-art` (new) | 7 | 49 | content | the game's own logos, emblems, ornaments and illustrations inside the UI: traced stand-ins |
| `layout-grid` | 9 | 44 | engine | a layout system: nested panels with padding, columns and rows at a pitch, tab stops, bracket corners, connectors along gutters, corner anchors |
| `trace-to-strokes` | 5 | 36 | content | trace.py of blueprints and the station wireframe |
| `tiny-writing` | 8 | 32 | content | glyphs at 6-12 px with grow 0.2 (mostly the quarter-size screens of the GDC 2 x 2 slides) |
| `readout-numbers` | 11 | 30 | engine | readout, bar, ring-meter and segment-meter items driven by a value with a format (0:18.320, 2/7, 989,221,079, 00 / 36) |
| `japanese-type` | 3 | 12 | engine | name an installed CJK face (Yu Gothic, Meiryo) for glyphs and prove it on a measured box |
| `pattern-fill` (new) | 3 | 7 | engine | a pattern fill on shape items (the 17 bitmap fills, a rotated dot lattice, hazard rules) |
| `screen-finish` | 3 | 7 | engine | a measured glow radius, per-channel offset and fine scan noise in one pass |
| `panel-perspective` (new) | 2 | 7 | engine | the image system placing a layer on four corners or on a plane under the camera |
| `reticle-ladder`, `map-graticule` | 2 each | 6 each | engine / content | a hud generator (tapes, reticle, radar); minimap stand-ins |
| `scatter-along-path` (new), `window-chrome`, `bitmap-font`, `pixel-palette` (new), `video-analysis` (new), `section-b-lookup` (new) | 1 each | 1-5 | | see the items |
| `embed-preview-only` (new) | 4 | 0 | content | fetch the video's frames (10729602, 10771996, 10802893, 10821046) |

Read the top of the table as: the scene behind is the cap on 30 items and no engine work moves it; the first engine
addition that pays is a list/table generator together with a layout grid (`menu-list` + `layout-grid`: 28 items,
153 points), then icons as a generator, then readouts. On the flat menus (Astral Chain, Ace Combat, MGO results,
the button-state sheet) the same two additions would move 60-74 to 80+.

## Corrections to `docs/vibes-b.md`

- **Split `menu grid`**: it took 33 of 42 here. Two clusters inside it want their own names:
  - **game hud** (new vibe, 9 items: 10679139, 10679170, 10679171, 10681708, 10771699, 10802893, 10802894,
    10818757, 10821046): in-game overlays over the play view, corner clusters of bars, portraits, minimaps, ammo and
    reticles in a brand colour with white numbers, slanted segment bars; sporty and readable, not the cold one-hue
    symbology of `cockpit readout`. Nearly always `footage-under-ui`.
  - **station terminal** (new vibe, 4 items plus one: 10818539, 10818714, 10818968, 10819234, and 10818715): a
    game's diegetic retro computer (Alien: Isolation, Observation): condensed small caps, rows of cells and elbow
    wires, bracketed panels, blueprints in thin lines, one cold or one phosphor palette, a CRT glow and fringe.
    Between `phosphor text` (bitmap text mode) and `menu grid` (designed menus); none of the draft's rows fits.
- **Add family `design-spec` with vibe `spec sheet`** (4 items: 10771707, 10771691, 10771995, and 10771697 which I
  left in game-menu): slides and spec sheets from UI design talks (GDC 18, Bungie): layout grids, button-state
  matrices, icon construction, type hierarchies, flat on light grey or dark navy. They are the most buildable items
  in the slice and the right test cards for the layout and list systems. The six 2 x 2 GDC slides of game captures
  (10771699, 10771698, 10771695, 10771703, 10771694, 10771704) are not design-spec: they are captures, game-menu.
- **Add vibe `game map`** (2 items: 10678460, 10818715; the MGO lobby maps too): game world maps with markers, a
  cursor ring and a legend; neither the calm `war room` nor a list. Tentative: merge it into `plot & schematic` if
  other bots see few.
- **Rename `skin bitmap` to `bitmap ui`**, or widen it: the pixel-art game UI 10819162 has every mechanic of the row
  (a bitmap frame, 1 px bevels, a pixel font, themed art) without being a Winamp skin.
- **Elements to add**: connector (elbow wires between boxes), segment-meter, button-glyph (controller prompts in
  legends: in almost every game screen), chamfer (cut-corner panels), bracket (corner brackets round a panel),
  tab-bar. **Screen words**: letterbox (video captures with black bands: 10802900, 10818714, 10818715), slide.

## Calibration candidates (no people), best first

- **menu grid**: 10818777 Ace Combat 7 main menu (74), 10771697 button-state sheet (70), 10818781 Ace Combat 7
  aircraft tree (66, no footage at all), 10676613 Astral Chain save screen (62), 10771705 MGO mission results (60);
  next 10771702 MGO results tables (52), 10818968 Alien: Isolation crafting still (52).
- **plot & schematic / spec sheet**: 10771691 Icon Specs (85), 10771707 Golden Ratio Grid (84), 10771995 Destiny 2
  type spec (76).
- **phosphor text / station terminal**: 10818714 Observation signal router (72): six flat colours, legible, an exact
  box-and-wire diagram, a glow finish.
- **skin bitmap / bitmap ui**: 10819162 Pioneer character card (88): exact 2 px grid.
- **cockpit readout / game hud**: none; every HUD in the slice sits on a game scene.

## People, a-like, off-target

- people (rendered characters as a main part): 10679850, 10679857 (Metal Gear Survive soldier), 10681707 (Monster
  Hunter hunter), 10771704 (three soldiers on the Loadout slide). Portraits in UI cards and small figures in a scene I
  counted as false.
- a-like: none.
- off-target: 10729602 (a let's-play thumbnail with a logo).

## What was unclear, wrong or missing

1. **The measuring tools do not find Section B ids.** `analyze.py`, `boxes.py`, `pixelgrid.py`, `pitch.py` and
   `resample.py` resolve `arena-<id>` only in `collection/` (Section A); a Section B id must be passed as a path. The
   brief's step 2 does that, but the manual's loop (`python tools/analyze.py arena-<id>`, `boxes.py arena-<id>`) will
   fail for a Section B build bot. Teach them `collection-ui/manifest.json` (and check `compare.py --ref` and
   `recipes.mjs --ref` the same way; I did not).
2. **analyze.py cannot open a video** (`original.mpg4`: PIL refuses it). The brief says to trace gifs; a video item
   has only its `frames/` samples, so no motion or timing is measured.
3. **The analyzer misleads on UI.** The staves hint fires on every screen with text rows or ruled cells (15 to 68
   'five-line staves' on 10676613, 10771707, 10818714, 10819162, 10819234); 'smooth gradients over 29-31 %' fires
   on anti-aliased type and on a dithered pixel ramp; the stroke-tremor hint reads letters as pressure strokes. A UI
   mode (no staves on text rows) or a note in the manual would save every Section B bot the same doubt.
4. **Glyphs and tracking.** `lib/engine/text.js` `layoutGlyphs` takes `letterSpacing`, but the manual does not say
   the glyphs system does; widely tracked UI titles (Destiny, Ace Combat) are safest as one box per letter today.
5. **No CJK face in the manual's font list.** Three items need Japanese; the browser probably falls back to Yu Gothic
   or Meiryo, but no bot has proved it.
6. **'A HUD over footage caps near 40'** held only where the scene is dim or defocused (10818757 at 38, 10818968 at
   52). Where a sharp, bright game scene fills most of the frame I scored 10-28. The brief could say the cap scales
   with the scene's share of the frame.
7. **people for rendered game characters** is not covered by the brief (photographs, drawings, faces in cards); I
   counted a rendered character that is the subject of the picture as people.
8. **Embeds**: three of four are YouTube gameplay thumbnails; their UI is too small to judge. I judged the thumbnail
   and tagged `embed-preview-only` (0 points) so the integrator can fetch frames or drop them.
9. **Pixels legend**: palette digits 0-9a-z cap a legend at 36 colours plus ink and paper; a pixel UI with more needs
   several sprites. Worth a line in the manual (Pixels).
