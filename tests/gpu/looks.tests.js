// relief and gradientMap (lib/engine/looks.js). Every name carries "looks" (node tools/test-gpu.mjs --filter looks).
import { engine, assert, near, texel } from './harness.js';

// render a full-screen WGSL source into an rgba16float handle, run fx on it, read the result back raw
async function run(e, fs, fx, size = 64) {
  const { screenPass } = await import('../../lib/engine/post.js');
  const g = e.beginFrame({ frame: 0, time: 0 });
  const src = g.texture('src', { width: size, height: size });
  screenPass(g, { name: 'src', out: src, fs });
  const out = fx(g, src);
  g.pin(out);
  const rb = e.readback(out, { raw: true });
  g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
  e.endFrame(g);
  await e.shaders.check();
  return rb;
}

export const tests = {
  async 'looks: relief keeps flat paper exactly, lights the slope that faces the lamp, darkens the one turned away'() {
    const e = await engine(64, 64);
    const { relief } = await import('../../lib/engine/looks.js');
    const flat = await run(e, '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(0.6, 0.55, 0.5, 1.0); }', (g, s) => relief(g, s, { strength: 8 }));
    const f = texel(flat, 32, 32);
    assert(near(f[0], 0.6, 1e-3) && near(f[1], 0.55, 1e-3) && near(f[2], 0.5, 1e-3), `flat paper keeps its colour: ${f.slice(0, 3)}`);
    // a soft bump (luma = height), albedo grey, lamp from the left (azimuth 180)
    const bump = '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let d = length(i.uv - 0.5); return vec4f(vec3f(0.2 + 0.6 * exp(-d * d * 60.0)), 1.0); }';
    const lit = await run(e, bump, (g, s) => relief(g, s, { strength: 12, azimuth: 180, elevation: 30, albedo: [0.5, 0.5, 0.5], cavity: 0, sheen: 0 }));
    const left = texel(lit, 22, 32)[0], right = texel(lit, 42, 32)[0], far = texel(lit, 2, 2)[0];
    assert(left > 0.55 && right < 0.45, `the side facing the lamp is lit (${left.toFixed(3)}), the far side shaded (${right.toFixed(3)})`);
    assert(near(far, 0.5, 0.02), `away from the bump the paper reads its albedo: ${far}`);
    // turning the lamp to the right swaps them
    const swapped = await run(e, bump, (g, s) => relief(g, s, { strength: 12, azimuth: 0, elevation: 30, albedo: [0.5, 0.5, 0.5], cavity: 0, sheen: 0 }));
    assert(texel(swapped, 42, 32)[0] > 0.55 && texel(swapped, 22, 32)[0] < 0.45, 'azimuth 0 lights the right side');
  },

  async 'looks: gradientMap runs dark to light along the ramp, bands with quantize, and names its maps'() {
    const e = await engine(64, 64);
    const { gradientMap } = await import('../../lib/engine/looks.js');
    // perceptual luma = uv.x exactly (the ramp is written in linear light)
    const ramp = '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(srgb_to_linear(vec3f(i.uv.x)), 1.0); }';
    const two = await run(e, ramp, (g, s) => gradientMap(g, s, { stops: ['#000000', '#ff0000'], oklab: 0 }));
    const l0 = texel(two, 0, 10), l1 = texel(two, 63, 10), mid = texel(two, 32, 10);
    assert(l0[0] < 0.02 && near(l1[0], 1, 0.03) && l1[1] < 0.01, `black → red: ${l0.slice(0, 3)} … ${l1.slice(0, 3)}`);
    assert(mid[0] > 0.4 && mid[0] < 0.6, `halfway is half red: ${mid[0]}`);
    const q = await run(e, ramp, (g, s) => gradientMap(g, s, { map: 'thermal', quantize: 4 }));
    const levels = new Set(); for (let x = 0; x < 64; x++) levels.add(texel(q, x, 10).slice(0, 3).map((v) => v.toFixed(3)).join());
    assert(levels.size === 4, `quantize 4 gives four bands, got ${levels.size}`);
    const th = await run(e, ramp, (g, s) => gradientMap(g, s, { map: 'thermal' }));
    const cold = texel(th, 1, 10), hot = texel(th, 62, 10);
    assert(cold[0] + cold[1] + cold[2] < 0.05 && hot[0] > 0.8 && hot[1] > 0.8, `thermal: black when cold, pale yellow when hot (${hot.slice(0, 3).map((v) => v.toFixed(2))})`);
    let threw = null; try { await run(e, ramp, (g, s) => gradientMap(g, s, { map: 'nope' })); } catch (err) { threw = err; }
    assert(threw && /unknown map "nope" \(thermal, ironbow/.test(threw.message), threw?.message);
  },
};
