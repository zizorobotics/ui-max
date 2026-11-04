// Inputs and the runtime guard on the GPU. Every name carries "runtime" (node tools/test-gpu.mjs --filter runtime).
import { engine, canvas, assert, near } from './harness.js';

export const tests = {
  async 'runtime: scripted inputs reach F.pointer, F.scroll and F.audio in shaders, and drive a parameter'() {
    const { definePiece, runPiece } = await import('../../lib/engine/sketch.js');
    const { screenPass } = await import('../../lib/engine/post.js');
    const piece = definePiece({
      name: 'inputs-probe', width: 32, height: 32, fps: 30, loop: 60, seed: 1,
      params: { p: { value: 0, drivers: [{ driver: 'expr', expr: 'input.pointer.x * 4' }] } },
      inputs: { pointer: { x: { driver: 'keys', keys: [[0, 0], [1, 1]], interp: 'linear' }, y: 0.3 },
        scroll: { progress: { driver: 'lfo', range: [0, 1], cycles: 1, wave: 'triangle' } }, audio: { bass: 0.6 } },
      setup: () => ({}),
      frame(graph, ctx, t) {
        const probe = (name, expr, params = {}) => screenPass(graph, { name, out: graph.texture(name), params, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(vec3f(${expr}), 1.0); }` });
        probe('px', 'F.pointer.x'); probe('py', 'F.pointer.y'); probe('sc', 'F.scroll.x'); probe('vx', 'F.motion.x'); probe('bass', 'F.audio.y');
        probe('param', 'U.p', { p: t.params.p });
        screenPass(graph, { name: 'out', out: graph.canvas, inputs: {}, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }' });
      },
    });
    const api = await runPiece(piece, { canvas: canvas(32, 32), mode: 'capture' });
    assert(api.inputs.source === 'script', `captures script their inputs (source ${api.inputs.source})`);
    const s = await api.passStats(15, ['px', 'py', 'sc', 'vx', 'bass', 'param']);
    assert(near(s.px.mean, 0.25, 1e-3) && near(s.py.mean, 0.3, 1e-3), `F.pointer = (${s.px.mean}, ${s.py.mean}), expected (0.25, 0.3)`);
    assert(near(s.sc.mean, 1, 1e-3), `F.scroll.x at the triangle's peak: ${s.sc.mean}`);
    assert(near(s.vx.mean, 0.5, 2e-3), `F.motion.x = pointer velocity 0.5 per second, got ${s.vx.mean}`);
    assert(near(s.bass.mean, 0.6, 1e-3), `F.audio.y (bass) = 0.6, got ${s.bass.mean}`);
    assert(near(s.param.mean, 1, 1e-3), `a param driven by input.pointer.x × 4 = 1, got ${s.param.mean}`);
    const g = api.guard();
    assert(g.tier === api.tier && g.state === 'running' && g.used.gpuBytes > 0, `guard report ${JSON.stringify(g).slice(0, 160)}`);
  },

  async 'runtime: requests past the tier budget are refused with numbers; memory returns on destroy'() {
    const e = await engine(16, 16);
    const { ParticleSystem, Texture, BudgetError } = await import('../../lib/engine/index.js');
    e.guard.setTier('mobile');
    const before = e.guard.used.gpuBytes;
    const ok = new ParticleSystem(e, { capacity: 100_000, label: 'fits' });
    let threw = null; try { new ParticleSystem(e, { capacity: 400_000, label: 'too-many' }); } catch (err) { threw = err; }
    assert(threw instanceof BudgetError && /"too-many" asks for 400,000 particles; 100,000 exist and the tier allows 300,000/.test(threw.message), 'particles refused: ' + threw?.message);
    threw = null; try { new Texture(e, { label: 'too-wide', width: 6000, height: 8 }); } catch (err) { threw = err; }
    assert(threw instanceof BudgetError && /6000×8/.test(threw.message), 'texture refused: ' + threw?.message);
    const mid = e.guard.used.gpuBytes;
    assert(mid > before + 100_000 * 96, `the particle buffers are counted: ${mid - before} bytes`);
    ok.destroy();
    assert(e.guard.used.gpuBytes < mid && e.guard.used.particles === 0, `destroy gives the room back: ${e.guard.used.gpuBytes} bytes, ${e.guard.used.particles} particles`);
  },

  async 'runtime: an endless WGSL loop is refused before it reaches the driver'() {
    const e = await engine(16, 16);
    let threw = null;
    try { e.shaders.module('fn spin() { var k = 0; loop { k = k + 1; } }\n@compute @workgroup_size(1) fn main() { spin(); }', 'endless'); } catch (err) { threw = err; }
    assert(threw && /endless: line 1: "loop \{" has no break or return/.test(threw.message), 'refused: ' + threw?.message);
    e.shaders.module('fn spin() { var k = 0; loop { k = k + 1; if (k > 8) { break; } } }\n@compute @workgroup_size(1) fn main() { spin(); }', 'bounded');
    await e.shaders.check();
  },

  async 'runtime: a capture of a replayed frame is whole (no blocks of zeros after dozens of frames in one task)'() {
    const { definePiece, runPiece } = await import('../../lib/engine/sketch.js');
    const { post } = await import('../../lib/engine/index.js');
    const piece = definePiece({
      name: 'replay-probe', width: 160, height: 96, fps: 24, loop: 240, seed: 5, seekable: false,
      setup: () => ({}),
      frame(graph) {
        const hdr = graph.texture('hdr');
        graph.pass('scene', { color: [{ handle: hdr, clear: { r: 0.25, g: 0.25, b: 0.25, a: 1 } }] }, () => {});
        post.display(graph, hdr, { flat: true });
      },
    });
    const api = await runPiece(piece, { canvas: canvas(160, 96), mode: 'capture' });
    for (const f of [0, 40, 80]) {
      const { data } = await api.pixels(f);
      let off = 0; for (let k = 0; k < data.length; k += 4) if (data[k] !== 137) off++;   // linear 0.25 → sRGB 137
      assert(off === 0, `frame ${f} after a replay: ${off} of ${data.length / 4} pixels are not the cleared grey`);
    }
  },
};
