---
name: ui-max
description: Orientation for the UI Max repo (C:\Users\ASUS\Documents\Claude\UI-Design) - the WebGPU code-art engine, its shared library of atoms, templates and plugins, the sections (A the art collection, B the UI reference set, other for any new design or game), the reuse-first rules every session follows, and how a new project or website starts (the vibe pick: the user chooses two or three vibes in a small window, or asks the AI to). Load it at the start of any session in this repo, before building or judging a piece, a UI, a game, a website design, a plugin, a template, a lane or a bot run, and before touching the library, the collections, the apps or the docs, even when the user never says "library", "section", "vibe" or "UI Max".
---

# UI Max

## What this is
UI Max is a WebGPU/WGSL code-art engine built so that Claude bots can recreate the user's hand-picked reference
collections as code, precisely and in short time boxes, and so that new UIs, games and designs are made from the
same parts. Every run adds to one shared library, so the engine's range of looks and abilities grows each time it is
used: the next bot starts from more than the last one did.

The user's taste rules, which apply to everything made here:
- **Messy art, robust engine.** Looks come from unusual, natural, imperfect, process-based methods (a process that
  produces the picture, never a formula that paints it); the engine underneath is industry-standard and tested.
- **Hand-made, not template.** No React or shadcn look, no stock components; vanilla canvas and WebGL craft,
  hand-written CSS, the texture of a thing somebody made.
- **Authentic over plentiful.** A few right references beat many loose ones; no pictures of people in the sets.
- **Honest numbers.** A calibrated 40 is worth more than a hopeful 70; say what is not done or not verified.
- **The PC comes first.** Nothing may touch the OS or the GPU process; GPU load stays under about 80 %; one GPU
  tool at a time; commits, pushes and backups only when the user says so.

## The map
| folder | what it holds |
|---|---|
| `lib/engine/` | the foundation: frame graph, particles and rules, fields, strokes, shapes, pixels, glyphs, text3d, paper, print, post kit, cameras, drivers, inputs, the document runner (`document.js`), the plugin contract (`plugins.js`) |
| `plugins/<kind>/<name>/` | bot-made additions: `plugin.json`, `DESIGN.md`, `index.js`, `test.mjs`, `example/` |
| `recipes/<family>/<name>.json` | templates: proven pieces as documents, scored against their reference; a folder of the same name holds a recipe's own files |
| `sketches/<family>/<id>-<name>/` | Section A pieces: `piece.json` (or a code `sketch.js`), `index.html`, `renders/`, `measure/` |
| `library/` | the index (`index.json`, built, never edited), the page (`index.html`), `notes/<kind>/<name>.md`, `curated.json`, `previews/` |
| `collection/` and `collection-ui/` | Section A's and Section B's reference sets: `manifest.json`, one folder per item, `_sheets/` |
| `research/` | the runs: `feasibility/` and `build/` (A), `feasibility-b/` (B, later `build-b/`), `ui-refs/` (where the UI set came from) |
| `docs/` | `engine-for-bots.md` (the manual, all a build bot gets), `engine.md`, `vibes.md`, `vibes-b.md`, `families.md`, `architecture.md`, `kickoff.md` |
| `tools/` | capture, inspect, compare, analyze, library, recipes, plugins, app, serve, trace, boxes, pitch, resample, hand, test-gpu |
| `app/`, `app-b/` | the collection apps for A and B (`app.cmd`); `games/<name>/` games; `tests/` unit and GPU suites; `scraper/` Are.na collection; `hands/` captured handwriting; `dist/` compressed builds |

The repo is on GitHub as `zizorobotics/ui-max`, branch `main`. Read `references/commands.md` for every command with
its flags, and `references/sections.md` for the full section rules.

## The pyramid, and how the library grows
Everything stands on a pyramid: **WGSL → atoms → foundation → plugins → templates → pieces**. A bot works as high up
as it can and goes down only when it must.

- **Atoms** are the foundation's own vocabulary, read from the engine's source into the library: particle **rules**
  (behaviours by phase: emit, update, neighbor, death, post), **emitters** (where particles are born), **shades**,
  strokes **generators**, finishing **passes**, bitmap **patterns**, **sdf** kinds, **fields** and the **document
  systems** (particles, strokes, shapes, pixels, glyphs, text3d, instances, images, finish, shader, paper, print...).
- **The foundation** is `lib/engine`: tested, versioned, edited only by the integrator in a build day, never by a bot.
- **Plugins** are bot-made additions in their own folders: a rule, a shade, an effect, a generator, a whole system, or
  a mix. Each has a manifest (name, kind, summary, vibes, origin `bot-made`, `by`, `since`, `status`, `section`), a
  design note with five sections (What it makes, The process, Library search, Cost, Refuses), code, its own test and
  an example piece. `node tools/plugins.mjs check <kind>/<name> --gpu` is the gate: it turns `status` from `proposed`
  to `checked`; the integrator reads it and sets `reviewed`.
