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
