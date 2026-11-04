// a shader kept in its own file, loaded into the document by "file:fill.wgsl"; sd2_circle comes from <sdf>,
// which every screen pass includes
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let d = sd2_circle(i.uv - vec2f(0.5), 0.25);
  return vec4f(vec3f(select(U.v, 1.0, d < 0.0)), 1.0);
}
