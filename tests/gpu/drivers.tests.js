// Drivers through a document on the GPU: a keyed post param, a stepped emitter rate, a keyed rule colour and a
// driven piece parameter reach the GPU on the frames they should, without new pipelines, and a seek lands where
// playback does. Every name carries "drivers" (node tools/test-gpu.mjs --filter drivers).
import { canvas, assert, near } from './harness.js';

async function runDoc(doc) {
  const { pieceFromDocument } = await import('../../lib/engine/document.js');
  const { runPiece } = await import('../../lib/engine/sketch.js');
  return runPiece(pieceFromDocument(doc), { canvas: canvas(doc.width, doc.height), mode: 'capture' });
}
const base = (extra = {}) => ({
  name: 'drivers-test', width: 64, height: 64, fps: 30, loop: 60, seed: 3, background: [0.2, 0.2, 0.2],
  display: { tonemap: 'none', dither: 0 }, ...extra,
});

export const tests = {
  async 'drivers: a document drives a post param, an emitter rate and a rule colour per frame, with no new pipelines'() {
    const ramp = { driver: 'keys', keys: [[0, [0, 0, 0, 1]], [1, [1, 1, 1, 1]]], interp: 'linear' };
    const api = await runDoc(base({
      systems: { dots: { type: 'particles', capacity: 4096, size: 0.02, draw: { into: 'none' },
        emitters: [{ id: 'src', shape: 'point', rate: { driver: 'keys', keys: [[0, 0], [0.5, 600]], interp: 'step' }, life: [100, 100] }],
        rules: [{ rule: 'colorOverLife', from: ramp, to: ramp },
          // two inline rules, no ids: the composer names them inline and inline2; each driver must reach its own
          { rule: { phase: 'update', params: { s: 1 }, wgsl: 'p.misc.y = R.s;' }, s: { driver: 'keys', keys: [[0, 1], [1, 3]], interp: 'linear' } },
          { rule: { phase: 'update', params: { s: 1 }, wgsl: 'p.misc.z = R.s;' }, s: { driver: 'keys', keys: [[0, 10], [1, 20]], interp: 'linear' } }] } },
      post: [['tone', { exposure: { driver: 'keys', keys: [[0, 0.5], [1, 2]], interp: 'linear' } }]],
    }));
    const e = api.engine, ps = api.state.systems.dots.sys;
    // the post param: tone multiplies the 0.2 background by exposure(phase)
    const pipes = () => e.shaders.render.size + e.shaders.compute.size + e.shaders.modules.size;
    const at10 = (await api.passStats(10, ['tone'])).tone;
    assert(near(at10.mean, 0.2 * (0.5 + 1.5 * 10 / 60), 2e-3), `tone at frame 10: ${at10.mean} (expected ${0.2 * 0.75})`);
    assert((await ps.counts()).alive === 0, 'rate is 0 before phase 0.5');
    await api.passStats(32, ['tone']);                  // emission has begun: every pipeline the piece uses now exists
    const pipes32 = pipes();
    const at45 = (await api.passStats(45, ['tone'])).tone;
    assert(near(at45.mean, 0.2 * (0.5 + 1.5 * 45 / 60), 2e-3), `tone at frame 45: ${at45.mean}`);
    // the emitter: 600 per second from frame 30 (phase 0.5) on: 16 frames × 20
    assert((await ps.counts()).alive === 320, 'stepped rate emits exactly 20 per frame for frames 30..45');
    // the rule: colorOverLife's from/to follow the ramp, so every particle carries this frame's value
    const alive = await ps.readAlive(400);
    assert(alive.count === 320, `read back ${alive.count} particles`);
    let worst = 0;
    for (let i = 0; i < alive.count; i++) worst = Math.max(worst, Math.abs(alive.data[i * alive.stride + 8] - 45 / 60));
    assert(worst < 2e-3, `every particle's red = ramp(0.75); worst error ${worst}`);
    const my = alive.data[13], mz = alive.data[14];
    assert(near(my, 2.5, 1e-4) && near(mz, 17.5, 1e-4), `inline rules get their own driven values: misc.y ${my} (2.5), misc.z ${mz} (17.5)`);
    assert(pipes() === pipes32, `driven values changed every frame from 32 to 45 and built no pipeline or module (${pipes32} → ${pipes()})`);
    await e.shaders.check();
  },

  async 'drivers: a param stack drives every "$name"; a follower and noise land the same after a seek'() {
    const api = await runDoc(base({
      params: { glow: { value: 1, min: 0, max: 4, drivers: [{ driver: 'lfo', amp: 0.5, cycles: 1 }] } },
      post: [['tone', { exposure: '$glow' }], ['grade', { gain: { driver: 'follow', source: { driver: 'noise', base: 1, amp: 0.5, cycles: 2 }, attack: 0.05, release: 0.3 } }]],
    }));
    const m15 = (await api.passStats(15, ['tone'])).tone.mean;
    assert(near(m15, 0.2 * 1.5, 2e-3), `glow = 1 + 0.5·sin(τ·0.25) = 1.5 → tone ${m15}`);
    const seq = (await api.passStats(40, ['grade'])).grade.mean;
    await api.passStats(55, ['grade']);                       // play on past it
    const again = (await api.passStats(40, ['grade'])).grade.mean;   // seek back: a reset and a replay
    assert(again === seq, `the follower lands on the same value after a seek: ${again} vs ${seq}`);
    api.setParams({ glow: 2 });
    const m15b = (await api.passStats(15, ['tone'])).tone.mean;
    assert(near(m15b, 0.2 * 2.5, 2e-3), `the slider moves the base under the driver: ${m15b}`);
  },
};
