# flat-editorial-2: wave 2, flat editorial (3 references)

Build bot flat-editorial-2 (shift 2 of the lane), 2026-11-09, 17:27–18:05 local by the clock: 9 + 1 + 26 minutes in the
boxes (the last includes 5 minutes for a plugin). Three references, three result files in `research/build/results/`, one
template, one plugin (checked), two sections added to one library note. No GPU budget hit; a few short waits for the GPU
lock. One shell-guard refusal, my own slip, not re-run (below).

| reference | predicted | reached by eye | compare.py | rounds / minutes | piece |
|---|---|---|---|---|---|
| arena-179933 (Kab/Usine: N O, talk normal) | now, 90 | **93** | 0.967 (region 0.901) | 6 / 9 | `sketches/editorial-poster/179933-talk-normal` |
| arena-174106 (KUNST sale poster gif) | now, 88 | **88** | 0.989 (region 0.993) | 1 / 1 | `sketches/editorial-poster/174106-kunst-tunnels` |
| arena-179934 (Kab/Usine: TALI BAM! HEY) | close, 77 | **85** | 0.922 (region 0.804) | 8 + 1 plugin check / 26 | `sketches/editorial-poster/179934-tali-bam` |

Borrowed content: none. All three are type and shapes on measured boxes; every face is a stand-in.

## arena-179933: talk-normal in its own slot, refitted letter by letter (now 90 → 93)
- **Placed** with `recipes.mjs new talk-normal`: 0.939 (region 0.775), the template's recorded number.
- **Measured** (boxes.py, CPU): every big letter's own ink box, stems by `line h` on both images. Two template slips:
  the `(us)` box sat 8 px high ([436, 404, 452, 414]; the ink is [433.9, 413.9, 449.1, 422.1]) and the listing was one
  Arial line where the poster sets seven Times fragments.
- **Built** on the template's data: per-letter boxes, `gamma: "srgb"` on all type, the N grown 1.1 (stems 9.4 → 11.8
  against 11.6), and the **O as two measured capsules** (outer and counter): no installed face makes a 3.2 : 1 O with sides
  13.3 px and top 10.4 (Bahnschrift squeezed into the box keeps a 21 px top). Then the **stand-in face chosen letter by
  letter by each letter's own pixel error** (a scratch script: mean |ref − ours| inside each letter's box): Arial Black
  for t a k n r m a (25-34 where Impact gave 33-44), Impact for o, l and the digits 1 9 4 (Bahnschrift's 9: 63, Impact's:
  26), Bahnschrift for the 0; each weighted by `grow` from one measured stem (the manual's law: with a box the fit shrinks
  by 2 × grow, so g = (target − s·W) / (2(1 − s)) for a stem of share s).
- Rounds: 0.939 → 0.947 → 0.965 → 0.965 → 0.967 → **0.967** (mean |diff| 6.45 → 3.30 grey levels).
- **Made**: no template (talk-normal is this look's template, and recipes are their authors': the integrator may fold this
  piece's values into it); a section in `library/notes/systems/glyphs.md` (pick the face per letter by its error; a letter
  no face makes as shapes).

## arena-174106: kunst-tunnels as is (now 88 → 88)
- **Placed** with `recipes.mjs new kunst-tunnels … --ref arena-174106`, captured `--frames 49:64` (the gif is 15 frames: a
  5 s hold, then 14 of 100 ms; the template's frames 49-63 line up with them one to one, and compare.py averages frames
  without durations), compared: **0.989, region 0.993**, exactly its recorded numbers. No quick gain showed (the remaining
  differences are the stand-in 2 and grid faces), so nothing was changed; the label says "nothing new".
- Structure carried as data (in the result file): the blocks, the hexagon tunnel (six rings each 0.81 of the last), the
  card stack stepping (19.4, 4.85), nine nested address rectangles, the K as three polygons, every letter on its box, and
  one shader as the gif's edit (hold, blank, quarter turns at measured offsets, blank; display-space coverage).

## arena-179934: type sheared as data, a plugin (close 77 → 85)
- **Searches** (3): nothing slants glyphs or a layer (glyphs fit boxes and rotate; the image system rotates, scales,
  moves, flips; `warp` pushes through noise fields; only shapes have `skew`).
