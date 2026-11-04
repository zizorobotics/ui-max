// A piece as data. Code pieces (sketch.js) stay the escape hatch; a document is what bots derive from:
// every system, rule, emitter, camera move and finishing step is a value at an addressable path, so
// "make the circular-noise piece toroidal" is one edit, not a rewrite.
//
//   {
//     "name": "ink-swirl", "width": 1280, "height": 720, "fps": 30, "loop": 300, "seed": 7,
//     "params": { "spin": { "value": 1, "min": 0, "max": 4 } },
//     "camera": { "orbit": { "radius": 4, "height": 1 } } | { "preset": "front", "distance": 4 } | { "stage2d": true } | { "keys": [...] },
//     "systems": {
//       "ink": { "type": "particles", "capacity": 400000, "size": 0.01, "blend": "additive", "shade": "soft",
//                "emitters": [{ "shape": "ring", "radius": 1, "rate": 20000, "life": [2, 4], "velocity": "tangent", "speed": 0.4 }],
//                "rules": [{ "rule": "curl", "scale": 1.3, "strength": "$spin" }, { "rule": "drag", "k": 0.4 }, { "rule": "fadeInOut" }],
//                "draw": { "into": "hdr" }, "deposit": "trail" },
//       "trail": { "type": "trailField", "radius": 1, "decay": 0.94 }
//     },
//     "post": [["bloom", { "threshold": 0.6, "strength": 0.4 }], ["silver", { "amount": 0.1 }]],
//     "display": { "tonemap": "agx", "exposure": 1.2 }
//   }
// A string value "$name" reads the piece parameter `name` every frame (sliders in the preview, URL ?p.name=).
//
//   runDocument(doc)                      → runs it like runPiece
//   pieceFromDocument(doc)                → a definePiece() object (for tools that want the contract)
//   getPath / setPath / derive(doc, edits) → pure helpers over the data (unit-tested, no GPU)

import { definePiece, runPiece } from './sketch.js';
import { post } from './index.js';
import { resolveParams, liveValues } from './paths.js';

