// Engine demo, not a recreation: a million particles in a curl-noise field, trails, bloom, an orbiting
// camera. Every engine subsystem in one place, so the preview tool and the compressor have something
// heavy to chew on, and so a bot can see how the parts fit.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';

const piece = definePiece({
  name: 'particle-field',
  width: 1280, height: 720, fps: 30, loop: 600, seed: 11,
  quality: {
    particles: { master: 2_000_000, web: 300_000, mobile: 40_000 },   // capacity
    scale: { master: 1.5, web: 1, mobile: 0.6 },
    emitPerFrame: { master: 1_500, web: 600, mobile: 120 },         // ≈ emit × 120 frames of life stay alive; sparse enough to read as sparks
  },
  params: {
    swirl: { value: 1.2, min: 0, max: 4, step: 0.05 },
    pull: { value: 0.35, min: 0, max: 2, step: 0.01 },
    speed: { value: 0.6, min: 0, max: 2, step: 0.01 },
    decay: { value: 0.9, min: 0.5, max: 0.995, step: 0.005 },
    glow: { value: 0.5, min: 0, max: 1.5, step: 0.01 },
    brightness: { value: 1500, min: 200, max: 40000, step: 100 },   // total light, shared out over the expected population
    tint: [1.0, 0.72, 0.38],
    stage: { value: 4, min: 0, max: 4, step: 1 },
    nanCheck: { value: 0, min: 0, max: 1, step: 1 },   // debugging: 0 particles, 1 trail, 2 bloom, 3 grain, 4 all
  },

  setup(ctx) {
    const ps = ctx.particles({
      label: 'field', capacity: ctx.q.particles, size: 0.011, blend: 'additive',
      // brightness per sprite scales with the expected population, so every tier lands at the same exposure
      params: { swirl: ctx.params.swirl, pull: ctx.params.pull, speed: ctx.params.speed, tint: ctx.params.tint, gain: ctx.params.brightness / (ctx.q.emitPerFrame * 120) },
      emit: `fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle {
        var p: Particle;
        p.pos = sphere_dir(r.xy) * (0.4 + 0.6 * pow(r.z, 0.5));
        p.vel = vec3f(0.0);
        p.life = 2.0 + 4.0 * r2.x;
        p.color = vec4f(U.tint * (0.6 + 0.8 * r2.y), 1.0) * 0.08 * U.gain;
        p.misc = vec4f(1.0, 0.6 + 0.8 * r2.z, 0.0, r2.x);
        return p; }`,
      update: `fn update(p: ptr<function, Particle>, dt: f32) {
        let q = (*p).pos;
        let flow = curl3(q * 1.3 + vec3f(0.0, 0.0, F.time * 0.15), 0.02) * U.swirl;
        let toCentre = -q * U.pull;
        (*p).vel = mix((*p).vel, flow + toCentre, 0.08);
        (*p).pos += (*p).vel * dt * U.speed;
        let fade = smoothstep(0.0, 0.3, (*p).age) * smoothstep((*p).life, (*p).life - 1.0, (*p).age);
        (*p).misc.y = (0.6 + 0.8 * (*p).misc.w) * fade; }`,
    });
    const trail = ctx.history({ label: 'trail' });
    ctx.camera.fov = 40;
    return { ps, trail };
  },

  frame(graph, ctx, t, { ps, trail }) {
    // a slow orbit, a function of the frame so captures repeat exactly
    const a = t.phase * Math.PI * 2;
    ctx.camera.lookAt([Math.sin(a) * 3.2, 0.9 + 0.4 * Math.sin(a * 2), Math.cos(a) * 3.2], [0, 0, 0]);
    ps.set({ swirl: t.params.swirl, pull: t.params.pull, speed: t.params.speed, tint: t.params.tint, gain: t.params.brightness / (ctx.q.emitPerFrame * 120) });
    ps.emit(ctx.q.emitPerFrame);
    ps.step(graph, { dt: t.dt, frame: t.frame });

    const hdr = graph.texture('hdr');
    graph.pass('particles', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => ps.draw(pass, { target: 'rgba16float' }));
    const st = t.params.stage;
    const trailed = trail.trail(graph, hdr, { decay: t.params.decay, blur: 0.6 });
    let cur = st >= 1 ? trailed : hdr;
    if (st >= 2) cur = post.bloom(graph, cur, { threshold: 0.6, strength: t.params.glow });
    if (st >= 3) cur = post.silver(graph, cur, { amount: 0.12, size: 1.5, crystals: 8 });
    post.display(graph, cur, { tonemap: st >= 4 ? 'agx' : 'none', exposure: st >= 4 ? 1.2 : 1 });
  },
});

export default piece;
runPiece(piece);
