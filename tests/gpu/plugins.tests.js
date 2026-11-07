// Plugins on the GPU: a document that names a plugin loads it over http, its rule compiles into the particle shader and moves
// the particles; a second document reuses the registration. Every name carries "plugins" (node tools/test-gpu.mjs --filter plugins).
import { canvas, assert } from './harness.js';

async function runDoc(doc) {
  const { pieceFromDocument } = await import('../../lib/engine/document.js');
  const { runPiece } = await import('../../lib/engine/sketch.js');
  return runPiece(pieceFromDocument(doc), { canvas: canvas(doc.width ?? 32, doc.height ?? 32), mode: 'capture' });
}
const doc = (rules) => ({ name: 'plugins-test', width: 48, height: 48, fps: 30, loop: 60, seed: 2, background: [0, 0, 0], plugins: ['rule/sway'],
  camera: { preset: 'front', distance: 3 }, display: { tonemap: 'none', dither: 0 },
  systems: { dots: { type: 'particles', capacity: 4096, size: 0.4, blend: 'additive', shade: 'soft',
    emitters: [{ shape: 'point', center: [0, 0, 0], emit: 2000, life: [100, 100], color: [1, 1, 1, 1] }], rules } } });

export const tests = {
  async 'plugins: a document loads rule/sway from plugins/ and the rule moves the particles sideways'() {
    const api = await runDoc(doc([{ rule: 'sway', dir: [1, 0, 0], along: [0, 0, 0], strength: 40, rate: 0.1, wavelength: 0 }]));
    const { loadedPlugins } = await import('../../lib/engine/plugins.js');
    assert(loadedPlugins().some((p) => p.name === 'rule/sway' && p.rules.includes('sway')), 'the plugin registered its rule');
    // born at the centre (a point emitter), then pushed along +x by the first quarter wave: by frame 20 the cloud sits right of centre
    const s1 = await api.passStats(20, ['hdr']);
    assert(s1.hdr && s1.hdr.mean > 0, `the particles drew into the image (hdr mean ${s1.hdr?.mean})`);
    const rb = await api.pixels(20);
    let left = 0, right = 0;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const v = rb.data[(y * 48 + x) * 4]; if (x < 24) left += v; else right += v; }
    assert(right > left * 1.5, `the cloud moved to the right: left ${left}, right ${right}`);
  },
  async 'plugins: an unknown plugin name fails the document with its path; a bad name is refused before loading'() {
    let err = null;
    try { await runDoc({ ...doc([]), plugins: ['rule/not-here'] }); } catch (e) { err = e; }
    assert(err && /cannot load "rule\/not-here"/.test(err.message), 'a missing plugin names itself: ' + err?.message);
    err = null;
    try { await runDoc({ ...doc([]), plugins: ['Not A Name'] }); } catch (e) { err = e; }
    assert(err && /not a plugin name/.test(err.message), 'a bad name is refused: ' + err?.message);
  },
};
