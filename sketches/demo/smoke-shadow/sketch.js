// Engine demo, not a recreation: the dust & smoke kit from code. A million dust points take a noise-laid palette at
// birth, are pulled through a sphere, a box and a torus (morph), held by a soft wall (contain), and rolled by a
// vortex ring whose centre wanders along a CPU curl-noise path (ctx.noise.curl3); they are drawn as occluding smoke
// and lit by their own opacity shadow map, the light circling once per loop (ps.rule('shadow', …), no rebuild).

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';

const piece = definePiece({
  name: 'smoke-shadow',
  width: 640, height: 360, fps: 24, loop: 240, seed: 5,
  quality: { particles: { master: 1_000_000, web: 300_000, mobile: 60_000 } },

  setup(ctx) {
    const n = ctx.q.particles;
    const ps = ctx.particles({
      label: 'dust', capacity: n, size: 1.1, screenSpace: true, shade: 'smoke', blend: 'premultiplied', sort: 'depth', zrange: [0.5, 9],
      emitters: [{ id: 'ball', shape: 'sphere', radius: 0.9, life: 1e6, color: [1, 1, 1, Math.min(0.12, 0.035 * 3e6 / n)],
        palette: ['#d9d4cc', '#a8a39b', '#c9b8a0', '#8f969c'], paletteBy: 'noise', paletteScale: 1.6, paletteBlend: 0.6 }],
      rules: [
        { rule: 'curlFlow', scale: 1.1, strength: 0.18, speed: 0.4, mix: 0.2 },
        { id: 'ring', rule: 'vortexRing', axis: [0, 0.3, 1], radius: 0.55, core: 0.16, strength: 0 },
        { id: 'shape', rule: 'morph', shapes: [{ sdf: 'sphere', radius: 0.9 }, { sdf: 'box', size: [1.4, 1.4, 1.4], round: 0.08 }, { sdf: 'torus', radius: 0.75, tube: 0.3 }],
          band: [-0.15, 0], strength: 6, axis: [1, 0.4, 0] },
        { rule: 'contain', radius: 1.3, stiffness: 20, damping: 3 },
        { rule: 'drag', k: 0.4 },
      ],
      shadow: { light: [0.7, 0.7, 0.2], res: 256, slices: 24, absorb: 2.5, ambient: '#05070a', intensity: 0.45, color: '#fff3e6', forward: 0.25 },
    });
    ctx.camera.fov = 40;
    // the ring's path: a curl-noise streamline on the CPU, integrated once (seeded, so every run is the same)
    const path = []; let p = [0, 0, -0.8];
    for (let i = 0; i <= 240; i++) { path.push(p); const v = ctx.noise.curl3(p[0] * 0.8, p[1] * 0.8, p[2] * 0.8 + 3); p = p.map((x, k) => x + v[k] * 0.004 + (k === 2 ? 0.006 : 0)); }
    return { ps, path, n };
  },

  frame(graph, ctx, t, { ps, path, n }) {
    if (t.frame === 0) ps.emit(n);
    const a = t.phase * Math.PI * 2;
    ctx.camera.lookAt([Math.sin(a * 0.5) * 0.6, 0.25, 4.2], [0, 0, 0]);
    // sphere → box → torus → back, the ring alive in the middle third, the light going once round
    const s = Math.sin(Math.PI * t.phase);
    ps.rule('shape', { blend: Math.min(2, 2.6 * s * s), angle: t.phase * 120 });
    ps.rule('ring', { center: path[t.frame % path.length], strength: t.phase > 0.33 && t.phase < 0.66 ? 2.2 * Math.sin((t.phase - 0.33) / 0.33 * Math.PI) : 0 });
    ps.rule('shadow', { light: [Math.cos(a) * 0.8, 0.7, Math.sin(a) * 0.8] });
    ps.step(graph, { dt: t.dt, frame: t.frame });
    const hdr = graph.texture('hdr');
    graph.pass('scene', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => ps.draw(pass));
    post.display(graph, post.blur(graph, hdr, { radius: 0.6 }), { tonemap: 'agx', exposure: 1.1 });
  },
});
export default piece;
runPiece(piece);
