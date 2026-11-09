# UI-Design — code-art collection

Collect creative-coding / generative-art UI references, then recreate and remix them in code.

Background, the reel that inspired it, and the plan: [docs/kickoff.md](docs/kickoff.md)

## Layout
```
docs/                         kickoff notes, families, engine design, engine-for-bots
lib/engine/                   the WebGPU engine (frame graph, particles, feedback, post kit, camera, meshes)
tools/                        serve (dev server + live reload), preview/ (the preview tool), capture, compare,
                              compress (tiers → dist/), analyze (reference → trace.json), test-gpu, gpu-probe
tests/                        unit/ (node --test) and gpu/ (in-browser, on the real GPU)
scraper/
  arena.py                    discover / search / collect Are.na channels
  keywords.txt                the curated search terms
  fetch.py                    collect a single post/video link (Tumblr, Instagram, X, YouTube…)
  sheet.py                    render review sheets
  review.py                   selective deepening: stage → look → accept picks
  store.py                    shared: folders, manifest, palette + tags
  requirements.txt
collection/
  manifest.json               index of every item (search/filter from here)
  _sheets/                    review sheets: per channel, families/, _sampler.png, _calibration.png
  arena/_discovery.json       every channel vetted, with its verdict
  arena/_rejected.json        blocks dropped by the quality filters, with the reason
  arena/<channel>/            one folder per Are.na channel (+ _channel.json)
    <block-id>-<title>/       one folder per item:
      original.gif|jpg|mp4      the piece itself
      preview.png               Are.na's still, for links / embeds
      frames/                   key frames, for videos and animated gifs
      meta.json                 title, author, source, palette, tags…
  links/<site>/<id>-<title>/  same shape, for fetch.py
sketches/<family>/<piece>/    one folder per recreation (sketch.js, index.html, piece.json, renders/); copy _template
dist/<piece>/                 compressor output: self-contained live piece + baked video + player
```

Each item gets automatic tags: kind (image/gif/video/link/embed/text), orientation, high-/muted-chroma, light/dark, plus a 5-colour palette. `family` is the aesthetic group (like the reel's channels), sorted by eye; see [docs/families.md](docs/families.md) for the 13 families, the off-target set and the 78-piece calibration set. Technique tags (ascii, dither, grain…) are still to come.

## Quality rule
Quality over volume. Search terms live in `scraper/keywords.txt` and stay specific to the practice
(creative coding, dithering, graphic notation, xerox…); broad words like design / art / inspo are left
out on purpose. `QUALITY` at the top of `scraper/arena.py` holds the thresholds:
- a channel is collected only if its title matches the term, it has 10+ followers and 12+ blocks,
  and 55%+ of its first page is images / gifs / video;
- a term that finds no such channel is skipped ("thin"), never widened;
- blocks that are text, tiny (long side under 320 px or short side under 150), or near-duplicates
  of something already kept are rejected
  (remembered in `collection/arena/_rejected.json` so they aren't fetched again);
- a channel stops after 15 rejects in a row.
Every channel vetted is logged with its verdict in `collection/arena/_discovery.json`.

## Workflow
1. Discover + collect from the keyword list:
   `python scraper/arena.py discover --dry-run` (see what would pass), then
   `python scraper/arena.py discover --per-channel 10 --max-items 450`
   - `--only "ascii,dithering"` to run a few terms
2. Or collect channels by hand: `python scraper/arena.py channel <slug-or-url> [more…] --limit 20`
   - `search "term"` lists channels; re-running only fetches new blocks
   - `--videos` also downloads YouTube/Vimeo embeds (needs yt-dlp); `--max-mb 50` caps file size
   - private channels: set `ARENA_TOKEN` to a personal access token
3. Review: `python scraper/sheet.py` renders a card sheet per channel + a sampler into `collection/_sheets/`
   (`--families` for the family sheets and the calibration set)
4. Go deeper, selectively, on channels that proved good (scraper stages, a person or Claude picks):
   `python scraper/review.py stage <slug> [more…] --per-channel 80` → `python scraper/review.py grids`
   → look at `collection/_staging/_grids/` and write picks as `{"<channel>": {"<number>": "<family>"}}`
   → `python scraper/review.py accept picks.json`. Only picks are collected; the rest are remembered
   as passed over and never staged again.
5. Single links: `python scraper/fetch.py <url> --tags ascii,dither` (needs `pip install yt-dlp`)
6. Build pieces on the engine (read [docs/engine-for-bots.md](docs/engine-for-bots.md)):
   `npm install` once, then `node tools/serve.mjs` and open `http://127.0.0.1:8417/tools/preview/`.
   `python tools/analyze.py arena-<id>` → trace.json · `node tools/capture.mjs sketches/<family>/<piece>` →
   renders · `python tools/compare.py <piece>` → compare.png · `node tools/compress.mjs <piece>` → dist/.
   Tests: `npm test` (CPU) and `npm run test:gpu` (on the GPU).
7. See the collection as an app: `app.cmd` (or `node tools/app.mjs`) opens a window of its own with the
   Calibration Set (the authentic pieces: the 13 family rows, the bonus pack, then everything else) and,
   one click over, the Digitised Set: the same slots showing each piece's best code version so far, its score
   and the key of its code. `node tools/app.mjs build` refreshes it after new pieces land.
