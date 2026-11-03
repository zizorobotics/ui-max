# Engine design

The engine (`lib/engine/`) renders the pieces. It is held to a different standard than the pieces:
the art is allowed to be messy; the engine is not. This document is the contract.

## Decisions

| topic | decision | why |
|---|---|---|
| API | **WebGPU only** (WGSL). No WebGL2 path. | Shipping in Chrome, Edge, Firefox and Safari 26. Compute shaders, storage buffers and indirect draws are what particles and feedback need; a second backend doubles every module. Machines without WebGPU get the compressor's baked output (see Tiers). |
| Working colour space | linear light, `rgba16float`, scene-referred | Bloom, additive particles and accumulation are only correct in linear HDR. The final pass tone-maps, applies the sRGB OETF and dithers to 8 bit. |
| Depth | `depth32float`, **reversed-Z**, infinite far plane, compare `greater` | Uniform precision across the whole range; the standard for any real-time renderer since ~2015. |
| Conventions | right-handed, Y up, camera looks down −Z, column-major matrices (glTF / WebGPU clip space, Z in 0..1) | One convention everywhere; meshes and cameras from any tool drop in. |
| Bindings | group 0 = frame (camera, clock), group 1 = pass / material, group 2 = object / instance | Frequency-based binding: the frame group is bound once per frame, materials once per pass, objects per draw. |
| Uniforms | one ring buffer, 256-byte aligned, dynamic offsets, one `writeBuffer` per frame | Thousands of small uniform buffers are the main WebGPU performance trap. |
| Frame organisation | **frame graph**: passes declare reads/writes of named resources; transient textures come from a pool and live only between first write and last read | What Frostbite, Unreal and Unity HDRP do. Lets a piece chain scene → feedback → post without owning textures. |
| Pipelines | cached by a key of shader hash + vertex layout + targets + state; bind group layouts explicit and cached | `layout: 'auto'` makes bind groups incompatible across pipelines; explicit layouts are reusable. |
| Particles | SoA state in storage buffers, **dead list + double-buffered alive lists** with atomic counters, indirect dispatch and **indirect draw**, user WGSL `emit` / `update` snippets, optional GPU bitonic sort for depth order | The GPU-resident particle design (GPU Gems 3, Unity VFX Graph, Unreal Niagara GPU sims). Nothing crosses to the CPU per frame. |
| Feedback | `History`: ping-pong texture pair, previous frame readable; `Accumulator`: float32 sum + count for temporal averaging | Trails, reaction–diffusion, slit-scan, long exposures. |
| Determinism | frame-based clock, fixed dt, seeded RNG; emission seeds derive from `(frame, emitter, k)`, never from the slot a particle lands in | Same seed and frame → identical pixels on the same GPU; captures are reproducible. Atomics make slot assignment unordered, so state must not depend on slot. |
| Device loss | every GPU object is created through the registry with a `recreate()`; on `device.lost` the engine re-acquires a device and rebuilds, then resumes the frame clock | Drivers reset, laptops switch GPUs, tabs get backgrounded. |
| Errors | `getCompilationInfo()` reported with source lines; error scopes around each frame in debug mode; uncaptured-error handler | WGSL errors must point at the line. |
| Profiling | `timestamp-query` per graph pass (when available), resolved asynchronously; CPU timings always | Frame budget per pass is what tells the compressor what to cut. |
| Output | `engine.readback()` returns exact pixels of the final texture; capture never screenshots the window | Screenshots pick up scaling and colour management. |

## Modules

