// Screen-space passes and the finishing kit. screenPass() is the one primitive: a fragment shader
// over a target with named texture inputs and a params struct, all bindings generated for you.
// The effects below are built on it. Where the look comes from a physical process (silver grains,
// toner on a drum, a CRT beam, lens falloff) the shader models the process.

import { packParams } from './params.js';
import { Blend } from './shader.js';
// finishing passes that live with their systems (function declarations: the import cycles back to screenPass safely)
import { glint, amiga } from './textsdf.js';
import { relief, gradientMap, PALETTES, drag, ssao, pixelScale } from './looks.js';
import { warp } from './warp.js';
import { paper } from './paper.js';
import { errorDiffuse, hatch, stipple, toner, copyGeneration, collage, misregister } from './print.js';
export { glint, amiga, relief, gradientMap, PALETTES, drag, ssao, pixelScale, paper, errorDiffuse, hatch, stipple, toner, copyGeneration, collage, misregister, warp };

// inputs: { name: Handle | Texture | { handle, mip } }  →  @group(1) var name: texture_2d<f32>
// params: { name: number | [..] }                       →  @group(1) var<uniform> U: Params
// samplers `linear` and `nearest` are always bound; F (frame uniforms) at group 0.
// fs: WGSL with `@fragment fn fs(i: VSOut) -> @location(0) vec4f`; i.uv is 0..1 top-left.
export function screenPass(graph, { name, out, inputs = {}, params = {}, fs, blend = 'opaque', load = 'clear', clear, mip, reads = [], paramsType = 'Params', extra = '' }) {
  const e = graph.engine;
  const names = Object.keys(inputs), P = packParams(params);
  const spec = names.map(() => ({ texture: 'float', visibility: 'fragment' }))
    .concat([{ sampler: 'filtering', visibility: 'fragment' }, { sampler: 'non-filtering', visibility: 'fragment' }, { buffer: 'uniform', dynamic: true, visibility: 'fragment', minSize: P.size }]);
  const layout = e.layouts.get(spec, `${name}/layout`);
  const decl = names.map((n, i) => `@group(1) @binding(${i}) var ${n}: texture_2d<f32>;`).join('\n') +
    `\n@group(1) @binding(${names.length}) var linear: sampler;\n@group(1) @binding(${names.length + 1}) var nearest: sampler;\n` +
    `${P.struct(paramsType)}\n@group(1) @binding(${names.length + 2}) var<uniform> U: ${paramsType};\n`;
  // every screen pass sees the shared libraries, the distance-field one included (sd2_circle, sd2_box, … for 2D shapes)
  const src = `#include <math>\n#include <hash>\n#include <noise>\n#include <color>\n#include <sdf>\n#include <frame>\n@group(0) @binding(0) var<uniform> F: Frame;\n${decl}${extra}\n${fs}`;
  const u = e.uniform(P.size); P.write(u.f32, params, u.u32);
  const target = out.format ?? out.desc?.format;
  const handles = Object.values(inputs).map((v) => (v?.handle ?? v)).filter((v) => v?.graph);
  return graph.pass(name, { color: [{ handle: out, load, clear, mip }], reads: [...handles, ...reads] }, (pass, ctx) => {
    const pipe = e.shaders.fullscreen({ label: name, fs: src, targets: [target], layouts: [e.frameLayout, layout], blend: Blend[blend] });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, ctx.frameBindGroup, [ctx.frameOffset]);
    pass.setBindGroup(1, graph.bindGroup(layout, [...Object.values(inputs), e.samplers.linear, e.samplers.nearest, { buffer: e.uniforms.buf, offset: 0, size: P.size }], name), [u.offset]);
    pass.draw(3);
    e.stats.draws++;
  });
}

const tex = (graph, name, like, opts = {}) => graph.texture(name, { format: like.format ?? like.desc?.format ?? 'rgba16float', width: like.width, height: like.height, ...opts });

// ---------------------------------------------------------------------------------------------
// the final step: HDR linear → tone map → sRGB OETF → dither to 8 bit, into the canvas (or any 8-bit target)
// flat: true is the setting for flat, pixel, 1-bit and paper pieces (no tone map, no dither: white stays 255, two colours stay two)
export function display(graph, src, { tonemap = 'agx', exposure = 1, dither = 1, out = graph.canvas, debugNaN = false, flat = false } = {}) {
  if (flat) { tonemap = 'none'; dither = 0; }
  const tm = { agx: 'tonemap_agx(c)', aces: 'tonemap_aces(c)', none: 'sat3(c)' }[tonemap];
  if (!tm) throw new Error(`display: tonemap must be agx, aces or none, got "${tonemap}"`);
  return screenPass(graph, { name: 'display', out, inputs: { src }, params: { exposure, dither },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let raw = textureSample(src, nearest, i.uv).rgb;
  ${debugNaN ? 'let nanv = raw != raw; if (nanv.x || nanv.y || nanv.z) { return vec4f(1.0, 0.0, 1.0, 1.0); } let bigv = abs(raw) > vec3f(1e30); if (bigv.x || bigv.y || bigv.z) { return vec4f(0.0, 1.0, 1.0, 1.0); }' : ''}
  let c = raw * U.exposure;
  var o = linear_to_srgb(${tm});
  // triangular dither keeps 8-bit output free of banding in gradients; exact black and white stay exact (a pure black
  // ground must not turn into specks of 1/255)
  let n = (ign(i.pos.xy + F.frame * 7.0) + ign(i.pos.xy * 1.7 + 3.0 + F.frame * 11.0)) - 1.0;
  let inside = select(vec3f(0.0), vec3f(1.0), (o > vec3f(0.5 / 255.0)) & (o < vec3f(1.0 - 0.5 / 255.0)));
  o += n * U.dither / 255.0 * inside;
  return vec4f(o, 1.0);
}` });
}

// copy / resample
export function blit(graph, src, out, { filter = 'linear' } = {}) {
  return screenPass(graph, { name: 'blit', out, inputs: { src }, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(src, ${filter}, i.uv); }` });
}

