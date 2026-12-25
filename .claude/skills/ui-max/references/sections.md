# UI Max: the sections in full

One engine, one library, three sections. The library is shared so that everything Section A built serves Section B
and every later project, and everything they add serves the next. The sections keep the references, the words, the
runs, the pieces and the apps apart, so a bot working on one never confuses or edits another.

## Section A: the art collection
- References: `collection/` (498 items; 389 on-target in 13 families, 78 calibration pieces, 25 bonus; the rest
  off-target), scraped from Are.na, sorted by hand, judged by ten research bots (`research/feasibility/`).
- Words: `docs/families.md` (medium and subject: score-diagram, particle-matter, type-ascii, dither-1bit,
  glitch-signal, line-geometry, xerox-print, chroma-field, zine-flyer, chrome-logo, editorial-poster, pixel-1bit,
  fourth-wall) and `docs/vibes.md` (feel: noir line, paper & ink, toner & grit, 1-bit & stipple, pixel craft,
  signal & glitch, dust & smoke, colour bloom, chrome & bevel, flat editorial, op & warp, type as matter, scan & relief).
- The build run: `research/build/` with `BRIEF.md` (the law), `PLAN.md` (lanes, shifts, launch prompt, outcomes),
  `lanes/<vibe>.json` (each lane's references with verdicts, nearest templates and a `shifts` handover record),
  `results/arena-<id>.json`, `reports/<lane>-<shift>.md`, `aggregate.py` → `README.md`. Thirteen lane bots, one per
  vibe, run in shifts of about three references each; shift 1 and shift 2 are done (76 of 389 built by 2026-11-09),
  shift 3 waits for the user's word.
- Pieces: `sketches/<family>/<id>-<name>/`. The app: `app/` (`app.cmd`): the Calibration Set and the Digitised Set,
  a slot per reference that flips to the best code version.
- Tags: none needed. An entry without a `section` is A.

## Section B: the UI reference set
- References: `collection-ui/` (508 items scraped on 2026-11-09 from twelve Are.na channels and pruned by eye; the
  reading of each channel and the user's taste are in `research/ui-refs/sources.md`). Tagged by ten research bots
  (`research/feasibility-b/`, one file per item, a report per bot, `README.md` the aggregate, `vocabulary.json` the
  integrator's decisions); the manifest carries `family`, `vibe`, `canvas`, `elements`, `screen`, `judge` (verdict,
  expected score, level, layout sentence) and the tags `people`, `candidate`, `a-like`, `off-target`.
- Words: `docs/vibes-b.md`: 15 families (generator-panel, film-fui, game-menu, anime-screen, device-skin,
  vector-y2k, cyber-wire, hud-cockpit, plot-schematic, terminal-dos, cctv-osd, design-spec, instrument-panel, a-like,
  off-target) and 23 vibes (sketch panel, brand console, alert board, menu grid, war room, cockpit readout,
  fan-art skin, vector flash, hologram glow, wireframe cyber, play hud, plot & schematic, instrument console, skin
  bitmap, surveillance frame, phosphor text, spec sheet, dial cluster, station terminal, cel monitor, ransom pop,
  segment glow, bitmap desktop), plus elements, screen words and motion vibes.
- Where it stands: the tagging phase is done; the engine lacks what these screens need (a layout system, lists and
  tables, a panel generator, window chrome and a Winamp skin template, a bitmap-font system, a HUD generator,
  readouts, a screen finish), so expected scores sit at 47 on average and 10–40 on bitmap screens, HUDs over footage
  and art-filled skins. Next: the user picks calibration pieces per vibe (201 candidates are flagged), the lanes are cut
  into `research/build-b/`, build bots run in shifts under a Section B brief written from Section A's.
- Pieces go to `sketches-b/<family>/<id>-<name>/`; results to `research/build-b/results/`; the app is `app-b/`
  (`node tools/app.mjs build --section B`), the same page as A's with its own data.
- Tags: `"section": "B"` on every recipe (`recipe.section`), plugin (`plugin.json`), note (front matter) and result
  file made for it. The recipe check and the library read a B entry's vibes from `docs/vibes-b.md`.
- Sheets by vibe: `collection-ui/_sheets/vibes/` (served at /collection-ui/_sheets/vibes/).

## Section other: anything outside both
- What: a website or product UI (a marketplace, a landing page, a dashboard), a game, a one-off design, a client's
  thing: work that is neither a recreation of an A reference nor of a B reference.
- Home: `projects/<project>/` for designs and sites, `games/<project>/` for games, named after the thing in
  kebab-case (`yescuts-marketplace`, `ice-board`). The project keeps its own brief, pieces, pages and renders there.
  A piece folder has the same shape as a sketch (a document or a code piece with `index.html`), so `capture.mjs`,
  `inspect.mjs` and the preview work on it; `compare.py` only if the brief gives a reference image.
- The vibes come first: the project's `vibes.json` (written by `node tools/vibes.mjs pick` when the user chooses in
  the picker window, or `set` when the user named them or asked the AI to choose) records two or three vibes with
  who picked them, when, and a note; every later session reads it before building (`vibes.mjs show`).
- The library: use it exactly as A and B do (search three ways, the order of moves). What the project **adds**
  carries `"section": "other"` and `"project": "<project>"` on the recipe or plugin, with vibes from either section's
  list (a UI's feel is usually a Section B word, a texture's a Section A word). If the project only reuses, nothing is
  tagged and nothing is added. `node tools/library.mjs list --section other` lists the projects' contributions.
- No research run, no lanes, no app of its own unless the project is one.

## The separation rules, in one place
- A Section A bot never reads, judges or builds anything in `collection-ui/`, `research/feasibility-b/`,
  `research/build-b/`, `sketches-b/` or `docs/vibes-b.md`; a Section B bot never touches `collection/`,
  `research/feasibility/`, `research/build/`, `sketches/`. Both briefs say so.
- One vocabulary per section: a B recipe with an A vibe fails the check and the other way round; a Section other
  entry may use either.
- One app per section; one sheets folder per collection; one results folder per run.
- `a-like` items in Section B (no interface in the picture) carry Section A vibes and may move to A on the user's word;
  nobody moves them on their own.
- Tools that resolve `arena-<id>` look in `collection/`: a B item or a project file is passed as a path.

## The JSON, as written
A B template's block:
```json
"recipe": { "vibe": ["menu grid"], "family": "game-menu", "section": "B", "origin": "bot-made", "by": "menu-grid-1",
            "reference": "arena-10818777", "note": "…the process in one sentence…" }
```
A Section other plugin's manifest:
```json
{ "name": "card-grid", "kind": "system", "summary": "…", "vibe": ["menu grid"], "origin": "bot-made", "by": "yescuts-bot",
  "since": "2026-11-15", "status": "proposed", "section": "other", "project": "yescuts-marketplace" }
```
