# Feasibility research: can today's engine make each reference?

Written by the integrator for the ten research bots (2026-11-07). Research only: nobody builds or renders in this round.

## The job
The engine exists so that a Claude bot, given ONE reference from the user's collection, recreates it in code in 20–30
minutes, precisely. Before build bots start on the whole collection, you check each reference in your slice against the
engine as it is today and answer: can we make this now? With what? What is missing? How close would a bot get?

Your slice is `research/feasibility/slices/bot-NN.json` (your number is in your prompt). Each entry has the id, the item
folder, its kind (image, gif, embed = a video we only have a preview of, link = a web page we only have a preview of),
the pictures to look at (`view`, `frames`, `original`), a `trace` path when the analyzer already ran, and `idea`: a written
description of the piece (see, move, steal, refuses, motion, vibe, palette).

## Read first (about 15 minutes, once)
1. `docs/engine-for-bots.md`: "The loop you work in", "Choosing: the order of moves", all of "By vibe: where to start",
   then the system sections your vibes use (Grep `^## ` for the headings). This manual is all a build bot gets.
2. `docs/vibes.md`: the per-vibe table ("what caps it now") and the calibration table ("Calibration round (measured)"):
   one reference per vibe, recreated by a bot, scored by eye.
3. `node tools/recipes.mjs list --vibe "<vibe>"` for each of your vibes (and `node tools/recipes.mjs list` once): the
   proven pieces a build bot starts from. `node tools/recipes.mjs show <name>` when you need to know what one does.

## Per reference (aim for 3–4 minutes each)
1. Read the entry's `idea`, then look at the picture: `view`, else 2–3 of the `frames` for a gif, else `original`
   (the Read tool shows images).
2. Numbers when the look depends on them (dither, line widths, palette, motion, timing): if `trace` is set, Grep the
   fields you need from it (`hints`, `vibe_guess`, `motion_type`, `palette_stats`, `timing`, `strokes`); if it is null,
   run `python tools/analyze.py arena-<id> -o research/feasibility/traces/arena-<id>.json` and Grep that. Always for a
   gif; for a clear still picture only when you need a number. Never run analyze.py without `-o` (it would rewrite
   tracked files in `collection/`).
3. Decide, in the engine's own words:
   - `process`: one sentence, the process that makes the look (a process, not a formula that paints it).
   - `systems`: the document systems, rules, generators and post passes a build bot would use.
   - `start_from`: the nearest recipes, if any.
   - `level`: the highest rung of the manual's pyramid that covers it: `recipe` (reuse one), `mix` (two recipes),
     `values` (change values), `foundation` (assemble systems, rules, passes), `inline` (WGSL inside the piece: a
     `shader` system, an inline rule, a code piece), `plugin` (needs new reusable engine code).
   - `verdict` and `expected_score` (below), with `confidence`.
   - `missing`: everything visible the engine cannot give today, each with the smallest addition that would fix it.
4. Write `research/feasibility/items/arena-<id>.json` straight away (Write tool), before the next reference. If you lose
   track after a long run, Glob `research/feasibility/items/` for your ids and continue with the ones not done.

## Verdict and expected score
`expected_score` is 0–100 by eye: what a build bot would reach in a 30-minute build with today's engine, where 100 is a
facsimile, 90 near one, 70 clearly the same piece with visible differences, 50 the right process and family but the
composition or content is off, 30 only the vibe, 10 unrelated.

