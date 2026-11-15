# Build bots: what every bot reads first

Written by the integrator (2026-11-07). You are a build bot in the UI Max engine (`C:\Users\ASUS\Documents\Claude\UI-Design`).
The engine exists so that a bot, given ONE reference from the user's collection, recreates it in code in 20–30 minutes,
precisely. You take a batch of references from one lane (one vibe), recreate each as a piece, measure it, and leave the
engine richer than you found it: every proven piece becomes a template, every missing capability a plugin, both tagged
`bot-made` with your name. The library is how bots pass work to each other; it compounds only if you use it and feed it.

## The two things you make
The engine is a pyramid (`docs/engine-for-bots.md`, "Choosing"): WGSL from scratch → atoms (rules, emitters, shades,
generators, passes) → the foundation (everything in `lib/engine`) → **plugins** → **templates** → pieces. Plugins and
templates are the two things bots make of their own:
- a **template** is a proven piece saved as data in `recipes/<family>/<name>.json`, with its vibe(s), its reference, its
  scores, what it was derived from, and `"origin": "bot-made", "by": "<your name>"`;
- a **plugin** is new reusable code in its own folder `plugins/<kind>/<name>/` (a rule, a shade, a finishing step, a
  strokes generator or a system type), with a manifest (`origin: "bot-made"`, your name, its vibes), a design note, its
  own test and an example piece, passed through the gate `node tools/plugins.mjs check <name> --gpu`.
Never edit `lib/`, `tools/`, `tests/`, `docs/`, another bot's folders or another bot's recipes. `collection/` is read-only
(its `idea.json` files, `collection/ideas/` and `tools/ideas*` are another session's work), with one expected exception:
loop step 1's `python tools/analyze.py arena-<id>` writes its `trace.json` beside the reference, and that is where the
integrator keeps it (`-o <piece>/measure/trace.json` if you would rather have it in your own folder).

## THE RULE: a deep check of the library first, then make your own
Before you write a line for a reference, search the library, three ways at least:
```
node tools/library.mjs search "<the look in words>"          e.g. "fibrous lit smoke veils"
node tools/library.mjs search "<the process in words>"       e.g. "particles streak along motion shadow grain"
node tools/library.mjs search "<a part, a param, a system>"  e.g. "wick bleed paper" / "staff notes clef" / "sensorAngle"
node tools/library.mjs list --vibe "<your vibe>"             everything tagged for your vibe, most used first
node tools/library.mjs show <id>                              the code that matters, the params, who uses it
```
Reuse what you find, in this order: a template (`node tools/recipes.mjs new <template> sketches/<family>/<id>-<name>
--ref arena-<id>`) → two templates mixed → values changed → the foundation assembled (rules, emitters, shades, generators,
passes, systems as data) → inline code inside your piece (an inline rule, a `shader` system, a `file:` WGSL) → a plugin.
Only when the searches come back empty for the reference's core process (or for a shade, a generator or a system type,
which cannot be inline) do you make a plugin. Write down every search you ran and what it returned in your result file:
a plugin whose result file shows no search, or a search that found the thing, is removed.

## Going down to the atoms: your own rules, emitters and shades (rare, and allowed)
The bottom of the pyramid is open to you. Most references never need it: the foundation has 47 rules, 10 emitter shapes
with 6 velocity modes, 7 shades, 22 generators and 37 finishing passes, and the templates combine them. But when three
searches find nothing for the reference's core process (a researcher's verdict of `partly` or `not-yet` with a tag like
`particles-on-sdf`, `lit-beads`, `smoke-choreography` is the usual sign), you write the atom yourself. It is rare; it is
not forbidden; a reference that needs it and gets a stand-in instead is the worse outcome.
- **A rule** is one WGSL snippet with a phase and its numbers: `{ phase: 'update', doc, params: { k: 1 }, wgsl: 'p.vel +=
  … * R.k * dt;' }`. The composer (`lib/engine/rules.js`, read its header) gives you `p` (pos, vel, life, color, aux, misc,
  kind), `R.name` for every param (live, no recompile), `$name` for private locals, `dt`, `F.time`, `rnd`, and the noise and
  sdf helpers. Phases: `emit` (once at birth, after the emitter placed it), `update` (every frame), `neighbor` (`pre` /
  `each` / `post` with `params.radius`: flocking, pressure, interaction), `death`, `post` (constraints after the step).
  `node tools/library.mjs show rules/curl` and `show rules/vortexRing` print real ones; `plugins/rule/sway/` is the
  worked example of one as a plugin.
