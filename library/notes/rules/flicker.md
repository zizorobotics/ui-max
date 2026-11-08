# flicker: it compounds unless something resets aux.w every frame (dust-smoke-1, 2026-11-08)

`flicker` multiplies `p.aux.w` (`p.aux.w *= 1 − amount · (0.5 + 0.5 sin(…))`). It does not set it. In a system where no
earlier rule writes `aux.w` each frame (`fadeInOut` and `brightness` do; an emitter only sets it at birth), every frame
multiplies the last frame's value again and the dust fades to black within a few dozen frames.

Put a reset before it: `{ "id": "lit", "rule": { "phase": "update", "params": { "v": 1 }, "wgsl": "p.aux.w = R.v;" } }`,
then `{ "rule": "flicker", … }` (`recipes/particle-matter/galaxy-threads.json`), or put `fadeInOut` first
(`recipes/particle-matter/glitter-lanes.json`). The same holds for any inline rule that scales `aux.w`.
