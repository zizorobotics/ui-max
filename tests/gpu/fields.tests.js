// 2D fields: fluids, reaction-diffusion, automata, physarum trails. Every test keeps the textures it
// measures persistent (frame-graph transients cannot be read back) and ends with a shader check.
import { engine, assert, near } from './harness.js';
import { Fluid2D, ReactionDiffusion, Automaton, TrailField, advect, diffuse, decay, gradient, curlOf, divergenceOf, splat, flowField, fillField, readField, fieldStats } from '../../lib/engine/fields.js';
import { Texture, TextureUsage } from '../../lib/engine/resources.js';

const clock = (f, dt = 1 / 30) => ({ frame: f, time: f * dt, dt, seed: 3 });
const usage = TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_SRC;
// centroid of one channel over a float readback
function centroid(f, c = 0) {
  let sx = 0, sy = 0, s = 0;
  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) { const v = f.at(x, y, c); sx += v * (x + 0.5); sy += v * (y + 0.5); s += v; }
  return { x: sx / s, y: sy / s, sum: s };
}

export const tests = {
  async 'fields: fluid projection makes the velocity divergence-free'() {
    const e = await engine(32, 32);
    const N = 128;
    const fluid = new Fluid2D(e, { label: 'f', width: N, height: N, pressureIters: 120, vorticity: 0, dissipation: { velocity: 1, dye: 1 } });
    const divAfter = new Texture(e, { label: 'div-after', width: N, height: N, format: 'r16float', usage });
    const peak = (s) => Math.max(Math.abs(s.max), Math.abs(s.min));
    const measure = async (f, splats) => {
      const g = e.beginFrame(clock(f));
      const { velocity } = fluid.step(g, { dt: 1 / 30, splats });
      divergenceOf(g, velocity, { out: g.import('div-after', divAfter) });
      e.endFrame(g);
      const before = await fieldStats(e, fluid.divergence);     // divergence the solver saw (after advection and splats, before projection)
      const after = await fieldStats(e, divAfter);              // divergence of the projected velocity
      const vel = await fieldStats(e, fluid.velocityTexture);
      const vmax = Math.max(...vel.perChannel.slice(0, 2).flatMap((c) => [Math.abs(c.max), Math.abs(c.min)]));
      console.log(`fluid frame ${f}: divergence before max ${peak(before).toFixed(3)} → after max ${peak(after).toFixed(4)} mean ${after.mean.toExponential(2)}; |v| max ${vmax.toFixed(2)} texels/s`);
      assert(vel.nan === 0 && vel.perChannel[1].nan === 0 && after.nan === 0, 'NaN in the velocity or divergence');
      return { before, after, vmax };
    };
    // frame 0: the splat is pure divergence until the projection removes it
    const r0 = await measure(0, [{ pos: [0.5, 0.5], radius: 6, velocity: [240, 90] }]);
    assert(r0.vmax > 1, 'the splat should have left a flow, |v| max ' + r0.vmax);
    assert(peak(r0.after) < 0.3 * peak(r0.before), `projection should cut the divergence peak by > 3×: before ${peak(r0.before)}, after ${peak(r0.after)}`);
    assert(Math.abs(r0.after.mean) < 0.01 * peak(r0.before), 'mean divergence ' + r0.after.mean);
    // later frames: the flow carries itself, and stays near divergence-free (warm-started pressure keeps converging)
    let r = r0;
    for (let f = 1; f < 4; f++) r = await measure(f, []);
    assert(peak(r.after) < 0.3 * peak(r0.before) && r.vmax > 1, `frame 3: divergence ${peak(r.after)} vs splat ${peak(r0.before)}, |v| ${r.vmax}`);
    await e.shaders.check();
    fluid.destroy(); divAfter.destroy();
  },

  async 'fields: fluid carries dye with the flow by v·dt per step'() {
    const e = await engine(32, 32);
    const N = 128, v = 60, dt = 1 / 30, steps = 10;   // 2 texels per step → 20 texels
    const fluid = new Fluid2D(e, { label: 'f', width: N, height: N, boundary: 'wrap', pressureIters: 20, vorticity: 0, dissipation: { velocity: 1, dye: 1 } });
    let g = e.beginFrame(clock(0, dt));
    fluid.fill(g, { velocity: `vec2f(${v}.0, 0.0)` });
    fluid.step(g, { dt, splats: [{ pos: [0.3, 0.5], radius: 5, dye: [1, 0.5, 0.25] }] });
    e.endFrame(g);
    const c0 = centroid(await readField(e, fluid.dyeTexture));
    for (let f = 1; f <= steps; f++) { g = e.beginFrame(clock(f, dt)); fluid.step(g, { dt }); e.endFrame(g); }
    await e.shaders.check();
    const c1 = centroid(await readField(e, fluid.dyeTexture));
    console.log(`dye centroid ${c0.x.toFixed(2)},${c0.y.toFixed(2)} → ${c1.x.toFixed(2)},${c1.y.toFixed(2)} (expected +${v * dt * steps})`);
    assert(near(c0.x, 0.3 * N, 0.6) && near(c0.y, 0.5 * N, 0.6), `initial centroid ${c0.x}, ${c0.y}`);
    assert(near(c1.x - c0.x, v * dt * steps, 0.5), `moved ${(c1.x - c0.x).toFixed(2)} texels, expected ${v * dt * steps}`);
    assert(near(c1.y, c0.y, 0.5), `drifted in y by ${(c1.y - c0.y).toFixed(2)}`);
    assert(near(c1.sum / c0.sum, 1, 0.02), `dye mass changed: ${c0.sum} → ${c1.sum}`);
    fluid.destroy();
  },

  async 'fields: fluid stays finite with walls, wrap and macCormack'() {
    const e = await engine(32, 32);
    for (const opts of [{ boundary: 'closed' }, { boundary: 'wrap', macCormack: true, viscosity: 2 }]) {
      const fluid = new Fluid2D(e, { label: 'f', width: 96, height: 64, pressureIters: 12, vorticity: 20, ...opts });
      for (let f = 0; f < 12; f++) {
        const g = e.beginFrame(clock(f));
        fluid.step(g, { dt: 1 / 30, forces: 'vec2f(0.0, -40.0 * luma(dye_at(c).rgb))',
          splats: [{ pos: [0.2 + 0.05 * f, 0.5], radius: 7, velocity: [900, -300 * Math.sin(f)], dye: [1, 0.4, 0.1] }, { pos: [0.02, 0.98], radius: 9, velocity: [500, 500], dye: [0.1, 0.4, 1] }] });
        e.endFrame(g);
      }
      await e.shaders.check();
      const vel = await fieldStats(e, fluid.velocityTexture), dye = await fieldStats(e, fluid.dyeTexture), p = await fieldStats(e, fluid.pressureTexture);
      assert(vel.nan === 0 && vel.perChannel[1].nan === 0 && dye.nan === 0 && p.nan === 0, `NaN with ${JSON.stringify(opts)}`);
      assert(dye.nonZero > 100 && dye.max > 0.05, `dye should be present with ${JSON.stringify(opts)}: ${JSON.stringify(dye)}`);
      fluid.destroy();
    }
  },

  async 'fields: reaction-diffusion coral grows from a centre seed'() {
    const e = await engine(32, 32);
    const rd = new ReactionDiffusion(e, { label: 'rd', width: 128, height: 128, preset: 'coral', seed: 'center', stepsPerFrame: 8 });
    for (let f = 0; f < 25; f++) { const g = e.beginFrame(clock(f)); rd.step(g); e.endFrame(g); }   // 200 steps
    await e.shaders.check();
    const st = await fieldStats(e, rd.texture, { channel: 1 });
    const f = await readField(e, rd.texture);
    let s2 = 0; const n = f.width * f.height; for (let i = 0; i < n; i++) { const d = f.data[i * 2 + 1] - st.mean; s2 += d * d; }
    const variance = s2 / n;
    console.log(`reaction-diffusion B: mean ${st.mean.toFixed(4)} var ${variance.toExponential(2)} range ${st.min.toFixed(3)}..${st.max.toFixed(3)} nonZero ${st.nonZero}; A range ${st.perChannel[0].min.toFixed(3)}..${st.perChannel[0].max.toFixed(3)}`);
    assert(st.nan === 0 && st.perChannel[0].nan === 0, 'NaN in the state');
    assert(variance > 1e-4, 'B should have structure, variance ' + variance);
    assert(st.min >= 0 && st.max <= 1 && st.perChannel[0].min >= 0 && st.perChannel[0].max <= 1, 'values left [0, 1]');
    assert(st.nonZero > 200 && st.nonZero < n * 0.9, 'the pattern should have grown but not filled everything: ' + st.nonZero);
    rd.destroy();
  },

  async 'fields: automaton life blinker has period 2'() {
    const e = await engine(32, 32);
    const ca = new Automaton(e, { label: 'ca', width: 32, height: 32, rule: 'life', seed: { cells: [[15, 16], [16, 16], [17, 16]] } });
    const row = (f, y) => [14, 15, 16, 17, 18].map((x) => (f.at(x, y) > 0.5 ? 1 : 0)).join('');
    const col = (f, x) => [14, 15, 16, 17, 18].map((y) => (f.at(x, y) > 0.5 ? 1 : 0)).join('');
    const states = [];
    let g = e.beginFrame(clock(0)); ca.seed(g); e.endFrame(g);
    states.push(await readField(e, ca.texture));
    for (let f = 1; f <= 2; f++) { g = e.beginFrame(clock(f)); ca.step(g); e.endFrame(g); states.push(await readField(e, ca.texture)); }
    await e.shaders.check();
    const total = (f) => { let s = 0; for (let i = 0; i < f.data.length; i += 4) s += f.data[i] > 0.5 ? 1 : 0; return s; };
    assert(row(states[0], 16) === '01110' && total(states[0]) === 3, `seed: ${row(states[0], 16)} (${total(states[0])} alive)`);
    assert(col(states[1], 16) === '01110' && row(states[1], 16) === '00100' && total(states[1]) === 3, `step 1: col ${col(states[1], 16)} row ${row(states[1], 16)}`);
    assert(row(states[2], 16) === '01110' && col(states[2], 16) === '00100' && total(states[2]) === 3, `step 2: row ${row(states[2], 16)} col ${col(states[2], 16)}`);
    assert(states[2].at(16, 16, 1) === 2 && states[1].at(16, 15, 1) === 1, `age channel should count steps alive, got ${states[2].at(16, 16, 1)} and ${states[1].at(16, 15, 1)}`);
    ca.destroy();
  },

  async 'fields: automaton rule 30 from a single seed'() {
    const e = await engine(32, 32);
    const W = 64, H = 8;
    const ca = new Automaton(e, { label: 'r30', width: W, height: H, rule: 'rule30', seed: 'single' });
    for (let f = 0; f < 4; f++) { const g = e.beginFrame(clock(f)); ca.step(g); e.endFrame(g); }   // seeds on the first step
    await e.shaders.check();
    const st = await readField(e, ca.texture);
    const rows = Array.from({ length: 5 }, (_, y) => Array.from({ length: 9 }, (_, k) => (st.at(W / 2 - 4 + k, y) > 0.5 ? '1' : '0')).join(''));
    const expected = ['000010000', '000111000', '001100100', '011011110', '110010001'];
    console.log('rule 30:\n  ' + rows.join('\n  '));
    rows.forEach((r, y) => assert(r === expected[y], `row ${y}: ${r}, expected ${expected[y]}`));
    for (let y = 5; y < H; y++) for (let x = 0; x < W; x++) assert(st.at(x, y) === 0, `row ${y} should still be empty`);
    assert(st.at(W / 2, 4, 1) === 4, 'generation channel should be 4, got ' + st.at(W / 2, 4, 1));
    // keep going past the bottom: the texture scrolls, the newest generation stays on the last row
    for (let f = 4; f < 12; f++) { const g = e.beginFrame(clock(f)); ca.step(g); e.endFrame(g); }
    const st2 = await readField(e, ca.texture);
    assert(st2.at(W / 2, H - 1, 1) === 12 && st2.at(W / 2, 0, 1) === 5, `after scrolling: bottom gen ${st2.at(W / 2, H - 1, 1)}, top gen ${st2.at(W / 2, 0, 1)}`);
    ca.destroy();
  },

  async 'fields: trail diffuse decays the total deposit by k per step'() {
    const e = await engine(32, 32);
    const N = 64, k = 0.9;
    for (const kernel of ['box3', 'gauss5']) {
      const field = new TrailField(e, { label: 'trail', width: N, height: N, kernel, radius: 1, decay: k, boundary: 'wrap' });
      const sums = [];
      for (let f = 0; f < 6; f++) {
        const g = e.beginFrame(clock(f));
        if (field.pendingClear) { field.clear(g); field.pendingClear = false; }
        let dep = null;
        if (f === 0) {
          dep = g.texture('deposit', { format: 'rgba16float', width: N, height: N });
          g.pass('deposit clear', { color: [{ handle: dep, clear: { r: 0, g: 0, b: 0, a: 0 } }] }, () => {});
          splat(g, dep, [{ pos: [0.5, 0.5], radius: 4, value: [2, 1, 0.5, 1] }]);
        }
        field.diffuse(g, { deposit: dep });
        e.endFrame(g); field.swap();
        sums.push((await fieldStats(e, field.prev)).sum);
      }
      await e.shaders.check();
      console.log(`trail ${kernel} sums: ${sums.map((s) => s.toFixed(2)).join(' ')}`);
      assert(sums[0] > 10, 'the deposit should be there: ' + sums[0]);
      for (let i = 1; i < sums.length; i++) assert(near(sums[i] / sums[i - 1], k, 0.01), `${kernel} step ${i}: ratio ${(sums[i] / sums[i - 1]).toFixed(4)}, expected ${k}`);
      // the blur spreads it: the peak drops while the mass is kept
      const st = await fieldStats(e, field.prev);
      assert(st.max < 2 * Math.pow(k, 6) && st.nonZero > 9, `peak ${st.max} nonZero ${st.nonZero}`);
      field.destroy();
    }
  },

  async 'fields: every field op compiles and runs'() {
    const e = await engine(32, 32);
    const N = 64;
    const keep = new Texture(e, { label: 'keep', width: N, height: N, format: 'rg16float', usage });
    const g = e.beginFrame(clock(5));
    const flow = flowField(g, { wgsl: 'curl3(vec3f(uv * 4.0, F.time * 0.1), 0.02).xy * 30.0 + vec2f(U.push, 0.0)', width: N, height: N, params: { push: 10 } });
    const dye = g.texture('dye', { width: N, height: N });
    fillField(g, dye, 'vec3f(uv, 0.5), 1.0');
    splat(g, dye, [{ pos: [0.5, 0.5], radius: 6, value: [1, 0, 0, 1] }, { pos: [0.2, 0.8], radius: 3, value: 0.5 }], { mode: 'max' });
    splat(g, dye, [{ pos: [0.7, 0.3], radius: 5, value: [0, 0, 1, 0.8] }], { mode: 'mix' });
    const a = advect(g, dye, flow, { dt: 1 / 30, dissipation: 0.99, macCormack: true });
    const b = advect(g, a, flow, { dt: 1 / 30, boundary: 'wrap' });
    const d = diffuse(g, b, { radius: 1.5, iterations: 2, kernel: 'gauss5' });
    const d2 = diffuse(g, d, { radius: 1, kernel: 'box3', boundary: 'wrap', decay: 0.5 });
    const k = decay(g, d2, 0.9);
    const gr = gradient(g, k);
    const cu = curlOf(g, flow), dv = divergenceOf(g, flow, { boundary: 'wrap' });
    // combine everything into one persistent texture so nothing is culled
    const out = g.import('keep', keep);
    fillField(g, out, 'vec2f(luma(textureLoad(k, c, 0).rgb) + textureLoad(gr, c, 0).x, textureLoad(cu, c, 0).r + textureLoad(dv, c, 0).r), 0.0, 1.0', { inputs: { k, gr, cu, dv } });
    e.endFrame(g);
    await e.shaders.check();
    const st = await fieldStats(e, keep);
    assert(st.nan === 0 && st.perChannel[1].nan === 0, 'NaN in the combined field');
    assert(st.nonZero > N * N * 0.5, 'the field ops should have produced a picture, nonZero ' + st.nonZero);
    assert(st.perChannel[1].max > 1e-4 || st.perChannel[1].min < -1e-4, 'curl/divergence of a curl-noise flow should be non-zero');
    keep.destroy();
  },

  async 'fields: automaton presets, custom rules and reaction-diffusion seeds compile and run'() {
    const e = await engine(32, 32);
    const N = 64;
    const run = async (sim, steps) => { for (let f = 0; f < 3; f++) { const g = e.beginFrame(clock(f)); sim.step(g, { steps }); e.endFrame(g); } return fieldStats(e, sim.texture); };
    const cyclic = await run(new Automaton(e, { width: N, height: N, rule: 'cyclic', states: 12, threshold: 2, seed: 'random' }), 2);
    assert(cyclic.nan === 0 && cyclic.max >= 2 && cyclic.max <= 11 && cyclic.perChannel[1].max <= 1, `cyclic states ${JSON.stringify(cyclic.perChannel[0])}`);
    const high = await run(new Automaton(e, { width: N, height: N, rule: 'highlife', seed: 'center', density: 0.5, boundary: 'closed' }), 1);
    assert(high.nan === 0 && high.max === 1 && high.nonZero > 0, `highlife ${JSON.stringify(high.perChannel[0])}`);
    // a custom rule: majority vote with the age kept in .g, seeded from a WGSL expression
    const custom = await run(new Automaton(e, { width: N, height: N, seed: { wgsl: 'select(0.0, 1.0, snoise2(p * 0.1 + F.seed) > 0.0), 0.0, 0.0, 1.0' },
      rule: { wgsl: 'fn rule(c: vec4f, n: array<vec4f, 8>, coord: vec2i) -> vec4f { let k = count_alive(n, 0.5); let nxt = select(is_alive(c), k > 4, k != 4); return vec4f(select(0.0, 1.0, nxt), select(0.0, c.g + 1.0, nxt), 0.0, 1.0); }' } }), 2);
    assert(custom.nan === 0 && custom.nonZero > N && custom.nonZero < N * N - N, `custom rule ${JSON.stringify(custom.perChannel[0])}`);
    const r110 = await run(new Automaton(e, { width: N, height: 16, rule: 'rule110', seed: 'random', density: 0.5 }), 3);
    assert(r110.nan === 0 && r110.perChannel[1].max === 9, `rule110 generation ${r110.perChannel[1].max}`);
    for (const seed of ['spots', 'noise', { wgsl: 'vec2f(1.0, select(0.0, 1.0, uv.x > 0.45 && uv.x < 0.55))' }]) {
      const rd = new ReactionDiffusion(e, { width: N, height: N, preset: 'mitosis', seed, boundary: 'closed', vary: 'vec2f(U.feed + 0.01 * (uv.x - 0.5), U.kill + 0.004 * (uv.y - 0.5))' });
      const st = await run(rd, 4);
      assert(st.nan === 0 && st.perChannel[1].max > 0.05 && st.perChannel[1].max <= 1 && st.min >= 0, `rd seed ${JSON.stringify(seed)}: ${JSON.stringify(st.perChannel)}`);
      rd.destroy();
    }
    await e.shaders.check();
  },
};