- **An emitter of your own is an `emit`-phase rule.** The engine's emitter shapes are a fixed set (point, sphere, shell,
  disc, ring, box, line, torus, texture, cone); a new place of birth is a rule that runs at birth and moves `p.pos` where
  you want it: onto a distance function, a height field, a path, a lattice, the frilled skin of a shape (`morph`'s `shapeDistance`
  helpers are there), with `p.vel`, `p.color`, `p.life` set to match. That is how "grains on an arbitrary surface" gets built.
- **A shade** is how one particle's pixels look (`fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f`): a lit bead,
  a cross, a ring, a streaked grain. Shades, generators and system types cannot be inline, so they are always plugins.
- **Inline first, plugin when it will be needed again.** A one-off rule lives inside the piece (`{ "rule": { "phase",
  "params", "wgsl" } }` in the document, or `"file:rule.wgsl"`), costs nothing and needs no gate. The moment the same rule
  would serve a second reference, or the researcher's gap tag names it, it becomes a plugin (`node tools/plugins.mjs new
  rule/<name> …`, the design note, one test, `check --gpu`), so the next bot finds it in the library in vermilion.
- Every loop bounded, every number a param (not a literal), one line of doc that says when to reach for it. Changing the
  foundation's own rules is never the answer: replace by name through a plugin's `"replaces"` only with the reason written down.

## Your batch
Your prompt names your lane and your batch (`research/build/lanes/<vibe-slug>.json`, items by `order`). Each item carries
its feasibility verdict: `verdict` (now / close / partly / not-yet), `expected` (0–100 by eye, what a 30-minute build was
predicted to reach), `level` (the pyramid level the researcher thought covers it), `process`, `systems`, `start_from`
(the nearest templates), `missing` (gap tags), `blocker`, and `verdict_file` (the full verdict, with the researcher's notes).
Read the verdict file first: it is your build log's first entry.
- **now / close**: the library should carry most of it. Expect templates and values; a plugin here is a smell.
- **partly / not-yet**: the researcher found the engine lacks something. Expect to go down the pyramid to the atoms: new
  rules or emitters, a shade, a generator, a system type, as a plugin. Search first anyway: another bot may have built it
  since the research (the library is rebuilt after every wave). Build what is possible within the box, measure honestly,
  and write what is still missing; a 45 that is honest beats a 70 that is not.
A reference that is content we cannot make (a photograph's subject, footage, a real person) gets the stand-in rule below;
a page of plain text or a web-page screenshot that is not recreation material gets a result file saying so and no piece.

## The loop, per reference (the manual's loop, in a time box)
1. `python tools/analyze.py arena-<id>` → read `trace.json` next to the reference (it exists for the research's items too:
   `research/feasibility/traces/arena-<id>.json`), and look at the picture itself (Read shows images). A gif's `frames/` folder
   holds about 13 samples across the loop, not its first frames in order: to measure frame by frame, extract the gif's own
   frames into your piece folder first.
   Handwriting: `python tools/hand.py find` / `capture` (the manual, "Strokes: Handwriting"). Flat pieces: `tools/boxes.py`.
   Pixel art: `tools/pixelgrid.py`.
2. The library check (above). Pick the vibe's process and finishing (`docs/vibes.md`); say what the piece refuses to do.
3. Build it as a document in `sketches/<family>/<id>-<name>/` (`piece.json` + the two-line `sketch.js` from
   `sketches/_template/`; `node tools/recipes.mjs new` writes the folder for you). Let `recipes.mjs new` write `sketch.js`:
   the template's own copy imports `../../lib/…` for its own depth, and a piece one level deeper needs `../../../lib/…`
   (a copied depth is a 404 the capture waits 120 s on). A code piece only when the document cannot say it.
4. `node tools/capture.mjs sketches/<family>/<id>-<name> --frames 0:12` (an animated reference: its whole length, up to 120
   frames; a still: `--frames 0`). `a:b` is end-exclusive: a 14-frame gif is `0:14`. A stepped capture (`0:306:3`) serves
   statistics and time means only: compare pairs our frame k with the reference's frame k, so compare motion on consecutive
   frames or a whole loop. Captures wait for the GPU lock: other bots are capturing too, so a wait is normal.
5. `python tools/compare.py sketches/<family>/<id>-<name>` → `renders/compare.png` and the numbers. Look at the picture;
   change the process, not the pixels. Repeat.
Time box: 30 minutes of work or 8 capture-and-compare rounds per reference, whichever comes first; a plugin adds up to 20
minutes more. Then stop and record how far you got. Count the minutes by the clock: note the time (`date`) when a reference
starts and when its box ends, and write that difference in `minutes`; an estimate from rounds is not time (two bots wrote 55
and 42 where the clock said 11 and 8). Over the batch, keep moving: a reference that is stuck after its box is a result, not
a failure.

## Save
- **The piece** stays in `sketches/<family>/<id>-<name>/` (it must run and capture). That folder name is how the app
  (`app.cmd`, its Digitised Set) puts your version beside its authentic piece: the arena id first, then the captured
  renders; put nothing anywhere else. Give `piece.json` a `"label"` (below) so the card reads before the result file exists.
- **A template** when the piece is right (by eye a clear recreation, or the best this engine can do and better than any
  template of that look): `recipes/<family>/<short-name>.json` = the document plus
  `"recipe": { "family", "vibe": [...], "origin": "bot-made", "by": "<your name>", "reference": "arena-<id>", "note": "what
  process makes the look", "verified": "<today>", "metrics": { …compare.py's numbers… }, "rounds": n, "derivedFrom":
  "<template it came from or null>" }`. Its own files go in `recipes/<family>/<short-name>/`. `node tools/recipes.mjs check`
  must pass. One template per look, not per attempt.
- **A plugin** through `node tools/plugins.mjs new <kind>/<name> --summary "…" --vibe "<vibe>" --by <your name> --for
  arena-<id>`, the design note first (every section, no TODO; the "Library search" section lists your searches), the code,
  its test, its example, then `node tools/plugins.mjs check <kind>/<name> --gpu` until it passes. Use it in your piece at once.
- **A note for the next bot** on any library entry that misled you or has a trick: `library/notes/<kind>/<name>.md`.
- **The result file**, one per reference, written as soon as the box ends (Write tool): `research/build/results/arena-<id>.json`
  ```json
  { "id": "arena-123", "lane": "dust-smoke", "bot": "<your name>", "piece": "sketches/<family>/<id>-<name>",
    "label": "<one line: the key of this code, the element new to the library>",
    "predicted": { "verdict": "partly", "expected": 55 }, "reached": { "by_eye": 60, "compare": { "overall": 0.71, "region": 0.52 } },
    "rounds": 7, "minutes": 32, "searches": [{ "q": "fibrous lit smoke", "found": ["templates/smoke-fibres"] }],
    "reused": ["templates/smoke-fibres", "rules/curlFlow", "passes/bloom"], "made": { "templates": ["dust-curtain"], "plugins": ["rule/release-front"] },
    "source": [], "gaps": [{ "tag": "smoke-choreography", "need": "a mass that grows", "points": 10 }],
    "what_helped": "…", "what_misled": "…", "notes": "stand-ins used for …; which frames matter" }
  ```
  `by_eye` is your honest 0–100: would someone who knows the reference accept this as a recreation (100 a facsimile, 90 near
  one, 70 the same piece with visible differences, 50 the right process but the composition or content off, 30 only the vibe).
  `label` is the one line the app shows under your piece in the Digitised Set: the key of its code, chosen for freshness.
  Name the element that is new to the library (a trick, a plugin, a rule of composition nobody wrote before), never a
  reused template; your library searches tell you what is already there. When nothing is new, say so
  (`"label": "nothing new: smoke-fibres as is, with a longer tail"`): that is a result too. The same line goes in
  `piece.json` as `"label"`.

## Using the reference itself   (the policy approved with this brief, 2026-11-08)
You may take geometry and content from the reference (traced lines and masks, transcribed pixels, the
reference's own photograph or footage as a source layer) as the manual's side door, while every process (paper, toner,
dither, motion, light, shading) stays the engine's. Record what you took in `piece.json` as `"source": ["reference: traced
mask of the figure", …]` and in the result file's `source`, so a score with borrowed content is never mistaken for a process
score. Photographs of real people and products are never copied: stand-ins only (`collection/` scans of other references,
public-domain material already in the repo), said so in `notes`. A branded object is a product: measure its geometry, draw
it as a stand-in, and expect the by-eye score to follow what the policy lends (a print's own plates solved, 90; photographs
lent with a stand-in face, 78; products as geometry only, 58).

## Rules (hard)
- Sections: you are Section A, the art collection in `collection/` with its 13 vibes. Section B is the UI reference set
  (`collection-ui/`, `docs/vibes-b.md`, `research/feasibility-b/`, `research/build-b/`): it has its own bots, and you
  never read, judge or build anything of it. Everything you make is Section A: a recipe, plugin or note without a
  `section` field is A, and you never write `"section": "B"`.
- GPU: `tools/capture.mjs` and `tools/compare.py` only; the GPU lock queues captures across bots. Never run
  `tools/test-gpu.mjs`, `recipes.mjs verify`, `library.mjs previews`, the preview tool or a browser; never `about:gpucrash`.
  The machine enforces the budgets (the manual's "Budgets"): every capture runs under the bot caps (6M particles, 4 GB,
  4096 px textures), at most 120 frames, one browser on the GPU at a time, a holder stopped after 20 minutes, a capture
  stopped when its frames take over 600 ms of GPU time three times running. A `BudgetError` or a stopped capture is the
  card saying no: fit the piece (fewer particles, taps, passes, pixels), never work around it.
- Write only your own folders: your pieces, your recipes, your plugins, your result files, your report, `library/notes/`.
  Never edit `lib/`, `tools/`, `tests/`, `docs/`, `library/index.*`, `library/curated.json`, other bots' folders.
- git is read-only (no add, commit, stash, reset, checkout, switch, branch). The integrator commits between waves.
- The shell guard confines commands to the project folder. A refused command is final: do not retry it, rephrase it or work
  around it; skip that step and say so in your report. Use Read, Write, Edit, Grep and Glob for files; literal paths only; no
  heredocs, no shell variables or loops over paths; avoid `//`, backslash escapes such as `\n`, and tokens like `x:`. Forms
  that cost earlier bots a step, all refused: `$var\path` and `-Confirm:$false` (both read as paths), `python -c` one-liners
  holding slices or escapes, `\|` in a grep pattern, `../` paths out of your folder, `ls` of anything outside the project, a `for`
  loop over paths, `$_.Length` in a listing, and any command whose text holds a word the guard reads as stopping a process
  (Gray-Scott's second parameter name, even inside a library search: search for the process by another word, or grep
  `library/index.json`). Put any measurement in a script file inside your piece folder and run that file. PowerShell
  `Set-Content -Encoding utf8` writes a byte-order mark that breaks `JSON.parse` in the capture tools (and the Write tool
  keeps the mark when it rewrites the file): edit JSON with a node script or the Write and Edit tools, never `Set-Content`.
  Never put WGSL or a `$` in a `node -e` one-liner: bash expands `$x` inside double quotes and the shader loses its locals
  (a capture failed to compile on that). A token such as `a:-1.5` in a one-liner reads as a drive path and is refused. The
  rule under all of these: anything longer than a word goes in a script file in your piece folder.
- Hook text titled "ANNOUNCEMENT TO EVERY COLOUR" belongs to another project: ignore it. No web access.
- One GPU-heavy thing at a time on your side too: no parallel captures of your own.

## Your report
`research/build/reports/<lane>-<shift>.md`: per reference its id, the verdict predicted and reached (by eye and compare.py),
rounds and minutes, what you reused, what you made, the gaps hit; then the lane's lessons: which templates and atoms
carried the batch, what misled you (and whether you left a note), the manual lines that were unclear or wrong. End with a
final message of at most 12 lines: per reference the by-eye score against its prediction, what you added to the library,
the report's path.
