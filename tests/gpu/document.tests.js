// Documents: systems that draw (the built-in shader layer and the registry), layers with "into", "@name"
// references, document order. Every name carries "document" (node tools/test-gpu.mjs --filter document).
import { canvas, assert, near } from './harness.js';

async function runDoc(doc) {
  const { pieceFromDocument } = await import('../../lib/engine/document.js');
  const { runPiece } = await import('../../lib/engine/sketch.js');
  return runPiece(pieceFromDocument(doc), { canvas: canvas(doc.width ?? 32, doc.height ?? 32), mode: 'capture' });
}
const base = (systems, extra = {}) => ({ name: 'doc-test', width: 32, height: 32, fps: 30, loop: 60, seed: 2, background: [0, 0, 0], systems, display: { tonemap: 'none', dither: 0 }, ...extra });

export const tests = {
  async 'document: a shader layer draws into a named layer; a later layer reads it as "@name"; params are live'() {
    const api = await runDoc(base({
      mask: { type: 'shader', into: 'mask', params: { k: { driver: 'keys', keys: [[0, 0.2], [1, 1]], interp: 'linear' } },
        fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(U.k, 0.0, 0.0, 1.0); }' },
      tint: { type: 'shader', inputs: { src: '@mask' }, params: { gain: 2 },
        fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let m = textureSample(src, linear, i.uv).r; return vec4f(m * U.gain, 0.25, 0.0, 1.0); }' },
    }));
    const s = await api.passStats(30, ['layer: mask', 'hdr']);
    assert(near(s['layer: mask'].mean, 0.6, 2e-3), `mask layer = keys at phase 0.5 = 0.6, got ${s['layer: mask'].mean}`);
    assert(near(s.hdr.mean, 1.2, 4e-3), `the image reads the layer: 0.6 × 2 = 1.2, got ${s.hdr.mean}`);
  },

  async 'document: later systems draw over earlier ones; alpha blending composes'() {
    const api = await runDoc(base({
      under: { type: 'shader', fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(0.0, 0.0, 1.0, 1.0); }' },
      over: { type: 'shader', blend: 'alpha', fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(1.0, 0.0, 0.0, select(0.0, 1.0, i.uv.x < 0.5)); }' },
    }));
    const s = await api.passStats(0, ['hdr']);
    assert(near(s.hdr.mean, 1, 1e-3), `left half red, right half blue: max channel 1 everywhere, got ${s.hdr.mean}`);
    const { pieceFromDocument, registerSystemType, DRAWABLES } = await import('../../lib/engine/document.js');
    assert(typeof registerSystemType === 'function' && DRAWABLES.shader, 'the registry is exported');
  },

  async 'document: loadDocument brings "file:" shaders in; screen passes see <sdf>; per-emitter emit; display flat keeps white'() {
    const { loadDocument, pieceFromDocument } = await import('../../lib/engine/document.js');
    const { runPiece } = await import('../../lib/engine/sketch.js');
    const doc = await loadDocument('fixtures/doc-file/piece.json');
    assert(/@fragment fn fs/.test(doc.systems.fill.fs) && /sd2_circle/.test(doc.systems.fill.fs), 'the fs string was replaced by the file');
    const api = await runPiece(pieceFromDocument(doc), { canvas: canvas(32, 32), mode: 'capture' });
    const s = await api.passStats(0, ['hdr']);
    assert(s.hdr.mean > 0.25 && s.hdr.mean < 1, `a white disc (sd2_circle) on 0.25 grey: mean ${s.hdr.mean}`);
    let threw = null; try { await loadDocument('fixtures/doc-file/missing.json'); } catch (e) { threw = e; }
    assert(threw && /missing\.json.*HTTP 404/.test(threw.message), 'a missing document names itself: ' + threw?.message);
    // two emitters, each with its own one-time population
    const p = await runDoc(base({ dots: { type: 'particles', capacity: 2048, draw: { into: 'none' },
      emitters: [{ id: 'a', shape: 'point', emit: 100, life: [10, 10] }, { id: 'b', shape: 'point', emit: 250, life: [10, 10] }] } }));
    await p.passStats(0, ['hdr']);
    const c = await p.state.systems.dots.sys.counts();
    assert(c.alive === 350, `per-emitter emit fills each emitter: ${c.alive} alive (100 + 250)`);
    // display flat: white stays 255 (agx would map it to ~229) and nothing is dithered
    const e = api.engine, post = await import('../../lib/engine/post.js');
    const g = e.beginFrame({ frame: 0, time: 0 });
    const white = g.texture('white');
    post.screenPass(g, { name: 'white', out: white, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(1.0, 1.0, 1.0, 1.0); }' });
    post.display(g, white, { flat: true, out: g.canvas });
    const rb = e.readback(); e.endFrame(g);
    const px = (await rb).data; let off = 0; for (let k = 0; k < px.length; k += 4) if (px[k] !== 255 || px[k + 1] !== 255 || px[k + 2] !== 255) off++;
    assert(off === 0, `display flat: every pixel pure white, ${off} were not`);
    // the default dither leaves exact black and white alone and still dithers the grey between
    const g2 = e.beginFrame({ frame: 0, time: 0 });
    const bands = g2.texture('bands');
    post.screenPass(g2, { name: 'bands', out: bands, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let v = select(select(0.2, 1.0, i.uv.x > 0.66), 0.0, i.uv.x < 0.33); return vec4f(vec3f(v), 1.0); }' });
    post.display(g2, bands, { tonemap: 'none', out: g2.canvas });
    const rb2 = e.readback(); e.endFrame(g2);
    const d2 = (await rb2).data, W = 32;
    let lifted = 0, dimmed = 0; const greys = new Set();
    for (let y = 0; y < 32; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      if (x < 9 && d2[k] !== 0) lifted++;
      if (x > 23 && d2[k] !== 255) dimmed++;
      if (x > 12 && x < 19) greys.add(d2[k]);
    }
    assert(lifted === 0 && dimmed === 0, `dither: ${lifted} black pixels lifted, ${dimmed} white pixels dimmed (both must be 0)`);
    assert(greys.size >= 2, `dither still works between: the grey band holds ${greys.size} levels`);
  },

  async 'document: a finish system runs a finishing chain on one layer, live, and draws it into another'() {
    const api = await runDoc(base({
      photo: { type: 'shader', into: 'photo', fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(vec3f(i.uv.x), 1.0); }' },
      sheet: { type: 'finish', src: '@photo', into: 'sheet', post: [['threshold', { level: { driver: 'keys', keys: [[0, 0.25], [1, 0.75]], interp: 'linear' }, soft: 0 }]] },
      show: { type: 'shader', inputs: { s: '@sheet' }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(s, nearest, i.uv); }' },
    }));
    const a = await api.passStats(0, ['layer: photo', 'hdr']);
    const b = await api.passStats(30, ['hdr']);
    assert(near(a['layer: photo'].mean, 0.5, 0.02), `the photo layer is a 0..1 ramp: mean ${a['layer: photo'].mean}`);
    assert(a.hdr.mean > 0.6 && b.hdr.mean < a.hdr.mean - 0.15, `the threshold rises with its driver: ${a.hdr.mean.toFixed(3)} of the image is ink at level 0.25, ${b.hdr.mean.toFixed(3)} at 0.5`);
    let threw = null;
    try { await runDoc(base({ bad: { type: 'finish', src: '@photo', post: [] } })); } catch (e) { threw = e; }
    assert(threw && /finish "bad" needs "post"/.test(threw.message), threw?.message);
    // "visible" hides any system for a frame (a held poster, a cut): a driver on a shader and on a shape system
    const vis = await runDoc(base({
      card: { type: 'shader', visible: { driver: 'expr', expr: 'phase < 0.5 ? 1 : 0' }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(1.0, 1.0, 1.0, 1.0); }' },
      dot: { type: 'shape', visible: { driver: 'expr', expr: 'phase < 0.5 ? 0 : 1' }, shapes: [{ shape: 'box', rect: [0, 0, 16, 32], fill: [0.5, 0.5, 0.5, 1] }] },
    }));
    const on = await vis.passStats(0, ['hdr']), off = await vis.passStats(45, ['hdr']);
    assert(near(on.hdr.mean, 1, 1e-3) && near(off.hdr.mean, 0.25, 0.01), `visible: frame 0 the white card (${on.hdr.mean.toFixed(3)}), frame 45 only the half grey box (${off.hdr.mean.toFixed(3)})`);
  },

  async 'document: an unknown "@name" and an unknown system type fail with what exists'() {
    let threw = null;
    try { await runDoc(base({ x: { type: 'nope' } })); } catch (e) { threw = e; }
    assert(threw && /unknown system type "nope" for "x" \(known: trailField, fluid, reaction, automaton, particles, shader/.test(threw.message), threw?.message);
    const api = await runDoc(base({ y: { type: 'shader', inputs: { src: '@ghost' }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(src, linear, i.uv); }' } }));
    threw = null;
    try { await api.passStats(0, ['hdr']); } catch (e) { threw = e; }
    assert(threw && /"@ghost" names no layer drawn before this point and no image/.test(threw.message), threw?.message);
  },
};