```
lib/engine/
  index.js        createEngine({canvas, debug, quality}) → Engine; re-exports
  device.js       adapter/device negotiation, canvas configure, loss recovery, error scopes
  registry.js     resource registry: create / track / recreate
  resources.js    Buffer, Texture, TexturePool, UniformRing, samplers, bind-group layout cache
  shader.js       WGSL preprocessor (#include), module + pipeline caches, compile diagnostics
  wgsl/           shared WGSL: math, hash, noise (simplex, fbm, curl), colour, tonemap
  graph.js        FrameGraph: texture(), pass(), compute(), execute(); transient lifetimes; profiler
  math.js         vec3 / quat / mat4 (Float32Array, column-major), reversed-Z projection
  camera.js       Camera (perspective/ortho, view/proj/inverse), Orbit and Fly controls, paths
  mesh.js         vertex/index buffers, primitives, instancing, draw helpers
  particles.js    ParticleSystem: emit → simulate → args → draw; sort; readback of counts
  feedback.js     History (ping-pong), Accumulator, standard advect/decay/blur passes
  post.js         Bloom (downsample/upsample chain), tone-map + OETF + dither, and the FX kit
                  ported from lib/fx.js (silver grain, xerox, CRT, halftone, dither, onebit …)
  clock.js        frame-based deterministic clock; playback control
  sketch.js       definePiece(): the piece contract, quality ladder, params schema, capture hooks
  capture.js      readback → PNG (in-browser), frame ranges, grids
  quality.js      tiers (master / web / mobile), budgets, adapter-based auto selection
tools/
  serve.mjs       static server + live reload (SSE on file change)
  preview/        the preview tool page: load any piece, params, timeline, profiler overlay
  capture.mjs     headless capture on the real GPU (puppeteer-core) → PNG frames → ffmpeg
  compress.mjs    the compressor: measure tiers, pick live tier, bake video/poster, emit dist/
  gpu-probe.mjs   what this machine's GPU stack supports
tests/
  unit/           node --test: math, graph ordering, pool reclaim, quality selection
  gpu/            in-browser: every shader compiles; particle counts; determinism; feedback stability
```

## The piece contract (`definePiece`)

```js
export default definePiece({
  name, width, height, fps, loop, seed,
  quality: { particles: { master: 4e6, web: 3e5, mobile: 4e4 }, scale: { master: 2, web: 1, mobile: 0.5 } },
  params: { drag: { value: 0.016, min: 0, max: 0.05, step: 0.001 } },   // drives the preview UI
  setup(engine, q)          // create resources once (meshes, particle systems, histories)
  frame(graph, state, t)    // declare this frame's passes; t = { frame, time, phase, dt, seed, params }
})
```
A 2D-process piece (canvas drawing) is a piece whose frame() uploads a canvas as a source texture.

## Tiers and the compressor

The RTX 5090 is the **master** tier: the piece runs as heavy as it wants (millions of particles,
2× resolution, deep accumulation). **web** and **mobile** are budgets the same piece declares.
`tools/compress.mjs` measures each tier's GPU time on this machine, scales it by a per-class cost
factor (calibrated numbers in `quality.js`), and for each target decides: run live at that tier,
or bake. Baking renders the master tier to video (ffmpeg, webm + mp4) and a poster, and the emit
is `dist/<piece>/` with a small player that picks live-if-possible, else video. A site embeds one file.

## Status (2026-11-03)
Built and tested on the RTX 5090 (16 GPU tests + 6 unit tests green): device/registry/resources/shader/graph,
math/camera/mesh, particles (dead + alive lists, indirect dispatch and draw), feedback (History, Accumulator),
post kit, sketch runner with capture API, quality tiers, tools: serve + preview, capture, compress, analyze,
gpu-probe, test-gpu. Measured: 1M particles emit+simulate+draw ≈ 1 ms; the demo (2M particles, trails, bloom,
grain at 1920×1080) ≈ 1.2 ms GPU per frame.

A lesson from the first day, kept as a rule: on this machine's driver, one particle slot in a 2M-particle sim came
out of its first update with the canonical NaN (0x7fffffff) in position and velocity, deterministically, with
clean bookkeeping and NaN-free math (every formula was scanned over 4M inputs). Adding two harmless statements to
the shader made it vanish, so it is a compiler/driver miscompile, not logic. One NaN sprite poisons every
feedback buffer it touches forever, so the engine defends itself: the simulation kills any particle whose state is
non-finite in any field and counts it (`counts().nanKilled`), sprites with a non-finite state or behind the near
plane are culled, a fragment whose colour is non-finite is discarded, and `History.trail` sanitises NaN and
infinity on read. `tests/gpu` has a master-scale regression. Never remove these guards.

Not yet: particle depth sort (additive blending for now),
glTF loading, a WebGPU-less fallback other than the compressor's video.

## Non-goals (for now)
Rasterised text, physics beyond particles, scene formats (glTF loading can come later), audio.