export function tone(graph, src, { exposure = 1, contrast = 1, gamma = 1, lift = 0 } = {}) {
  const out = tex(graph, 'tone', src);
  screenPass(graph, { name: 'tone', out, inputs: { src }, params: { exposure, contrast, gamma, lift },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  var c = textureSample(src, nearest, i.uv).rgb * U.exposure + U.lift;
  c = (c - 0.18) * U.contrast + 0.18;
  return vec4f(pow(max(c, vec3f(0.0)), vec3f(1.0 / U.gamma)), 1.0);
}` });
  return out;
}

// hard two-tone: what a 1-bit GIF or a stencil does
export function onebit(graph, src, { level = 0.5, ink = [1, 1, 1], paper = [0, 0, 0] } = {}) {
  const out = tex(graph, 'onebit', src);
  screenPass(graph, { name: 'onebit', out, inputs: { src }, params: { level, ink, paper },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(mix(U.paper, U.ink, step(U.level, luma(textureSample(src, nearest, i.uv).rgb))), 1.0); }` });
  return out;
}

// film grain as a process: each cell holds N silver crystals of random sensitivity; a crystal develops
// when the exposure passes its threshold. Midtones come out noisiest, shadows and highlights clean.
export function silver(graph, src, { amount = 0.5, size = 1.5, crystals = 6, mono = 1, still = 0 } = {}) {
  const out = tex(graph, 'silver', src);
  screenPass(graph, { name: 'silver', out, inputs: { src }, params: { amount, size, crystals, mono, still },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = sat3(textureSample(src, nearest, i.uv).rgb);
  let cell = floor(i.pos.xy / U.size);
  let f = select(F.frame, 0.0, U.still > 0.5);
  var dev = vec3f(0.0);
  let n = i32(U.crystals);
  for (var k = 0; k < 24; k++) {
    if (k >= n) { break; }
    let q = vec3f(cell, f32(k) * 7.31 + F.seed * 3.7 + f * 11.13);
    let t0 = hash13(q);
    let th = select(vec3f(t0, hash13(q + 19.1), hash13(q + 41.7)), vec3f(t0), U.mono > 0.5);
    dev += step(th, c);
  }
  return vec4f(mix(c, dev / U.crystals, U.amount), 1.0);
}` });
  return out;
}

// separable gaussian (two passes), radius in pixels of the source: one pass is a gaussian of sigma about 1.64 x radius, and
// `passes` add in quadrature (a wide blur wants several passes, not one large radius)
export function blur(graph, src, { radius = 2, passes = 1 } = {}) {
  let cur = src;
  const fs = (dir) => `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = vec2f(${dir}) * U.radius / vec2f(textureDimensions(src));
  var c = textureSample(src, linear, i.uv).rgb * 0.2270;
  c += (textureSample(src, linear, i.uv + px * 1.3846).rgb + textureSample(src, linear, i.uv - px * 1.3846).rgb) * 0.3162;
  c += (textureSample(src, linear, i.uv + px * 3.2308).rgb + textureSample(src, linear, i.uv - px * 3.2308).rgb) * 0.0703;
  return vec4f(c, 1.0);
}`;
  for (let p = 0; p < passes; p++) {
    const a = tex(graph, 'blur-h', src), b = tex(graph, 'blur-v', src);
    screenPass(graph, { name: 'blur-h', out: a, inputs: { src: cur }, params: { radius }, fs: fs('1.0, 0.0') });
    screenPass(graph, { name: 'blur-v', out: b, inputs: { src: a }, params: { radius }, fs: fs('0.0, 1.0') });
    cur = b;
  }
  return cur;
}

// bloom the way games do it (Jimenez 2014): progressive 13-tap downsamples with a Karis average on the
// first step to kill fireflies, then tent-filter upsamples added back in. Wide, soft, no ringing.
export function bloom(graph, src, { threshold = 1, knee = 0.5, strength = 0.3, levels = 6 } = {}) {
  const w = src.width, h = src.height;
  const n = Math.min(levels, Math.floor(Math.log2(Math.min(w, h))) - 1);
  const chain = graph.texture('bloom-chain', { format: 'rgba16float', width: w >> 1, height: h >> 1, mips: n });
  const down = (k) => `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let a = textureSample(src, linear, i.uv + px * vec2f(-2.0, -2.0)).rgb; let b = textureSample(src, linear, i.uv + px * vec2f(0.0, -2.0)).rgb; let c = textureSample(src, linear, i.uv + px * vec2f(2.0, -2.0)).rgb;
  let d = textureSample(src, linear, i.uv + px * vec2f(-1.0, -1.0)).rgb; let e = textureSample(src, linear, i.uv + px * vec2f(1.0, -1.0)).rgb;
  let f = textureSample(src, linear, i.uv + px * vec2f(-2.0, 0.0)).rgb; let g = textureSample(src, linear, i.uv).rgb; let hh = textureSample(src, linear, i.uv + px * vec2f(2.0, 0.0)).rgb;
  let ii = textureSample(src, linear, i.uv + px * vec2f(-1.0, 1.0)).rgb; let j = textureSample(src, linear, i.uv + px * vec2f(1.0, 1.0)).rgb;
  let k2 = textureSample(src, linear, i.uv + px * vec2f(-2.0, 2.0)).rgb; let l = textureSample(src, linear, i.uv + px * vec2f(0.0, 2.0)).rgb; let m = textureSample(src, linear, i.uv + px * vec2f(2.0, 2.0)).rgb;
  ${k === 0 ? `
  // first step: threshold with a soft knee, and weight the 4 inner groups by 1/(1+luma) (Karis)
  let groups = array<vec3f, 5>((d + e + ii + j) * 0.25, (a + b + f + g) * 0.25, (b + c + g + hh) * 0.25, (f + g + ii + k2 + l) * 0.25, (g + hh + l + m) * 0.25);
  let wts = array<f32, 5>(0.5, 0.125, 0.125, 0.125, 0.125);
  var o = vec3f(0.0); var wsum = 0.0;
  for (var q = 0; q < 5; q++) { let col = groups[q]; let br = max(col.r, max(col.g, col.b)); let soft = clamp(br - U.threshold + U.knee, 0.0, 2.0 * U.knee); let contrib = max(soft * soft / (4.0 * U.knee + 1e-4), br - U.threshold) / max(br, 1e-4); let kw = wts[q] / (1.0 + luma(col)); o += col * contrib * kw; wsum += kw; }
  return vec4f(o / wsum, 1.0);` : `
  let o = (d + e + ii + j) * 0.125 + (a + c + k2 + m) * 0.03125 + (b + f + hh + l) * 0.0625 + g * 0.125;
  return vec4f(o, 1.0);`}
}`;
  for (let k = 0; k < n; k++) {
    screenPass(graph, { name: `bloom-down${k}`, out: chain, mip: k, inputs: { src: k === 0 ? src : { handle: chain, mip: k - 1 } }, params: { threshold, knee }, reads: [chain], fs: down(k) });
  }
  // upsample: tent filter, add into the level above (additive blend onto the existing mip)
  for (let k = n - 1; k > 0; k--) {
    screenPass(graph, { name: `bloom-up${k}`, out: chain, mip: k - 1, load: 'load', blend: 'additive', inputs: { src: { handle: chain, mip: k } }, reads: [chain],
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  var o = textureSample(src, linear, i.uv).rgb * 4.0;
  o += textureSample(src, linear, i.uv + px * vec2f(-1.0, 0.0)).rgb * 2.0 + textureSample(src, linear, i.uv + px * vec2f(1.0, 0.0)).rgb * 2.0;
  o += textureSample(src, linear, i.uv + px * vec2f(0.0, -1.0)).rgb * 2.0 + textureSample(src, linear, i.uv + px * vec2f(0.0, 1.0)).rgb * 2.0;
  o += textureSample(src, linear, i.uv + px * vec2f(-1.0, -1.0)).rgb + textureSample(src, linear, i.uv + px * vec2f(1.0, -1.0)).rgb + textureSample(src, linear, i.uv + px * vec2f(-1.0, 1.0)).rgb + textureSample(src, linear, i.uv + px * vec2f(1.0, 1.0)).rgb;
  return vec4f(o / 16.0, 1.0);
}` });
  }
  const out = tex(graph, 'bloom', src);
  screenPass(graph, { name: 'bloom-mix', out, inputs: { src, glow: { handle: chain, mip: 0 } }, params: { strength }, reads: [chain],
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(textureSample(src, nearest, i.uv).rgb + textureSample(glow, linear, i.uv).rgb * U.strength, 1.0); }` });
  return out;
}

// ordered dither (Bayer 8×8) or interleaved-gradient, to `levels` tones
export function dither(graph, src, { levels = 2, scale = 1, mode = 0, mono = 1, ink = [1, 1, 1], paper = [0, 0, 0] } = {}) {
  const out = tex(graph, 'dither', src);
  screenPass(graph, { name: 'dither', out, inputs: { src }, params: { levels, scale, mode, mono, ink, paper },
    extra: `fn bayer2(a_in: vec2f) -> f32 { let a = floor(a_in); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
fn bayer8(a: vec2f) -> f32 { return bayer2(0.25 * a) * 0.0625 + bayer2(0.5 * a) * 0.25 + bayer2(a); }`,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = floor(i.pos.xy / U.scale);
  let suv = (p + 0.5) * U.scale * F.invRes;
  let c = textureSample(src, nearest, suv).rgb;
  let d = select(ign(p + F.frame * 5.588), bayer8(p), U.mode < 0.5) - 0.5;
  let n = U.levels - 1.0;
  if (U.mono > 0.5) { let l = floor(luma(c) * n + 0.5 + d) / n; return vec4f(mix(U.paper, U.ink, saturate(l)), 1.0); }
  return vec4f(sat3(floor(c * n + 0.5 + d) / n), 1.0);
}` });
  return out;
}

