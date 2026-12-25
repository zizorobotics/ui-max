// The gloss layer for the engine's path tracer: a clear coat over a coloured body, from first principles. This is the
// clean, lustrous finish the library lacked (the user, 2026-12-20: every look in it carried grit; the reference was a
// glossy food-brand mockup: flat saturated colour, shadows that stay coloured, white highlights with clean edges).
//
// What a glossy coloured thing is, physically, and what each part of the code is:
//   the coat     a clear, smooth layer (n = 1.5) over the body. It mirrors the room without colouring it: 4 % head on,
//                rising to everything at a grazing angle (Fresnel). So a highlight is the picture of a lamp, WHITE, and
//                its edge is as clean as the lamp's. One GGX lobe, importance-sampled by its normal distribution.
//   the body     pigment under the coat, a Lambertian scatterer. Light reaches it only through the coat (1 − F on the
//                way in) and leaves only through the coat (1 − F on the way out).
//   the varnish  the reason a lacquered colour is deeper than the same pigment bare. Light the body sends up meets
//                the coat's inner face, and about 60 % of it is sent back down (internal reflection, n = 1.5) to meet
//                the pigment again; each pass the pigment absorbs its share. The sum of that series is
//                   body = ρ / (1 − ρ · r_i) / n²        r_i = 0.596 (Saunderson 1942; the "interfaced Lambertian")
//                so a white stays white, a mid colour darkens, and the weak channels of a colour fall fastest: the
//                colour saturates. That is why shadows on a glossy thing stay coloured instead of going grey, with no
//                rule added to make them so.
//   bare         a palette entry with w = 0 has no coat: plain Lambert (a wall, a matte part).
// Nothing here knows about a shape or a light: the path tracer supplies both, so reflections of softboxes, of the
// other parts and of the wall, soft shadows and colour bleeding all come from the transport.
//
//   GLOSS_WGSL          → the functions; the host shader supplies gloss_pal(k) (rgb, coated) and gloss_coat()
//                         (roughness, F0), and ggx_d / smith_g1 / schlick / spec_lobe / lobe_pdf / PI
//   pigmentFor(colour)  → the bare pigment (linear rgb) that LOOKS like `colour` once it is under the coat
//   underCoat(pigment)  → the other way: what a pigment looks like under the coat, seen head on

export const GLOSS_ETA2 = 2.25, GLOSS_RI = 0.596, GLOSS_F0 = 0.04;

export const GLOSS_WGSL = /* wgsl */ `
// --- the gloss layer: a clear coat over a coloured body (gloss.wgsl.js) --------------------------------------
const GLOSS_ETA2: f32 = ${GLOSS_ETA2};       // the coat's n², n = 1.5
const GLOSS_RI: f32 = ${GLOSS_RI};          // of the body's light, the share the coat's inner face sends back down
const GLOSS_PC: f32 = 0.3;             // how often the coat's lobe is the one sampled (the rest: the body)
fn gloss_body(k: u32) -> vec3f { let a = gloss_pal(k).rgb; return a / ((vec3f(1.0) - a * GLOSS_RI) * GLOSS_ETA2); }
// f · (n·l)
fn gloss_f(k: u32, n: vec3f, wo: vec3f, wi: vec3f) -> vec3f {
  let nl = dot(n, wi); let nv = dot(n, wo);
  if (nl <= 0.0 || nv <= 0.0) { return vec3f(0.0); }
  let p = gloss_pal(k);
  if (p.w < 0.5) { return p.rgb * (nl / PI); }
  let c = gloss_coat(); let a = max(c.x * c.x, 0.0008);
  let through = (1.0 - schlick(c.y, nv)) * (1.0 - schlick(c.y, nl));
  return vec3f(spec_lobe(n, wo, wi, a, c.y)) + gloss_body(k) * (through * nl / PI);
}
fn gloss_pdf(k: u32, n: vec3f, wo: vec3f, wi: vec3f) -> f32 {
  let nl = dot(n, wi);
  if (nl <= 0.0) { return 0.0; }
  if (gloss_pal(k).w < 0.5) { return nl / PI; }
  let c = gloss_coat(); let a = max(c.x * c.x, 0.0008);
  return GLOSS_PC * lobe_pdf(n, wo, wi, a) + (1.0 - GLOSS_PC) * nl / PI;
}
fn gloss_sample(k: u32, B: mat3x3f, wo: vec3f, pick: f32, xi: vec2f) -> vec3f {
  if (gloss_pal(k).w > 0.5 && pick < GLOSS_PC) {
    let c = gloss_coat(); let a = max(c.x * c.x, 0.0008);
    let phi = 2.0 * PI * xi.x;
    let ct = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y)); let st = sqrt(max(1.0 - ct * ct, 0.0));
    return reflect(-wo, B * vec3f(st * cos(phi), st * sin(phi), ct));
  }
  let r = sqrt(xi.x); let phi = 2.0 * PI * xi.y;
  return B * vec3f(r * cos(phi), r * sin(phi), sqrt(max(1.0 - xi.x, 0.0)));
}
`;

// what a pigment looks like under the coat, seen head on and lit head on (its diffuse albedo as the eye meets it)
const T0 = (1 - GLOSS_F0) * (1 - GLOSS_F0);
export const underCoat = (pigment) => pigment.map((a) => T0 * a / ((1 - a * GLOSS_RI) * GLOSS_ETA2));
// the pigment that looks like `colour` under the coat (the inverse; a colour brighter than a coated white can be is
// held at white)
export const pigmentFor = (colour) => colour.map((e) => { const k = GLOSS_ETA2 * e / T0; return Math.min(1, k / (1 + GLOSS_RI * k)); });