export function pieceFromDocument(doc) {
  const params = {};
  for (const [k, v] of Object.entries(doc.params ?? {})) params[k] = v;
  return definePiece({
    name: doc.name ?? 'document', width: doc.width ?? 1280, height: doc.height ?? 720, fps: doc.fps ?? 30, loop: doc.loop ?? 0, seed: doc.seed ?? 1,
    quality: doc.quality ?? {}, params, pixelated: !!doc.pixelated, document: doc,

    setup(ctx) {
      const state = { systems: {}, order: [] };
      if (doc.camera?.stage2d) ctx.camera.stage2d(ctx.baseWidth, ctx.baseHeight);
      if (doc.camera?.fov) ctx.camera.fov = doc.camera.fov;
      const entries = Object.entries(doc.systems ?? {});
      // fields first: particle systems may name them as resources (a physarum agent senses its trail)
      for (const [name, spec] of entries) {
        const { type, draw, deposit, resources, ...opts } = spec;
        if (type === 'particles') continue;
        const resolved = resolveParams(opts, ctx.params);
        let sys;
        if (type === 'trailField') sys = ctx.trailField(resolved);
        else if (type === 'fluid') sys = ctx.fluid(resolved);
        else if (type === 'reaction') sys = ctx.reaction(resolved);
        else if (type === 'automaton') sys = ctx.automaton(resolved);
        else throw new Error(`document: unknown system type "${type}" for "${name}"`);
        state.systems[name] = { sys, spec, type };
        state.order.push(name);
      }
      for (const [name, spec] of entries) {
        // document-level keys (emit = initial population, draw, deposit, resources) are not constructor options
        const { type, draw, deposit, resources, emit, ...opts } = spec;
        if (type !== 'particles') continue;
        const resolved = resolveParams(opts, ctx.params);
        // resources: { trail: 'trail' } binds another system's current texture under that name
        const res = {}, refs = {};
        for (const [rn, target] of Object.entries(resources ?? {})) {
          const src = state.systems[target];
          if (!src) throw new Error(`document: particles "${name}" names resource "${target}", which is not a system`);
          res[rn] = fieldTexture(src); refs[rn] = target;
        }
        const sys = ctx.particles({ label: name, capacity: ctx.q[name] ?? resolved.capacity ?? 200000, ...resolved, resources: res });
        sys._docRefs = refs;
        state.systems[name] = { sys, spec, type };
        state.order.push(name);
      }
      return state;
    },

    frame(graph, ctx, t, state) {
      const cam = doc.camera ?? {};
      if (cam.orbit) ctx.camera.orbit({ ...cam.orbit, turns: t.phase * (cam.orbit.turns ?? 1) + (cam.orbit.offset ?? 0) });
      else if (cam.preset) ctx.camera.preset(cam.preset, cam.distance ?? 4, cam.target ?? [0, 0, 0]);
      else if (cam.keys) ctx.camera.keys(cam.keys, t.phase);
      else if (cam.dolly) ctx.camera.dolly(cam.dolly.from, cam.dolly.to, t.phase, cam.dolly);
      const hdr = graph.texture('hdr');
      const bg = doc.background ?? [0, 0, 0];
      let cleared = false;
      // fields first (their textures are inputs), then particles, then draws
      for (const name of state.order) {
        const { sys, spec, type } = state.systems[name];
        if (type === 'fluid') { sys.step(graph, { dt: t.dt, ...resolveParams(spec.step ?? {}, t.params) }); }
        else if (type === 'reaction' || type === 'automaton') sys.step(graph, resolveParams(spec.step ?? {}, t.params));
      }
      const deposits = {};
      for (const name of state.order) {
        const { sys, spec, type } = state.systems[name];
        if (type !== 'particles') continue;
        // live values: rule and emitter numbers that reference "$param"
        for (const r of spec.rules ?? []) { const live = liveValues(r, t.params); if (live) sys.rule(r.id ?? r.rule, live); }
        (spec.emitters ?? []).forEach((em, i) => { const live = liveValues(em, t.params); if (live) sys.rule(em.id ?? `emitter${i}`, live); });
        if (spec.params) sys.set(resolveParams(spec.params, t.params));
        if (spec.emit && t.frame === 0) sys.emit(spec.emit);   // a one-time population; continuous flow is an emitter's `rate`
        // this frame's texture of every referenced field (ping-pong fields change every frame)
        for (const [rn, target] of Object.entries(sys._docRefs ?? {})) sys.resources[rn] = fieldHandle(state.systems[target], graph);
        sys.step(graph, { dt: t.dt, frame: t.frame });
        const into = spec.draw?.into ?? 'hdr';
        if (into === 'hdr') {
          graph.pass(`${name}: draw`, { color: [{ handle: hdr, load: cleared ? 'load' : 'clear', clear: { r: bg[0], g: bg[1], b: bg[2], a: 1 } }] }, (pass) => sys.draw(pass));
          cleared = true;
        }
        if (spec.deposit) {
          const dep = (deposits[spec.deposit] ??= graph.texture(`${spec.deposit}: deposit`));
          graph.pass(`${name}: deposit`, { color: [{ handle: dep, load: deposits[spec.deposit + ':used'] ? 'load' : 'clear', clear: { r: 0, g: 0, b: 0, a: 0 } }] }, (pass) => sys.draw(pass));
          deposits[spec.deposit + ':used'] = true;
        }
      }
      if (!cleared) graph.pass('clear', { color: [{ handle: hdr, clear: { r: bg[0], g: bg[1], b: bg[2], a: 1 } }] }, () => {});
      let cur = hdr;
      for (const name of state.order) {
        const { sys, spec, type } = state.systems[name];
        if (type === 'trailField') { const out = sys.diffuse(graph, { ...resolveParams(spec, t.params), deposit: deposits[name] }); if (spec.show !== false) cur = out; }
      }
      if (doc.post?.length) cur = post.chain(graph, cur, doc.post.map((step) => (Array.isArray(step) ? [step[0], resolveParams(step[1] ?? {}, t.params)] : step)));
      post.display(graph, cur, { tonemap: 'agx', exposure: 1, ...resolveParams(doc.display ?? {}, t.params) });
    },
  });
}

export async function runDocument(doc, opts) { return runPiece(pieceFromDocument(doc), opts); }

// the persistent texture of a field system (for the particle layout) and its handle this frame
function fieldTexture({ sys, type }) {
  if (type === 'trailField') return sys.prev;
  if (type === 'fluid') return sys.velocityTexture;
  if (type === 'reaction' || type === 'automaton') return sys.texture;
  throw new Error(`document: a "${type}" system cannot be a particle resource`);
}
function fieldHandle({ sys, type }, graph) {
  if (type === 'trailField') return sys.read(graph);
  if (type === 'fluid') return sys.use(graph).velocity;
  return sys.use(graph);
}

export { resolveParams, paramValue, liveValues, parsePath, getPath, setPath, derive, listPaths } from './paths.js';
