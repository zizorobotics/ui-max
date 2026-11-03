# The engine, for whoever builds a piece

Read this, then `docs/engine.md` only if you need the internals. Pieces live in
`sketches/<family>/<id>-<name>/` with `index.html`, `sketch.js`, `piece.json`.

## The loop you work in
1. `python tools/analyze.py arena-<id>` → `trace.json` next to the reference: size, loop, 1-bit or not,
   palette, dot/blob statistics, rotation and translation per frame, arm counts by radius, grain, and
   `hints` naming the process the numbers suggest. Read it before writing a line.
2. Write the piece as a **process** that produces the look (a sprinkler on a turntable, toner on a drum,
   a CRT beam), not a formula that paints it. Keep irregularities. Messy art, clean engine.
3. `node tools/capture.mjs sketches/<family>/<piece>` → `renders/frame_*.png` + `render.gif`, on the GPU.
4. `python tools/compare.py sketches/<family>/<piece>` → `renders/compare.png` (reference over yours,
   averages, radial profiles, metrics) and `compare.gif`. Look at the picture; the numbers find what is off.
5. Change the process, not the numbers. Repeat.

## A piece

```js
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';

const piece = definePiece({
  name: '406-dot-swirl', width: 320, height: 256, fps: 10, loop: 27, seed: 406,
  seekable: true,                 // frame(f) depends only on f? then true (no particles / histories)
  pixelated: true,                // CSS: hard pixels when displayed
  quality: { particles: { master: 2e6, web: 3e5, mobile: 4e4 }, scale: { master: 1.5, web: 1, mobile: 0.6 } },
  params: { drag: { value: 0.016, min: 0, max: 0.05, step: 0.001 }, tint: [1, 0.7, 0.4] },
  setup(ctx) { /* make resources once */ return state; },
  frame(graph, ctx, t, state) { /* declare this frame's passes */ },
});
export default piece;
runPiece(piece);
```

`ctx` (same object every frame): `engine, width, height, scale, q` (resolved quality: `ctx.q.particles`),
`params` (current values), `rng` / `noise` (seeded, CPU), `camera` (a `Camera`; set `fov`, call `lookAt`),
and factories: `ctx.particles(opts)`, `ctx.history(opts)`, `ctx.accumulator(opts)`, `ctx.mesh(geom)`,
`ctx.instances(n)`, `ctx.source2d()`, `ctx.primitives`.

`t` (per frame): `frame, time, dt, phase` (0..1 through the loop), `seed, params, q`.

## Passes (the frame graph)

```js
const hdr = graph.texture('hdr');                                    // transient, rgba16float, frame size
graph.pass('scene', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass, ctx) => { /* draws */ });
graph.pass('scene3d', { color: [{ handle: hdr }], depth: { handle: graph.depthTexture('z') } }, ...);
post.display(graph, hdr, { tonemap: 'agx', exposure: 1.2 });        // → the canvas, always last
```
Textures you declare are allocated only for the passes that use them; passes nobody reads are skipped.
A custom full-screen effect is one call:
```js
const out = graph.texture('mine');
screenPass(graph, { name: 'mine', out, inputs: { src: hdr }, params: { amount: 0.5, tint: [1, 0, 0] },
  fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
    let c = textureSample(src, linear, i.uv).rgb;            // samplers: linear, nearest; F: frame uniforms; U: your params
    return vec4f(mix(c, U.tint, U.amount * snoise2(i.pos.xy * 0.01 + F.time)), 1.0); }` });
```
WGSL has `#include <math>`, `<hash>` (pcg, rand1/2/3, ign), `<noise>` (snoise2/3, fbm2/3, curl3, worley2),
`<color>` (luma, srgb, tonemap_agx/aces, oklab) — all already included in screenPass and particle shaders.

## The finishing kit (`post.*`), each `(graph, src, params) → handle`
`tone` · `onebit` (hard two-tone) · `silver` (film grain as developing crystals) · `blur` · `bloom`
(downsample/upsample chain) · `dither` (Bayer / IGN, n levels) · `halftone` · `xerox` (toner on a drum:
edges, streaks, speckle, paper) · `crt` (beam width follows brightness, phosphor mask, curvature) ·
`lens` (chromatic aberration + cos⁴ vignette) · `display` (tone map + sRGB + dither, to the canvas).

## Particles
```js
const ps = ctx.particles({ capacity: ctx.q.particles, size: 0.006, blend: 'additive', params: { swirl: 1 },
  emit: `fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle { var p: Particle; p.pos = sphere_dir(r.xy); p.life = 3.0; p.color = vec4f(1.0); p.misc = vec4f(1.0, 1.0, 0.0, r2.x); return p; }`,
  update: `fn update(p: ptr<function, Particle>, dt: f32) { (*p).pos += curl3((*p).pos, 0.02) * U.swirl * dt; }`,
  shade: `fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { return p.color * smoothstep(1.0, 0.6, length(uv)); }` });
// per frame:
ps.set({ swirl: t.params.swirl }); ps.emit(5000); ps.step(graph, { dt: t.dt, frame: t.frame });
graph.pass('particles', { color: [{ handle: hdr }] }, (pass) => ps.draw(pass, { target: 'rgba16float' }));
```
`Particle { pos, life, vel, age, color, misc }`; `misc.y` scales the sprite, `misc.x` the segment length
in `mode: 'segment'`. Everything stays on the GPU; `await ps.counts()` only in tests and tools: it reports
`dead`, `alive` and `nanKilled` (particles the engine killed because their state went non-finite; if it is not 0, your
`update()` has a NaN source, or the driver does: either way the frame stays clean).

## Feedback
`const h = ctx.history(); const trailed = h.trail(graph, hdr, { decay: 0.9, flow: 'vec2f(0.002, 0.0)', blur: 1 });`
`h.slitscan(graph, src, { axis: 'x', line: 0.5 })`; `ctx.accumulator()` → `add()` / `resolve()` for long exposures.
The runner swaps and clears histories for you.

## Meshes and the camera
`const m = ctx.mesh(ctx.primitives.torusKnot(2, 3))`, `const inst = ctx.instances(100)` (`inst.set(i, matrix, color); inst.upload()`),
draw with a pipeline built on `MESH_VS` (`mesh_vertex(v)` gives clip, world, normal, uv, color).
Reversed-Z: depth clears to 0, compare `greater`; `ReversedZ` is the depth state to use.

## Diagnosing
`node tools/evalpiece.mjs <piece> --tier master --flags slow=150 "await __piece.seekTo(80); return await __piece.state.ps.counts()"`
runs any snippet against a loaded piece (`__piece.readTexture(tex)` gives raw floats of any texture, `probeFrames(list)`
per-frame black/mean without files). `node tools/capture.mjs <piece> --probe` does the same from the CLI.

## Tools
`node tools/serve.mjs` then `http://127.0.0.1:8417/tools/preview/?piece=sketches/<family>/<piece>`:
params as sliders, timeline, tier and seed, per-pass GPU ms, live reload. `node tools/compress.mjs <piece>`
measures every tier, bakes video, and emits `dist/<piece>/`. `npm test` and `npm run test:gpu` must stay green.
