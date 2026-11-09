// The gif's own palette: the sketch was antialiased in display space (gamma srgb on the strokes), then saved as a gif
// with 16 greys, all of them dark except white (measured over every frame: 0, 1, 15, 29, 43, 53, 60, 66, 72, 74, 77,
// 78, 79, 81, 86, 255). So an edge pixel lighter than 170 turns white and one between 86 and 170 turns 86: the edges
// come out harder than the pen made them and the 1.1 px gaps between bands stay white. The layer `ink` holds the black
// pen as premultiplied alpha; here each pixel's display value over white paper is snapped to the nearest palette grey.

fn shown(p: vec2f) -> f32 {
  let a = textureSampleLevel(ink, nearest, p * F.invRes, 0.0).a;
  let l = clamp(1.0 - a, 0.0, 1.0);
  return select(1.055 * pow(l, 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let v = shown(i.pos.xy) * 255.0;
  var pal = array<f32, 16>(0.0, 1.0, 15.0, 29.0, 43.0, 53.0, 60.0, 66.0, 72.0, 74.0, 77.0, 78.0, 79.0, 81.0, 86.0, 255.0);
  var best = 255.0;
  var bd = 1e9;
  for (var k = 0u; k < 16u; k = k + 1u) {
    let d = abs(pal[k] - v);
    if (d < bd) { bd = d; best = pal[k]; }
  }
  let g = mix(v, best, U.snap) / 255.0;
  return vec4f(srgb_to_linear(vec3f(g)), 1.0);
}