// an AM halftone screen: round dots on a rotated grid, dot area = ink coverage
export function halftone(graph, src, { cell = 6, angle = 0.785, ink = [0, 0, 0], paper = [1, 1, 1], soft = 1 } = {}) {
  const out = tex(graph, 'halftone', src);
  screenPass(graph, { name: 'halftone', out, inputs: { src }, params: { cell, angle, ink, paper, soft },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let fc = rot2(i.pos.xy, U.angle);
  let id = floor(fc / U.cell);
  let centre = rot2((id + 0.5) * U.cell, -U.angle);
  let cover = 1.0 - luma(textureSample(src, linear, centre * F.invRes).rgb);
  let r = sqrt(cover / PI) * U.cell;
  let d = length(fc - (id + 0.5) * U.cell);
  let m = 1.0 - smoothstep(r - U.soft, r + U.soft, d);
  return vec4f(mix(U.paper, U.ink, m), 1.0);
}` });
  return out;
}

// photocopy as a process: toner follows the change in charge (edges darker than solids), the drum
// streaks along the paper path, toner lands as speckle, paper has fibre. space: 'linear' (default) judges linear luma,
// 'srgb' display-encoded tone (after a blur, the 50 % point of a screen is linear 0.5 = sRGB 0.735)
export function xerox(graph, src, { level = 0.55, edge = 1.4, streaks = 0.25, speckle = 0.12, paper = [0.94, 0.93, 0.89], ink = [0.06, 0.06, 0.07], fibre = 0.04, space = 'linear' } = {}) {
  if (space !== 'linear' && space !== 'srgb') throw new Error(`xerox: space must be 'linear' or 'srgb', got "${space}"`);
  const wide = blur(graph, src, { radius: 6 });
  const out = tex(graph, 'xerox', src);
  screenPass(graph, { name: 'xerox', out, inputs: { src, wide }, params: { level, edge, streaks, speckle, paper, ink, fibre, srgb: space === 'srgb' ? 1 : 0 },
    fs: `fn xerox_tone(c: vec3f) -> f32 { let l = luma(c); return select(l, linear_to_srgb(vec3f(max(l, 0.0))).x, U.srgb > 0.5); }
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let l = xerox_tone(textureSample(src, nearest, i.uv).rgb);
  let lw = xerox_tone(textureSample(wide, linear, i.uv).rgb);
  var charge = (1.0 - l) + U.edge * (lw - l);
  let streak = fbm2(vec2f(i.pos.x * 0.08, F.seed), 4) * 0.5 + fbm2(vec2f(i.pos.x * 0.9, F.seed + 3.0), 3) * 0.15;
  charge += streak * U.streaks;
  let n = hash12(i.pos.xy + F.seed * 91.0 + F.frame * 7.0);
  var toner = smoothstep(U.level - 0.05, U.level + 0.05, charge + (n - 0.5) * U.speckle * 2.0);
  toner = max(toner, step(0.9985, hash12(i.pos.xy * 1.7 + F.seed)) * 0.8);
  let pap = U.paper - U.fibre * fbm2(i.pos.xy * vec2f(0.02, 0.25) + F.seed, 4);
  return vec4f(mix(pap, U.ink, toner), 1.0);
}` });
  return out;
}

// a CRT as a process: the beam draws each scanline and a brighter beam is a wider beam, so dark lines
// stay thin and bright ones swell; then the phosphor stripe mask and a little curvature
export function crt(graph, src, { lines = 240, beam = 0.35, bloom: beamBloom = 0.45, mask = 0.25, curve = 0.04 } = {}) {
  const out = tex(graph, 'crt', src);
  screenPass(graph, { name: 'crt', out, inputs: { src }, params: { lines, beam, beamBloom, mask, curve },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  var q = i.uv * 2.0 - 1.0;
  q *= 1.0 + U.curve * dot(q, q);
  let cuv = q * 0.5 + 0.5;
  let inside = all(cuv >= vec2f(0.0)) && all(cuv <= vec2f(1.0));   // sampled either way: textureSample needs uniform control flow
  let y = cuv.y * U.lines;
  let row = floor(y) + 0.5;
  let c = textureSample(src, linear, vec2f(cuv.x, row / U.lines)).rgb;
  let dist = abs(y - row);
  let width = U.beam + U.beamBloom * c;
  let prof = exp(-dist * dist / (width * width * 0.5));
  var col = c * prof * 1.6;
  let stripe = i32(i.pos.x) % 3;
  let m = vec3f(f32(stripe == 0), f32(stripe == 1), f32(stripe == 2));
  col *= mix(vec3f(1.0), m * 2.2, U.mask);
  return vec4f(select(vec3f(0.0), col, inside), 1.0);
}` });
  return out;
}

