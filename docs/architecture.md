# Architecture: kernel, plugins, stage

The goal: websites and pieces that are authentic, surprising and impactful, built by people and bots on one
engine, without the engine deciding what they look like. This document is the shape of that engine. It is a
plan (2026-11-03); `docs/engine.md` describes what is built so far, which becomes the kernel below.

## 1. Principles

1. **The kernel constrains nothing visual.** It guarantees correctness (ordering, memory, device loss,
   determinism) and observability (profiler, readback, counters). It never draws.
2. **Every visual capability is a plugin, down to WGSL.** Particles, trails, grain, SDF shapes, line renderers,
   fields: all plugins. The ones that exist today are the first entries in the library, not the kernel.
3. **Search before build.** A bot looks for a plugin first, composes what exists, and writes a new one only for
   what is missing. Nothing is made twice under a different name.
4. **Pieces may go around the library.** A piece can write raw WGSL inline. The library is a convenience and a
   memory, never a fence.
5. **Two worlds, one stage.** The DOM owns layout, readable text, semantics and navigation. The GPU owns
   everything that behaves like matter, light or ink. The stage binds them with one clock, one palette and
   shared anchors, so nothing clashes.
6. **Messy art, clean machine.** Pieces and plugins may be unusual and imperfect in method; the kernel, the
   plugin tooling and the stage are engineered, tested and documented.

## 2. Layers

```
site        HTML · CSS · TypeScript · GSAP: pages that place pieces, text and choreography
pieces      compositions: a frame graph built from plugins (and inline WGSL), params, a DOM twin
plugins     the library: sim / field / draw / fx / source / geom / stage / lib  — each goes down to WGSL
kernel      device · registry · resources · shader cache · frame graph · uniform ring · clock · inputs ·
            stage compositor · profiler · capture · quality tiers   (today: lib/engine/)
platform    WebGPU + WGSL · DOM/CSS · Web APIs (pointer, scroll, audio, device motion)
```

What moves out of today's `lib/engine/` into `plugins/` on day one: `particles` → `sim/particles-gpu`,
`feedback` → `fx/trail`, `fx/slitscan`, `sim/accumulator`, every `post.*` effect → `fx/<name>`, `mesh` →
`draw/mesh-instanced` + `geom/primitives`, the WGSL libraries → `lib/noise`, `lib/hash`, `lib/color`, `lib/sdf`.
What stays in the kernel: device, registry, resources, shader, graph, math, params, random, quality, sketch
runner, camera (an orthographic pixel camera is added), capture, and the two new kernel systems: **inputs** and
**stage**.

## 3. The plugin contract

*As built (2026-11-07): the foundation stayed in `lib/engine/` (nothing was re-homed), and plugins are the bot-made
additions only, in the shape today's engine registers: rules, particle shades, finishing steps, strokes generators and
document system types (`lib/engine/plugins.js`, `tools/plugins.mjs`, `plugins/rule/sway/` as the worked example). The
library over all of it is `library/` (`tools/library.mjs`). The eight kinds and the re-homing below are the longer design.*

A plugin is a folder: `plugins/<kind>/<name>/` with `plugin.json`, code, WGSL, a test, an example piece.

```
plugins/sim/particles-gpu/
  plugin.json        the manifest (below)
  index.js           exports: create(ctx, opts) → system, or pass(graph, inputs, params) → outputs
  particles.wgsl     shader code; reachable from any shader as #include <sim/particles-gpu/particles>
  test.js            a GPU test the suite runs (compiles, runs, determinism, no NaN, counts)
  example/           a minimal piece using it, captured by the tooling for the index thumbnail
```

`plugin.json`:
```json
{
  "name": "sim/particles-gpu",
  "kind": "sim",
  "summary": "Millions of particles that live entirely on the GPU: you write emit(), update(), shade() in WGSL.",
  "shape": "system",
  "inputs":  { "emit": "wgsl fn", "update": "wgsl fn", "shade": "wgsl fn" },
  "outputs": { "draw": "sprites | segments | points into any render pass" },
  "params":  { "capacity": "max particles", "size": "sprite size, world units or px", "blend": "additive | alpha | max" },
  "tags":    ["particles", "dust", "smoke", "sparks", "point cloud", "flow field"],
  "cost":    { "gpuMs1080p": 1.0, "scalesWith": "alive particles" },
  "author":  "claude", "since": "2026-11-03", "version": 1,
  "seeAlso": ["field/curl-noise", "fx/trail"], "replaces": null
}
```

