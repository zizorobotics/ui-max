# vortex and orbit for a turning disc (a galaxy, a whirlpool seen from above) (dust-smoke-1, 2026-11-08)

Found building `recipes/particle-matter/galaxy-threads.json` (arena-13917008).

- `vortex` is a force whose weight `1 − r / radius` is largest at the centre: with drag its terminal speed does not fall to
  zero there, so the angular speed grows without bound near the axis and the inner grains are flung out: the core empties
  into a ring within a loop. `orbit` has one speed at every radius, so it shears nothing (no arms ever wind).
- For a disc, set the velocity from a rotation curve instead, solid-body inside and flat outside:
  `p.vel = cross(a, rad / r) * (V * r / sqrt(r² + rc²)) + a * dot(p.vel, a)` as an inline update rule (`spin` in the
  template), then let `curlFlow` (which mixes velocity, it does not accumulate) tangle it. A `curl` force on top of that
  keeps adding: use `curlFlow` with a small `mix` (0.1–0.15) or the tangles dissolve any arms within 20 frames.
- Arms that must be there from frame 0: `plugins/rule/wound-arms` winds the birth density in closed form; its `wind` > 0
  trails a disc that turns right-handed about its `axis`, the sense `vortex`, `orbit` and the rule above use.