// lateral chromatic aberration (red and blue land at different radii) and cos⁴ lens vignetting
export function lens(graph, src, { chroma = 0.004, vignette = 0.9 } = {}) {
  const out = tex(graph, 'lens', src);
  screenPass(graph, { name: 'lens', out, inputs: { src }, params: { chroma, vignette },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let d = i.uv - 0.5;
  let c = vec3f(textureSample(src, linear, 0.5 + d * (1.0 + U.chroma)).r, textureSample(src, linear, i.uv).g, textureSample(src, linear, 0.5 + d * (1.0 - U.chroma)).b);
  let dd = d * vec2f(F.res.x / F.res.y, 1.0);
  let cs = cos(atan(length(dd) * U.vignette));
  return vec4f(c * cs * cs * cs * cs, 1.0);
}` });
  return out;
}

// ---------------------------------------------------------------------------------------------
// FXAA 3.11 (Lottes): the engine's anti-aliasing for 3D passes; run it on the scene before bloom.
// Edges are found on a perceptual luma (Reinhard-compressed, then gamma 2) so HDR input works; the
// blend itself is in linear light. quality: 'console' (the cheap 5-tap variant), 'quality' (preset
// 12, the PC default), 'extreme' (preset 39: finer end-of-edge search).
export function fxaa(graph, src, { quality = 'quality', subpix = 0.75, edgeThreshold = 0.166, edgeMin = 0.0833, sharpness = 8 } = {}) {
  const out = tex(graph, 'fxaa', src);
  const steps = quality === 'extreme' ? [1.0, 1.0, 1.0, 1.0, 1.0, 1.5, 2.0, 2.0, 2.0, 2.0, 4.0, 8.0] : [1.0, 1.5, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 4.0, 8.0];
  const extra = `fn fxaa_luma(c: vec3f) -> f32 { let l = max(luma(c), 0.0); return sqrt(l / (1.0 + l)); }
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, linear, uv, 0.0).rgb; }`;
  const consoleFs = `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let uv = i.uv;
  let rgbM = tap(uv); let lumaM = fxaa_luma(rgbM);
  let lumaNw = fxaa_luma(tap(uv + vec2f(-0.5, -0.5) * px)); let lumaSw = fxaa_luma(tap(uv + vec2f(-0.5, 0.5) * px));
  let lumaNe = fxaa_luma(tap(uv + vec2f(0.5, -0.5) * px)) + 1.0 / 384.0; let lumaSe = fxaa_luma(tap(uv + vec2f(0.5, 0.5) * px));
  let lumaMax = max(max(lumaNe, lumaSw), max(lumaNw, lumaSe)); let lumaMin = min(min(lumaNe, lumaSw), min(lumaNw, lumaSe));
  let lumaMaxM = max(lumaMax, lumaM); let lumaMinM = min(lumaMin, lumaM);
  if (lumaMaxM - lumaMinM < max(U.edgeMin, lumaMax * U.edgeThreshold)) { return vec4f(rgbM, 1.0); }
  let dirSwMinusNe = lumaSw - lumaNe; let dirSeMinusNw = lumaSe - lumaNw;
  let dir = vec2f(dirSwMinusNe + dirSeMinusNw, dirSwMinusNe - dirSeMinusNw);
  let dir1 = dir * inverseSqrt(max(dot(dir, dir), 1e-12));
  let rgbN1 = tap(uv - dir1 * px * 0.5); let rgbP1 = tap(uv + dir1 * px * 0.5);
  let dirAbsMinTimesC = min(abs(dir1.x), abs(dir1.y)) * U.sharpness;
  let dir2 = clamp(dir1 / max(dirAbsMinTimesC, 1e-6), vec2f(-2.0), vec2f(2.0));
  let rgbN2 = tap(uv - dir2 * px * 2.0); let rgbP2 = tap(uv + dir2 * px * 2.0);
  let rgbA = rgbN1 + rgbP1; let rgbB = (rgbN2 + rgbP2) * 0.25 + rgbA * 0.25;
  let lumaB = fxaa_luma(rgbB);
  let twoTap = (lumaB < lumaMin) || (lumaB > lumaMax);
  return vec4f(select(rgbB, rgbA * 0.5, twoTap), 1.0);
}`;
  const qualityFs = `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  var step = array<f32, 12>(${steps.map((s) => s.toFixed(1)).join(', ')});
  let px = 1.0 / vec2f(textureDimensions(src));
  let uv = i.uv;
  let rgbM = tap(uv); let lumaM = fxaa_luma(rgbM);
  let lumaS0 = fxaa_luma(tap(uv + vec2f(0.0, px.y))); let lumaE0 = fxaa_luma(tap(uv + vec2f(px.x, 0.0)));
  let lumaN0 = fxaa_luma(tap(uv - vec2f(0.0, px.y))); let lumaW0 = fxaa_luma(tap(uv - vec2f(px.x, 0.0)));
  let rangeMax = max(max(lumaN0, lumaW0), max(lumaE0, max(lumaS0, lumaM)));
  let rangeMin = min(min(lumaN0, lumaW0), min(lumaE0, min(lumaS0, lumaM)));
  let range = rangeMax - rangeMin;
  if (range < max(U.edgeMin, rangeMax * U.edgeThreshold)) { return vec4f(rgbM, 1.0); }
  let lumaNW = fxaa_luma(tap(uv - px)); let lumaSE = fxaa_luma(tap(uv + px));
  let lumaNE = fxaa_luma(tap(uv + vec2f(px.x, -px.y))); let lumaSW = fxaa_luma(tap(uv + vec2f(-px.x, px.y)));
  let lumaNS = lumaN0 + lumaS0; let lumaWE = lumaW0 + lumaE0;
  let subpixRcpRange = 1.0 / range; let subpixNSWE = lumaNS + lumaWE;
  let edgeHorz1 = -2.0 * lumaM + lumaNS; let edgeVert1 = -2.0 * lumaM + lumaWE;
  let lumaNESE = lumaNE + lumaSE; let lumaNWNE = lumaNW + lumaNE;
  let edgeHorz2 = -2.0 * lumaE0 + lumaNESE; let edgeVert2 = -2.0 * lumaN0 + lumaNWNE;
  let lumaNWSW = lumaNW + lumaSW; let lumaSWSE = lumaSW + lumaSE;
  let edgeHorz4 = abs(edgeHorz1) * 2.0 + abs(edgeHorz2); let edgeVert4 = abs(edgeVert1) * 2.0 + abs(edgeVert2);
  let edgeHorz3 = -2.0 * lumaW0 + lumaNWSW; let edgeVert3 = -2.0 * lumaS0 + lumaSWSE;
  let edgeHorz = abs(edgeHorz3) + edgeHorz4; let edgeVert = abs(edgeVert3) + edgeVert4;
  let subpixNWSWNESE = lumaNWSW + lumaNESE;
  let horzSpan = edgeHorz >= edgeVert;
  var lengthSign = select(px.x, px.y, horzSpan);
  let subpixA = subpixNSWE * 2.0 + subpixNWSWNESE;
  let lumaN = select(lumaW0, lumaN0, horzSpan); let lumaS = select(lumaE0, lumaS0, horzSpan);
  let subpixB = subpixA * (1.0 / 12.0) - lumaM;
  let gradientN = lumaN - lumaM; let gradientS = lumaS - lumaM;
  var lumaNN = lumaN + lumaM; let lumaSS = lumaS + lumaM;
  let pairN = abs(gradientN) >= abs(gradientS);
  let gradient = max(abs(gradientN), abs(gradientS));
  if (pairN) { lengthSign = -lengthSign; }
  let subpixC = saturate(abs(subpixB) * subpixRcpRange);
  var posB = uv;
  let offNP = select(vec2f(0.0, px.y), vec2f(px.x, 0.0), horzSpan);
  if (horzSpan) { posB.y += lengthSign * 0.5; } else { posB.x += lengthSign * 0.5; }
  var posN = posB - offNP * step[0]; var posP = posB + offNP * step[0];
  let subpixD = -2.0 * subpixC + 3.0;
  var lumaEndN = fxaa_luma(tap(posN)); let subpixE = subpixC * subpixC;
  var lumaEndP = fxaa_luma(tap(posP));
  if (!pairN) { lumaNN = lumaSS; }
  let gradientScaled = gradient * 0.25;
  let lumaMM = lumaM - lumaNN * 0.5; let subpixF = subpixD * subpixE; let lumaMLTZero = lumaMM < 0.0;
  lumaEndN -= lumaNN * 0.5; lumaEndP -= lumaNN * 0.5;
  var doneN = abs(lumaEndN) >= gradientScaled; var doneP = abs(lumaEndP) >= gradientScaled;
  if (!doneN) { posN -= offNP * step[1]; } if (!doneP) { posP += offNP * step[1]; }
  var doneNP = !doneN || !doneP;
  for (var k = 2; k < 12; k++) {
    if (!doneNP) { break; }
    if (!doneN) { lumaEndN = fxaa_luma(tap(posN)) - lumaNN * 0.5; }
    if (!doneP) { lumaEndP = fxaa_luma(tap(posP)) - lumaNN * 0.5; }
    doneN = abs(lumaEndN) >= gradientScaled; doneP = abs(lumaEndP) >= gradientScaled;
    if (!doneN) { posN -= offNP * step[k]; } if (!doneP) { posP += offNP * step[k]; }
    doneNP = !doneN || !doneP;
  }
  let dstN = select(uv.y - posN.y, uv.x - posN.x, horzSpan); let dstP = select(posP.y - uv.y, posP.x - uv.x, horzSpan);
  let goodSpanN = (lumaEndN < 0.0) != lumaMLTZero; let goodSpanP = (lumaEndP < 0.0) != lumaMLTZero;
  let spanLengthRcp = 1.0 / max(dstP + dstN, 1e-7);
  let directionN = dstN < dstP; let dst = min(dstN, dstP);
  let goodSpan = select(goodSpanP, goodSpanN, directionN);
  let subpixG = subpixF * subpixF; let pixelOffset = dst * -spanLengthRcp + 0.5; let subpixH = subpixG * U.subpix;
  let pixelOffsetGood = select(0.0, pixelOffset, goodSpan); let pixelOffsetSubpix = max(pixelOffsetGood, subpixH);
  var posM = uv;
  if (horzSpan) { posM.y += pixelOffsetSubpix * lengthSign; } else { posM.x += pixelOffsetSubpix * lengthSign; }
  return vec4f(tap(posM), 1.0);
}`;
  screenPass(graph, { name: `fxaa-${quality}`, out, inputs: { src }, params: { subpix, edgeThreshold, edgeMin, sharpness }, extra, fs: quality === 'console' ? consoleFs : qualityFs });
  return out;
}

// colour grading in linear light: white balance → gain → lift → gamma → contrast (pivot 18% grey) →
// saturation → hue rotation in OKLab. lift / gamma / gain take a number or [r, g, b]; hueShift in
// degrees; temperature −1..1 (blue … amber, a black-body shift of the white point).
export function grade(graph, src, { lift = 0, gamma = 1, gain = 1, saturation = 1, hueShift = 0, temperature = 0, contrast = 1 } = {}) {
  const v3 = (x) => (Array.isArray(x) ? [x[0], x[1], x[2]] : [x, x, x]);
  const out = tex(graph, 'grade', src);
  screenPass(graph, { name: 'grade', out, inputs: { src }, params: { lift: v3(lift), gamma: v3(gamma), gain: v3(gain), saturation, hue: hueShift * Math.PI / 180, contrast, wb: whiteBalance(temperature) },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  var c = textureSample(src, nearest, i.uv).rgb * U.wb;
  c = c * U.gain;
  c = c + U.lift * (1.0 - c);
  c = pow(max(c, vec3f(0.0)), 1.0 / max(U.gamma, vec3f(1e-3)));
  c = (c - 0.18) * U.contrast + 0.18;
  let l = luma(c); c = mix(vec3f(l), c, U.saturation);
  if (abs(U.hue) > 1e-5) { let lab = rgb_to_oklab(max(c, vec3f(1e-6))); c = oklab_to_rgb(vec3f(lab.x, rot2(lab.yz, U.hue))); }
  return vec4f(max(c, vec3f(0.0)), 1.0);
}` });
  return out;
}
// the white point of a black body at (6500 − t·2200) K relative to D65, luma-normalised (Helland's fit)
function whiteBalance(t) {
  if (!t) return [1, 1, 1];
  const k = (K) => { const x = K / 100;
    const r = x <= 66 ? 255 : 329.698727446 * Math.pow(x - 60, -0.1332047592), g = x <= 66 ? 99.4708025861 * Math.log(x) - 161.1195681661 : 288.1221695283 * Math.pow(x - 60, -0.0755148492);
    const b = x >= 66 ? 255 : x <= 19 ? 0 : 138.5177312231 * Math.log(x - 10) - 305.0447927307;
    return [r, g, b].map((v) => { const s = Math.min(255, Math.max(0, v)) / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }); };
  const w = k(6500 - Math.max(-1, Math.min(1, t)) * 2200), n = k(6500), g = [w[0] / n[0], w[1] / n[1], w[2] / n[2]];
  const l = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  return g.map((x) => x / l);
}

