// Diagnostic: a moving bright spot with a trail, no particles. Exercises History + screenPass + pool only.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
const piece = definePiece({
  name: 'trail-only', width: 1280, height: 720, fps: 30, loop: 300, seed: 1,
  quality: { scale: { master: 1.5, web: 1, mobile: 0.6 } },
  setup(ctx) { return { trail: ctx.history({ label: 'trail' }) }; },
  frame(graph, ctx, t, { trail }) {
    const hdr = graph.texture('hdr');
    screenPass(graph, { name: 'spot', out: hdr, params: { t: t.time }, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
      let c = vec2f(0.5 + 0.35 * cos(U.t * 1.3), 0.5 + 0.3 * sin(U.t * 0.9));
      let d = length((i.uv - c) * vec2f(F.res.x / F.res.y, 1.0));
      return vec4f(vec3f(1.0, 0.8, 0.5) * smoothstep(0.06, 0.0, d) * 2.0, 1.0); }` });
    const trailed = trail.trail(graph, hdr, { decay: 0.9, blur: 1 });
    post.display(graph, post.bloom(graph, trailed, { threshold: 0.5, strength: 0.4 }), { tonemap: 'agx' });
  },
});
export default piece; runPiece(piece);
