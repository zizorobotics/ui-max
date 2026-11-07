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

## Where things land
- pieces `sketches/<family>/<id>-<name>/`, templates `recipes/`, plugins `plugins/`, notes `library/notes/`
- results `research/build/results/arena-<id>.json`, reports `research/build/reports/<lane>-<shift>.md`
- the library page `library/index.html` (serve the repo: `node tools/serve.mjs`, then http://127.0.0.1:8417/library/)
