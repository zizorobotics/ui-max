// The three dye plates of a colour copier (3M Color-in-Color: thermal dye transfer), as densities for paper's inks.
// master_c / _m / _y hold each pass's dye density (grey, dark = dense), solved from the scan by measure/separate_cmy.py
// and softened by measure/masters.py. Out: r = cyan, g = magenta, b = yellow density; the post chain grains each pass
// on its own (effect/dye-grain) and lays them as Beer-Lambert inks (paper).

fn plate_density(c: vec3f) -> f32 { return 1.0 - linear_to_srgb(c).x; }

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let dc = plate_density(textureSample(plateC, linear, i.uv).rgb);
  let dm = plate_density(textureSample(plateM, linear, i.uv).rgb);
  let dy = plate_density(textureSample(plateY, linear, i.uv).rgb);
  return vec4f(dc, dm, dy, 1.0);
}