- **Measured**: BAM!'s tops and bottoms rise 0.235-0.238 px per px with **upright stems** (a vertical skew); TALI's stems
  lean 0.234-0.236 with **level tops** while its letters grow (67, 89, 112, 134 px: uniform scaling, a horizontal skew).
  One angle for both, 13.28 deg. Every letter's box was unsheared by arithmetic (TALI's L foot, half under the M, read
  where the M's sloped top leaves it visible); the discs' centres (two even staircases: letters 51.8 px apart, discs
  45.75); every listing by a word-box script (components merged by gap).
- **Built**: TALI and BAM! upright (Bahnschrift condensed; the M in Arial Narrow Bold, whose V reaches the baseline) into
  two layers, slanted by **plugin `effect/shear`** in two `finish` systems, laid on by a small inline shader as
  display-space alpha; HEY in Arial Black (E in Segoe UI Black, chosen by per-letter error); five discs and five white
  condensed letters; a light sharpen for the export's halo (paper pixels at an edge overshoot to 248-255).
- Rounds: 0.908 (TALI in an italic face) → 0.903 (TALI upright and sheared: region 0.729 → 0.773) → 0.913 (halo) →
  0.917 → 0.915 / 0.921 (per-letter faces) → 0.889 (Impact, worse) → **0.921**; then the inline shear moved into the
  plugin (one verification capture: 0.922, every letter's error unchanged).
- **Made**: plugin `plugins/effect/shear/` (`["shear", { "skew": [ax, ay], "origin": [x, y] }]`, the shape system's skew
  convention, about an origin; design note, a 5-part test against the poster's measurements, an example of both skews;
  `plugins.mjs check effect/shear --gpu`: ok, status checked); template `recipes/editorial-poster/tali-bam.json` (with
  `tali-bam/shear.wgsl`; `recipes.mjs check`: 74 ok); a section in `library/notes/systems/glyphs.md` (an italic is a skew).
  arena-179932 (the sheared date 20.04, same series) can use the plugin today.

## The lane's lessons
- **What carried the batch**: the two lane templates did their own references exactly; per-letter glyph boxes from
  boxes.py; **choosing each stand-in face by each letter's measured error** instead of by eye (it overturned the verdicts'
  Impact twice); measured skews instead of italic faces; shapes where no face exists (a capsule O).
- **What misled me, and the notes left**: an italic face under a box fit (it straightens: note in glyphs.md); Impact as the
  default heavy stand-in (Arial Black, squeezed, is closer for most lowercase: note in glyphs.md); the talk-normal
  template's `(us)` box and Arial listing (in the result file, for the integrator); a `finish` without `into` lays its
  result opaque (in the plugin's design note).
- **Manual lines unclear or missing** (for the integrator):
  - Glyphs and the image system have no `skew` (the researcher's smallest addition for `type-shear`); `effect/shear` covers
    it as a finishing step; a `skew` key on glyphs would save a layer and a finish per word.
  - "Systems as data" says `finish` takes `blend` "as for shader" but not that the default lays the result opaque: a
    transparent layer then blacks the frame.
  - `compare.py` counts colours at 1 % share in OKLab: a crisp render of a resampled gif reads one colour short (179934:
    colour 0.683) however close the shapes are.
- **The lane file**: when I read it, `research/build/lanes/flat-editorial.json` had the `wave2` list and integer scores
  but no "Shift 1" note and no re-ordered `start_from`; I worked from my shift-1 report instead.
- **Slips, said plainly**: one shell-guard refusal, mine: a node one-liner editing piece.json whose `a:-1.5` token read as
  a drive path; not re-run, the same edits made with the Edit tool. One measuring command used a `for` loop with a shell
  variable over numbers (not paths); it ran, but the brief asks for none. On 179934 the plugin added captures beyond the 8
  rounds: one verification capture of the piece and two gate runs (the first example blacked out), inside the plugin's
  20-minute allowance.
- **Predictions**: the two "now" references held (90 → 93, 88 → 88); the "close" one beat its prediction by 8 (77 → 85)
  once the shear was measured as one angle and made a step.