// unsharp mask: the difference to a small blur, added back
export function sharpen(graph, src, { amount = 0.5, radius = 1 } = {}) {
  const out = tex(graph, 'sharpen', src);
  screenPass(graph, { name: 'sharpen', out, inputs: { src }, params: { amount, radius },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = U.radius / vec2f(textureDimensions(src));
  let c = textureSample(src, nearest, i.uv).rgb;
  let b = (textureSample(src, linear, i.uv + vec2f(px.x, 0.0)).rgb + textureSample(src, linear, i.uv - vec2f(px.x, 0.0)).rgb
         + textureSample(src, linear, i.uv + vec2f(0.0, px.y)).rgb + textureSample(src, linear, i.uv - vec2f(0.0, px.y)).rgb) * 0.25;
  return vec4f(max(c + (c - b) * U.amount, vec3f(0.0)), 1.0);
}` });
  return out;
}

// big pixels: each cell takes the box average of its area. shape 'circle' draws them as round dots on
// `paper` (an LED matrix); radius is the dot's share of the cell
export function pixelate(graph, src, { size = 8, shape = 'square', radius = 0.92, paper = [0, 0, 0] } = {}) {
  const out = tex(graph, 'pixelate', src);
  screenPass(graph, { name: 'pixelate', out, inputs: { src }, params: { size, shape: shape === 'circle' ? 1 : 0, radius, paper },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let cell = max(U.size, 1.0);
  let id = floor(i.pos.xy / cell);
  let centre = (id + 0.5) * cell;
  let q = cell * 0.25;
  let c = (textureSampleLevel(src, linear, (centre + vec2f(-q, -q)) * px, 0.0).rgb + textureSampleLevel(src, linear, (centre + vec2f(q, -q)) * px, 0.0).rgb
         + textureSampleLevel(src, linear, (centre + vec2f(-q, q)) * px, 0.0).rgb + textureSampleLevel(src, linear, (centre + vec2f(q, q)) * px, 0.0).rgb) * 0.25;
  if (U.shape < 0.5) { return vec4f(c, 1.0); }
  let d = length(i.pos.xy - centre) / (cell * 0.5);
  let m = 1.0 - smoothstep(U.radius - 1.5 / cell, U.radius + 1.5 / cell, d);
  return vec4f(mix(U.paper, c, m), 1.0);
}` });
  return out;
}

