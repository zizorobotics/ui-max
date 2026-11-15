# Bot 08: WINAMP skins (42 items), Section B feasibility

Slice `slices/bot-08.json`, channel `winamp-gtmojzsjtde`, judged 2026-11-09 against the engine as it is (no builds, no
GPU). Every item is a 275 x 348 PNG from the Winamp Skin Museum: Webamp's screenshot of one skin, three windows at
1 : 1. One file per item in `items/arena-<id>.json`.

**In one line:** all 42 are the same machine (Winamp 2's fixed skin grid) in 42 colour schemes, so one player-skin
template would serve the whole channel; what caps the scores is the themed art (content, mostly licensed characters
and mostly people), and whether a build bot may copy the skin's own pixels decides the art-free ones.

## Counts

| verdict | items | mean expected |
|---|---|---|
| now | 0 | |
| close | 0 | |
| partly | 29 | 41.4 |
| not-yet | 13 | 32.2 |

Mean expected score **38.5** (range 30–55). Confidence: medium 37, low 5 (the five art-free frame skins, below).
Level: foundation 41, inline 1 (15210357's radial streak shader).

| vibe | items | now | close | partly | not-yet | mean | 70+ |
|---|---|---|---|---|---|---|---|
| skin bitmap (every item, as drafted) | 42 | 0 | 0 | 29 | 13 | 38.5 | 0 |
| split as I propose it: **skin bitmap**, frame-led | 10 | 0 | 0 | 10 | 0 | 47.6 | 0 |
| **fan-art skin** (proposed, `vibe_new` in 29 files) | 29 | 0 | 0 | 17 | 12 | 35.7 | 0 |
| photo-led (left under skin bitmap, no `vibe_new`) | 3 | 0 | 0 | 2 | 1 | 35.7 | 0 |
| vector flash (second vibe of 15210346) | 1 | 0 | 0 | 1 | 0 | 40 | 0 |

People: 27 of 42 (mean 35.9); no people: 15 (mean 43.4).

## What every item is (for the engine's designers)
One structure, Winamp 2's classic skin grid, drawn at 1 : 1 (positions from the classic skin spec as Webamp lays it
out, within a pixel or two):
- **main window**, 275 x 116: a 14 px title bar (three 9 px buttons at x 244, 254, 264); the clutter bar OAIDV at
  (10, 22), 8 x 43; play state at (24, 28); the time in 9 x 13 bitmap digits at x 48, 60, 78, 90, y 26; the visualiser
  76 x 16 at (24, 43); the marquee 154 x 6 at (111, 27) in the skin's 5 x 6 bitmap font; kbps at (111, 43) and kHz at
  (156, 43); mono/stereo at (212, 41) and (239, 41); volume 68 x 13 at (107, 57), balance 38 x 13 at (177, 57); EQ and
  PL 23 x 12 at (219, 58) and (242, 58); the seek bar 248 x 10 at (16, 72); transport at y 88 (prev 16, play 39,
  pause 62, stop 85, next 108, 23 x 18; eject 22 x 16 at (136, 89)); shuffle 47 x 15 at (164, 89), repeat 28 x 15 at
  (210, 89); the about mark at (253, 91).
- **equalizer**, 275 x 116: title bar; ON 26 x 12 at (14, 18), AUTO 32 x 12 at (40, 18), PRESETS 44 x 12 at (217, 18);
  the response curve 113 x 19 at (86, 17); preamp 14 x 63 at (21, 38); ten bands 14 x 63 at x 78 + 18 i, y 38;
  dB and frequency labels painted into the art.
- **playlist** at its minimum height, 275 x 116: a 20 px title bar of tiles with the title centred; rows of ~9 px
  TrueType text (Arial unless the skin says otherwise) on a 13 px pitch over 243 x 58 from (12, 20): number and title
  left, time right; a 20 px scroll-bar side; a 38 px foot (ADD REM SEL MISC left; LIST OPTS, a mini time and mini
  transport right).
- Colours outside the bitmaps come from two text files: `pledit.txt` (Normal, Current, NormalBG, SelectedBG) and
  `viscolor.txt` (24 visualiser colours). Measured off the list area: the ground is 66 % of it, the selection bar 17 %.
- **What changes per skin**: the sprite sheets (main.bmp with the art, cbuttons, titlebar, posbar, volume, balance,
  shufrep, monoster, playpaus, numbers, text, eqmain, pledit) and those two colour files. Several skins are the same base
  frame re-arted: 15210226, -255, -262, -272, -331, -335 share one (black wells, SHUFFLE/REP words, ON/AUTO/PRESETS,
  the +FILE -FILE SEL ALL MISC OPTS LOAD LIST foot); 15210306 and -311 share another (a rounded outlined well); the
  classic playlist foot recurs in about twenty.
- **The same moment in every item**: time 00:03, 128 kbps, 44 kHz, and the museum's demo playlist (1. DJ Mike Llama -
  Llama Whipping Intro 0:05, 2. Marilyn Manson - Rock Is Dead 3:11, 3. Propellerheads - Spybreak! (Short One) 4:00
  selected, 4. Ministry - Bad Blood 5:00; 4:00/12:16). The text is known exactly: a controlled set where only the skin
  varies.
