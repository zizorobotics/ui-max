// Paper (lib/engine/paper.js), the scan stage. The ink tests (wick, run, front, spread, density) sit with the strokes
// that draw the ink, in strokes.tests.js. Run alone with `node tools/test-gpu.mjs --module paper`.
import { engine, assert, texel } from './harness.js';

// a bare sheet, raw (linear) readback
async function sheet(e, params, { w = 64, h = 48 } = {}) {
  const { paper } = await import('../../lib/engine/paper.js');
  const g = e.beginFrame({ frame: 0, time: 0, seed: 1, phase: 0 }, null, { width: w, height: h, offscreen: true });
  const cov = g.texture('ink');
  g.pass('no ink', { color: [{ handle: cov, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, () => {});
  const out = g.pin(paper(g, cov, params));
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  return rb;
}
const red = (rb, x, y) => texel(rb, x, y)[0];

export const tests = {
  async 'paper: light falls off linearly across a photographed sheet, toward the angle it is given'() {
    const e = await engine(64, 48);
    const flat = { tone: '#e9e9e9', fibre: 0, vignette: 0 };
    const even = await sheet(e, flat);
    const down = await sheet(e, { ...flat, light: { angle: 90, amount: 0.1 } });
    const diag = await sheet(e, { ...flat, light: { angle: 135, amount: 0.1 } });
    const lit = red(even, 32, 24);
    const top = red(down, 32, 0) / lit, mid = red(down, 32, 24) / lit, bottom = red(down, 32, 47) / lit;
    console.warn(`[paper] light 90° 0.1: top ${top.toFixed(4)}, middle ${mid.toFixed(4)}, bottom ${bottom.toFixed(4)} of the even sheet`);
    assert(Math.abs(top - 1) < 0.004 && Math.abs(bottom - 0.9) < 0.004 && Math.abs(mid - 0.95) < 0.004, `darker downward, linearly: ${top.toFixed(4)}, ${mid.toFixed(4)}, ${bottom.toFixed(4)} (1, 0.95, 0.9)`);
    const tr = red(diag, 63, 0) / lit, bl = red(diag, 0, 47) / lit;
    assert(tr > 0.995 && Math.abs(bl - 0.9) < 0.005, `135°: the top right is lit (${tr.toFixed(4)}), the bottom left 0.9 (${bl.toFixed(4)})`);
  },
};
