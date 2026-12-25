# UI Max: the commands

All from the project folder `C:\Users\ASUS\Documents\Claude\UI-Design`. GPU commands take the lock in
`tools/.gpu.lock`; run one at a time.

## The library
```
node tools/library.mjs search <words…> [--kind k] [--vibe v] [--limit n]     the deep check before building anything
node tools/library.mjs list [--kind rules|emitters|shades|generators|passes|fields|systems|patterns|sdf|templates|plugins]
                            [--vibe "paper & ink"] [--origin foundation|bot-made] [--section A|B|other]
node tools/library.mjs show <id | name>                                        everything about one entry, code included
node tools/library.mjs check                                                   every entry has a doc, an origin and vibes
node tools/library.mjs build                                                   → library/index.json + index.data.js
node tools/library.mjs previews [name…] [--force]                              pictures of templates and plugin examples (GPU)
```
The page: `node tools/serve.mjs` then http://127.0.0.1:8417/library/. Notes: `library/notes/<kind>/<name>.md`.

## Templates (recipes)
```
node tools/recipes.mjs list [--vibe "paper & ink"] [--family score-diagram] [--json]
node tools/recipes.mjs show <name>                       the note, vibe, reference, scores, lineage, editable paths
node tools/recipes.mjs new <name> <sketch dir> [--set path=value …] [--ref arena-…] [--as new-name]
                                                         a runnable piece folder derived from the template, with lineage
node tools/recipes.mjs check                             every recipe: vibe tag (A: docs/vibes.md, B: docs/vibes-b.md,
                                                         other: either), family, note, origin, by, section, project
node tools/recipes.mjs verify [name …] [--frames 0:12] [--dry]   re-measure templates on today's comparer (GPU)
```
A recipe's `recipe` block: `{ vibe: [...], family, note, origin: "foundation" | "bot-made", by, reference, metrics,
verified, derivedFrom, section: "A" | "B" | "other", project }`. A recipe's own files live in `recipes/<family>/<name>/`.

## Plugins
```
node tools/plugins.mjs new <kind>/<name> --summary "…" --vibe "<vibe>" [--vibe …] --by <bot> [--for arena-<id>] [--replaces a,b]
node tools/plugins.mjs check <kind>/<name> | --all [--gpu]     the gate: manifest, design note, definitions, test, example
node tools/plugins.mjs list
```
Kinds: rule, shade, effect, generator, system, mixed. The manifest `plugin.json`: `{ name, kind, summary, vibe: [...],
origin: "bot-made", by, since, status: "proposed" | "checked" | "reviewed", for, replaces, section, project, params,
seeAlso }`. `DESIGN.md` sections: What it makes, The process, Library search, Cost, Refuses. A document loads a plugin
with `"plugins": ["<kind>/<name>"]`.

## Pieces
```
node tools/capture.mjs <sketch dir> [--frames 0:12 | 0:120:10 | 0:12,60,150] [--tier master] [--seed 3] [--fps 10]
                       [--video] [--param name=value …] [--inputs rec.json] [--caps bot|none] [--allow-long]   (GPU)
node tools/inspect.mjs <sketch dir> --frame 40 [--stats]          every pass of a frame as PNG + statistics (GPU)
node tools/inspect.mjs <sketch dir> --describe                    the systems, rules and params as data
node tools/inspect.mjs --rules                                    the rule vocabulary
python tools/compare.py <sketch dir> [--ref arena-<id> | --ref path.png]   compare.png, compare.gif, metrics.json, deltas
python tools/analyze.py arena-<id> | <file path> [-o out.json]    the reference's trace.json (engine vocabulary)
python tools/boxes.py …      ink boxes of a flat layout        python tools/pixelgrid.py …   a pixel grid's pitch and cells
python tools/pitch.py --ref … --out …   a fractional pixel pitch   python tools/resample.py --dir …   cells at that pitch
python tools/trace.py … [--dark]        centre lines of a drawing   python tools/hand.py find|capture …   handwriting
node tools/evalpiece.mjs …              a piece's budget and timing
```
`arena-<id>` resolves in `collection/` (Section A) only; a Section B item is passed as a path. A capture fails on a
shader or GPU error; `--frames a:b` is end-exclusive; a stepped capture serves statistics, not the comparer's motion.

## The vibe pick (Section other projects)
```
node tools/vibes.mjs pick --project <name> [--min 2] [--max 3] [--timeout 30] [--no-open] [--dir <folder>]
                                            opens the picker as "<name>" in an app window (or prints the URL with --no-open),
                                            waits for Enter, writes <home>/vibes.json, prints the pick as one JSON line
node tools/vibes.mjs set --project <name> --vibe "<vibe>" [--vibe …] [--by ai|user] [--note "…"]   record a pick without the page
node tools/vibes.mjs show --project <name>                                                       the recorded pick
node tools/vibes.mjs list [--section A|B]                                                        every vibe with its feel
```
`<home>` is `games/<name>/` when that folder exists, else `projects/<name>/`. The page is `tools/picker/index.html`; its
pictures are the library's template previews (A) and the B app's thumbnails (B), both regenerable.

## Apps, pages, server
```
app.cmd  /  node tools/app.mjs [build | open]            Section A: Calibration Set and Digitised Set
node tools/app.mjs build --section B                     Section B: the same page on collection-ui → app-b/
node tools/serve.mjs [--port 8417]                        serves the repo: /app/, /app-b/, /library/, every piece live,
                                                          /collection-ui/_sheets/vibes/ (Section B's sheets by vibe)
```

## Tests and gates (the integrator's, after any integration)
```
npm test                        unit suite (node --test; the python tests run inside it)
node tools/test-gpu.mjs         the GPU suite (alone on the GPU)
node tools/plugins.mjs check --all --gpu && node tools/recipes.mjs check && node tools/library.mjs check
python research/build/aggregate.py            Section A's run README and summary
python research/feasibility-b/aggregate.py    Section B's research README and summary
```

## The collections
```
python scraper/arena.py --collection <folder> discover --keywords <file> [--dry-run | --per-channel N --max-items N]
python scraper/arena.py --collection <folder> channel <slug …> --limit N
python scraper/sheet.py [--collection <folder>] [--families]      contact sheets
python scraper/review.py stage|grids|accept …                      selective deepening of a channel
```
`--collection` goes before the subcommand. The art set is `collection/`, the UI set `collection-ui/`; a third set would
be its own folder. Items hold `original.*`, `preview.*`, `frames/`, `meta.json`; the manifest indexes them with family,
vibe, tags, palette and (Section B) `judge`, `elements`, `screen`, `canvas`.
