# particles: four traps and one trick for streams on a 2D stage (dust-smoke-1, 2026-11-08)

Found building `recipes/particle-matter/glitter-lanes.json` (arena-19237636, additive glitter on `stage2d`).

- **A stream that must be formed at frame 0: pre-age the first population in an emit rule.** Captures start at frame 0
  and the engine has no warm-up, so an emitter-fed stream is empty in the first frames. Give each emitter `"emit": N`
  (N = rate × mean life) and an inline emit rule that, only when `F.frame < 0.5`, draws an age `tau = hash × p.life`, sets
  `p.age = tau` and moves the particle along its path in closed form. Drag `k` plus a wind of terminal velocity `W`:
  `x(tau) = x0 + W·tau + (v0 − W)(1 − e^(−k·tau))/k`, `v(tau) = W + (v0 − W)·e^(−k·tau)` (the `preage` rule in the
  template). Emit runs before simulate in the same frame, so update and post rules already see the pre-aged particles.
- **Streak mode and a post-phase reposition do not mix at frame 0.** A fibre is drawn from the particle's stored slot to
  where it is now; a particle that an emit rule placed in one spot and a post rule moved elsewhere in the same frame draws
  that jump as a `max`-length fibre (the whole frame 0 blew out white). Drive `streak.max` to 0 at frame 0
  (`{ "driver": "keys", "over": "frame", "interp": "step", "keys": [[0, 0], [1, 4]] }`) or draw `mode: "point"`.
- **`mode: "point"` for crisp glitter.** Streak dots are smoothed by a 0.6 px Gaussian, so single-pixel sparkles from a
  gif read soft (compare.py: edges 0.56, detail 0.44). One flat pixel per particle gave edges 0.90 and detail 0.91.
- **Additive blending ignores the colour's alpha** (`one, one`): intensity has to be in the rgb (a palette of linear
  colours) or in `aux.w`. And `rules/brightness` *sets* `aux.w` (it overwrites `fadeInOut` and `flicker`); to scale
  brightness after them use an inline update rule `p.aux.w *= R.g;`.
- **stage2d's depth range is ±100 px around z = 0** (camera at z 10, near −100, far 100): an emitter `spread` or a 3D
  curl gives particles z velocity and they can leave the view; zero `p.vel.z` / `p.pos.z` in a rule on a flat stage.
