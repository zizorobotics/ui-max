# Section B: the plan (2026-11-09, late)

## Two sections, one engine
The user's decision (2026-11-09): what exists is **Section A**, the art collection (`collection/`, 389 on-target
references in 13 vibes, `docs/vibes.md`, the feasibility run in `research/feasibility/`, the build run in
`research/build/` with its 13 bots, two shifts done, shift 3 next). The UI reference set scraped the same evening is
**Section B** (`collection-ui/`, 508 items from 12 Are.na channels, `research/ui-refs/sources.md`). The two are kept
apart so nothing gets mixed up: separate references, vocabulary (`docs/vibes-b.md`), research and build folders
(`research/feasibility-b/`, later `research/build-b/`), pieces (`sketches-b/`), and app (`app-b/`, built by
`node tools/app.mjs build --section B`). The library (atoms, templates, plugins, notes) is shared: Section B builds with
everything Section A built, and everything made for Section B carries `"section": "B"` (`recipe.section`,
`plugin.json`'s `section`, a note's front matter, a result file); an entry without a section is A.
`node tools/library.mjs list --section B` lists Section B's additions; `node tools/recipes.mjs check` checks a
Section B recipe's vibes against `docs/vibes-b.md` and a Section A recipe's against the thirteen. The Section A bots'
brief (`research/build/BRIEF.md`) now forbids them Section B, and the Section B brief forbids its bots Section A.

## Where Section B stands
Tagging phase. Section A's path was: a hand sort into families → vibes read from the sheets → ten research bots
judging every reference against the engine (verdict, expected score, process, systems, gaps) → lanes by vibe → build
bots in shifts. Section B follows the same path. The families and vibes are a DRAFT written from the contact sheets
(`docs/vibes-b.md`: 11 families plus `a-like` and `off-target`, 12 vibes); the research bots judge every item against it
and propose corrections; the page is rewritten from their findings; then the user picks calibration pieces, the lanes
are cut, and build bots run in shifts the way Section A's do.

## The research run (this run)
Ten research bots on Opus 5.5 at max effort, fresh sessions nested under the operator, the brief
`research/feasibility-b/BRIEF.md`, one slice each (`slices/bot-NN.json`, cut by channel so a bot's items share a feel):

| bot | slice | items |
|---|---|---|
| 1 | generators (1 of 2) | 50 |
| 2 | generators (2 of 2) | 50 |
| 3 | game ui (1 of 2) | 42 |
| 4 | game ui (2 of 2) | 42 |
| 5 | FUI+ (film interfaces) | 58 |
| 6 | Digital Interfaces • DOS • HUD | 57 |
| 7 | terminal | 57 |
| 8 | WINAMP skins | 42 |
| 9 | sci-fi-hud + cyber interfaces and lines | 55 |
| 10 | Vectorheart + anime interfaces + CCTV + Tools for Generative Design | 55 |

Each item gets a file in `items/arena-<id>.json` with the Section A fields (what, process, systems, start_from, level,
verdict, expected score, confidence, missing, blocker) and the Section B ones (section, channel, family, vibe, layout,
elements, screen, people, calibration_candidate, and the proposals family_new / vibe_new / a_vibe). No GPU, research
files only, git read-only, the shell guard's rules. `python research/feasibility-b/aggregate.py` combines the items
into `README.md` and `summary.json` (by vibe, by family, the proposed vocabulary, elements and screens counted, the
gaps ranked, calibration candidates without people, the a-like and off-target lists). A 6-minute watch
(scratchpad `watch/watch_b.mjs`) checks that nothing lands outside `research/feasibility-b/` and that the GPU lock
stays free of them.

## The launch prompt
```
You are Section B research bot NN in the UI Max project, working folder C:\Users\ASUS\Documents\Claude\UI-Design.
Read research/feasibility-b/BRIEF.md first and follow it exactly: it says what Section B is, what you judge, the file
you write per reference, and the hard rules (research only, no GPU, your own files only, git read-only, a refused
shell command is final, never touch Section A: collection/, research/feasibility/, research/build/). Your slice is
research/feasibility-b/slices/bot-NN.json (<label>, <n> items). Read docs/vibes-b.md and the manual sections the brief
names, look at the contact sheets of your channels, then judge every item of your slice in order, writing
research/feasibility-b/items/arena-<id>.json as you go. Finish with research/feasibility-b/bot-NN.md and a final
message of at most 12 lines: counts by verdict, mean expected score, the top three gaps, your vocabulary corrections
in one line, the report's path.
```

## The research run, as it went (2026-11-09, 22:28–23:30)
Ten bots on Opus 5.5 at max effort, 62 minutes from launch to the last report, every item judged (508 of 508), a
trace for every gif a bot measured, nothing written outside `research/feasibility-b/`, the GPU untouched (4–6 %,
39–42 °C), no shell-guard refusal reported. Mean expected score **47** (now 17, close 113, partly 292, not-yet 86):
above the user's 0–20 because flat vector screens, cel boards, plots and generator canvases are what shapes, glyphs
and strokes already draw; the bitmap screens, HUDs over footage and skins full of art sit at 10–40. Pyramid level:
foundation 358, inline 123, values 23. The vocabulary was too coarse: the bots split `panel & slider` (sketch panel /
brand console, plus canvas kinds), `menu grid` (play hud, station terminal, ransom pop), `war room` (instrument
console, dial cluster), `skin bitmap` (fan-art skin), `drawn console` (renamed alert board; cel monitor split off) and
proposed spec sheet, bitmap desktop and segment glow; `player-skin` widened to `device-skin`, `hud-cockpit` split into
`instrument-panel`, `design-spec` added. Settled in `vocabulary.json` and written back into `collection-ui/manifest.json`:
15 families, 23 Section B vibes plus the Section A vibes of 24 a-like items, 76 items with people, 12 off-target, 201
calibration candidates; `docs/vibes-b.md` rewritten; sheets by vibe and family in `collection-ui/_sheets/`; the Section
B app rebuilt. Top gaps: layout-grid 153 items, slider-panel 101, menu-list 113, window-chrome 86, bitmap-font 77,
reticle-ladder 49, readout-numbers 48, screen-finish 49; content caps footage-under-ui 91, photo-content 76, skin-art
44, typeface-missing 162. Policy questions the bots raised for the user: transcription of a screen's own bitmap and
letters (Section A's pixel route) in Section B; licensed characters (never redrawn); lending a reference's own
photograph when no person is in it. Tool work before the build phase: `collection-ui` id resolution in the measuring
tools, an mp4 or frames mode for analyze.py, a UI mode for its hints, the font list (CJK, Cyrillic), glyphs letter
spacing, outline and wrapping, a perspective layer.

## After the run (the integrator)
Aggregate; rewrite `docs/vibes-b.md` from the findings (families and vibes as the bots saw them); apply `family` and
`vibe` to `collection-ui/manifest.json` and rebuild the Section B app; mark the a-like items (they may move to Section
A later, by the user's word) and the off-target ones; show the user the vibe sheets and the calibration candidates;
cut the lanes into `research/build-b/lanes/` and write `research/build-b/BRIEF.md` from Section A's with the Section B
rules; then build bots, in shifts, on the user's go.
