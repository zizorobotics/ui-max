# Engine design

The engine (`lib/engine/`) renders the pieces. It is held to a different standard than the pieces:
the art is allowed to be messy; the engine is not. This document is the contract. `docs/engine-for-bots.md`
is the user's manual.

## Decisions

| topic | decision | why |
|---|---|---|
| API | **WebGPU only** (WGSL). No WebGL2 path. | Shipping in Chrome, Edge, Firefox and Safari 26. Compute shaders, storage buffers and indirect draws are what particles and feedback need; a second backend doubles every module. Machines without WebGPU get the compressor's baked output (see Tiers). |
| Working colour space | linear light, `rgba16float`, scene-referred | Bloom, additive particles and accumulation are only correct in linear HDR. The final pass tone-maps, applies the sRGB OETF and dithers to 8 bit. |
| Depth | `depth32float`, **reversed-Z**, infinite far plane, compare `greater`; orthographic cameras reversed too | Uniform precision across the whole range; one depth convention for every camera, every pass. |
| Conventions | right-handed, Y up, camera looks down −Z, column-major matrices (glTF / WebGPU clip space, Z in 0..1) | One convention everywhere; meshes and cameras from any tool drop in. |
| Bindings | group 0 = frame (camera, clock), group 1 = pass / system, group 2 = the piece's resources (textures, buffers, samplers `linear`/`nearest`) | Frequency-based binding: the frame group is bound once per frame, systems once per pass, resources are what a piece hands a system. |
| Uniforms | one ring buffer, 256-byte aligned, dynamic offsets, one `writeBuffer` per frame | Thousands of small uniform buffers are the main WebGPU performance trap. |
| Frame organisation | **frame graph**: passes declare reads/writes of named resources; transient textures come from a pool and live only between first write and last read; any texture can be pinned and read back by name | What Frostbite, Unreal and Unity HDRP do. Lets a piece chain scene → feedback → post without owning textures, and lets a bot look at any intermediate. |
| Pipelines | cached by a key of shader hash + vertex layout + targets + state; bind group layouts explicit and cached | `layout: 'auto'` makes bind groups incompatible across pipelines; explicit layouts are reusable. |
| Particles | GPU-resident: 96-byte particles (pos, life, vel, age, color, misc, aux, kind, seed, flags, cell), **double-buffered state**, dead stack + two alive lists with atomic counters, indirect dispatch and draw; **emitters and rules as data** compiled into one shader with their numbers in a uniform array; **neighbour grid by counting sort** (prefix scan); species with an interaction matrix; death events spawning children; depth-sorted drawing; three shader roles with exact access rights (emit writes, bins read, simulate reads cur / writes next) | The GPU-resident design (GPU Gems 3, Unity VFX Graph, Unreal Niagara) plus the rule-composition idea of data-driven particle engines. Numbers in a uniform array mean a bot can change hundreds of values per frame with no recompile. |
| Fields | textures as state, every operation one `screenPass`: stable fluids (Stam), Gray-Scott reaction–diffusion, cellular automata (Life-likes, cyclic, Wolfram 1D, custom WGSL), trail fields (physarum substrate), free ops (advect, diffuse, decay, gradient, curl, divergence, splat, flowField) | The "messy process" families of the collection are field processes. |
| Distance fields | a WGSL SDF library (`#include <sdf>`), `sdfPass` raymarching from the frame camera with reversed-Z depth out, lights, AO, soft shadows; `bakeSDF` turns a mesh into a 3D distance texture particles can collide with | SDFs are the universal glue (Notch's lesson): collision, attraction, meshing, and the eye. |
| Shading | `litPipeline`: GGX + Smith + Schlick with up to 4 lights, hemisphere sky, emissive; cofactor normals; no shadow maps; FXAA for geometry edges | Enough light for a glowing object in the dark; not a PBR renderer. |
| Text | Canvas2D → texture (sRGB, straight alpha), glyph atlases for ASCII pieces, `asciiPass`, `textOverlay`; per-glyph layout from Canvas2D measurement (pair kerning), an instanced glyph layer with per-glyph transforms | Type is a family in the collection; rasterising glyphs inside WebGPU buys nothing, placing them per glyph does. |
| Strokes | segments expanded to screen-space quads in the vertex shader (pulled from two storage buffers with guard headers, one instance per point); the fragment computes the exact box-filter area of the segment's band; at a join each segment leaves the far side of the mirror line to its neighbour; arc length as data; every path is an element with a motion record (80 B: affine rows, width, alpha, trim, colour) in a third storage buffer, written only when something moved, so per-path offset / rotate / scale / width / opacity / trim / colour are live without a rebuild; dots are one quad each whose fragment computes the exact disc ∩ pixel area in the ellipse's frame (closed form) | world wires keep pixel width; dashes, trim and tremor animate without re-tessellation; hairlines don't bead; translucent and additive strokes never double at joins; 1M points ≈ 0.7 ms at 1280×720 on the 5090; twenty independently moving rings are one system and one formula; a dot is exact from 0.1 px to any size |
| Paper | ink coverage in, the sheet out: a dye multiplies (Beer–Lambert), a pigment covers; bleed = an anisotropic blur per ink, then a stain level that follows the fibre; run = wet dye drifting downstream (a one-sided exponential along `runDir`, per ink); deterministic per seed, still unless `boil` | the process, not a filter over a picture: crossings darken like ink, the edge goes ragged along the grain, each ink wicks and runs as far as its own wetness |
| Particle light | an opacity shadow map per particle system (Kim & Neumann 2001): the drawn particles splatted from a directional light into res² × slices cells as fixed-point integers (atomics: order-free, deterministic), summed per column into transmittance at every slab boundary (a 3D rgba16float texture), sampled per particle in the vertex shader; the light-space box fitted every frame by workgroup atomics on order-preserving float words, or a fixed sphere; light = ambient + key · T · HG | dust & smoke is lit matter: folds and holes must shadow each other; 0.26 ms at 1M and 0.82 ms at 3M particles on the 5090 |
| Fibrous dust | `mode: 'streak'`: each particle a capsule in pixels from its slot in the other state buffer (where it was when the frame began: the real motion, rules that move positions included, no extra memory) to where it is, held to [min, max] px; exact coverage: the capsule's box profile smoothed by a Gaussian of 0.6 px (⊕ soft × h), the fragment's 1D profile of the distance to the axis via two erfs, the whole scaled so its integral is the true ink (2hL + πh², closed form for the turned profile), so sub-pixel widths neither alias nor change brightness; the shadow splats the same ink at ¼ and ¾ along it. Shadow `grain`: per particle (a fixed hash) lit fully with probability q or dimmed to T(1 − g), E = T exactly. `thin`: keep = smoothstep(0, thin · Σρ²/Σρ, ρ) from the map's per-slab density (stored in the map's b channel; the sums by two atomics per column) | sprites of 60 faint layers read as paper; dust is grains you can see; one-pixel splats alias into dotted moiré; 4M streaks 5.7 ms a frame at 380² |
| Tone in print steps | blur averages linear light; print steps judge display-encoded tone by default (`space: 'linear'` switches); copyGeneration thresholds coverage | a blurred 50 % dither is linear 0.5 = sRGB 0.735; the step after a blur must know which it reads, and coverage has no space |
| Scatter composition | in display values by default (`space: 'linear'` composes in light) | the 1-bit gifs it recreates were composed by 2D tools in display values: a 50 % white shred over black is display 0.5 |
| A negative image rect | mirrors the image (the rect spans x + w .. x) | what bots expect; before, cover cancelled the sign by accident (J's telescope-riso now mirrors its right page as J meant: 0.570 → 0.580) |
| Shapes | one instanced quad per shape (bbox + margins), the fragment evaluates the shape's distance and arc length; coverage = the exact box-filtered area on the inside of the tangent line with the distance normalised by its screen rate; boxes as a product of slabs | cost scales with the pixels shapes cover (10k shapes 0.16 ms); straight edges exact at any angle, Gaussian feather exact on boxes; arc length makes edges workable (lace, pinking, dashes) |
| Pixels | sprites as one-byte index grids in a storage buffer, looked up per document pixel by integer division (never a sampler); colours as palette slots | pixel-exact at any phase and integer tier scale; recolouring, moving, flipping and animating change numbers, not grids |
| Instances | a compute pass writes every instance matrix into the vertex buffer the lit pipeline draws from (guard header kept); capsules drawn by a vertex shader that stretches the cylinder and keeps the caps | drifting flows cost no CPU; 8k capsules place in 0.02 ms on the GPU; short fat capsules keep round ends |
| Letters from layers | a text3d mask may be a document layer, jump-flooded every frame (no padding; reach 2·grow + bevel); `grow` offsets the field | a bot writes letters with strokes and extrudes them as they are drawn; a thin hand becomes heavy chrome in one number |
| Deformed type | twist, bend and noise warp the field's domain; the field is divided by the map's stretch within the step's reach and bounded by the twist cylinder outside it; maxDist is automatic (1000; 40 with a floor) | the march never steps through a letter; a distant, near-orthographic camera still reaches the type |
| Env stops | up to 8 elevation bands in degrees replace the sky gradient, box-filtered analytically by roughness (no nested loop) | Amiga chrome is 4–6 airbrushed bands per stroke and a hard bright horizon line |
| Capture target | a capture renders into an engine-owned texture, never the canvas | replaying dozens of frames in one task into the canvas's texture read back with blocks of zeros on this machine (fixer P found it; E's and F's captures had black bands) |
| Mean drag | the closed form of a linear feedback trail (Σ aⁿ src(pₙ) / Σ aⁿ), computed exactly in ⌈log2(6·length)⌉ passes that each double the window; along a field, a mask or tears the path lives in an rgba32float map composed with itself per level (pointer jumping); reaches ≥ 2 px read whole texels | exact weights at any length for ~11 cheap passes (0.47 ms at 1600×843, length 190); curved fields follow the same arithmetic; no blur across the drag |
| Half-float writes | the mean drag's intermediate levels are rgba32float, only the last is rgba16float | this GPU truncates float → half on render-target writes: seven half-float levels lost 0.3 % of the light |
| Tears | barriers in the drag's path through given points (a sum-of-sines wobble); the lip is fresh colour downstream of a cut, not paint | the look of torn feedback comes out of the process: where a seam crosses the drag the smear restarts |
| SSAO | GTAO (Jimenez 2016, after XeGTAO): slice horizons in screen space, cosine-weighted integral, normals from depth, a 4×4 ordered rotation pattern averaged by a depth-aware 4×4 mean, one flat loop | today's game standard; needs only depth and the frame camera; an open flat area stays exactly 1, no depth = untouched |
| Exact pixels | pixelScale reads textureLoad at floor((x − offset) / k) | uv-mapped nearest sampling drifts a pixel every few blocks when the frame is not a multiple of the art |
| Error diffusion | exact on the GPU, in integers (tones in 1/65536ths, shares truncated, the first tap takes the remainder), bit-identical to errorDiffuseCPU; the whole frame runs as a wavefront in one workgroup (row y trails row y−1 by reach + 1 cells, a barrier per step), or in tiles (one invocation each, serpentine allowed) | the exact Floyd–Steinberg / Atkinson textures of the references; bit-exactness makes it testable; tiles keep an animation's still parts still |
| Blue noise | void-and-cluster on the CPU (64², per seed, cached), rank in two bytes of an rgba8unorm texture read by textureLoad | a flat histogram and a high-pass spectrum by construction; one mask serves dithering and the stipple layout |
| Marks in object space | stipple dots on a jittered 3D lattice in the mesh's local space, drawn as round screen discs at their foot on the tangent plane; hatch lines as level sets of local coordinates | marks turn with the object and never crawl, stay round at any angle |
| Text geometry | text (or any bitmap) → Canvas2D mask → jump-flood signed distance (coverage-corrected) → extruded and bevelled analytically in the SDF `map()` | One path for fonts and hand-drawn wordmarks; bevels for free; no triangulation; exact to a fraction of a pixel. |
| Environment | one procedural studio function for every preset (numbers, never a recompile), roughness widens every feature, split-sum Fresnel (Karis' analytic approximation), traced mirror bounces unrolled; off by default and byte-identical shaders when off | Chrome needs a world to reflect; no cubemap baking. |
| Pieces as data | `document.js`: systems, rules, emitters, camera moves, post chain and parameters as JSON with addressable paths; `derive(doc, edits)` records lineage; systems draw in document order, into the image or a named layer (`into`), read back as `"@name"` along with loaded `images`; new drawing systems join through `registerSystemType(type, factory)` (a factory returns `render(graph, io)` and `set(live)`); a `shader` system is a WGSL layer as data | A bot's "template": the toroidal version of the circular-noise piece is one edit. Code pieces (`sketch.js`) remain the escape hatch. |
| Drivers | any number in a piece is data that can move (`drivers.js`): keyframes, LFOs, seeded noise, ADSR envelopes and followers, safe expressions (no `eval`); stacks with Add / Mul / Replace and an amount; evaluated on the CPU each frame into rule and emitter uniforms, params, post params, camera, background and field steps; seeded by their path in the document; a follower integrates from frame 0, so seeking equals playback | Notch-style modifiers on every parameter with no recompile. Motion that a bot used to hand-code in `frame()` becomes one value. |
| Comparer | measures in numbers a bot acts on (edge hardness, structure-tensor orientation, OKLab palette, Zhang–Suen strokes, flat-area grain, pixel grid, print screen, motion type) plus an 8×8 OKLab ΔE region map weighted most; deltas worded as foundation moves | "precise" used to be the bot's eye alone; a shape error only the eye saw now costs score and is named by place |
| Curves | one evaluator (piecewise cubic Béziers, `curves.js`) behind easings, keyframes and drawn stroke paths: smooth through points (auto-clamped: velocity continuous, no overshoot), natural (C2, periodic when looping), monotone, corners (a shape by its turning points; per-bend tension, bias and flow; flowing bends meet straight runs with zero curvature), fit (Schneider), linear, step; per-key tension / continuity / bias (Kochanek–Bartels), slope, weight (After Effects influence) and free Bézier handles, kept inside their span so time never runs back | The user asked for curves "almost infinitely controllable" and smoother than After Effects': every common model in one place, and a plot (`tools/curve.mjs`) that shows the velocity so smoothness is checkable. |
| Inputs | pointer, scroll (the canvas's progress through the viewport, the page, velocity, visible share), viewport, page visibility and audio (RMS level, bass / mid / treble, beat) as one snapshot per frame (`inputs.js`), from three sources: live DOM events, a script (every value a number or a driver), or a replayed recording; four vec4s at the end of the frame uniforms (`F.pointer`, `F.motion`, `F.scroll`, `F.audio`) and `input.*` names for drivers; captures default to the script; audio files are analysed offline per frame for captures with the same FFT bands as live | A bot cannot scroll a page or move a mouse: it writes the scroll as a keys curve and captures deterministically. Scroll-driven pieces on websites are keys `over: "input.scroll.progress"`. |
| Runtime guard | per-tier budgets (particles, engine GPU memory, texture size, frame time) checked before anything is allocated, refusals as spec-sheet messages, `quality.heavy: "why"` doubles a master piece's caps; a frame watchdog throttles a live piece past 3× its GPU budget and pauses it past 200 ms (captures only report); three device losses within a minute stop the piece; WGSL with a `loop {}` / `while (true)` lacking a break or return is refused at compile time (`guard.js`) | Safety by the machine, freedom by the prompt: a bot is never told "be careful", it is told numbers when it asks for too much. |
| Determinism | frame-based clock, fixed dt, seeded RNG; emission seeds derive from `(frame, emitter, k)`, never from the slot a particle lands in; a parameter edit restarts the run; the camera a piece sets in `frame()` is this frame's camera | Same seed and frame → identical pixels on the same GPU; captures are reproducible. Draw order within one depth bucket follows atomics, so alpha blending at identical depth can differ at the rounding level. |
| Device loss | every GPU object is created through the registry with a `recreate()`; on `device.lost` the engine re-acquires a device, rebuilds, bumps a bind-group generation | Drivers reset, laptops switch GPUs, tabs get backgrounded. |
| Errors | `getCompilationInfo()` reported with source lines; error scopes around each frame in debug mode; uncaptured-error handler | WGSL errors must point at the line. |
| Profiling | `timestamp-query` per graph pass (up to 256 per frame), resolved asynchronously; CPU timings always | Frame budget per pass is what tells the compressor what to cut. |
| Output | `engine.readback()` returns exact pixels of the final texture or of any pinned texture, every format decoded; capture never screenshots the window | Screenshots pick up scaling and colour management. |
| GPU hygiene | one browser on the GPU at a time (`tools/gpu-lock.mjs`); 256-byte guard headers on every particle buffer; kernels iterate counts captured by the args pass; a flat neighbour loop | See "This machine" below. |

## Modules

```
lib/engine/
  index.js        createEngine({canvas, debug}) → Engine; re-exports everything below
  device.js       adapter/device negotiation, canvas configure, loss recovery, error scopes
  registry.js     resource registry: create / track / recreate
  resources.js    Buffer, Texture, TexturePool, UniformRing, samplers, bind-group layout cache, explicit buffer init
  shader.js       WGSL preprocessor (#include), module + pipeline caches, compile diagnostics
  wgsl/lib.js     shared WGSL: math, hash, noise (simplex, fbm, curl, worley), colour, tonemap, frame, fullscreen, sdf, shapes
  wgsl/sdf.js     the distance-field library (primitives, operators, march, normal, AO, soft shadow, baked sampler)
  wgsl/shapes.js  the <shapes> library: 2D shapes with arc length along the edge, exact box-filtered edge coverage (no imports:
                  shapes.js re-exports it, wgsl/lib.js registers it)
  graph.js        FrameGraph: texture(), pass(), compute(), transfer(), pin(), find(), execute(); lifetimes; Profiler
  math.js         vec3 / quat / mat4 (Float32Array, column-major), reversed-Z projection
  camera.js       Camera (perspective / reversed-Z ortho), orbit / dolly / preset / stage2d / keys helpers, OrbitControls, CameraPath
  mesh.js         vertex/index buffers, instancing, primitives (plane, box, sphere, torus, torusKnot, cylinder, cone, icosphere, tube, wireGrid), MESH_VS
  particles.js    ParticleSystem v2: emitters (birth palettes), rules, resources, grid, species, events, sorted draw, self-shadowing (opacity shadow maps, grain, thin), streaks (fibres along the real motion, exact sub-pixel coverage)
  rules.js        the rule vocabulary and the composer (RULES, compileRules, listRules; enums, palettes, helper WGSL; CPU mirrors of vortexRing and morph, and of the streak's coverage and the shadow's grain)
  scan.js         GPU exclusive prefix sum (counting sorts)
  fields.js       Fluid2D, ReactionDiffusion, Automaton, TrailField, field ops, readField / fieldStats
  feedback.js     History (ping-pong), Accumulator, trail / slitscan passes
  sdf.js          sdfPass (raymarch with camera, depth, lights), bakeSDF (mesh → 3D texture)
  shading.js      litPipeline, lights, LIT_WGSL, the procedural environment (env_sample, presets, stops: airbrushed bands by elevation) and envImage
  text.js         textTexture, glyphAtlas, asciiPass, textOverlay, layoutText (per-glyph metrics, kerning, wrap), glyphLayer (instanced, per-glyph transforms; output coverage or signed distance; grow along the field, the box fit kept)
  textsdf.js      jumpFlood / jumpFloodSDF (GPU distance fields from masks), textSDF, maskSDF, text3d (extruded bevelled letters via sdfPass, from fonts, images or layers every frame; grow, deform, side stripes), glint, amiga
  warp.js         warp: a layer (or the image) pushed through a seekable noise or curl field, windowed, with echo copies at earlier times in colour bands
  shapes.js       2D shapes as data: one instanced quad per shape, signed distance + arc length per pixel, exact box-filtered coverage,
                  fill / stroke / align / feather / gradients (OKLab) / blends, edges modulated along arc length (scallop, zigzag,
                  wave, fringe, dash), repeat; output 'field'; the document system "shape"
  pixels.js       pixel art as data: sprites as index grids (rows + legend, runs, rects, lines, rules), mirror / copies / frames / tiles,
                  integer lookup per document pixel, palette slots; the document system "pixels"
  instances.js    lit meshes placed by lattice / scatter / points / image and turned by a flow (curl, noise, vortex, radial) on the GPU,
                  streamlines, the capsule vertex shader, the flow's CPU twin; the document system "instances"
  looks.js        relief (a heightfield under a raking lamp), gradientMap (luma through colour ramps: thermal, duotone, riso),
                  drag (feedback smears: random / mean / strands, flow layers, masks, tears), ssao (ground-truth AO from
                  the depth texture), pixelScale (exact integer upscaling)
  strokes.js      polylines → antialiased ink: paths, SVG path data, generators (incl. rays, staff, notes with clefs, text),
                  dots, smoothing, arrows; joins, caps, dashes, trim, tremor, pressure, taper; per-path live motion (each, per,
                  formulas; text strokes read letter / letters); gamma srgb; pixel or world space; the document system "strokes"
  lettering.js    single-stroke letters as centre lines on a 10-unit cap grid (capitals, lowercase, digits, punctuation, accents,
                  music signs) in architect / hand / dynamics styles; writeText lays them out with a seeded hand (per-letter
                  size, baseline, lean, turn, spacing, wobble; pressure, a broad nib, serifs) and fits the ink to a measured box;
                  `hand`: a writer's letters captured from a picture (hand.json from tools/hand.py: real instances, the
                  writer's lines, pen and joins; base-style fallbacks); `movement`: every stroke through pen.js; boxFit width
  pen.js          a pen in motion (Plamondon's sigma-lognormal model): fitPlan turns a centre line into overlapping lognormal
                  movements toward virtual targets (pushed past corners until the rounded path retraces it), vary repeats a
                  plan with a hand's seeded errors, joinPlans writes on without lifting, runPlan samples the path with its
                  speed (finely, or at equal times for marks); pure, node-tested
  paper.js        ink on a sheet in a scanner: wick along the grain, dry pen, Beer–Lambert ink or opaque pigment, fibre, age and
                  foxing, skew, vignette, scan noise
  print.js        errorDiffuse (exact on the GPU: wavefront or tiles; blue-noise / Bayer / white-noise screens), hatch, stipple,
                  toner (sRGB or linear tone), copyGeneration (screen → soften → threshold at the coverage midpoint, streaks,
                  generations), collage (cut / torn / keyed layers, shadows, inks, bitmap fills, text fitted to a measured box),
                  misregister, printLit (object-space stipple and hatching), blueNoise (void-and-cluster), errorDiffuseCPU
  patterns.js     the <pattern> WGSL library: 17 bitmap fills by id (checker, diamonds, Bayer 2/4/8, rules 0/90/±45, crosshatch,
                  bricks, dots, crosses, grain, gradient, cloud), bayer2/4/8; the JS twin (patternBit, patternShare)
  scatter.js      many shapes thrown into a heap (rect, sliver, splinter, strip, rag), bitmap fills or cut from an image; a pure
                  layout per (seed, throw), one instanced draw, display-space composition; the document system "scatter"
  image.js        loadImage / loadImages (fetch → ImageBitmap → texture, sRGB or data, mips), imagePass (cover / contain /
                  stretch, align, crop, flip; rotate / scale about an origin and offset, exact texel moves for quarter turns,
                  anti-aliased edges; straight or premultiplied alpha), imageSystem (the document "image": an image or a layer,
                  in document px), resolveImageRefs
  post.js         screenPass, display/blit/tone/onebit/silver/blur/bloom/dither/halftone/xerox/crt/lens, fxaa, chain, grade, sharpen, pixelate, posterize, threshold, scanlines, vhs, glitch
  params.js       packParams: JS object → WGSL uniform struct
  random.js       seeded CPU rng and noise (simplex; smooth noise3d with its gradient; curl3)
  quality.js      tiers (master / web / mobile), budgets, auto selection (master on discrete GPUs)
  sketch.js       definePiece(), runPiece(): the piece contract, ctx factories, capture API, renderPasses, describe
  document.js     pieceFromDocument / runDocument: a piece from JSON; paths.js: getPath / setPath / derive / listPaths
  drivers.js      DriverSet (per piece), keys / lfo / noise / envelope / follow / expr, stacks, ease / easeFn / bezier, drive()
  curves.js       graphCurve (value curves), pathCurve (stroke paths), corners, fit, sample, easeCurve: pure, node-tested
  inputs.js       Inputs (live / script / replay snapshots), inputUniforms, analyseAudio, analyseAudioFile
  guard.js        Guard (budgets per tier, watchdog, device-loss limit), BudgetError, BUDGETS, checkLoops (WGSL)
  plugins.js      bot-made additions in plugins/<kind>/<name>/: validatePlugin (shape, bounded loops), installPlugin (registers
                  rules, shades, effects, generators, system types with their modules), loadPlugins (a document's "plugins": [...])
plugins/          the plugins themselves (plugin.json, index.js, DESIGN.md, test.mjs, example/); rule/sway is the worked example
library/          the library: index.json + index.data.js (generated), index.html (the page), curated.json (vibes, importance and
                  "when" for every foundation atom), notes/ (free notes per entry), previews/ (small pictures of templates and plugins)
tools/
  library.mjs     the library index over the engine's source, recipes/ and plugins/: build, search, list, show, check, previews
  plugins.mjs     new (a plugin folder from a stub, refusing names the library has), check (the gate: manifest, design note,
                  definitions, the plugin's test, the example; --gpu captures it), list
  thumb.py        a small preview PNG from a frame (PIL)
  serve.mjs       static server + live reload (SSE on file change)
  preview/        the preview tool page: load any piece, params, timeline, profiler overlay
  capture.mjs     headless capture on the real GPU (puppeteer-core) → PNG frames → ffmpeg
  inspect.mjs     every pass of a frame as PNG + statistics; --describe (the piece as data); --rules (the vocabulary)
  compress.mjs    the compressor: measure tiers, pick live tier, bake video/poster, emit dist/
  evalpiece.mjs   run a JS snippet against a loaded piece on the GPU
  curve.mjs       a driver or an easing as a PNG: value over the loop, keys and handles, velocity (no GPU)
  recipes.mjs     the recipe library: list (by vibe, family), show, new (a piece derived from a recipe), check (vibe tags)
  gpu-lock.mjs    one browser on the GPU at a time: test-gpu, capture, inspect, evalpiece, shot, compress and gpu-probe all
                  wait for it (re-entrant within one process, so compress can call capture); it also waits while any other
                  checkout of the repository (the main one, .claude/worktrees/*) holds a fresh lock of its own
  gpu-probe.mjs   what this machine's GPU stack supports
  analyze.py, compare.py   reference analysis (trace.json: measures, hints in the foundation's words, vibe guess) and
                  comparison (sims, an 8×8 OKLab ΔE region map, deltas: what to change, most important first)
  metrics.py      the comparer's measures for both: edge hardness, orientation, palette, strokes, grain, pixel grid,
                  print screen, gradient stops, motion type, convergence; staves (a score's five-line combs, systems, bar
                  lines; analyze only)
  pixelgrid.py    pixel art as data: the art pixels as ASCII, row runs, sprites with their origins
  boxes.py        flat pieces measured: every mark's sub-pixel ink box (for glyph boxes and shape rects), sub-pixel edges
                  along a row or column, the exact colours
tests/
  unit/           node --test: math, graph ordering, pool reclaim, quality selection, paths, drivers and curves, the shell guard
  gpu/            in-browser, one module per system (all.js merges them): kernel, particles, fields, sdf, shading, drivers;
                  node tools/test-gpu.mjs --module <name> runs one module alone (also one not yet in all.js)
```

## The piece contract (`definePiece`)

```js
export default definePiece({
  name, width, height, fps, loop, seed, seekable, pixelated,
  quality: { particles: { master: 4e6, web: 3e5, mobile: 4e4 }, scale: { master: 2, web: 1, mobile: 0.5 } },
  params: { drag: { value: 0.016, min: 0, max: 0.05, step: 0.001 } },   // drives the preview UI and ?p.drag=
  async setup(ctx) → state      // create resources once: ctx.particles(), ctx.fluid(), ctx.trailField(), ctx.mesh() …
  frame(graph, ctx, t, state)   // declare this frame's passes; t = { frame, time, dt, phase, seed, params, q }
})
```
Or a document (`piece.json` + `runDocument`), see `docs/engine-for-bots.md`.

## Tiers and the compressor

The RTX 5090 is the **master** tier: the piece runs as heavy as it wants. **web** and **mobile** are budgets the
same piece declares. `tools/compress.mjs` measures each tier's GPU time on this machine, scales it by a per-class cost
factor (`quality.js`), and for each target decides: run live at that tier, or bake. Baking renders the master tier to
video (ffmpeg, webm + mp4) and a poster; `dist/<piece>/` holds a small player that picks live-if-possible, else video.
The embed contract (web component, manifest, lazy start, reduced motion) is the delivery layer, not built yet.

## This machine (2026-11-04)

Two faults were reproduced on the RTX 5090 under Chrome's D3D12 path and are worked around, each with a regression test:
single stray words land at the start of freshly used buffers during a frame (so every particle buffer carries a
256-byte guard header, bound as part of the binding, and kernels iterate counts captured by the args pass rather than
live atomics); and pipeline creation fails with E_OUTOFMEMORY for nested loops around a small body (so the neighbour
search is one flat loop). Keep both. Never test device loss with `about:gpucrash`.

## Status

Built and tested on the RTX 5090: 194 GPU tests and 139 unit tests green (`npm test` also runs the 36 python tests: the comparer's 23 and the handwriting capture's 13). The library (`node tools/library.mjs check`) indexes 170 atoms, 35 templates and 1 plugin. Demos: `particle-field` (code piece), `sdf-eye`,
`ink-fluid`, `lit-tube`, `physarum` (document), `_template` (document), and per system: `strokes-wire`, `strokes-motion`,
`strokes-ring-wave`, `strokes-score`, `strokes-lettering` (document), `strokes-text-score`, `strokes-text-elements`, `strokes-hand-taste` (two captured hands), `paper-sheet`, `chrome-showcase`, `letters-*`, `stipple-form`, `dither-kernels`,
`collage-board`, `print-*`, `finish-*`, `smoke-*`, `systems-*`, plus the recreations behind each recipe (`*-doc` runs a
recipe as pure data). Measured: 1M particles emit + simulate + draw
≈ 1 ms; the eye at 1280×720 ≈ 0.8 ms; 20k boids with three neighbour rules ≈ 0.8 ms per frame.

Not yet (next layers): video input, the embed component and compressor v2, glTF loading, mesh emission, SPH, shadow
maps for meshes (particles have opacity shadow maps).
