// arena-549724's background: thin white horizontal lines on black, every `lsp` px from `ly0` (measured off the left
// margin: 48 lines, 10.519 px apart, the first at y 1.3), `lpen` px wide, an optional slight ripple. The tube (system/tube)
// draws over it afterwards and hides what is behind it.

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let y = p.y - U.ly0 - U.ripple * sin(p.x * U.rk + 1.7);
  let k = round(y / U.lsp);
  let d = abs(y - k * U.lsp);
  let v = clamp(0.5 * U.lpen - d + 0.5, 0.0, 1.0);
  return vec4f(srgb_to_linear(vec3f(v)), 1.0);
}
