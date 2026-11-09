# effect/weave-screen: how an effect plugin passes the gate (the stub does not) (1-bit-stipple-1, 2026-11-08)

The first effect plugin in the library. Two tricks that make it load and test in plain Node, for whoever writes the next.

`node tools/plugins.mjs new effect/<name>` writes an `index.js` that imports `screenPass` from `lib/engine/post.js` at
the top. `post.js` brings the GPU resource classes (`resources.js`), which read `GPUBufferUsage` and friends as they
load, so in plain Node the module does not import: `plugins check` stops with "index.js does not load in Node:
GPUBufferUsage is not defined (… keep GPU work inside functions)", and the stub's own `test.mjs` fails the same way.

What works (`plugins/effect/weave-screen/`, checked):
- in `index.js`, import post.js only where WebGPU exists, with a top-level await, and refuse inside the step without it:
  ```js
  let screenPass = null;
  if (typeof GPUBufferUsage !== 'undefined') ({ screenPass } = await import('../../../lib/engine/post.js'));
  // … weaveScreen(graph, src, p) { if (!screenPass) throw new Error('needs WebGPU'); … }
  ```
  In the page the enums exist, so the step registers and runs as usual (`loadPlugins` awaits the module).
- in `test.mjs`, set the enums before a dynamic import, as `tests/unit/print.test.mjs` does:
  `globalThis.GPUBufferUsage ??= { … }; globalThis.GPUTextureUsage ??= { … }; globalThis.GPUShaderStage ??= { … };`
  then `const { default: plugin } = await import('./index.js');`.
- A colour param given as `'#rrggbb'` reaches `screenPass` as a string, which the uniform packer cannot take: convert it
  to linear `[r, g, b]` in the step (weave-screen's `linearColour`).