// quantise to `levels` tones per channel (or of luma with mono). Steps are even to the eye: the value
// is quantised sRGB-encoded and returned linear; anything at or above 1.0 lands in the top level.
export function posterize(graph, src, { levels = 4, mono = 0 } = {}) {
  const out = tex(graph, 'posterize', src);
  screenPass(graph, { name: 'posterize', out, inputs: { src }, params: { levels, mono },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = textureSample(src, nearest, i.uv).rgb;
  let n = max(U.levels - 1.0, 1.0);
  var q = floor(linear_to_srgb(c) * n + 0.5) / n;
  if (U.mono > 0.5) { q = vec3f(floor(linear_to_srgb(vec3f(luma(c))).x * n + 0.5) / n); }
  return vec4f(srgb_to_linear(q), 1.0);
}` });
  return out;
}

// ink where luma passes `level`, with a soft edge of ±soft (onebit is the hard version); space: 'linear' (default) or
// 'srgb' (the level as a display tone)
export function threshold(graph, src, { level = 0.5, soft = 0.05, ink = [1, 1, 1], paper = [0, 0, 0], space = 'linear' } = {}) {
  if (space !== 'linear' && space !== 'srgb') throw new Error(`threshold: space must be 'linear' or 'srgb', got "${space}"`);
  const out = tex(graph, 'threshold', src);
  screenPass(graph, { name: 'threshold', out, inputs: { src }, params: { level, soft, ink, paper, srgb: space === 'srgb' ? 1 : 0 },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let l0 = luma(textureSample(src, nearest, i.uv).rgb);
  let l = select(l0, linear_to_srgb(vec3f(max(l0, 0.0))).x, U.srgb > 0.5);
  return vec4f(mix(U.paper, U.ink, smoothstep(U.level - U.soft, U.level + U.soft + 1e-6, l)), 1.0);
}` });
  return out;
}

