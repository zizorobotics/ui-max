# paper-ink-1: wave 1, paper & ink (3 references)

Build bot paper-ink-1, 2026-11-08, 00:18–01:00. Lane `paper-ink`, batch arena-1205181, arena-2226792, arena-6854185.
Every piece is a still (one frame); every compare.py number below is today's comparer on that frame.

| reference | verdict, expected | by eye | compare.py (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-1205181 nested scales figure | now, 88 | **90** | 0.958 / 0.973 | 5 | 16 | template `figure-screenshot` |
| arena-2226792 Kayn, Allotropie | close, 66 | **76** | 0.932 / 0.896 | 8 | 12 | template `trimmed-staves` |
| arena-6854185 1957 Disney chart | partly, 58 | **60** | 0.915 / 0.845 | 8 | 15 | none (tools in the piece) |

Two scores lean on content taken from the reference under the 2026-11-08 policy (each result file's `source` says what):
arena-2226792's spire silhouettes, stems and dots are traced, and arena-6854185's ruled lines are traced and every phrase
is placed on a box measured from its own lettering. The processes (pens, ruling, the captured hand, paper, print
softness) are the engine's.

## arena-1205181: a word-processor figure, screenshotted (90 by eye against 88)
- **Process.** Two processes in one screenshot. The boxed figure is a bitmap the PDF viewer resampled: soft 6 px Times
  labels, and a seam in the outer ring where the pen started. The caption is live text, justified by the word processor,
  with macOS LCD colour fringes. The figure goes into a layer (black, gamma srgb) and comes back through an inline display-space
  softener (`soften.wgsl`, a 3-tap filter after kunst-tunnels' `cut.wgsl`). The caption is drawn crisp after it, every
  word a glyphs item on its own measured ink box, so the justified gaps land where they are.
- **Reused.** `four-elements` (folder and lineage), shapes (the double border), strokes (four measured ellipses, the outer
  one an arc from 180.25° to 539.75° for the seam; six arrows with filled 2.8 px heads), glyphs (box, grow, gamma srgb),
  a shader system.
- **Rounds.** 0.958 crisp; then solid black (see "misled"); 0.949 softened at 0.1; 0.957 / 0.958 at 0.06 with the labels
  grown 0.2 px and laid at 0.68 ink, which made S+1 / S+2 / S+3 legible instead of breaking up.
- **Made.** Template `recipes/score-diagram/figure-screenshot.json` (+ `soften.wgsl`, `words.py`: boxes.py marks grouped into
  caption words by gaps). It should carry the ~10 other 2017 screenshot figures of diagrams-of-thought.
- **Gaps.** `lcd-subpixel-text` (the caption's colour fringes: 2 points); `layer-blur-alpha` (1).

## arena-2226792: Kayn's Allotropie spires (76 by eye against 66)
- **Process.** Rows of staves ruled only where notes fall, so the lines stop at pointed silhouettes and stack into grey
  spires. At 343 px the lines read as one grey with row bands. So they are ruled evenly every 1.6 px; each line runs only
  where the traced spire mask is at its height, at full ink inside a row's staff and half ink between staves. On top: the
  traced stems (0.45 ink), the traced note dots (each as dark as the reference's), the t'' ladders, row numbers and
  caption on measured boxes, and a 0.12 blur.
- **Reused.** strokes (per-path and per-dot opacity), glyphs, blur; `four-elements` for the folder only.
- **Rounds.** 0.747 (five real lines per row at 2.7 px left white gaps between rows; blur 0.6 smeared everything),
  0.892 (even ruling), 0.911, 0.919, 0.923 (row bands), **0.932** (more stems and dots, ink varied per line), 0.923 (lighter
  stems), 0.932 (round 6 restored).
- **Made.** Template `recipes/score-diagram/trimmed-staves.json` (+ `trace.py`: grey-tone mask → runs per ruled line,
  vertical ridges → stems, local minima → dots; `build.py`).
- **Gaps.** `region-trace` as a tool (6), `fine-texture` (3), `typeface-missing` (the caption's italics: 2).
- **Slip.** I ran this reference's three library searches after building it. They are in the result file marked "late".
  They found nothing that trims staves to a silhouette (hatch clips to a polygon, but there was none to give it).

## arena-6854185: the 1957 Disney chart (60 by eye against 58)
- **Process.** A draughtsman's chart in pen on cream stock:
  - Ruled lines are traced: a Hough transform of the ink that is not lettering, plus 14 measured boxes, hangers and one
    curved arrow.
  - All 47 verb phrases are written by the chart's own captured hand (`hands/tests/disney-chart.json`), each on its
    unturned box at its arrow's angle. Titles use the same hand, heavier; the marquee bulbs are small rings.
  - White coverage goes onto `paper` (cream #d2cec0, bleed 0.2) with a 0.2 blur.
  - Phrase geometry comes from `measure.py`. I gave each phrase's two ends by eye from gridded crops; the script snaps the
    phrase to the lettering marks in a corridor and returns its exact angle and unturned box. 47 phrases took ~5 minutes.
- **Stand-ins.**
  - The studio's characters are never copied. Each perch gets a doodle (a hand circle over a looping scribble) of the
    same size.
  - 'Disneyland' is set in Georgia bold italic, and the hollow THEATRICAL FILMS in single strokes.
  - Nine glyphs the hand captured wrong (F V I J K L N . -) are removed from a copy of the hand, so its base style
    writes them.
- **Rounds.** 0.855, 0.823 (pen 2.1 + bleed 0.6 + blur 0.35: too heavy), 0.889, 0.911 (doodles), 0.913, 0.914, 0.914,
  0.915. Round 8 laid heads on every eroded ink blob near a line, which put false arrowheads along the two top lines.
  The box ended there; the fix (skip blobs inside phrase boxes) is in the note and the result file.
- **Made.** No template: with doodle spots and false heads it is not right enough. Tools stay in the piece folder
  (`measure.py`, `phrases.json`, `build.py`); note `library/notes/generators/text.md`.
- **Gaps.** `figure-drawing` (6), `joined-script` (3), `rotated-box-measure` (3, made here as a piece script),
  `outline-lettering` (2), `head-detection` (2), `show-through` (1).

## Lane lessons
- **What carried the batch.**
  - strokes and glyphs as data, every mark on a box measured with boxes.py;
  - strokes' per-item `opacity`, `arrow` + `arrowFill`, circle start/end, `text` with `hand` + `box` + `angle`;
  - glyphs `grow` for tiny type;
  - kunst-tunnels' display-space softening;
  - the captured hands in `hands/tests`.

  No plugin was needed. What was missing each time was measuring (tracing, rotated boxes), not a process.
- **Piece-local tools.** Each reference got a short Python measuring script in its folder (`words.py`, `trace.py`,
  `measure.py`). Three of the researcher's gap tags (`region-trace`, `rotated-box-measure`, caption word boxes) are
  tools/ commands waiting to be written. These scripts are working drafts of them.
- **Trace hints.** On captioned figures the trace's staves hint reads caption lines as a staff (13.55 px): ignore it. On
  real scores (2226792) it was the clue that the grey is staff lines.
- **Notes I left.**
  - `library/notes/passes/blur.md`: the blur pass writes alpha 1, so it cannot soften a layer; use a shader.
  - `library/notes/generators/text.md`: measuring turned phrases, removing a captured hand's broken letters, and
    arrowheads from eroded blobs.
- **Manual lines unclear or wrong.**
  - "for flat pieces soften in the compositor in display values" (finishing kit) names no tool. Only kunst-tunnels'
    `cut.wgsl` shows how; the `finish` system + `blur` route fails on layers.
  - `hands/tests/README.md` lists only F as broken for disney-chart; V I J K L N . - are broken too.
  - Glyphs at 6 px from a 40 px font break thin strokes (S+1 came out "S-·"): `grow` 0.2 at lower opacity fixes it. A
    line in Type would save a round.
- **Shell guard.** It refused three commands. None was retried; each step was done with the file tools instead.
  - `ls` of the shared notes folder: outside the project; read with Glob/Read.
  - A `grep` with escaped quotes: read as the path C:/font; searched with Grep.
  - A `sed` whose pattern looked like an absolute path; edited with Edit.
- **GPU.** Only `tools/capture.mjs` and `tools/compare.py`, one at a time: 21 captures in all, each of 1 frame. No budget
  errors.

Pieces: `sketches/score-diagram/1205181-nested-scales`, `sketches/score-diagram/2226792-allotropie`,
`sketches/score-diagram/6854185-disney-chart`. Results: `research/build/results/arena-{1205181,2226792,6854185}.json`.
