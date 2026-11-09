// The drum and the toner: a steep, continuous tone curve on the swept exposure (analog xerography, no screen):
// exposure below cutLo prints solid black, above cutHi stays paper; the lid's grey lands in between.
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let e = textureSampleLevel(expo, linear, i.uv, 0.0).r;
  let t = pow(smoothstep(U.cutLo, U.cutHi, e), U.gamma);
  let tone = mix(U.ink, U.paper, t);
  return vec4f(srgb_to_linear(vec3f(tone)), 1.0);
}
