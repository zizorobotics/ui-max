// The studio as a light map, from first principles: the reference's reflections come from a few large softboxes and
// thin strip lights in a dark room, so the room is written as those lights (a soft-edged rectangle each, brighter in
// the middle, in linear HDR) and baked into an equirectangular HDR texture with a mip chain. The foundation's env
// sampling reads it (env_sample: the mip by roughness), so a near-mirror lacquer sees sharp panels and the diffuse
// base sees the room's average.
//
//   bakeStudio(engine, STUDIO, { width }) → { texture, mips }   (setup time; pass as env: { image } to a lit pipeline)
//   studioWGSL(STUDIO)                    → fn studio(d: vec3f) -> vec3f, the same room per direction (for the backdrop)
//
// Directions are world space: the camera sits on +z looking toward −z, +y is up, +x is right.

import { Texture, TextureUsage } from '../../lib/engine/resources.js';
import { fullscreenNow } from '../../lib/engine/shading.js';

export const STUDIO = {
  room: { top: [0.0004, 0.0003, 0.0014], bottom: [0.0001, 0.0001, 0.0003] },   // the dark room between the lights
  panels: [
    // name, where it is (direction), half sizes (radians across, up), roll (degrees), colour (linear), intensity,
    // edge softness (fraction of the half size), centre-to-edge falloff (0 flat … 1 dark edges), ramp (brightness at
    // the across edge −1 → +1: a gradient softbox, the long light that glides along a bar)
    //
    // The reference is a product shot: a few large, evenly lit softboxes with hard edges in a black room. A face either
    // sees one (flat and bright: the lavender face) or sees black; the bevels sweep across the boxes' hard edges and
    // show one crisp line; the long gradient boxes give the calm ramps along the bars. No fills: the fronts stay black.
    //
    // Where the Y's faces look at frame 0, tipped back like the star (turn [24, −32, 10]; measure/reflections.mjs y 0):
    //   fronts                         up: (0.1 … 0.75, 0.37 … 0.98, −0.05 … 0.6)
    //   the right stem's inner face    (−0.78, −0.33, −0.53): the long broad slab, the anchor (the star's lavender slab)
    //   the left stem's outer face     (−0.55, −0.40, −0.73)       the left arm's inner face (−0.90, −0.29, −0.32)
    //   the arm tops' and the V's undersides, broad, look down: (−0.1 … 0.36, −0.89 … −0.99, −0.14 … −0.31)
    //   the right arm's inner faces   (−0.07 … 0.16, 0.09 … 0.21, −0.98): straight back
    // Colours: the lavender worked back through the tone curve from the reference's #a58af6 (blue pushed to ~2.3, red
    // and green near 0.33 and 0.2: a light of (0.14, 0.088, 1)); the blues from its #211ab5 mid tones.
    // (a bar's side face sees, along its length, a line of directions that climbs or falls with the perspective: the
    // gradient that glides along a bar is a ramp along the box's up direction)
    { name: 'lavender slab', dir: [-0.78, -0.33, -0.53], half: [0.14, 0.12], roll: 0, color: [0.14, 0.088, 1.0], intensity: 34, soft: 0.12, falloff: 0.25, ramp: [0.75, 1], rampUp: [0.7, 1] },
    { name: 'blue under', dir: [0.12, -0.95, -0.28], half: [0.6, 0.3], roll: 0, color: [0.06, 0.045, 1.0], intensity: 26, soft: 0.2, falloff: 0.8, ramp: [0.15, 1], rampUp: [0.4, 1] },
    { name: 'blue left', dir: [-0.62, -0.42, -0.66], half: [0.12, 0.12], roll: 0, color: [0.06, 0.045, 1.0], intensity: 14, soft: 0.3, falloff: 0.8, ramp: [0.3, 1], rampUp: [0.5, 1] },
    { name: 'blue back', dir: [0.05, 0.15, -0.99], half: [0.18, 0.12], roll: 0, color: [0.08, 0.055, 1.0], intensity: 22, soft: 0.25, falloff: 0.7, ramp: [0.3, 1], rampUp: [0.6, 1] },
    // the quiet gradient on the black fronts (they look up)
    { name: 'front sheen', dir: [0.4, 0.9, 0.15], half: [0.6, 0.4], roll: 0, color: [0.07, 0.05, 1.0], intensity: 0.8, soft: 0.8, falloff: 0.8, ramp: [0, 1], rampUp: [0.2, 1] },
    // the soft roll round each edge: broad, very soft, where the edges between the up-facing fronts and the back- and
    // down-facing sides sweep (up and back, toward the horizon behind), which no flat face looks at
    { name: 'edge roll', dir: [0.2, 0.55, -0.81], half: [0.9, 0.3], roll: 0, color: [0.1, 0.065, 1.0], intensity: 5, soft: 0.95, falloff: 0.7, ramp: [0.4, 1] },
    // thin hard strips the edges sweep through: one along the horizon behind (the edges between fronts and
    // undersides), one up and to the left (between fronts and the left-facing faces)
    { name: 'strip horizon', dir: [0.1, 0.32, -0.95], half: [1.0, 0.025], roll: 0, color: [0.85, 0.86, 1.0], intensity: 24, soft: 0.25, falloff: 0.2, ramp: [0.5, 1] },
    { name: 'strip left', dir: [-0.65, 0.45, -0.6], half: [0.025, 0.6], roll: 0, color: [0.6, 0.6, 1.0], intensity: 18, soft: 0.25, falloff: 0.2, ramp: [1, 1] },
  ],
};

