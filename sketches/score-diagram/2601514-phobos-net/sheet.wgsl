// The sheet: white paper, and inside the net (netm, drawn white on black) the shaded relief.
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let m = clamp(textureSampleLevel(netm, linear, i.uv, 0.0).r, 0.0, 1.0);
  let moon = textureSampleLevel(moon, linear, i.uv, 0.0).rgb;
  return vec4f(mix(vec3f(U.paper), moon, m), 1.0);
}
