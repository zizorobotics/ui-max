# The build run: structure, bots and waves (approved by the user 2026-11-08; wave 1 is a 3-bot test, see the end)

Everything a bot reads is `BRIEF.md` (this folder). This file is for the user and the integrator: how the run is cut.

## Lanes: one per vibe
The 389 on-target references are queued in 13 lanes, one per vibe (`lanes/<vibe-slug>.json`, built from the feasibility
verdicts). Each lane is ordered: the first-wave picks, then the rest by expected score, highest first, so the easy pieces
fill the library with templates before the hard ones need them.

| lane | references | now / close / partly / not-yet | mean expected | shifts of 7 |
|---|---|---|---|---|
| paper & ink | 84 | 20 / 38 / 25 / 1 | 65 | 12 |
| dust & smoke | 43 | 0 / 17 / 20 / 6 | 52 | 7 |
| 1-bit & stipple | 40 | 9 / 14 / 15 / 2 | 61 | 6 |
| flat editorial | 37 | 11 / 17 / 7 / 2 | 67 | 6 |
| noir line | 37 | 17 / 11 / 7 / 2 | 70 | 6 |
| signal & glitch | 33 | 0 / 12 / 12 / 9 | 47 | 5 |
| type as matter | 25 | 2 / 13 / 10 / 0 | 60 | 4 |
| op & warp | 21 | 2 / 13 / 6 / 0 | 62 | 3 |
| toner & grit | 19 | 0 / 7 / 9 / 3 | 48 | 3 |
| colour bloom | 14 | 1 / 7 / 5 / 1 | 56 | 2 |
| chrome & bevel | 14 | 0 / 1 / 12 / 1 | 46 | 2 |
| pixel craft | 13 | 10 / 2 / 0 / 1 | 87 | 2 |
| scan & relief | 9 | 2 / 2 / 3 / 2 | 53 | 2 |

## Bots: a shift is one bot, one lane, 7 references
A bot's context cannot hold 40 builds, so a lane is worked in shifts: one bot takes the next 7 references of its lane (one
vibe only, so it reads the manual's by-vibe section once and gets into the vibe's process), builds, measures, saves, reports.
The next shift in that lane starts from the lane file and the result files already written. About 60 shifts cover the
collection. Shifts run 8 at a time (the GPU lock serialises captures; eight bots keep it busy without queueing long), so a
wave of 8 shifts takes roughly 3–4 hours and the whole collection 7–8 waves.

Between waves the integrator: runs `node tools/plugins.mjs check --all`, `node tools/recipes.mjs check`, `node tools/library.mjs
check` and `build`, reviews new plugins (status `reviewed`), aggregates the result files into `research/build/README.md`
(predicted vs reached per vibe, what the library gained, the gaps still open), commits, and re-cuts the next wave.

## Wave 1: the check wave (13 bots, 3 references each)
Before the collection runs, one shift per lane builds its lane's three picks: the best `now`, a middling `close` and the best
`partly` (two or one where the lane has no such verdict). 37 references, 13 bots at once (the GPU can take it: 13 × 3 ×
8 captures ≈ 300 captures over ~3 hours). It tests three things at once: the research's predictions against measured
results, the brief itself (what bots misread), and the library discipline (do they reuse, do they make plugins only when
they should). The run of the collection is re-cut from what wave 1 shows.