Three shapes, so the contract never forces a design:
- **system** — stateful: `create(ctx, opts)` returns an object with `step(graph, t)`, `draw(pass)`, `reset()`.
- **pass** — pure: `(graph, inputs, params) → output handles`. Most effects.
- **lib** — WGSL functions only, used through `#include`. Noise, SDF primitives, colour, easing.

The only things a plugin must do: declare its passes on the frame graph (so ordering, culling and the profiler
work), create GPU resources through the kernel (so device loss recovery works), take parameters through the
packer (so the preview tool shows sliders), and ship a test. Everything else, including CPU code, DOM code or
WASM, is the plugin's business.

## 4. The library and its tooling

- `plugins/INDEX.md` and `plugins/index.json` are **generated** from the manifests: one line per plugin
  (name, summary, tags, cost, author), grouped by kind. Regenerated by the check tool and in CI.
- `plugins/CHANGELOG.md` is appended automatically: *"2026-11-04 · new · field/toroidal-flow · a divergence-free
  flow around a ring · by bot-7"*. This is how everyone sees a new plugin and why it exists.
- `node tools/plugins.mjs search "toroidal smoke"` — full text over names, summaries, tags and params; shows
  the closest matches with their summaries and examples. Mandatory first step before building anything.
- `node tools/plugins.mjs show sim/particles-gpu` — the manifest, the API, the example, the cost.
- `node tools/plugins.mjs new sim/toroidal-flow` — scaffolds the folder from a template with the manifest,
  a test stub and an example. **Refuses** a name that exists or is too close to one (token overlap over
  names and summaries): the bot must extend or compose instead, or set `replaces` with a reason.
- `node tools/plugins.mjs check <name>` — validates the manifest, runs the test, captures the example,
  measures the cost into the manifest, scans for NaN, verifies determinism, regenerates the index. A plugin
  that does not pass is not in the index.

Names are `<kind>/<noun>-<qualifier>` from a fixed set of eight kinds: `source` (pixels or data from nothing,
images or the DOM), `field` (functions of space and time: noise, SDF, flow), `sim` (stateful systems), `draw`
(renderers), `fx` (image → image), `geom` (geometry and primitives), `stage` (composition, transitions,
anchors), `lib` (WGSL helpers). Eight kinds make search work without saying anything about what a plugin may do.

## 5. The bot protocol (the one skill)

1. Read `docs/direction.md` (what we refuse; what authentic means here) and the reference's `trace.json`.
2. Write the **design note** before code: the process the piece is built on (a physical or mechanical analogy),
   the inputs it reacts to, the decisions on layout, type, motion and state, and what it refuses to do.
3. `plugins search` for every capability in the note. List: reuse / extend / missing.
4. For each missing capability: `plugins new`, implement down to WGSL, `plugins check`.
5. Compose the piece from plugins and inline WGSL. Capture, compare against the trace, iterate on the process.
6. Submit piece + plugins + the design note. Review scores two things: fidelity to the trace, and
   "does it look like a template?" (hero, cards, nav bar, default type, default palette). Either failing sends
   it back.

Design notes are written at high reasoning effort and reviewed before the build starts. The thinking is the
expensive part on purpose.

## 6. The two worlds: how GPU and DOM share a page without clashing

What goes wrong in most WebGL/WebGPU sites, and the rule that prevents each:

| clash | rule |
|---|---|
| different coordinate systems and pixel ratios | **CSS pixels everywhere.** The 2D camera is orthographic in CSS px; `px→world` helpers for 3D layers; one device-pixel-ratio policy (min(DPR, 2) × tier scale). |
| two clocks (rAF vs tween timelines) drift | **One clock: the engine's.** GSAP timelines are driven from it (`timeline.time(t)` each frame), never the other way. Scroll is an input, not a clock. In capture mode everything steps deterministically, GSAP included. |
| canvas is one element: text is all-above or all-below | **One stage canvas, fixed, full viewport, many layers inside it.** A second "overlay" stage only when particles must pass over text; never more than two. Text interacts through `mix-blend-mode` and through the GPU reading a **DOM snapshot** texture. |
| CSS red ≠ GPU red | **One palette, one colour pipeline.** Tokens defined once: sRGB for CSS, linear for the GPU; UI-matched layers display with no tone map; cinematic layers may use AgX. A calibration swatch rendered both ways must match, tested. |
| GPU art ignores the page layout | **Anchors.** A DOM element with `data-stage="eye"` reports its rect every frame; the piece draws in that box. CSS owns layout; the GPU draws where CSS says. Backgrounds take the whole stage. |
| who owns the pointer? | **The DOM gets events; the engine mirrors them** (inputs module). Clickable things are DOM anchors with GPU ornament; GPU hit-testing (ID buffer) only when unavoidable. |
| text in the GPU is unreadable to screen readers and search | **Every GPU element has a DOM twin:** real text, visually hidden or in sync, and an alt description. Text that dissolves or becomes particles is rasterised from the same font into a texture (`source/dom-text`). |
| no WebGPU, reduced motion, hidden tabs | **Fallbacks are part of the piece:** poster and video from the compressor in the same box; `prefers-reduced-motion` → a still; lazy start on view; pause when hidden; dispose on route change. |

