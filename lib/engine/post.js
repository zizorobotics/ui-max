// Screen-space passes and the finishing kit. screenPass() is the one primitive: a fragment shader
// over a target with named texture inputs and a params struct, all bindings generated for you.
// The effects below are built on it. Where the look comes from a physical process (silver grains,
// toner on a drum, a CRT beam, lens falloff) the shader models the process.

import { packParams } from './params.js';
import { Blend } from './shader.js';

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
  const src = `#include <math>\n#include <hash>\n#include <noise>\n#include <color>\n#include <frame>\n@group(0) @binding(0) var<uniform> F: Frame;\n${decl}${extra}\n${fs}`;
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
export function display(graph, src, { tonemap = 'agx', exposure = 1, dither = 1, out = graph.canvas, debugNaN = false } = {}) {
  const tm = { agx: 'tonemap_agx(c)', aces: 'tonemap_aces(c)', none: 'sat3(c)' }[tonemap];
  return screenPass(graph, { name: 'display', out, inputs: { src }, params: { exposure, dither },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let raw = textureSample(src, nearest, i.uv).rgb;
  ${debugNaN ? 'let nanv = raw != raw; if (nanv.x || nanv.y || nanv.z) { return vec4f(1.0, 0.0, 1.0, 1.0); } let bigv = abs(raw) > vec3f(1e30); if (bigv.x || bigv.y || bigv.z) { return vec4f(0.0, 1.0, 1.0, 1.0); }' : ''}
  let c = raw * U.exposure;
  var o = linear_to_srgb(${tm});
  // triangular dither keeps 8-bit output free of banding in gradients
  let n = (ign(i.pos.xy + F.frame * 7.0) + ign(i.pos.xy * 1.7 + 3.0 + F.frame * 11.0)) - 1.0;
  o += n * U.dither / 255.0;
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

// separable gaussian (two passes), radius in pixels of the source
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
// streaks along the paper path, toner lands as speckle, paper has fibre
export function xerox(graph, src, { level = 0.55, edge = 1.4, streaks = 0.25, speckle = 0.12, paper = [0.94, 0.93, 0.89], ink = [0.06, 0.06, 0.07], fibre = 0.04 } = {}) {
  const wide = blur(graph, src, { radius: 6 });
  const out = tex(graph, 'xerox', src);
  screenPass(graph, { name: 'xerox', out, inputs: { src, wide }, params: { level, edge, streaks, speckle, paper, ink, fibre },
    fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let l = luma(textureSample(src, nearest, i.uv).rgb);
  let lw = luma(textureSample(wide, linear, i.uv).rgb);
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