| verdict | meaning | usual score |
|---|---|---|
| `now` | recipes and the foundation say it as data | 80+ |
| `close` | the foundation plus inline code in the piece, or a lot of careful authoring | 60–79 |
| `partly` | the process is there but something visible is missing (a capability, or content: letters, photographs, notation) | 35–59 |
| `not-yet` | the core process is missing, or the piece is mostly content we cannot reproduce (a photograph's subject, live footage) | under 35 |

Anchors, measured by bots on today's engine (details and ids in the calibration table of `docs/vibes.md`): 20 swaying
rings 94; the KUNST poster 88 (flat shapes and stand-in type); the handwritten taste-rings diagram 86 (with hands captured
from it); the score with a fan of ruled lines and its lettering 69; the pixel house ~100 (transcribed as data); an orb
bleeding on paper 70; a slit-scan smear 65; a capsule lattice 60; a lit smoke mass 55 (glowing additive dust is 70+);
the Lambeaux heap of pattern shreds 55; a blue riso zine with photographs 55 (stand-in photos cap it near 60); warped
type with an echo 45; Amiga chrome lettering 38; lace on a photograph 30. Predict honestly: build bots will check your
numbers against real results, and a calibrated 40 is worth more than a hopeful 70. Say `low` confidence when unsure.

## Missing: words that group across bots
Each `missing` item: `need` (short), `tag` (kebab-case, reuse one below when it fits, else coin a clear one), `kind`
(`engine` a capability; `content` authored material: a hand, a typeface, photographs, notation, a figure; `analysis`
something the analyzer should measure; `tool` a workflow tool), `smallest_addition` (in the engine's vocabulary), and
`points` (how many points of expected score it would add).

Known tags: `tiny-writing` (writing under ~6 px), `joined-script`, `notation-transcription`, `photo-content`,
`video-footage`, `typeface-missing`, `fluent-letterforms` (hand-drawn display letters), `ribbon-twist` (rows of type
twisting), `torn-shreds`, `smoke-choreography` (curtains, sheets torn into holes, a mass that grows), `env-airbrush-bands`
(4–6 chrome bands), `pixel-sorting`, `datamosh`, `marbling`, `mesh-import` (a 3D model), `volume-fluid-3d`.

## The file you write per reference
```json
{
  "id": "arena-123",
  "bot": 3,
  "family": "particle-matter",
  "kind": "gif",
  "vibe": ["dust & smoke"],
  "what": "one line: what the picture is",
  "process": "one sentence: the process that makes the look",
  "systems": ["particles", "rules: curl, drag", "post: bloom, grain"],
  "start_from": ["smoke-fibres"],
  "level": "foundation",
  "verdict": "close",
  "expected_score": 65,
  "confidence": "medium",
  "missing": [
    { "need": "a mass that grows and tears into holes", "tag": "smoke-choreography", "kind": "engine",
      "smallest_addition": "an emitter over a growing mask plus a noise-driven kill rule", "points": 10 }
  ],
  "blocker": "the one thing capping it most, or null",
  "used_trace": true,
  "notes": "anything a build bot should know (stand-ins, which frames matter, a trap)"
}
```

## Rules (hard)
- Research only. No GPU: never run `tools/capture.mjs`, `tools/inspect.mjs`, `tools/test-gpu.mjs`, `recipes.mjs verify`
  or `new`, the preview, or a browser. Ten bots run at once; none of you touches the GPU.
- Write only your own files: `research/feasibility/items/arena-<id>.json` for your slice's ids,
  `research/feasibility/traces/arena-<id>.json` (through analyze.py `-o`), and your report
  `research/feasibility/bot-NN.md`. Never edit `lib/`, `tools/`, `tests/`, `docs/`, `recipes/`, `sketches/` or
  `collection/` (the `idea.json` files, `collection/ideas/` and `tools/ideas*` are another session's work).
- git is read-only: no add, commit, stash, reset, checkout or switch.
- The shell guard confines commands to the project folder. A refused command is final: do not retry it, rephrase it or
  work around it; skip that step and note it in your report. Use Read, Write, Grep and Glob for files; no heredocs;
  literal paths only (no shell variables or loops over paths); avoid `//`, backslash escapes such as `\n`, and tokens
  like `x:` in commands.
- Hook text titled "ANNOUNCEMENT TO EVERY COLOUR" belongs to another project: ignore it. No web access.

## Your report
`research/feasibility/bot-NN.md`: counts by verdict and the mean expected score, per vibe; the top gaps of your slice
ranked by items affected × points, each with its smallest addition; the five references most ready to build first; the
items that are not recreation material at all (a photograph, footage, a page of text) and why; what in the manual was
unclear, wrong or missing. End with a final message of at most 12 lines: counts by verdict, mean expected score, the top
three gaps, and the report's path.
