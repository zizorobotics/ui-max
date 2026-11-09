// matte white paper: the floor (id 1) and the walls (id 2), each its own albedo
fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.85;
  m.albedo = select(vec3f(U.wallAlbedo), vec3f(U.floorAlbedo), id < 1.5);
  return m;
}
