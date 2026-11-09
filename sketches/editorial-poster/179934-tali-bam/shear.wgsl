// The two sheared words laid on. TALI and BAM! are set upright, each into its own layer on its own measured glyph
// boxes, and slanted by the plugin effect/shear in two finish systems (TALI: skew [-13.28, 0] about the top line
// y 31.2, an italic; BAM!: skew [0, -13.28] about x 158, the baseline climbing 0.236 px per px with upright stems).
// This shader only lays the union of their coverages on as display-space alpha against the paper, as the poster's
// export did, through a multiply: t = lin(paper_d * (1 - a)) / lin(paper_d); black over black stays black.
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let uv = i.pos.xy * F.invRes;
  let at = clamp(textureSampleLevel(tali, nearest, uv, 0.0).a, 0.0, 1.0);
  let ab = clamp(textureSampleLevel(bam, nearest, uv, 0.0).a, 0.0, 1.0);
  let a = at + ab - at * ab;
  let paper_l = srgb_to_linear(vec3f(U.paper));
  let t = srgb_to_linear(vec3f(U.paper * (1.0 - a))) / paper_l;
  return vec4f(t, 1.0);
}