| lane | now | close | partly |
|---|---|---|---|
| paper & ink | arena-1205181 (88, a paper figure: three rings and labels) | arena-2226792 (66, Kayn's Allotropie score) | arena-6854185 (58, Disney's hand-lettered chart) |
| dust & smoke | — | arena-19237636 (65, a glittering stream of grains) | arena-27848686 (55, the lit grey sphere of grains) |
| 1-bit & stipple | arena-32412179 (90, the SNORK melting logo) | arena-5152579 (64, a lattice of pixel crosses over blobs) | arena-2034792 (58, the engraved bison, dithered) |
| flat editorial | arena-25070182 (93, twelve circles after Cassell's) | arena-1489014 (66, a one-ink riso flyer) | arena-474341 (56, One Hundred Patterns book cover) |
| noir line | arena-841677 (94, twenty swaying rings) | arena-14255254 (65, glowing strands) | arena-1417254 (55, a conference diagram of labelled circles) |
| signal & glitch | — | arena-999878 (64, a glitched lavender loop) | arena-6319988 (57, tower facades) |
| type as matter | arena-3284909 (88, a 10×10 grid of periods) | arena-1092219 (62, a line-printer map) | arena-9600294 (58, a drawing tool's recording) |
| op & warp | arena-1160619 (85, concentric half rings) | arena-35125526 (62, Mickey on a tube of lines) | arena-1205215 (52, a three-panel journal figure) |
| toner & grit | — | arena-5328999 (62, Sheridan's Stretched Plant 2) | arena-1868947 (55, the blue riso zine spread) |
| colour bloom | arena-4000934 (74, scanned music-video frames) | arena-29855773 (68, soft hollow forms in motion) | arena-9602191 (50, an audio visualiser) |
| chrome & bevel | — | arena-32412198 (76, a demoscene logo on navy) | arena-32412051 (52, a 16-colour demoscene logo) |
| pixel craft | arena-4351144 (100, the house sheet) | arena-4351174 (74, the woven-rug pixel art) | — |
| scan & relief | arena-1240484 (84, Agnes Martin's Gratitude, framed) | arena-3923764 (60, Maria Lai's thread on photocopy) | arena-1965622 (52, folded walls, a 3D render) |

## The launch prompt (what each bot is started with; the brief holds the rest)
```
You are build bot <lane>-<shift> (your name for everything you sign: "by": "<lane>-<shift>") in the UI Max project,
working folder C:\Users\ASUS\Documents\Claude\UI-Design. Your lane is <vibe> and your batch is these <n> references, in
this order: <arena-ids>. Their verdicts, processes and nearest templates are in research/build/lanes/<vibe-slug>.json.

Read research/build/BRIEF.md first and follow it exactly. Then read docs/engine-for-bots.md ("The loop you work in",
"Choosing", "By vibe: where to start" for <vibe>, and the system sections your vibe uses) and the <vibe> rows of
docs/vibes.md. Then run node tools/library.mjs list --vibe "<vibe>" once, so you know what the library already holds
for your lane before the first reference.

Per reference: the verdict file, the library search three ways, reuse before making, the loop in its box, the result
file as soon as the box ends. What the library lacks you make as a plugin or a template, tagged bot-made with your
name, through the tools and their gates. When nothing in the library carries the reference's core process (rare: a
partly or not-yet verdict is the usual sign), you may go down to the atoms and write your own rule, emitter (an
emit-phase rule) or shade, inline first and as a plugin when it will be needed again, as the brief says. The rules in
the brief are hard: the GPU tools only, your own folders only, git read-only, a refused command is final.

Where your work lands is part of the work. The app (app.cmd, "Digitised Set") shows every reference of the collection
in its own slot and flips a slot to your version by the arena id in your folder name: sketches/<family>/<id>-<name>/,
where <family> is the reference's "family" in collection/manifest.json (the lane file repeats it) and <id> the bare
number of arena-<id>; a capture in that folder's renders/ is what the app shows. Give piece.json and your result file a
one-line "label": the key of your code, the element new to the library (never a reused template; "nothing new" is an
honest label). Nothing of yours goes anywhere else: not into collection/, not into another piece's folder.

Finish with research/build/reports/<lane>-<shift>.md and a final message of at most 12 lines: per reference the by-eye
score against its prediction, what you added to the library, the report's path.
```

## What the user decides before wave 1
1. The brief (`BRIEF.md`): its emphasis (library first, make your own only after), the time box, what is saved.
2. The structure: 13 lanes by vibe, shifts of 7, 8 at a time; wave 1 as the check wave of 13 × 3.
3. The policy on using the reference itself (the `[DECISION PENDING]` section of the brief): the default lets bots trace,
   transcribe and use the reference's own photograph with `"source"` recorded; real people and products stay stand-ins.
4. Who reviews plugins: the gate is mechanical (`plugins check`); the integrator reviews between waves; bots use their own
   plugins at once without waiting.

## As approved (2026-11-08): wave 1 is a test of three bots
The user approved the brief and the structure with one change: before the 13-bot check wave, three bots run as a test,
three lanes, each on its lane's first three references (the wave-1 picks). The operator session (Fox) starts them as
viewable Claude Code sessions nested under it, titled `Bot 1: <vibe>` with the vibe in two or three words, in the main
checkout (no worktrees: the GPU lock, the library and the result files are shared, and the integrator commits). Suggested
three, one of each character: `Bot 1: Paper & Ink` (the biggest lane), `Bot 2: Dust & Smoke` (the atom-level path: its
references need rules and emitters of their own), `Bot 3: Noir Line` (the reuse path: templates carry it). The 13-bot
check wave and the shifts follow what the test shows.

## Bots 4–8 (2026-11-08, evening): the next five lanes on their picks
After wave 1 was integrated (commit 0cced98) and the app built, the user started the next five lanes in the table's order,
each on its lane's wave-1 picks, as `Bot 4: 1-bit & Stipple`, `Bot 5: Flat Editorial`, `Bot 6: Signal & Glitch`,
`Bot 7: Type as Matter`, `Bot 8: Op & Warp` (shift 1 of each lane, signed `<lane>-1`), on Opus 5.5 at max effort,
nested under the operator session with its 6-minute watch. The remaining five lanes (toner & grit, colour bloom, chrome &
bevel, pixel craft, scan & relief) follow as bots 9–13.

Outcome (integrated 2026-11-09): 14 references in about 50 minutes of wall time, mean 76 by eye against 68 predicted; above
prediction 9, below 4 (both signal & glitch pieces, the ribbon text, the woven field by one point), even 1. Three plugins
(`effect/weave-screen`, `system/stamp`, `system/ribbon`), 13 templates, 6 notes; every result file carries a `label`. The
GPU idled at 2–3 % between captures, the lock was never held long, nothing was written outside the bots' folders (the
analyzer's trace.json beside four references, as the brief now says). What the bots flagged went into the manual, the brief
and the tools (the plugin scaffold's Node import, the embed fallback in analyze and compare, `tools/trace.py`, the shape
`at` default). The 30-minute box still does not fit a gif whose motion must be decoded first (65 and 85 minutes here, 50–70
in wave 1): the same change as before is proposed, 45 minutes for an animated reference.

## Bots 9–10 (2026-11-09, evening): toner & grit and colour bloom on their picks
After bots 4–8 were integrated (uncommitted, with the app), the user started the next two lanes in the table's order, each on
its lane's wave-1 picks: `Bot 9: Toner & Grit` (arena-5328999, arena-1868947; signed `toner-grit-1`) and `Bot 10: Colour
Bloom` (arena-4000934, arena-29855773, arena-9602191, all three animated; signed `colour-bloom-1`), on Opus 5.5 at max
effort, nested under the operator session with its 6-minute watch. The brief is unchanged: the 30-minute box stands, the
45-minute box for an animated reference is proposed and not yet approved. Bots 11–13 (chrome & bevel, pixel craft, scan &
relief) follow.

Outcome (integrated 2026-11-09, afternoon): five references in 51 minutes of wall time, mean 64 by eye against 62 predicted
(toner & grit 90 and 57 against 62 and 55; colour bloom 72, 50 and 52 against 74, 68 and 50): above prediction 3, below 2 (the
rhum scan by two points; the heat halo by 18, footage whose choreography is a stand-in), every piece inside its box (the
Sheridan print 32 minutes with its plugin). Two plugins (`effect/dye-grain`, `effect/scan-grain`, both reviewed), two templates
(`stretched-plant-dyes`, `scan-clip` with its fitter), six notes. GPU 1–17 % between captures, the lock never held long,
nothing written outside the bots' folders. Lessons applied: the manual (dye prints as densities through `paper` with `inks`
and `dye-grain`, density against area, the toner & grit and colour bloom rows, `feather` as σ = feather / 4 on the signed
distance, a document cannot show a reaction or an automaton, `finish` at the source's resolution, `gradient_stops` on a
multi-hue clip, the palette metric's jitter), the brief (three more refused shell forms), the tools (`metrics.pixel_grid` no
longer reads one or two chance tiles as a 2-px grid, which cost arena-4000934 its pixel score and misled its verdict), the
toner & grit lane re-cut (its other colour copies start from `stretched-plant-dyes`), and `.gitignore` for the bots'
measurement images (gif frames, plates, crops: regenerable, and the raw plates carry a signature).

## Bots 11–13 (2026-11-09, afternoon): chrome & bevel, pixel craft and scan & relief on their picks
After bots 9–10 were integrated (uncommitted, with the app), the user started the last three lanes in the table's order, each
on its lane's wave-1 picks: `Bot 11: Chrome & Bevel` (arena-32412198, arena-32412051, both demoscene logos; signed
`chrome-bevel-1`), `Bot 12: Pixel Craft` (arena-4351144, the calibration sheet its template already renders exactly, and
arena-4351174, the rug at a fractional pitch; signed `pixel-craft-1`) and `Bot 13: Scan & Relief` (arena-1240484,
arena-3923764, arena-1965622; signed `scan-relief-1`), on Opus 5.5 at max effort, nested under the operator session with its
6-minute watch. All seven references are still images, so the 30-minute box applies as it stands (the 45-minute box for an
animated reference is still only proposed). With this wave every lane has run its shift 1 and the check wave is complete:
the run of the collection is re-cut from what it shows.

Outcome (integrated 2026-11-09, late afternoon): seven references in 40 minutes of wall time (15:15–15:55), mean 77 by eye
against 71 predicted (chrome & bevel 82 and 66 against 76 and 52; pixel craft 100 and 97 against 100 and 74; scan & relief
85, 63 and 47 against 84, 60 and 52): above prediction 5, even 1 (the house sheet, its template as is), below 1 (the folded
walls by 5, a path-traced render whose light and busy floor an SDF march with one bounce does not reach). By the clock every
piece sat inside the 30-minute box (5–17 minutes by file times), but two bots wrote 35–55 in `minutes`, estimates from
rounds rather than time: the brief now says to count by `date`. Three plugins (`effect/ramp-dither`, `effect/pixel-upscale`,
`system/raymarch`, all reviewed), six templates (`shard-ring`, `tipped-letters`, `woven-rug`, `banded-wash`,
`thread-on-copy`, `folded-walls`), eight notes (three new, five sections appended to existing notes, which the watch flagged
and the brief allows). GPU 0–7 % and 45–53 °C between captures, the lock never held long, nothing written outside the bots'
folders. Borrowed content, recorded in `source`: SCOOPEX's six letter faces, Maria Lai's stitch lines and the rug's cells are
the references' own (no people in them); the house sheet's 100 is the template's. The library stands at 170 atoms, 62
templates, 12 plugins (38 bot-made); 35 references built of 389; the app at 50 with a code version (26 of the 78 calibration
pieces). Lessons applied: the manual (the pixel craft, chrome & bevel and scan & relief rows; a fractional pitch read by
`tools/pitch.py` and `tools/resample.py`, lifted from pixel-craft-1's measure scripts, the research's `pixelgrid-scan` gap;
`effect/pixel-upscale` instead of `blur` for a resampled picture; `ramp-dither` ranges against a global `amiga` snap; which
facet is lit; `text3d`'s depth-centred pivot; a fill's 16 stops; WGSL's template-list trap; `system/raymarch` as the
document route for a raymarched scene and the sun's distance²; compare's stroke deltas on photographs and logos), the brief
(minutes by the clock; `Set-Content`'s byte-order mark), and the three lanes re-cut (chrome & bevel's extruded logos start
from `tipped-letters`; pixel craft's fractional pieces from `woven-rug`; scan & relief's other Martin from `banded-wash`, the
Munari and Smith copies from `thread-on-copy`, the helmet from `system/raymarch`).

## Shift 2, bots 1–7 (2026-11-09, evening): the same bots continued, calibration pieces first
With the check wave complete and committed (3cdf7cb), the user asked for the second shift of the first seven lanes (paper &
ink, dust & smoke, noir line, 1-bit & stipple, flat editorial, signal & glitch, type as matter), "for now", and that the bots
keep the context of what they built. The lanes are one per vibe, so a shift-2 batch is the same kind of reference as the
bot's first; and the bot that built shift 1 is continued in its own session (each at 34–59 % of a 1M-token window) rather
than started fresh, told that its lane file was re-cut, its manual row rewritten and the library grown. The batch is cut to
the session's room: 3 references, 4 for signal & glitch (the emptiest session). Within a lane the unbuilt calibration
pieces whose verdict is now or close come first (the user's Calibration Set), then the lane's order; the "partly" calibration
pieces wait for the templates the easier ones leave. The batches are `wave2` in each lane file and
`research/build/shift2-batches.json`; signed `<lane>-2`; the brief unchanged (30-minute box, minutes by the clock); the
6-minute watch against a fresh baseline. Bots 8–13's shift 2 follows when the user says.

| bot | lane | shift-2 batch (calibration role, verdict, expected) |
|---|---|---|
| 1 | paper & ink | arena-670775 (easy, now 86), arena-195587 (medium, close 69), arena-195585 (hard, close 60) |
| 2 | dust & smoke | arena-13419164 (trio, close 68, gif), arena-5630819 (trio, close 68), arena-12646541 (trio, close 62, gif) |
| 3 | noir line | arena-50121193, arena-25014376, arena-28239883 (trio, now 93 / 90 / 90) |
| 4 | 1-bit & stipple | arena-14871647, arena-5966399, arena-250298 (trio, now 86 / 84 / 82, all gifs) |
| 5 | flat editorial | arena-179933 (trio, now 90, gif), arena-174106 (medium, now 88, gif: `kunst-tunnels`' own reference), arena-179934 (trio, close 77, gif) |
| 6 | signal & glitch | arena-1513761 (easy, close 66, gif), arena-263741 (medium, close 66), arena-3900170 (trio, close 62, gif), arena-859600 (trio, close 62, gif, family fourth-wall) |
| 7 | type as matter | arena-1515156 (trio, close 78, gif), arena-10025454 (trio, close 72, embed), arena-11579709 (trio, close 72) |

Outcome (integrated 2026-11-09, evening): 22 references in 55 minutes of wall time (17:25–18:20), mean 79.5 by eye against
76.0 predicted: above 16, even 1 (the KUNST gif, its template as is), below 5 (all three dust & smoke pieces, 62 / 48 / 55
against 68 / 68 / 62; the colour streak still 63 against 66; the window trails 55 against 62). By lane: paper & ink 90 / 70
/ 62 against 86 / 69 / 60; noir line 94 / 94 / 95 against 93 / 90 / 90; 1-bit & stipple 90 / 95 / 96 against 86 / 84 / 82;
flat editorial 93 / 88 / 85 against 90 / 88 / 77; signal & glitch 68 / 63 / 70 / 55 against 66 / 66 / 62 / 62; type as matter
92 / 90 / 95 against 78 / 72 / 72. Every box held by the clock (1–26 minutes a reference). Five plugins (`rule/let-go`,
`rule/path-birth`, `rule/frilled-skin`, `effect/shear`, `system/mark-grid`, all reviewed), 17 templates, eight new notes and
six sections appended to existing ones (flagged by the watch, allowed). GPU 6–11 % and 41–44 °C between captures, the lock
never held long, nothing written outside the bots' folders. Continuity worked: no session compacted, and the bots reused
their own shift-1 scripts, templates and findings. Library 170 atoms, 79 templates, 17 plugins (60 bot-made); 57 of 389
built; the app at 66 with a code version, 42 of the 78 calibration pieces.

A correction, owned here: the shift-2 message told every bot its lane file had been re-cut with a "Shift 1" note and
re-ordered `start_from`. That had been done only for the last four lanes (toner & grit, chrome & bevel, pixel craft, scan &
relief), not for these seven, and six bots said so and worked from their shift-1 reports instead. Fixed for all 13 lanes:
each lane file now carries a top-level `shifts` record (per shift: bot, report, references with scores, templates,
plugins, notes, the integrator's digest of the lessons), and every unbuilt item's `start_from` leads with the lane's newest
templates of the same family; the next shift's message points bots at `shifts`. Lessons applied: the manual (the seven
lane rows; the `finish` system's opaque default; data images with `srgb: false`; the keys `wrap` rule and the capture's
compile-error symptom; strokes `dash` semantics and notched heads; vec4-list capacity and `p.kind` in the plugins section),
the brief (no WGSL or `$` in a one-liner; `a:-1.5` tokens), and `lib/engine/post.js`'s blur comment (one pass ≈ σ 1.64 ×
radius; the library summary quotes it). Open: fold the corrected boxes of `179933-talk-normal` into the `talk-normal`
template (flat-editorial-2's finding); the three dust & smoke misses name the lane's gaps (photo content, a twisted sheet
section, crisper leaves).

## Shift 2, bots 8–13 (2026-11-09, evening): the last six lanes, the same way
Started on the user's word right after bots 1–7's shift 2 was integrated: the six shift-1 sessions continued (op & warp
47 %, toner & grit 47 %, colour bloom 55 %, chrome & bevel 43 %, pixel craft 35 %, scan & relief 56 % of their windows),
3 references each and 4 for pixel craft, the unbuilt calibration pieces with a now or close verdict first, then the lane's
order (`wave2` in the lane files, `research/build/shift2-batches.json`). This time the message points the bots at their
lane file's `shifts` record, which exists. Signed `<lane>-2`; the brief unchanged; the 6-minute watch against a fresh
baseline.

| bot | lane | shift-2 batch (calibration role, verdict, expected) |
|---|---|---|
| 8 | op & warp | arena-205264 (easy, now 78, gif), arena-2185654 (easy, close 66, gif), arena-549724 (trio, close 62, gif, family fourth-wall) |
| 9 | toner & grit | arena-4083612 (hard, close 60, family zine-flyer), arena-5329014 (trio, close 60), arena-5339068 (close 66) |
| 10 | colour bloom | arena-2122734 (medium, close 72), arena-47743789 (close 70, embed), arena-47743793 (close 70, embed) |
| 11 | chrome & bevel | arena-32412096 (hard, partly 52), arena-32412053 (partly 50), arena-32412129 (partly 48): no now or close calibration piece is left in the lane |
| 12 | pixel craft | arena-4351120 (easy, now 97), arena-4351166 (trio, now 97), arena-4351170 (trio, now 96), arena-4351190 (trio, close 80, a 4.8 px pitch) |
| 13 | scan & relief | arena-1240485 (now 83), arena-2601514 (close 63, family score-diagram), arena-25926722 (partly 45): the lane has no calibration piece left |

Outcome (18:40–19:32 by the clock, 52 minutes from the first message to the last report; the bots' own boxes 11–21 minutes
a reference, counted by `date` as the brief now asks): 19 references, all in, mean by eye 74.5 against 69.2 expected (13
above, none even, 6 below: op & warp's two gifs, 64 against 78 and 60 against 66, whose own fields and currents are not
copied, only their kind; toner & grit's product sheet, 58 against 66, products as geometry only; scan & relief's three, 82
against 83, 61 against 63 and 36 against 45 with a stand-in city). Pixel craft 98–100 on all four with one method
(resample → transcribe → prove in node → capture). Two plugins made, `system/tube` and `effect/scan-sweep`, and one
extended, `effect/pixel-upscale` with the `export-cubic` kernel, all three reviewed; 12 templates (`grain-screen`,
`slat-currents`, `striped-knot`, `sliced-caps`, `orb-run`, `stick-heap`, `salmon-seal`, `crumble-tag`, `ice-board`,
`graded-wash`, `crater-net`, `slid-copy`); three fitters in colour bloom now (a chemigram twin, a capsule fitter, the
feathered masses). Notes appended to raymarch, pixels, text3d, copyGeneration, paper and strokes; new notes relief,
shader, toner-mailer, dye-grain and orb-bleed. Gates: 19 plugins, 91 recipes, 280 library entries; aggregate 76 of 389
built; the app 83 of 389 on-target and 51 of 78 calibration pieces digitised, 112 versions. GPU 4–7 %, 40–43 °C throughout; every modified file was a bot's own shift-1 file; five shell-guard refusals in all (a
`k:` token in a `python -c`, a `cd` chain through `../../../..`, a grep pattern read as a path, a `..` argument from inside
a `measure/` folder, `2>$null`), none retried; chrome & bevel had none. Lessons applied: the manual (the six lane rows; a stepped capture's pairing in step 3; strokes R S placement
and the even-function beat; raymarch `material()` and `F.*`; the camera's missing roll; scalar `params`; the pixel method
and the shrink test; products as a cap), the brief (the `sketch.js` depth in step 3, `a:b` end-exclusive and stepped
captures in step 4, branded objects in the policy), the lane files' `shifts` records (shift 2 for all 13 lanes). Open: the
comparer's hints the bots flagged (a blur hint before reading scale, the grain metric on a white border, the palette
count, stroke deltas on window grids and graticules) are `tools/` work; `transcribe.py`, `raster.mjs`, `capsules.py` and
`net.py` could be lifted to `tools/`; fold `179933-talk-normal`'s boxes into its template.

## Where things land
- pieces `sketches/<family>/<id>-<name>/`, templates `recipes/`, plugins `plugins/`, notes `library/notes/`
- results `research/build/results/arena-<id>.json`, reports `research/build/reports/<lane>-<shift>.md`
- the library page `library/index.html` (serve the repo: `node tools/serve.mjs`, then http://127.0.0.1:8417/library/)
