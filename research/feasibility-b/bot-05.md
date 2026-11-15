# Section B research, bot 05: FUI+ (film interfaces)

58 items, all stills (no gifs, videos, embeds or links), all from `fui-4juwyutzzfq`: Territory Studio's screens for
A-X-L (the Miles files), Guardians of the Galaxy (Milano, Nova, Collector), Avengers: Age of Ultron (Dr Cho's cradle),
Hunter Killer (Arkansas, Volk, Yevchenko, the Pentagon war room), Le Chant du Loup, an Intel brand film, BioSay TEDx
brand frames and a few unattributed war-room shots. Judged by eye against the engine as it is; no builds, no GPU.
analyze.py run with `-o` on five stills where a number mattered (4287843, 4287865, 4287881, 4287986, 4287989).
One file per item in `items/`; every field filled; `section: "B"`, `bot: 5`.

## Verdicts and scores

| verdict | items |
|---|---|
| now | 0 |
| close | 18 |
| partly | 35 |
| not-yet | 5 |

Mean expected score **48.0**, median 50; 18 items at 60-68, none at 70 or above. Level: foundation 32, inline 26
(no recipe, mix or values: no template is a UI yet). Family: film-fui 57 (mean 47.9), a-like 1 (52).

By the draft's vibe (the first one listed in each file):

| vibe | items | close | partly | not-yet | mean |
|---|---|---|---|---|---|
| war room | 31 | 12 | 17 | 2 | 49.6 |
| hologram glow | 16 | 2 | 11 | 3 | 45.1 |
| cockpit readout | 11 | 4 | 7 | 0 | 47.5 |

The same 58 under the vocabulary proposed below (it explains the scores far better than the draft does):

| vibe | items | mean | range |
|---|---|---|---|
| instrument console (new) | 16 | 60.6 | 45-68 |
| war room, the calm command centre | 14 | 38.6 | 27-60 |
| hologram glow | 14 | 47.4 | 15-66 |
| dial cluster (new) | 7 | 44.4 | 33-66 |
| worn signal (new) | 3 | 51.7 | 35-60 |
| sensor scan (new) | 2 | 29 | 28-30 |
| cockpit readout | 2 | 43 | 36-50 |

### What decides the score in this slice
1. **Flat operator consoles** (Hunter Killer's Arkansas, Volk and Yevchenko screens; Le Chant du Loup's sonar desks):
   45-68, most of them 56-68. Every mark is a shape, a stroke, a box-fitted glyph or one shader (speckle, waterfalls, radar clutter); the
   text is readable and can be transcribed. What caps them is authoring time and accuracy without a layout system,
   control items and plots, not a missing capability.
2. **Dial and hologram screens with a 3D subject** (Guardians' Milano, Avengers' Cho, the A-X-L scans): 33-56. The
   flat chrome is within reach; the ship, body, organ or scanned figure in the middle is a model (content).
3. **Screens built on photographs or maps** (the Pentagon map screens, photographed monitors, a phone in a hand):
   15-42. Satellite imagery, footage and a photograph's perspective and shallow focus cap them.

On the brief's prior (most of Section B near 0-20): it does not hold for film FUI. These are anti-aliased vector screens
at 1200-1600 px, which is Section A's flat-editorial work (shapes plus glyphs fitted to measured boxes), and none of the
58 needs bitmap type at 1 : 1. Nothing is `now` and nothing reaches 70, because the missing systems cost time and
accuracy on screens with 100-300 elements.

## Gaps, ranked by points lost (items x points, summed)

| gap | items | points | kind | smallest addition |
|---|---|---|---|---|
| `layout-grid` | 41 | 233 | engine | a layout system: named regions on a declared grid (bars, rails, columns, bands, panes with title strips), rows of label-value cells, list and table slots, nested, with a mirror flag for symmetric halves |
| `model-content` (new) | 14 | 161 | content | a small library of stand-in meshes or SDF figures (a vehicle kit, a figure from capsules, organs) usable as wire, point clouds and volumes |
| `photo-content` | 8 | 117 | content | stand-ins (a hillshade from noise for satellite maps), or tiles lent under the reference policy |
| `text-content` | 22 | 79 | content | transcription where readable, plus a seeded FUI text filler (code lines, hex, IDs, coordinates, tables) set into a box at a cap height |
| `reticle-ladder` | 21 | 75 | engine | a dial and HUD generator: rings with arcs [start, sweep], tick rings, compass rings with turned labels, tapes with labelled ticks, value boxes with pointers |
| `footage-under-ui` | 5 | 66 | content | stand-ins; simple feeds (a shadow on water) stand in well with shapes and grain |
| `waveform-scope` | 15 | 61 | engine | a plot item (frame, axes, grid, labels) holding series as line, bars, envelope comb, trace bundle, scatter or spectrogram, and a waterfall system (noise floor plus tracks from a table) |
| `typeface-missing` | 9 | 38 | content | a squarish segment face with Cyrillic, a made-up glyph set for alien scripts, a letter-spaced HUD mono |
| `map-graticule` | 2 | 37 | content | a DEM tile loaded as a height image: hillshade and bathymetric contours from the same data |
| `hologram-glow` | 6 | 33 | engine | translucent glow materials (fresnel faces with dot-screen fills, scattering cells) and particle shades turned in 3D |
| `depth-contour` (new) | 6 | 33 | engine | a contour finish: iso-lines of a height, depth or field layer at listed levels as exact hairlines, optionally stair-stepped |
| `slider-panel` | 8 | 31 | engine | control items: knob, fader, toggle, bar gauge, curved scale, button grid with states |
| `point-cloud` (new) | 5 | 27 | engine | emitter shapes that sample a mesh's or an SDF's surface or interior, kept by a field threshold, and a helix |
| `menu-list` | 8 | 27 | engine | list and table items with a state per row or cell (selected, dim, alarm) |
| `corner-pin` (new) | 5 | 24 | engine | an image-system option mapping a layer onto four corners (a homography) |
| `screen-finish` | 6 | 23 | engine | an LCD grid finish, a radar sweep-decay step, a measured band list for vhs, a cylindrical bend |
| `icon-set` (new) | 7 | 20 | content | a stroke icon set on a 24-unit grid placed by name |
| `trace-to-strokes` | 4 | 20 | tool | trace.py per hue for figures, blobs and line drawings |
| `readout-numbers` | 7 | 14 | engine | a readout item: label, filled box, formatted value, unit |
| `wire-mesh` (new) | 3 | 11 | engine | a strokes generator for a mesh's edges or a random spatial graph |
| `depth-of-field` (new) | 2 | 7 | engine | a blur whose radius follows a ramp or a layer |
| `window-chrome`, `schematic` (new), `particle-placement`, `tiny-writing` | 1 each | 14 | | |

Read for engine work: four additions are all "data in, flat marks out" and together carry most of the points an engine
can win here: the layout system, control items (`slider-panel` + `menu-list` + `readout-numbers`: 72 points), plots and
waterfalls (`waveform-scope`), and a dial/tape generator (`reticle-ladder`). With them I would expect the 16 instrument
consoles to move from about 61 to 75-80. The content gaps (`model-content`, `photo-content`, `footage-under-ui`,
`map-graticule`: 381 points) stay stand-ins whatever the engine does.

## Corrections to `docs/vibes-b.md`
1. **Add a vibe `instrument console`** (16 items): operator screens of real machinery (sonar waterfalls, radar discs
   with rings and sweeps, filled readout boxes, button grids, bar gauges, audio desks) in one phosphor hue on black,
   flat and realistic. Items: 4287986, 4287987, 4287988, 4287989, 4287990, 4287991, 4287992, 4287994, 4287996,
   4287998, 4288001, 4288003, 4288005, 4288006, 4288007, 4288008. The draft files them under `war room`, but they
   score 61 against the calm war room's 39 and need plots and control items, not maps and tables: two lanes.
   `war room` keeps the calm command-centre screens (maps, tables, grey with one accent): 4287843, 4287882, 4287900,
   4287901, 4287902, 4287903, 4287904, 4287922, 4287923, 4287993, 4287995, 4287997, 4287999, 4288000.
2. **Add a vibe `dial cluster`** (7 items, Guardians' Milano): flat concentric gauges (rings, arc segments, tick
   rings, nested polygons) with tagged readouts in two or three hues on black, the designed-instrument look of film
   cockpits. Items: 4287881, 4287883, 4287884, 4287885, 4287888, 4287889, 4287890. `cockpit readout` is real symbology
   over footage; these are decorative designed gauges, and one dial generator serves all of them.
3. **Split `sensor scan` off `hologram glow`** (2 items, 4287848 and 4287850; 4287849 in part): a 3D subject as a depth
   sensor sees it (point clouds, contour slices with stair-stepped edges, low-poly wire), crisp and unglowing. Small
   here; keep it if other channels (cyber-wire, sci-fi-hud) add more, else a note under hologram glow.
4. **`worn signal`** (3 items: 4287886, 4287891, 4287906): an interface seen through a failing video signal (banding,
   chroma split, noise, rolling dark bars, lost-feed panes). The layouts under it are ordinary, so I would make it a
   screen word (`signal-loss`) rather than a vibe unless other bots find more.
5. **`cockpit readout` in FUI+**: the family table says FUI+ holds "the real ones" for `hud-cockpit`; it holds none.
   All 58 are film designs; only 4288004 (a drone feed with heading and altitude tapes) and 4287849 (a red HUD frame
   on a drone view) are cockpit readouts in the draft's sense.
6. **`film-fui`'s description** names "calm war rooms and loud holograms"; its largest kind in this channel is the
   third: realistic instrument consoles.
7. **Elements to add**: button, toggle, knob, waterfall, sweep, tag (a filled label cell), inset, marker, keypad.
   **Screen word to add**: `montage` (several screens on a grey ground: 4287890, 4287994).
8. **Tags to add to the brief's shared list** (coined here): `model-content`, `depth-contour`, `point-cloud`,
   `corner-pin`, `depth-of-field`, `icon-set`, `wire-mesh`, `schematic`. And split `map-graticule` into an engine part
   (graticules, labels, tracks) and `map-content` (the geography), since a DEM tile turns both contours and hillshade
   into data.

The proposals are written into the item files with one identical `vibe_new` string per proposal (instrument console 16,
dial cluster 7, worn signal 3, sensor scan 2, floating widgets 1 for 4287882), so `aggregate.py` counts them as one key.

## Calibration candidates, five per vibe (none with people)
- **instrument console** (war room in the draft): 4287986 68 (depth sonar: readout header, navy viewport, seabed
  trace bundle); 4287989 66 (green waterfall, tracks measurable by column means); 4287998 66 (bar gauges, dials, a
  button grid, all labels readable); 4288003 64 (radar sweep with decaying returns, Cyrillic tables); 4287988 62 (comms
  app: cards, a list, waveforms). Alternates: 4287987, 4287992, 4287991, 4288001, 4288006, 4288008, 4287996.
- **war room** (the calm command centre): 4287997 60 (audio controls: wavelet bundle, mixer strips); 4287923 52 (the
  Cho panel layer without a subject); 4287843 45 (the Miles drone console, symmetric grid); 4287922 42 (the Cho
  workstation: the layout system's test). Only four qualify; the rest carry maps or photographs.
- **cockpit readout** (draft): 4287881 66 and 4287885 63 (both dial cluster), 4288003 64, 4288006 62 (marine radar
  with an LCD grid), 4288004 50 (the only true HUD: tapes and boxed values over a simple feed).
- **hologram glow**: 4287865 66 (a ring of square tiles, one hue); 4287869 60 (a data sphere: contours, rays, dotted
  rings); 4287925 56 (a cell web drawn by particle density); 4287921 55 (a particle DNA helix inside a reticle);
  4287868 50 (glass cubes and dot floors in 3D).
- **dial cluster** (proposed): 4287881 66, 4287885 63, and the middle screen of 4287890.
- **worn signal** (proposed): 4287886 60, 4287891 60 (one frame and finish, two layouts).

## People, a-like, off-target
- **People (3)**: 4287870 (a drawn figure with raised hands and shopper stats), 4287918 (a whole body in particles),
  4287917 (a torso and rib cage in particles). Borderline, marked false: 4287850 (a point-cloud figure, the boy or the
  robot dog), 4287926 (bones only), 4287866 (gloved hands holding a phone), 4287849 (a rider small in an inset),
  4288000 (an empty portrait frame).
- **a-like (1)**: 4287871, `op & warp` (and colour bloom by its soft orbs): a contour-field texture with FUI garnish,
  no interface.
- **off-target (0)**. Nearest: 4287866, a product photograph with a composited screen (15).

## What in the manual or the brief was unclear, wrong or missing
1. **Nowhere to put a script.** The brief says to put anything longer than a word in a script file, but a bot may write
   only its items, traces and report. I tallied this report by hand from my files and checked every verdict, score,
   flag and `vibe_new` against a Grep of the files. A `scratch/bot-NN/` folder, or `aggregate.py --bot N` printing one
   bot's tallies and gap table, would remove the hand arithmetic.
2. **`vibe_new` is counted by exact string** in `aggregate.py`: a proposal defined in one file and referenced in others
   ("see arena-...") splits into several keys. Say so in the brief, or normalise on the part before the colon.
3. **Photographed screens**: the manual has no perspective placement of a layer (a corner pin) and no depth of field;
   both recur in FUI channels (5 items here). I judged both missing.
4. **Type**: the manual does not say which installed faces carry Cyrillic (I assumed Bahnschrift does), nor whether a
   `glyphs` system takes letter spacing (HUD monos need it; the strokes `text` generator documents `letterSpacing`).
5. **analyze.py on UI**: its convergence hint fired on a ring of square tiles (their edges, not rays), and `vibe_guess`
   names Section A vibes only. The measure that would help Section B is UI-shaped: panel rectangles, text-line boxes,
   ring centres and radii, tick pitch (tag `analysis`).
6. The brief's prior of 0-20 for most of Section B reads as calibrated on bitmap screens (DOS, Winamp); it should say
   that vector film FUI starts much higher.
7. A hook printed text headed "ANNOUNCEMENT TO EVERY COLOUR" after one PowerShell call; ignored, as the brief says.
   The session's shared notes folder held Section A notes only; not read.