// darkened lines every `period` pixels (a raised cosine; strength 1 = black gaps); phase in periods, so
// phase = t.frame * speed rolls them; axis 'y' (horizontal lines, the default) or 'x'
export function scanlines(graph, src, { period = 3, strength = 0.5, phase = 0, axis = 'y' } = {}) {
  const out = tex(graph, 'scanlines', src);
  screenPass(graph, { name: 'scanlines', out, inputs: { src }, params: { period, strength, phase },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = textureSample(src, nearest, i.uv).rgb;
  let m = 1.0 - U.strength * (0.5 + 0.5 * cos(TAU * (i.pos.${axis === 'x' ? 'x' : 'y'} / max(U.period, 1.0) + U.phase)));
  return vec4f(c * m, 1.0);
}` });
  return out;
}

// VHS as a process. Time-base error puts every line a little to the side (wobble); a tracking band
// rolls up the picture where the heads lose sync and lines tear; the bottom dozen lines shear at the
// head switch; luma keeps ~3 MHz of bandwidth (a short horizontal blur) and chroma far less (a wide
// blur, delayed to the right: bleed); tape noise is luma speckle plus dropouts (short bright dashes).
export function vhs(graph, src, { wobble = 1, noise = 0.5, bleed = 4, tracking = 0.3, seed = 0 } = {}) {
  const out = tex(graph, 'vhs', src);
  screenPass(graph, { name: 'vhs', out, inputs: { src }, params: { wobble, noise, bleed, tracking, seed },
    extra: `const RGB2YIQ = mat3x3f(vec3f(0.299, 0.596, 0.211), vec3f(0.587, -0.274, -0.523), vec3f(0.114, -0.322, 0.312));
const YIQ2RGB = mat3x3f(vec3f(1.0, 1.0, 1.0), vec3f(0.956, -0.272, -1.106), vec3f(0.621, -0.647, 1.703));
fn vtap(uv: vec2f) -> vec3f { return RGB2YIQ * textureSampleLevel(src, linear, uv, 0.0).rgb; }`,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let line = floor(i.pos.y); let f = F.frame; let s = U.seed * 17.0;
  let tbe = (snoise2(vec2f(line * 0.015, f * 0.06 + s)) * 0.8 + (hash12(vec2f(line, f + s)) - 0.5) * 0.5) * U.wobble * 1.5 * px.x;
  let band = fract(s * 0.37 - f * 0.0035);
  let inBand = smoothstep(0.07, 0.0, abs(fract(i.uv.y - band + 0.5) - 0.5)) * U.tracking;
  let tear = inBand * (snoise2(vec2f(line * 0.3, f * 0.5 + s)) * 24.0 + (hash12(vec2f(line * 3.0, f + s)) - 0.5) * 12.0) * px.x;
  let hs = smoothstep(1.0 - 12.0 * px.y, 1.0, i.uv.y);
  let shear = hs * (6.0 + 3.0 * snoise2(vec2f(f * 0.37, s + 5.0))) * px.x * (0.5 + U.tracking) * U.wobble;
  let uv = vec2f(i.uv.x + tbe + tear + shear, i.uv.y);
  var y = (vtap(uv).x * 2.0 + vtap(uv - vec2f(px.x, 0.0)).x + vtap(uv + vec2f(px.x, 0.0)).x) * 0.25;
  var iq = vec2f(0.0);
  let b = max(U.bleed, 0.5);
  for (var k = -2; k <= 2; k++) { iq += vtap(uv + vec2f((f32(k) * 0.5 * b + b * 0.6) * px.x, 0.0)).yz; }
  iq = iq * 0.2 * (1.0 - 0.15 * U.tracking) * (1.0 - inBand * 0.6);
  let n = hash12(i.pos.xy + f * 13.0 + s);
  y += (n - 0.5) * U.noise * 0.22 * (0.3 + y) + inBand * (n - 0.3) * 0.5;
  let drop = step(0.9994 - U.noise * 0.0025, hash12(vec2f(line, floor(i.pos.x / 28.0) * 7.1 + f * 3.0 + s)));
  y = mix(y, 0.9, drop * 0.8) * (1.0 - inBand * 0.35);
  return vec4f(max(YIQ2RGB * vec3f(y, iq), vec3f(0.0)), 1.0);
}` });
  return out;
}