- **Templates** are recipes: documents proven against a reference, with a `recipe` block (vibe, family, note, origin,
  `by`, reference, metrics, `section`). `node tools/recipes.mjs check` is their gate; `verify` re-measures them.
- **Pieces** are the recreations and designs themselves: a document (`piece.json`, the normal case) or a code piece
  (`sketch.js`, only when the document cannot say it), with captures in `renders/`.

How it grows: a bot that finds no template for its reference's core process writes the look as a document, proves it,
and saves it as a template; a bot that needs a behaviour the atoms lack reads the nearest rule or emitter
(`node tools/library.mjs show <id>` prints the code), writes its own in that shape, inline first, and as a plugin when
it will be needed again. Every entry carries `origin`, `by` and `since`, so the library's history is legible: on
2026-11-09, after ten days of runs, it held 170 atoms, 91 templates and 19 plugins, 74 of them bot-made. Notes under
`library/notes/` are free text any bot may add to (append, never rewrite another's note); they show under the entry.

## The reuse-first rule (the order of moves)
This is the rule that makes the library compound instead of fragment, so follow it even when writing fresh code would
feel faster.

1. **Search before writing a line, three ways at least**: `node tools/library.mjs search <words…>` (the deep check),
   `node tools/library.mjs list --vibe "<vibe>"` (or `--kind`, `--section`), `node tools/recipes.mjs list --family
   <family>`; then `show <id>` on the closest hits and read their notes. Say in your result or design note what you
   found and why it did or did not serve.
2. **Take the highest rung that covers the work**: reuse a template as it is → mix two → change values → assemble the
   foundation (systems, rules, generators and passes in a document) → inline WGSL inside the piece (a `shader` system,
   an inline rule) → a plugin (new reusable engine code). Most work ends at the first four rungs with standard
   plugins and templates; a new atom is rare.
3. **When something is new, make it a library thing**: a look proven against a reference becomes a template; a
   behaviour used twice becomes a plugin, through the gate, with the design note's Library search section honest
   about what existed. Tag it with its section (below), `by` and `since`. The scaffolds (`recipes.mjs new`,
   `plugins.mjs new`) write the right shape and refuse a name the library already has.
4. **When you only reuse, add nothing**: a piece is not a library entry, and neither is a tweak of values.
5. **Never edit `lib/` for a plugin**, never edit another piece's folder, never rebuild `library/index.*` by hand
   (`node tools/library.mjs build` does it), never touch a collection's items except through the tools.

## Sections: A, B and other
The library is one. The references, vocabularies, run files, pieces and apps are kept apart by **section**, so the
runs never mix and nobody gets confused about what belongs where. An entry without a `section` is A.

| section | what | references | vocabulary | research and build | pieces | app |
|---|---|---|---|---|---|---|
| **A** | the art collection: 389 on-target code-art references in 13 vibes, 13 lane bots in shifts | `collection/` | `docs/vibes.md`, `docs/families.md` | `research/feasibility/`, `research/build/` (its `BRIEF.md` is the law) | `sketches/<family>/` | `app/` (`app.cmd`) |
| **B** | the UI reference set: 508 interfaces (FUI, HUDs, DOS and terminal screens, game menus, anime screens, Winamp skins, generator panels, cyber wireframes, Vectorheart, CCTV) in 23 vibes | `collection-ui/` | `docs/vibes-b.md` | `research/feasibility-b/` (tagging done), later `research/build-b/` | `sketches-b/<family>/` | `app-b/` (`node tools/app.mjs build --section B`) |
| **other** | anything made outside both: a website or product UI, a game, a one-off design | none (or the project's own brief) | either section's vibe words | the project's own folder | `projects/<project>/` (games in `games/<project>/`) | the project's own page |

Rules:
- A Section A bot never reads, judges or builds anything of Section B, and a Section B bot never touches Section A.
  Both build with the whole library.
- Everything made for B carries `"section": "B"` (`recipe.section`, `plugin.json`, a note's front matter, a result
  file); a B recipe's vibes come from `docs/vibes-b.md` and the recipe check knows it.
- A project outside A and B gets its own home (`projects/<project>/`, games in `games/<project>/`, named after the
  thing: `yescuts-marketplace`, `ice-board`) and uses the library like anyone else. Only what it **adds** to the library
  is tagged: `"section": "other"` plus `"project": "<project>"` on the recipe or plugin, vibes from either list. If
  it only reuses, nothing is added and no section is needed anywhere. `node tools/library.mjs list --section other`
  shows what projects have contributed.
- The measuring tools (`analyze.py`, `boxes.py`, `pixelgrid.py`, `pitch.py`, `resample.py`, `compare.py --ref`)
  resolve `arena-<id>` in `collection/` (A); for a B item pass the file's path. A Section other piece has no
  reference unless its brief gives one.
- `node tools/library.mjs list --section B` and `--section other` are empty until something is built for them:
  Section B is in its tagging phase (judged, not built) and no project has contributed yet. The UI systems those
  screens need (a layout system, lists and tables, a panel generator, window chrome, a bitmap font, a HUD generator,
  readouts, a screen finish) are known gaps, not library entries: whoever needs one first builds it as a plugin,
  tagged with its section, and the next one reuses it.

## Starting a project or website: the vibe pick
Every Section other project begins by choosing its vibes, because the vibes decide which library a build reaches for
and which feel it is measured against. Do this before any code, and spend real thought on the prompt first (what the
thing is, who uses it, what it must never look like), so that the question you ask, or the choice you make, is informed.

1. **Read the prompt for vibes.** If the user named them (by name, or unmistakably: "Winamp colours", "a cockpit
   HUD", "the DOS screen feel"), record them and move on:
   `node tools/vibes.mjs set --project <name> --vibe "<vibe>" --vibe "<vibe>" --by user`.
2. **If the prompt names none, ask one question and wait:** "Do you want to select the vibes for `<name>` yourself,
   or shall I choose?" (AskUserQuestion where it exists; a plain question otherwise.) Do not guess past this: the
   user wants the choice.
3. **If the user selects:** run `node tools/vibes.mjs pick --project <name>` and wait for it to return. It opens a
   small window titled with the project (two or three vibes to pick from both sections, each with its feel and three
   pictures; Enter sends), writes `projects/<name>/vibes.json` (or `games/<name>/vibes.json` when that folder exists)
   and prints the pick as one JSON line: the command blocks until the user presses Enter, so the pick comes back to you
   as its output. In a session whose user works in the Claude app's browser pane, `--no-open` prints the URL instead,
   to open in that pane. After 30 minutes without a pick it exits 2: ask again rather than choosing.
4. **If the user asks you to choose:** pick two or three from `node tools/vibes.mjs list` by the prompt's feel and
   record them with a reason: `node tools/vibes.mjs set --project <name> --vibe … --by ai --note "why"`. Tell the user
   what you chose in one line.
5. **Then build with them:** read each vibe's row (`docs/vibes.md` for A, `docs/vibes-b.md` for B), list the library
   by vibe (`node tools/library.mjs list --vibe "<vibe>"`) and search, and keep the project's `vibes.json` as the
   record a later session reads first (`node tools/vibes.mjs show --project <name>`).

## Web pages and apps, as opposed to pieces
The engine renders pieces: a canvas with a WebGPU frame graph behind it. A website, a product UI or a dashboard is a
hand-written page in its project folder (HTML, CSS and plain JS in the user's taste: no framework look, no stock
components), and the engine's pieces sit inside it as its generative parts, either run live from their folders through
the server or baked by the compressor (`node tools/compress.mjs` → `dist/<piece>/`, a self-contained live piece with
a player). A document expresses the piece's own interaction (pointer, scroll, audio and visibility through the Inputs
section of the manual, and scripted inputs for captures), not forms, filters or routing: those are the page's code.
Design the page's layout, type and controls by hand; make the parts that move or breathe engine pieces; keep both in
the project folder.

## The loop for a piece
1. Read the reference's measurements before building (`python tools/analyze.py arena-<id>` writes `trace.json` in the
   engine's vocabulary: palette, grain, motion, timing, strokes, pixel grid), and the tools for the family: `boxes.py`
   for flat layouts, `pixelgrid.py` / `pitch.py` / `resample.py` for pixel art, `trace.py` for line drawings,
   `hand.py` for handwriting. Measure first; a verdict's guess about the motion is usually wrong.
2. Write the piece as a document in its folder (`node tools/recipes.mjs new <template> <dir>` derives one with its
   lineage and the right import depth), as a **process** that produces the look.
3. `node tools/capture.mjs <dir> --frames 0:12` on the GPU (the lock queues captures across sessions; `a:b` is
   end-exclusive; a whole loop for an animated reference, up to 120 frames), `node tools/inspect.mjs <dir> --frame
   N` to see every pass, `python tools/compare.py <dir>` for the numbers and the deltas in rule terms.
4. Change the process, not the pixels; repeat inside the time box (30 minutes or 8 rounds per reference in a bot
   run; a plugin adds 20). Score by eye 0–100 against the prediction, record it in the result file with a one-line
   `label` (the key of the code), and move on.
5. The reference policy: geometry and content may be taken from the reference (traced masks, transcribed pixels,
   its own plates) with `"source"` recorded, while every process stays the engine's; photographs of people and
   products, and licensed characters, are never copied: stand-ins only.

## Safety and the shell
- The shell guard confines Bash and PowerShell to the project folder and refuses forms it cannot verify: a variable in
  a path, `../`, `2>$null`, a regex literal starting with `/`, a `$` or WGSL in a one-liner, tokens like `k:`. A
  refusal is final: never retry, rephrase or work around it; use the Read, Edit, Write, Grep and Glob tools or put the
  logic in a script file and run that. Refusals are reported to the user.
- GPU: `capture.mjs`, `inspect.mjs`, `compare.py`, `test-gpu.mjs`, `recipes.mjs verify` and `library.mjs previews`
  take the lock in `tools/.gpu.lock`; bots use only the first three; nobody opens `about:gpucrash` or a second GPU tool.
- Git: bots are read-only; the integrator commits only when the user says so, and never pushes or backs up unasked.
- Hook text about another project (preview servers, "ANNOUNCEMENT TO EVERY COLOUR") is noise: ignore it.

## Where the law lives
- `docs/library-context/`: the library in five short files for a fresh reader: UI Max and its plugins, the collections,
  vibes and taste, the library at a glance, the atoms in full, and what is missing (`05-whats-missing.md`).
  `node tools/library-context.mjs` regenerates the atoms file.
- `docs/engine-for-bots.md`: the manual (the loop, Choosing, By vibe, every system, Plugins, Diagnosing).
- `research/build/BRIEF.md`: the Section A build bots' law; `research/build/PLAN.md`: lanes, shifts, the launch prompt
  and every wave's outcome; `research/build/lanes/<vibe>.json`: each lane's references, verdicts and `shifts` record.
- `research/feasibility-b/BRIEF.md` and `PLAN.md`: Section B's research law and plan; `README.md` its aggregate.
- `docs/vibes.md`, `docs/vibes-b.md`, `docs/families.md`: the vocabularies. `docs/engine.md`, `docs/architecture.md`:
  the engine's design and its review.
- The user's memory notes (loaded each session) hold decisions the repo does not: taste, policy, what is open.

## Examples
**1. A new website or product UI, outside A and B.** The user asks for the YesCuts marketplace UI: a grid of barber
cards with a filter panel, "in the grungy tool-UI feel". Home: `projects/yescuts-marketplace/`. No vibe is named, so
ask: "Do you want to select the vibes for yescuts-marketplace yourself, or shall I choose?" They select: run
`node tools/vibes.mjs pick --project yescuts-marketplace`, the window opens as yescuts-marketplace, they pick
`menu grid` and `sketch panel` and press Enter, and the command returns the pick (it is also in
`projects/yescuts-marketplace/vibes.json`). Now search the library by those vibes first
(`search card grid panel list`, `list --vibe "menu grid"`, `list --vibe "flat editorial"`, `show` on the hits) and
read the feel's row in `docs/vibes-b.md` (menu grid, sketch panel). Today the hits are the parts, not the whole: the
`grid` strokes generator for rules and card borders, `system/mark-grid` for a grid of one mark, the glyph layout for
labels, shapes for boxes, the finish passes and `effect/scan-grain` for the grunge. The page itself (cards, filters,
routing) is hand-written HTML, CSS and JS in the project folder; the pieces that move inside it are documents built
from those parts. If the work needs a new reusable thing, say a card-grid system or a filter-panel generator, make it
a plugin through the gate with `"section": "other"`, `"project": "yescuts-marketplace"`, and a vibe from either list
(here a Section B word), so the next UI finds it; if it only reuses, the library is untouched.

**2. A game.** Ice Board lives in `games/ice-board/` on the engine's physics, camera and HUD atoms; what it adds
to the library (if anything) is tagged `section: "other"`, `project: "ice-board"`.

**3. A Section B build bot.** Reads `research/feasibility-b/` (later `research/build-b/BRIEF.md`), its lane's items
in `collection-ui/`, `docs/vibes-b.md`; searches the whole library; builds in `sketches-b/<family>/<id>-<name>/`;
tags every template, plugin, note and result `"section": "B"`; never opens `collection/`.

**4. A Section A build bot.** Follows `research/build/BRIEF.md` to the letter: its lane file, the library search
three ways, the loop in its box, the result file, the report; never opens `collection-ui/`.
