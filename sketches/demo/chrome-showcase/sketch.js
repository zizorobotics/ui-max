// Engine demo, not a recreation: the 90s raytraced title. Chrome letters with round bevels, extruded through the
// raymarcher, in the chrome90s studio (deep blue sky to a pale horizon, a hard white horizon line, a dark checkered
// floor); a real checkered floor under them that the letters reflect and that reflects them (two traced bounces); a
// gold sphere; the star filter on the hottest highlights; then the 4096-colour OCS palette with an ordered dither.
// The word turns a little over the loop so the reflections slide along the bevels.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { text3d, glint, amiga } from '../../../lib/engine/textsdf.js';

const piece = definePiece({
  name: 'chrome-showcase', width: 960, height: 540, fps: 30, loop: 150, seed: 3, seekable: true,
  params: {
    swing: { value: 14, min: 0, max: 40, step: 1 },        // degrees the word turns either way over the loop
    roughness: { value: 0.03, min: 0, max: 0.6, step: 0.01 },
    glint: { value: 0.5, min: 0, max: 2, step: 0.05 },
    palette: { value: 1, min: 0, max: 1, step: 1 },          // 1: the OCS 12-bit look, 0: straight HDR
  },
  setup(ctx) {
    const logo = text3d(ctx.engine, {
      text: 'UI MAX', font: '900 200px "Arial Black"', size: 1.15, depth: 0.42, bevel: 0.07, bevelShape: 'round', label: 'title',
      material: { preset: 'chrome' }, env: { preset: 'chrome90s' }, reflections: 2,
      floor: { y: -0.62, tile: 0.55, colors: ['#5a3418', '#0d1018'], roughness: 0.08, metallic: 0, grain: 0.35 },
      props: [{ shape: 'sphere', position: [2.6, -0.17, -1.2], radius: 0.45, material: { preset: 'gold' } }],
      lights: [{ pos: [-4, 5, 6], color: [1, 0.96, 0.9], intensity: 60, radius: 0.8 }], ambient: [0.01, 0.01, 0.015],
      steps: 220, maxDist: 400, background: 'env',
    });
    ctx.camera.fov = 32;
    return { logo };
  },
  frame(graph, ctx, t, st) {
    const a = Math.sin(t.phase * Math.PI * 2);
    st.logo.set({ rotate: [0, a * t.params.swing, 0], material: { preset: 'chrome', roughness: t.params.roughness } });
    ctx.camera.lookAt([0.4, 0.55, 5.2], [0, -0.05, 0]);
    const hdr = graph.texture('hdr');
    st.logo.render(graph, { target: hdr, depth: graph.depthTexture('z') });
    let cur = glint(graph, hdr, { threshold: 3, points: 4, angle: 45, length: 90, strength: t.params.glint });
    if (t.params.palette > 0.5) cur = amiga(graph, post.tone(graph, cur, { exposure: 0.9 }), { bits: 4, dither: 'bayer4', spread: 0.8 });
    post.display(graph, cur, { tonemap: t.params.palette > 0.5 ? 'none' : 'agx', dither: t.params.palette > 0.5 ? 0 : 1 });
  },
});

export default piece;
runPiece(piece);