const f = (x) => (Number.isInteger(x) ? `${x}.0` : `${x}`);
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// a panel's frame: its axis, and across / up directions on its face (up leans toward world up unless the panel is overhead)
function frameOf(p) {
  const axis = norm(p.dir);
  const ref = Math.abs(axis[1]) > 0.8 ? [0, 0, -1] : [0, 1, 0];
  let across = norm(cross(ref, axis)), up = norm(cross(axis, across));
  const r = (p.roll ?? 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  [across, up] = [across.map((x, i) => c * x + s * up[i]), up.map((x, i) => -s * across[i] + c * x)];
  return { axis, across, up };
}

export function studioWGSL(S = STUDIO) {
  const body = S.panels.map((p, i) => {
    const { axis, across, up } = frameOf(p);
    const half = p.half.map((h) => Math.tan(Math.min(h, 1.3)));
    const ramp = p.ramp ?? [1, 1], rampUp = p.rampUp ?? [1, 1];
    return `  c += ${v3(p.color.map((x) => x * p.intensity))} * studio_panel(d, ${v3(axis)}, ${v3(across)}, ${v3(up)}, vec2f(${f(half[0])}, ${f(half[1])}), ${f(p.soft)}, ${f(p.falloff)}, vec2f(${f(ramp[0])}, ${f(ramp[1])}), vec2f(${f(rampUp[0])}, ${f(rampUp[1])}));   // ${p.name}`;
  }).join('\n');
  return /* wgsl */ `
// a softbox seen along d: gnomonic coordinates on its face, a rectangle with an edge as soft as asked, brighter toward
// the middle by the falloff, and graded across by the ramp (a gradient softbox)
fn studio_panel(d: vec3f, axis: vec3f, across: vec3f, up: vec3f, h: vec2f, soft: f32, falloff: f32, ramp: vec2f, rampUp: vec2f) -> f32 {
  let c = dot(d, axis);
  if (c <= 0.0) { return 0.0; }
  let q = vec2f(dot(d, across), dot(d, up)) / c / h;          // ±1 at the panel's edges
  let w = vec2f(max(soft, 0.002));
  let edge = (1.0 - smoothstep(vec2f(1.0) - w, vec2f(1.0) + w, abs(q)));
  let inner = 1.0 - falloff * min(dot(q, q) * 0.5, 1.0);
  let grade = mix(ramp.x, ramp.y, clamp(q.x * 0.5 + 0.5, 0.0, 1.0)) * mix(rampUp.x, rampUp.y, clamp(q.y * 0.5 + 0.5, 0.0, 1.0));
  return edge.x * edge.y * inner * grade;
}
fn studio(d_in: vec3f) -> vec3f {
  let d = normalize(d_in);
  var c = mix(${v3(S.room.bottom)}, ${v3(S.room.top)}, d.y * 0.5 + 0.5);
${body}
  return c;
}`;
}

// bake the room into an rgba16float equirectangular map (the foundation's env mapping: u = atan2(x, −z) / 2π + ½,
// v = acos(y) / π) with a mip chain; each mip a 2 × 2 box of the one above, widened by a 3-tap blur (envImage's rule)
export function bakeStudio(engine, S = STUDIO, { width = 2048 } = {}) {
  const w = width, h = width / 2, mips = Math.floor(Math.log2(w)) + 1;
  const texture = new Texture(engine, { label: 'studio', width: w, height: h, format: 'rgba16float', mipLevelCount: mips,
    usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_SRC });
  const passes = [{ label: 'studio: room', inputs: {}, out: texture, mip: 0, params: { k: 0 },
    fs: `${studioWGSL(S)}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let phi = (i.uv.x - 0.5) * TAU; let th = i.uv.y * PI;
  let d = vec3f(sin(th) * sin(phi), cos(th), -sin(th) * cos(phi));
  return vec4f(studio(d), 1.0);
}` }];
  for (let k = 1; k < mips; k++) passes.push({ label: `studio: mip ${k}`, inputs: { src: { texture, mip: k - 1 } }, out: texture, mip: k, params: { k },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { c += textureSampleLevel(src, linear, i.uv + vec2f(-px.x, f32(y) * px.y), 0.0).rgb + textureSampleLevel(src, linear, i.uv + vec2f(px.x, f32(y) * px.y), 0.0).rgb; }
  return vec4f(c / 6.0, 1.0);
}` });
  fullscreenNow(engine, passes, { label: 'studio' });
  return { texture, mips };
}

// The glossy light map, from first principles: what a surface of roughness r sees in the mirror direction is the
// room seen through the GGX microfacet lobe (Walter et al. 2007), not through a box blur. Level k holds roughness
// k / (LEVELS − 1): each texel integrates the room over the lobe by importance sampling (Hammersley points, the
// split-sum convention n = v = r of Karis 2013), reading the room at the mip whose texel matches each sample's solid
// angle (filtered importance sampling, Křivánek & Colbert 2008), so a few hundred samples give a clean, noise-free
// lobe. Level 0 is the room itself (a mirror). The lacquer reads level roughness × (LEVELS − 1), between levels by
// the sampler's mip blend.
export const GLOSS_LEVELS = 7;
export function bakeGlossy(engine, room, { samples = 384 } = {}) {
  const W = room.texture.width, H = room.texture.height, L = GLOSS_LEVELS;
  const texture = new Texture(engine, { label: 'studio/glossy', width: W, height: H, format: 'rgba16float', mipLevelCount: L,
    usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_SRC });
  const common = /* wgsl */ `
fn gl_dir(uv: vec2f) -> vec3f { let phi = (uv.x - 0.5) * TAU; let th = uv.y * PI; return vec3f(sin(th) * sin(phi), cos(th), -sin(th) * cos(phi)); }
fn gl_uv(d: vec3f) -> vec2f { return vec2f(atan2(d.x, -d.z) / TAU + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI); }
// the radical inverse in base 2 (the second Hammersley coordinate)
fn gl_radinv(b_in: u32) -> f32 {
  var b = (b_in << 16u) | (b_in >> 16u);
  b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u);
  b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u);
  b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u);
  return f32(b) * 2.3283064365386963e-10;
}`;
  const passes = [{ label: 'glossy: mirror', inputs: { src: room.texture }, out: texture, mip: 0, params: { k: 0 },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(textureSampleLevel(src, linear, i.uv, 0.0).rgb, 1.0); }` }];
  for (let k = 1; k < L; k++) {
    const rough = k / (L - 1), alpha = Math.max(rough * rough, 0.002);
    passes.push({ label: `glossy: roughness ${rough.toFixed(2)}`, inputs: { src: room.texture }, out: texture, mip: k,
      params: { alpha, samples, texSA: 4 * Math.PI / (W * H), lodMax: room.mips - 1 },
      fs: `${common}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let N = gl_dir(i.uv);
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.999);
  let T = normalize(cross(up, N)); let Bt = cross(N, T);
  let a2 = U.alpha * U.alpha;
  let n = u32(U.samples);
  var acc = vec3f(0.0); var wsum = 0.0;
  for (var s = 0u; s < n; s++) {
    let xi = vec2f((f32(s) + 0.5) / f32(n), gl_radinv(s));
    let phi = TAU * xi.x;
    let ct = sqrt((1.0 - xi.y) / (1.0 + (a2 - 1.0) * xi.y)); let st = sqrt(max(1.0 - ct * ct, 0.0));
    let Hm = T * (st * cos(phi)) + Bt * (st * sin(phi)) + N * ct;
    let Ld = 2.0 * dot(N, Hm) * Hm - N;
    let ndl = dot(N, Ld);
    if (ndl > 0.0) {
      let dd = ct * ct * (a2 - 1.0) + 1.0;
      let D = a2 / (PI * dd * dd);
      let pdf = D * 0.25;                                       // D · (n·h) / (4 v·h), with v = n
      let saS = 1.0 / (f32(n) * pdf + 1e-4);
      let saT = U.texSA * max(sqrt(max(1.0 - Ld.y * Ld.y, 0.0)), 0.02);   // an equirectangular texel shrinks toward the poles
      let lod = clamp(0.5 * log2(saS / saT) + 1.0, 0.0, U.lodMax);
      acc += textureSampleLevel(src, linear, gl_uv(Ld), lod).rgb * ndl; wsum += ndl;
    }
  }
  return vec4f(acc / max(wsum, 1e-6), 1.0);
}` });
  }
  fullscreenNow(engine, passes, { label: 'glossy' });
  return { texture, mips: L };
}