- Static stills; in use the marquee scrolls, the digits count and the visualiser dances (motion vibes scroll, count,
  live).

How a build bot should make one today (the lane's recipe until a template exists): measure the exact colours per window
and the four playlist colours; lay the element map above, a layer per window; the frame as `shape` (bevels as boxes with
1 px light and dark edges, gradients for chrome and glass) and `pixels` for few-colour sprites; the digits and the
5 x 6 font as `pixels` read off the screenshot (only the glyphs the fixed demo text uses are needed); the playlist in
`glyphs` (Arial, `gamma: "srgb"`); the art as a stand-in through `gradientMap` to the skin's ramp, posterised on 8-bit
skins; `display: flat`; no blur (the screenshot is exact pixels).

## Gaps, ranked by items x points

| gap | items | points (sum) | kind | smallest addition |
|---|---|---|---|---|
| `skin-art` | 41 | 628 | content | stand-ins: a picture through `gradientMap` to the skin's ramp, feathered masses, neutral creatures of the same mass; never a redrawn licensed character or mark; the reference policy decides whether a no-people picture may be lent (the photo skins would gain about 20 each) |
| `window-chrome` | 42 | 350 | engine | a **player-skin template** (or a `system/skin` plugin): the Winamp 2 element map as data (the rects above, sprite states, the classic base skin's sprites as defaults, `region.txt` polygons as a mask), drawn by `shape`, `pixels` and `glyphs`, so a skin document is only its colours, the sprites it changed (cut from the reference at 1 : 1) and its art layer |
| `bitmap-font` | 42 | 245 | engine | a **bitmap-font system**: a glyph strip read off a reference at its cell size in a declared charset order (Winamp's text.bmp: 5 x 6 cells; numbers.bmp: 9 x 13 digits, blank, minus), set at 1 : 1 with per-glyph advance; plus canvas-drawn small TrueType text at its own pixel size for the playlist's hinted ~9 px Arial |
| `menu-list` | 42 | 126 | engine | a **list system**: rows as data (left text, right text, current and selected index) on a row pitch inside a rect, in pledit.txt's four colours, with a scroll thumb |
| `japanese-type` | 2 | 5 | engine | name a Japanese system face in the manual's font list (Yu Gothic, Meiryo and MS Gothic ship with Windows; not verified here) |
| `trace-to-strokes` | 1 | 3 | tool | trace 15210349's hanging cables into strokes paths (or fit a catenary per cable) |
| `tiny-writing` | 1 | 2 | content | 15210297's illegible handwritten ground as cursive stand-in lines |
| `waveform-scope` | 1 | 1 | engine | a live spectrum element (the stills need only boxes) |

The first is content; the next three are engine, and together they are worth about 17 points on every skin (8.3 +
5.8 + 3.0 on average). An engine note that is not a tag: a `pixels` legend holds 36 symbols (0-9, a-z), while an 8-bit
skin window holds up to 256 colours, so transcribing a sprite means splitting it by region or writing every pixel as
hex; multi-character legend keys or an indexed PNG as a sprite source would make each sprite one element.

## The policy questions that decide this channel
1. **May a build bot copy the skin's own pixels?** The screenshots are exact 1 : 1 bitmaps, and Section A's pixel craft
   lane scores ~100 by transcribing pixel art with `pixels`. The brief's anchor for Section B is "box by box". I judged
   box by box: shapes for the frame, with only the digits, the 5 x 6 font and small icons transcribed. On the
   art-free skins the difference is large. 15210290 is about 55 box by box against 80–85 transcribed. 15210376 is 52
   against 85+. 15210356, -357 and -362 are about 50 against 65–70, because their drawn art stays the difference.
   Those five carry `confidence: low` and the alternative in their notes.
2. **Licensed characters.** At least 28 of 42 show a recognisable licensed character, franchise or mark: Evangelion,
   Naruto, Sailor Moon, Cardcaptor Sakura, Serial Experiments Lain, Kirby, Sonic's Chao, Snoopy, Garfield, My Little
   Pony, Sanrio-style faces, Domo and a university mark. Most of the rest are anime drawings of unknown source. The
   engine draws flat cels well, which is the trap. The Section B build brief should say that a bot never redraws a
   character or mark and uses neutral stand-ins of the same mass and colours. I wrote that into every such item.
3. **Lending pictures without people.** If the reference policy lends a no-people photograph, the three photo skins
   (15210421, -426, -428) rise to about 60 (-426's mascot excepted).

## Corrections to `docs/vibes-b.md`
- **`player-skin` (family):** "a 275 x 116 px bitmap player" should read: three 275 x 116 windows stacked (main,
  equalizer, playlist at its minimum height), 275 x 348 in all, every item of the channel being the Winamp Skin
  Museum's Webamp screenshot of the same demo moment.
- **`skin bitmap` mechanics:** "a playlist in a 6 px font" is wrong. The 5 x 6 bitmap font is the marquee's and the
  kbps/kHz readouts' (text.bmp), and the time is 9 x 13 bitmap digits (numbers.bmp). The playlist is TrueType (~9 px
  Arial on a 13 px pitch) in pledit.txt's four colours. "1 px bevels" holds for the 8-bit skins; many others draw
  airbrushed chrome or glass sprites instead.
- **Split `skin bitmap` by what carries the piece:**
  - `skin bitmap` keeps the **frame-led** skins, where the colour scheme and the hand-made controls carry it:
    15210274, -286, -290, -346, -349, -356, -357, -362, -376, -386.
  - Add **`fan-art skin`** (feel: devoted, glossy, a shrine to a character; mechanics: a character illustration fills
    one or more windows and the controls are a thin overlay in its colours). It covers 29 items, 24 of them with
    people: 15210226, -243, -248, -252, -255, -262, -264, -268, -272, -277, -283, -288, -293, -297, -300, -302, -303,
    -306, -310, -311, -323, -331, -335, -337, -347, -353, -397, -398, -425.
  - The three **photo skins** (pets and a meadow: 15210421, -426, -428) are picture-led too. Fold them in under one
    word for art-led skins (for example "picture skin") if one vibe is preferred.
  - The split matters to the user ("Winamp for colours, no people"): the frame-led ten are the colour schemes, and
    only three of them have people.
- **Elements to add:** `button` (missing from the list though every interface has them), `scrollbar`, `eq-curve`
  (the equalizer's response line), `bevel`, `toggle` / `checkbox`, `tab`, `skin-art` (or `picture`), and `barcode`
  (rare).
- **Screen finish word to add: `8-bit`.** The skin bitmaps are often palette-reduced. Twelve items hold under 5,000
  exact colours in 95,700 px and their art bands. A stand-in should be posterised to the measured ramp.
- **Second vibe:** 15210346 borrows `vector flash` (barcode, micro-labels, a flipped serif): a skin can sit between two
  vibes.

## Calibration candidates (no people)
**skin bitmap**, the five best:
1. 15210290 (55): kawaii pixel skin. The main window has 240 exact colours and the equalizer 196, with the top 16
   covering 96–97 %. It is pure pixel art that a skin template can be proved against pixel for pixel. Its small
   mascots are stand-ins.
2. 15210376 (52): SPYAMP, a hardware skin with no art at all: chrome buttons, recessed wells and about 25 captions
   of 4–5 px. The best test for a bitmap-font system.
3. 15210356 (50): Starfaller, neon arcs and outlined stars on black, all drawable (strokes with bloom).
4. 15210357 (50): blue burst, a radial light-streak ground (one inline shader) under a classic bevelled blue-chrome
   frame.
5. 15210362 (47): hyperspace, rays converging on a flare (`glint`) with glowing dots; the only region-masked skin.

Reserve: 15210349 (45), black cables over grey, where only a small figure is content.

**fan-art skin:** none qualifies. Every one is a person or a licensed character, so until the content policy is set it
would calibrate stand-ins, not the vibe. If one is wanted anyway: 15210425 Garfield (flat cels, top 16 covering 82–92
%), then 15210226 Chao World (pale, soft) and 15210331 SNOOPYamp (flat cartoon); all three are licensed.

## People, a-like, off-target
- **People (27):** 15210248, -252, -255, -262, -264, -268, -272, -274, -277, -283, -286, -288, -293, -297, -300,
  -302, -303, -306, -310, -311, -323, -335, -337, -346, -347, -397, -398. All are anime or manga characters. Faded
  (-272) and small (-274's insets, -286's cut-out) still count as a main part.
- **Marked no people, borderline:** 15210349 (a small figure, about 5 % of the picture) and 15210425 (the comic
  strip's owner appears twice, small; the cat is the subject).
- **a-like:** none. **off-target:** none.

## What was unclear, wrong or missing
1. The transcription policy (question 1 above). The brief says "box by box"; the manual's pixel craft lane says
   "transcribe". For 1 : 1 bitmaps the two give very different numbers.
2. The build brief should name the rule on licensed characters and marks (question 2 above).
3. **The analyzer misreads skins.** On 15210226 the `staves` hint reads the playlist rows and the marquee as "8
   five-line staves", `vibe_guess` says toner & grit at high confidence, `exact_colours` is null, and the 11-cluster
   k-means palette hides that the frame is a few exact colours. A UI mode would help: exact colour counts per region
   with top-N coverage (what my scratch script measured, in the appendix), text rows found as rows, and no staff hint
   on screen text.
4. **Fonts.** The manual's font list has no Japanese face, though two skins set kana. It also does not say whether any
   system draws small text through the browser's own raster (hinted at its pixel size) rather than the SDF atlas,
   which matters for every 9 px UI label. One line in the manual would settle both.
5. The `pixels` legend's 36-symbol limit against 8-bit sprites (above).
6. The brief's element list has no `button`.
7. The aggregator groups calibration candidates by the first vibe. With every item's first vibe `skin bitmap`, the
   proposed `fan-art skin` shows only under "vocabulary the bots proposed" until the integrator re-tags.

## Method
I looked at every original at 1 : 1 with the Read tool. I ran `analyze.py` once (15210226, `traces/arena-15210226.json`)
to see what it says about a skin. A scratch script (Pillow, CPU only, outside the repo) measured exact colour counts per
window, the top-16 share and the playlist's list colours for all 42; those are the appendix numbers and the colour
values in the item files. `python -I` could not import Pillow, so the script ran with `python -P`. No command was
refused; nothing outside my own files was written; no GPU.

## Appendix: the measurements
Group: F frame-led (`skin bitmap`), A `fan-art skin`, P photo. Exact colours and top-16 coverage per window
(main / equalizer / playlist). Playlist colours: ground / selection, measured off the list area.

| id | skin | group | people | verdict | score | exact colours | top-16 share | playlist |
|---|---|---|---|---|---|---|---|---|
| 15210226 | Chao World | A | no | partly | 40 | 8364 / 11528 / 6676 | .33 / .23 / .54 | #000000 / #0000d8 |
| 15210243 | Kirby | A | no | partly | 36 | 4264 / 9983 / 441 | .56 / .26 / .93 | #7a77c4 / #9e9bef |
| 15210248 | Sakura, pink | A | yes | partly | 36 | 5524 / 7184 / 520 | .56 / .62 / .81 | #fce4ea / #f3cfd8 |
| 15210252 | Cardcaptor on black | A | yes | not-yet | 33 | 8306 / 11242 / 3922 | .38 / .24 / .63 | #000000 / none |
| 15210255 | Sakura Haruno | A | yes | not-yet | 32 | 13116 / 15197 / 9292 | .27 / .20 / .48 | #000000 / #0000d8 |
| 15210262 | pastel blonde | A | yes | not-yet | 31 | 1800 / 1350 / 2179 | .31 / .29 / .52 | #1d508f / #1d507f |
| 15210264 | Asuka bubbles | A | yes | partly | 40 | 1743 / 1427 / 463 | .70 / .76 / .88 | #ffefff / #ffd9ff |
| 15210268 | Rei line art | A | yes | partly | 42 | 6029 / 4039 / 440 | .71 / .77 / .93 | #d1d7f0 / #abb5df |
| 15210272 | faded mint | A | yes | partly | 42 | 988 / 929 / 1393 | .46 / .33 / .53 | #c7eed3 / #9dbec3 |
| 15210274 | SSi rei AMP | F | yes | partly | 44 | 1709 / 225 / 626 | .54 / .73 / .92 | #000000 / #127f3f |
| 15210277 | Rei, candy keys | A | yes | partly | 35 | 14366 / 10914 / 1886 | .23 / .17 / .69 | #ffb3d9 / #fcd243 |
| 15210283 | blue sketch | A | yes | partly | 38 | 6631 / 3426 / 2988 | .53 / .56 / .74 | #000000 / #c0c0c0 |
| 15210286 | Mercury, white | F | yes | partly | 45 | 5538 / 3257 / 602 | .79 / .87 / .92 | #ffffff / #91d2ff |
| 15210288 | Mercury, blue | A | yes | not-yet | 32 | 15638 / 11320 / 619 | .24 / .35 / .92 | #3586df / #0854a2 |
| 15210290 | kawaii pixel | F | no | partly | 55 | 240 / 196 / 2713 | .96 / .97 / .85 | #ffffff / #ff86ff |
| 15210293 | Crystalline Night Sky | A | yes | not-yet | 31 | 15498 / 13129 / 3648 | .17 / .29 / .47 | #000000 / #3e260e |
| 15210297 | Come Undone | A | yes | partly | 38 | 1725 / 921 / 463 | .49 / .69 / .86 | #594c7a / #7d7297 |
| 15210300 | red winged | A | yes | partly | 36 | 9749 / 12068 / 798 | .30 / .38 / .58 | #000000 / #351314 |
| 15210302 | Rei, pale blue | A | yes | not-yet | 34 | 11031 / 11793 / 7833 | .28 / .37 / .54 | #91a6cf / #bccae2 |
| 15210303 | AYANAMI EVE | A | yes | not-yet | 30 | 18465 / 4533 / 2419 | .10 / .22 / .49 | #356791 / #416f2b |
| 15210306 | Eyebrows Platonic | A | yes | not-yet | 33 | 13849 / 9583 / 608 | .36 / .36 / .92 | #739f7a / #e8e5fa |
| 15210310 | Itachi | A | yes | not-yet | 30 | 10317 / 9800 / 6365 | .16 / .05 / .52 | #000000 / #57513e |
| 15210311 | Sakura, rose | A | yes | not-yet | 32 | 9367 / 11724 / 584 | .21 / .14 / .92 | #c9789b / #e2b7c9 |
| 15210323 | Sasuke, lightning | A | yes | not-yet | 33 | 14404 / 12003 / 774 | .16 / .09 / .65 | #ffffff / #e2e9fe |
| 15210331 | SNOOPYamp | A | no | partly | 40 | 1555 / 2176 / 1000 | .37 / .39 / .77 | #000000 / #0000d8 |
| 15210335 | Lain Amp | A | yes | not-yet | 34 | 1106 / 1033 / 1588 | .36 / .17 / .52 | #000000 / #0000d8 |
| 15210337 | Lain, wired | A | yes | partly | 38 | 10580 / 7986 / 530 | .25 / .36 / .93 | #9bbad4 / #decccf |
| 15210346 | Lain, nExt | F | yes | partly | 40 | 1363 / 911 / 616 | .63 / .46 / .93 | #ffffff / #c0c0c0 |
| 15210347 | twilight | A | yes | partly | 35 | 7104 / 6170 / 4151 | .20 / .25 / .70 | #9ec4eb / #41678e |
| 15210349 | lain, cables | F | no | partly | 45 | 1756 / 5650 / 1996 | .66 / .46 / .69 | #000000 / #808080 |
| 15210353 | My Little Pony | A | no | partly | 37 | 9566 / 7065 / 2265 | .20 / .53 / .62 | #d7f2ff / #c0c0c0 |
| 15210356 | Starfaller | F | no | partly | 50 | 10181 / 4919 / 1104 | .50 / .68 / .86 | #000000 / #808080 |
| 15210357 | blue burst | F | no | partly | 50 | 14672 / 12096 / 10893 | .15 / .25 / .46 | #2200c4 / #1b7ecf |
| 15210362 | hyperspace | F | no | partly | 47 | 4460 / 3343 / 2372 | .24 / .39 / .49 | #000000 / #400080 |
| 15210376 | SPYAMP | F | no | partly | 52 | 3498 / 1576 / 1045 | .43 / .63 / .74 | #ffffff / none |
| 15210386 | UC DAVIS | F | no | partly | 48 | 3984 / 245 / 808 | .40 / .37 / .62 | #000000 / #0000ff |
| 15210397 | sepia, katakana | A | yes | partly | 37 | 7608 / 3835 / 1213 | .23 / .55 / .78 | #c3b9b0 / #bdbdc4 |
| 15210398 | MAkE mE SaD | A | yes | partly | 37 | 7640 / 5448 / 631 | .54 / .50 / .86 | #763791 / #e8d7f0 |
| 15210421 | kitten, rose | P | no | partly | 38 | 7862 / 7682 / 564 | .15 / .35 / .92 | #df556d / #fcd6ee |
| 15210425 | Garfield | A | no | partly | 44 | 3054 / 3828 / 671 | .82 / .85 / .92 | #d89551 / #ffc68c |
| 15210426 | Domo, meadow | P | no | partly | 35 | 8817 / 17813 / 11079 | .09 / .04 / .39 | #8abf28 / #66af03 |
| 15210428 | kitten in yarn | P | no | not-yet | 34 | 16368 / 17330 / 8599 | .10 / .05 / .45 | #000000 / #66401a |
