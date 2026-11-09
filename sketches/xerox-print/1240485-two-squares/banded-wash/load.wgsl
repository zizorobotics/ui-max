// The brush's load: how much wash each part of the canvas took. A wide brush laid the thin acrylic in horizontal
// strokes (marks long in x, a few px tall), each stroke carrying its own amount, over broad blotches where the wash
// pooled. Multiplied into the coverage masks (r = the blue wash, g = the orange band, b = the cream strips); the
// drag after it pulls each stroke out sideways, as the brush ran out of paint. 1 = the wash as measured.

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy + vec2f(U.seed * 37.0, U.seed * 11.0);
  let strokes = fbm2(p / vec2f(U.along, U.across), 3);
  let pools = fbm2(p / U.pool + vec2f(17.0, 3.0), 3);
  let m = 1.0 + U.load * strokes + U.blot * pools;
  return vec4f(m, 1.0 + U.band * (m - 1.0), 1.0 + U.cream * (m - 1.0), 1.0);
}