// digital glitch: the frame is cut into `blocks` rows, each into 1–4 segments; a segment whose hash
// (frame pair, seed) beats `amount` is displaced by up to `shift` (uv units) with its channels split
// apart, and some lose colour depth or invert like a damaged macroblock. Deterministic per frame.
export function glitch(graph, src, { blocks = 24, shift = 0.08, seed = 0, amount = 0.3, split = 0.004 } = {}) {
  const out = tex(graph, 'glitch', src);
  screenPass(graph, { name: 'glitch', out, inputs: { src }, params: { blocks, shift, seed, amount, split },
    extra: `fn gtap(uv: vec2f) -> vec3f { return textureSampleLevel(src, linear, uv, 0.0).rgb; }`,
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let f = F.frame; let s = U.seed * 31.0;
  let rows = max(U.blocks, 1.0);
  let ry = floor(i.uv.y * rows);
  let segs = 1.0 + floor(hash12(vec2f(ry * 7.0, s + 1.0)) * 4.0);
  let rx = floor(i.uv.x * segs);
  let h = hash12(vec2f(rx * 13.0 + ry, floor(f * 0.5) * 1.7 + s));   // held for two frames: glitches flicker, they don't vibrate
  let hit = step(1.0 - U.amount, h);
  let h2 = hash12(vec2f(ry * 3.0 + rx, f + s + 9.0));
  let dx = hit * (h2 - 0.5) * 2.0 * U.shift;
  let dy = hit * step(0.85, h2) * (hash12(vec2f(ry, f + s)) - 0.5) * U.shift;
  let uv = i.uv + vec2f(dx, dy);
  let sp = U.split * (1.0 + hit * 4.0);
  var c = vec3f(gtap(uv + vec2f(sp, 0.0)).r, gtap(uv).g, gtap(uv - vec2f(sp, 0.0)).b);
  let h3 = hash12(vec2f(rx + ry * 31.0, f + s * 3.0));
  if (hit > 0.5 && h3 > 0.8) { c = floor(c * 3.0 + 0.5) / 3.0; }
  if (hit > 0.5 && h3 < 0.08) { c = vec3f(luma(c)) * vec3f(1.3, 0.2, 1.1); }
  return vec4f(c, 1.0);
}` });
  return out;
}

// a finishing chain by name: post.chain(graph, hdr, [['fxaa'], ['bloom', { threshold: 0.6 }], 'silver', [myFn, {...}]])
// Each step is [name | fn, params] or a bare name / fn; names resolve to this module's effects. display
// (to the canvas) may be the last step. Returns the last handle.
export function chain(graph, src, steps = []) {
  let cur = src;
  for (const step of steps) {
    const [fx, params = {}] = Array.isArray(step) ? step : [step, {}];
    const fn = typeof fx === 'function' ? fx : EFFECTS[fx];
    if (!fn) throw new Error(`post.chain: unknown effect "${fx}" (known: ${Object.keys(EFFECTS).join(', ')})`);
    cur = fn(graph, cur, params) ?? cur;
  }
  return cur;
}
const EFFECTS = { display, blit, tone, onebit, silver, blur, bloom, dither, halftone, xerox, crt, lens, fxaa, grade, sharpen, pixelate, posterize, threshold, scanlines, vhs, glitch, glint, amiga, relief, gradientMap, drag, ssao, pixelScale, warp, paper,
  errorDiffuse, hatch, stipple, toner, copyGeneration, collage, misregister };
// the registry: a plugin adds a finishing step by name (plugins.js); a bare name in a chain or a document's post then finds it
export function registerEffect(name, fn, { replaces = false } = {}) {
  if (typeof fn !== 'function') throw new Error(`registerEffect("${name}"): needs a function (graph, src, params) → handle`);
  if (EFFECTS[name] && !replaces) throw new Error(`registerEffect: "${name}" exists (a plugin that means to replace it names it in plugin.json "replaces")`);
  EFFECTS[name] = fn; return fn;
}
export function listEffects() { return Object.keys(EFFECTS); }
