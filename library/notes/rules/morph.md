# morph: its damping works at strength 0, and a thick band lags a moving centre (dust-smoke-2, 2026-11-09)

Found building `recipes/particle-matter/spark-orb.json` (arena-13419164).

- `damping` is applied whenever a grain is outside the band, whatever `strength` is: the speed away from the shape is cut
  at `damping` per second. A second morph meant to gather released grains back later (strength keyed 0 until then) still
  damps them from the first frame, so a sheet flung off a ball slides along its surface instead of leaving. Key `damping`
  together with `strength` (0 until the gathering starts).
- Grains inside the band are never moved. With a thick band (`[-0.18, 0]`, a volume-like shell) and a `center` driven
  along a path, the trailing side sinks deeper into the band and stays, the leading side is pulled: the ball lags its
  centre and goes lopsided. Give the held grains the centre's own speed (an update rule adding the path's derivative as
  `drift`, `interp: "step"` keys of the slopes of linear `center` keys), or keep the band thin.
- A morph does not let grains go one by one: a `strength` key releases all of them in the same frame. For a shell that
  sheds a spray, arms or a peeled sheet, run `plugins/rule/let-go` with `only` on the held kind and give the morph the
  same `only`.