The decision table bots follow: *text people read* → DOM. *Text that is an image* (dissolves, is made of dots,
warps) → GPU, with a DOM twin. *Anything that moves like matter, light or ink* → GPU. *A control* → DOM,
with GPU ornament anchored to it. *Layout* → CSS, always.

The **stage** is the kernel system that implements this: layers (ordered pieces in one canvas), anchors,
scenes and transitions (a scene's final texture can feed a transition plugin: warp, dissolve, portal), the
clock bridge to GSAP, the colour mode per layer, and the inputs. The site skeleton (HTML, CSS, TS, GSAP) is a
template that already does all of the above, so a bot starts from a page where the two worlds are wired.

## 7. The eye, on this architecture

A glowing red eye that blinks; each time it opens it dissolves a little more; particles around it open a
portal; on scroll the viewer is in another dimension.

- `geom/sdf-eye` (new, `lib`): the eyelids, iris and pupil as signed-distance functions with a `blink` param.
- `draw/raymarch` (new, `draw`): renders any SDF with emissive materials; the iris is emissive red.
- `fx/bloom` (exists): the glow. `fx/grain-silver` (exists): the film.
- `sim/particles-gpu` (exists) with an emitter that samples the eye's SDF surface (`field/sdf-emit`, new):
  the dissolving. `fx/trail` (exists): their trails.
- `field/toroidal-flow` (new): the portal's ring current, the fourth-wall look. `stage/transition-warp` (new):
  the frame is pulled into the ring as scroll progress rises; scene B's texture comes through it.
- Inputs: `scroll.progress` opens the portal and crossfades scenes; `pointer` perturbs the particles;
  `time` drives the blink through a GSAP timeline slaved to the engine clock.
- DOM: the title and navigation are anchored elements with `mix-blend-mode: difference` over the stage; a
  hidden paragraph describes the eye for screen readers; the compressor's video stands in where WebGPU is
  missing.

Three plugins reused, five written, each one searchable afterwards by the next bot.

## 8. What this changes in the repo

```
kernel/            (lib/engine today) + inputs/, stage/, camera-px, dom-text source, gsap bridge
plugins/<kind>/<name>/   the library, INDEX.md, CHANGELOG.md, index.json
pieces/<family>/<piece>/ (sketches today) + the design note next to each piece
sites/<name>/            pages built on the site skeleton
docs/direction.md        what we refuse and what authentic means; the review rubric
docs/engine-for-bots.md  becomes the protocol in §5 plus the API reference
tools/plugins.mjs        search · show · new · check · index
```
TypeScript for kernel and plugin APIs (esbuild, one command), so bots get signatures; pieces may stay JS.

## 9. Order of work

1. Plugin tooling and the re-homing of today's modules into `plugins/` (the library exists on day one, with
   nine entries). Direction doc and rubric.
2. Inputs module, pixel camera, stage (layers, anchors, scenes, transitions, GSAP clock bridge, colour modes),
   the site skeleton. The eye as the first site, proving §6.
3. The calibration round on the real pieces, with the protocol in §5.
4. Bots: tagging pass, then pieces in batches scored by the rubric; new plugins accumulate.
5. Publishing: compressor v2 (bundle per piece, web component, lazy start, fallbacks), hosting.

## 10. Decisions to take

- TypeScript for kernel and plugin APIs: recommended yes (a build step, but one command).
- GSAP slaved to the engine clock (recommended) rather than the engine following GSAP.
- At most two stage canvases per page (recommended), never one canvas per element.
- The eight plugin kinds above as the fixed vocabulary; everything else free.
- Rust/WASM only when a plugin needs heavy CPU work; not in the first phases.
