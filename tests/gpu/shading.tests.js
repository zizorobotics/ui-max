// lit materials, text textures, anti-aliasing, the post chain. Every name carries "shading" so
// `node tools/test-gpu.mjs --filter shading` runs the whole module.
import { engine, assert, near, pixel, texel } from './harness.js';

const scene = (e, g, out, fs) => g.pass('scene', { color: [{ handle: out, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => {
  const p = e.shaders.fullscreen({ label: 'scene', targets: [out.format ?? out.desc?.format], layouts: [], fs });
  pass.setPipeline(p); pass.draw(3);
});
// submit a frame that only reads `tex` back (8-bit)
async function readTexture(e, tex) {
  const g = e.beginFrame({ frame: 0, time: 0 });
  const rb = e.readback(tex);
  g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
  e.endFrame(g);
  return rb;
}

export const tests = {
  async 'shading: a key light at +X lights the +X side; intensity 0 leaves the emissive colour'() {
    const e = await engine(64, 64);
    const { Mesh, primitives, Camera, Texture } = await import('../../lib/engine/index.js');
    const { litPipeline, lights } = await import('../../lib/engine/shading.js');
    const mesh = new Mesh(e, { label: 'sphere', ...primitives.sphere(1, 48, 24) });
    const cam = new Camera({ fov: 40 }); cam.lookAt([0, 0, 5], [0, 0, 0]);
    const out = new Texture(e, { label: 'lit-out', width: 64, height: 64, format: 'rgba16float' });
    const lit = litPipeline(e, { material: { albedo: [1, 1, 1], roughness: 0.6 }, lights: [lights.key([5, 0, 2], [1, 1, 1], 30)] });
    const render = async (over) => {
      const g = e.beginFrame({ frame: 0, time: 0 }, cam);
      const h = g.import('out', out);
      g.pass('scene', { color: [{ handle: h, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: g.depthTexture('z') } }, (pass) => lit.draw(pass, mesh, 1, over));
      const rb = e.readback(out, { raw: true }); e.endFrame(g); return rb;
    };
    const a = await render();
    await e.shaders.check();
    const right = texel(a, 32 + 16, 32), left = texel(a, 32 - 16, 32), centre = texel(a, 32, 32);
    assert(right[0] > 0.08 && right[0] > left[0] * 4, `+X side ${right[0].toFixed(3)} should be far brighter than −X side ${left[0].toFixed(3)}`);
    assert(left[0] < 1e-3, `the −X side faces away from the only light, expected 0, got ${left[0]}`);
    assert(Number.isFinite(centre[0]) && centre[0] >= 0, 'finite colour at the centre');
    const b = await render({ lights: [lights.key([5, 0, 2], [1, 1, 1], 0)], material: { emissive: [0.2, 0.4, 0.6] } });
    const c = texel(b, 32, 32);
    assert(near(c[0], 0.2, 2e-3) && near(c[1], 0.4, 2e-3) && near(c[2], 0.6, 2e-3), `expected the emissive (0.2, 0.4, 0.6), got ${c.slice(0, 3).map((v) => v.toFixed(4))}`);
    assert(e.stats.draws === 1, 'one draw per frame, got ' + e.stats.draws);
    // a sun from +X: no falloff, so the +X side reads about albedo × intensity × n·l
    const s = await render({ lights: [lights.sun([1, 0, 0.4], [1, 1, 1], 1)] });
    const sr = texel(s, 32 + 16, 32), sl = texel(s, 32 - 16, 32);
    assert(sr[0] > 0.5 && sr[0] < 1.2 && sl[0] < 1e-3, `sun: +X ${sr[0].toFixed(3)} (≈0.6–1.0), −X ${sl[0].toFixed(3)} (0)`);
    // a spot aimed at the sphere lights it; the same spot aimed away leaves it dark
    const on = texel(await render({ lights: [lights.spot([5, 0, 2], [0, 0, 0], [1, 1, 1], 30, 25)] }), 32 + 16, 32)[0];
    const off = texel(await render({ lights: [lights.spot([5, 0, 2], [5, 30, 2], [1, 1, 1], 30, 25)] }), 32 + 16, 32)[0];
    assert(on > 0.05 && off < 1e-3, `spot aimed at the sphere ${on.toFixed(3)}, aimed away ${off.toFixed(3)}`);
  },

  async 'shading: normals survive a non-uniform scale (flattened sphere, cofactor matrix) and faces wind outward'() {
    const e = await engine(128, 128);
    const { Mesh, InstanceBuffer, primitives, Camera, mat4 } = await import('../../lib/engine/index.js');
    const { litPipeline } = await import('../../lib/engine/shading.js');
    const mesh = new Mesh(e, { label: 'sphere', ...primitives.sphere(1, 64, 32) });
    const inst = new InstanceBuffer(e, 1); inst.set(0, mat4.scaling(mat4.create(), [1, 0.2, 1]), [1, 1, 1, 1]); inst.upload();
    const cam = new Camera({ fov: 30 }); cam.lookAt([0, 0, 5], [0, 0, 0]);
    // normals as colour, back faces culled: the picture shows both the transform and the winding
    const lit = litPipeline(e, { label: 'normals', targets: [e.canvasFormat], cull: 'back', fs: `@fragment fn fs(i: VOut) -> @location(0) vec4f { return vec4f(safe_nrm(i.nrm) * 0.5 + 0.5, 1.0); }` });
    const g = e.beginFrame({ frame: 0, time: 0 }, cam);
    g.pass('scene', { color: [{ handle: g.canvas, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: g.depthTexture('z') } }, (pass) => lit.draw(pass, mesh, inst));
    const rb = e.readback(); e.endFrame(g);
    await e.shaders.check();
    const px = await rb;
    const centre = pixel(px, 64, 64);
    assert(centre[2] > 230, `the centre faces the camera (+Z → blue ≈ 255) when the outside is what we see, got ${centre}`);
    let top = -1; for (let y = 0; y < 64; y++) if (pixel(px, 64, y)[2] > 0 || pixel(px, 64, y)[1] > 0) { top = y; break; }
    assert(top > 40 && top < 64, 'the flattened sphere should span about ±10 rows around the centre, top row ' + top);
    const flank = pixel(px, 64, top + 3);
    // with the model matrix applied to the normal the flank would be mostly +Z (blue); the cofactor keeps it +Y (green)
    assert(flank[1] > 215 && flank[2] < 190, `flank normal should be ≈ +Y, got rgb ${flank.slice(0, 3)} (green ≥ 215, blue < 190 expected)`);
  },

  async 'shading/mesh: new primitives are well-formed, unit normals, every triangle wound outward'() {
    const { primitives } = await import('../../lib/engine/mesh.js');
    const path = Array.from({ length: 24 }, (_, i) => [i / 23 * 2 - 1, Math.sin(i / 23 * Math.PI * 2) * 0.3, Math.cos(i / 23 * 3) * 0.2]);
    const geoms = { cylinder: primitives.cylinder(0.5, 1, 24), cone: primitives.cone(0.5, 1, 24), icosphere: primitives.icosphere(1, 3), tube: primitives.tube(path, 0.08, 10),
      taperedTube: primitives.tube(new Float32Array(path.flat()), (t) => 0.05 + 0.1 * Math.sin(t * Math.PI), 6),
      loop: primitives.tube(Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return [Math.cos(a), Math.sin(a) * 0.7, 0.25 * Math.sin(a * 3)]; }), 0.05, 6, { closed: true }),
      sphere: primitives.sphere(1, 32, 16), torus: primitives.torus(1, 0.3, 24, 12), torusKnot: primitives.torusKnot(2, 3, 1, 0.2, 64, 8), box: primitives.box() };
    for (const [name, gm] of Object.entries(geoms)) {
      const n = gm.positions.length / 3;
      assert(n > 0 && gm.indices.length % 3 === 0, `${name}: ${n} verts, ${gm.indices.length} indices`);
      for (const ix of gm.indices) assert(ix < n, `${name}: index ${ix} out of range (${n})`);
      let bad = 0;
      for (let i = 0; i < n; i++) if (!near(Math.hypot(gm.normals[i * 3], gm.normals[i * 3 + 1], gm.normals[i * 3 + 2]), 1, 1e-3)) bad++;
      assert(bad === 0, `${name}: ${bad} normals are not unit length`);
      // geometric face normal against the vertex normals: positive means counter-clockwise from outside
      let inward = 0, degenerate = 0;
      for (let t = 0; t < gm.indices.length; t += 3) {
        const [a, b, c] = [gm.indices[t], gm.indices[t + 1], gm.indices[t + 2]].map((k) => [gm.positions[k * 3], gm.positions[k * 3 + 1], gm.positions[k * 3 + 2]]);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const fn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const nn = [0, 1, 2].map((k) => gm.normals[gm.indices[t] * 3 + k] + gm.normals[gm.indices[t + 1] * 3 + k] + gm.normals[gm.indices[t + 2] * 3 + k]);
        const d = fn[0] * nn[0] + fn[1] * nn[1] + fn[2] * nn[2];
        if (Math.hypot(...fn) < 1e-12) degenerate++; else if (d < 0) inward++;
      }
      assert(inward === 0, `${name}: ${inward} of ${gm.indices.length / 3} triangles are wound inward`);
      assert(degenerate < gm.indices.length / 3 * 0.1, `${name}: ${degenerate} degenerate triangles`);
    }
    assert(geoms.tube.positions.length / 3 === 24 * 11 + 2 * 12, 'tube vertex count: rings + caps');
  },

  async 'shading/text: textTexture has ink for "AB" and none for "", upload() re-renders, glyphAtlas has one cell per char'() {
    const e = await engine(16, 16);
    const { textTexture, glyphAtlas } = await import('../../lib/engine/text.js');
    const ink = (rb) => { let n = 0, full = 0; for (let i = 3; i < rb.data.length; i += 4) { if (rb.data[i] > 0) n++; if (rb.data[i] === 255) full++; } return { n, full }; };
    const t = textTexture(e, { text: 'AB', font: '700 40px sans-serif', color: '#fff' });
    assert(t.width > 10 && t.height > 10 && t.lines.length === 1, `size ${t.width}x${t.height}`);
    const a = ink(await readTexture(e, t.texture));
    assert(a.n > 50 && a.full > 10, `"AB" should leave ink, got ${a.n} covered / ${a.full} solid pixels`);
    const empty = textTexture(e, { text: '', font: '700 40px sans-serif' });
    assert(ink(await readTexture(e, empty.texture)).n === 0, 'an empty string leaves no ink');
    t.upload('');
    assert(ink(await readTexture(e, t.texture)).n === 0, 'upload("") clears the texture');
    t.upload('A\nB');
    assert(t.lines.length === 2 && ink(await readTexture(e, t.texture)).n > 50, 'multi-line re-render');
    const hard = textTexture(e, { text: 'X', font: '700 24px sans-serif', pixelated: true });
    const h = ink(await readTexture(e, hard.texture));
    assert(h.n > 0 && h.n === h.full, `pixelated text is 1-bit: ${h.n} covered, ${h.full} solid`);
    const atlas = glyphAtlas(e, { font: '400 24px monospace', chars: ' .:-=+*#%@' });
    assert(atlas.count === 10 && atlas.cols * atlas.rows >= 10 && atlas.cell.width > 4 && atlas.cell.height > 4, `atlas ${atlas.cols}x${atlas.rows} cells of ${atlas.cell.width}x${atlas.cell.height}`);
    assert(atlas.index('@') === 9 && atlas.index(' ') === 0, 'index() maps chars to cells');
    assert(/fn atlas_uv\(index: u32, uv: vec2f\) -> vec2f/.test(atlas.wgsl), 'atlas wgsl helper');
    const rb = await readTexture(e, atlas.texture);
    const cellInk = (i) => { const [u0, v0, u1, v1] = atlas.uv(i); let n = 0; for (let y = Math.floor(v0 * rb.height); y < v1 * rb.height; y++) for (let x = Math.floor(u0 * rb.width); x < u1 * rb.width; x++) if (pixel(rb, x, y)[3] > 0) n++; return n; };
    assert(cellInk(9) > 10 && cellInk(0) === 0, `'@' cell ink ${cellInk(9)}, ' ' cell ink ${cellInk(0)}`);
  },

  async 'shading/post: chain equals the hand-built blur → tone (pixel-exact)'() {
    const e = await engine(64, 64);
    const post = await import('../../lib/engine/post.js');
    const fs = `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let sq = step(abs(i.uv.x - 0.5), 0.1) * step(abs(i.uv.y - 0.5), 0.1); return vec4f(i.uv.x * 0.6 + sq * 3.0, i.uv.y * 0.4, 0.2 + sq, 1.0); }`;
    const render = async (byHand) => {
      const g = e.beginFrame({ frame: 4, time: 0.1, seed: 2 });
      const hdr = g.texture('hdr');
      scene(e, g, hdr, fs);
      const out = byHand ? post.tone(g, post.blur(g, hdr, { radius: 2 }), { exposure: 1.3, contrast: 1.2 }) : post.chain(g, hdr, [['blur', { radius: 2 }], ['tone', { exposure: 1.3, contrast: 1.2 }]]);
      post.display(g, out, { tonemap: 'none', dither: 0 });
      const rb = e.readback(); e.endFrame(g); return (await rb).data;
    };
    const a = await render(false), b = await render(true);
    await e.shaders.check();
    let diff = 0, lit = 0; for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) diff++; if (a[i] > 0) lit++; }
    assert(lit > 1000, 'the scene should not be black');
    assert(diff === 0, `chain and hand-built differ in ${diff} bytes`);
    let threw = null; try { post.chain(e.beginFrame({ frame: 0, time: 0 }), null, [['nope']]); } catch (err) { threw = err; }
    assert(threw && /unknown effect "nope"/.test(threw.message), 'unknown step names are reported: ' + threw?.message);
  },

  async 'shading/post: fxaa puts intermediate values along a hard diagonal edge'() {
    const e = await engine(64, 64);
    const post = await import('../../lib/engine/post.js');
    const fs = `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(vec3f(step(i.uv.x, i.uv.y)), 1.0); }`;
    const render = async (quality) => {
      const g = e.beginFrame({ frame: 0, time: 0 });
      const hdr = g.texture('hdr');
      scene(e, g, hdr, fs);
      post.display(g, quality ? post.fxaa(g, hdr, { quality }) : hdr, { tonemap: 'none', dither: 0 });
      const rb = e.readback(); e.endFrame(g);
      const d = (await rb).data; let mid = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 16 && d[i] < 240) mid++;
      return mid;
    };
    const raw = await render(null), q = await render('quality'), c = await render('console'), x = await render('extreme');
    await e.shaders.check();
    assert(raw === 0, 'the raw edge has no intermediate values, found ' + raw);
    assert(q > 20 && c > 20 && x > 20, `fxaa should soften the diagonal: quality ${q}, console ${c}, extreme ${x} intermediate pixels`);
    assert(q < 64 * 8 && c < 64 * 8, 'fxaa should only touch the edge');
  },

  async 'shading/post: every new effect, the text passes and LIT_WGSL compile and run'() {
    const e = await engine(64, 64);
    const post = await import('../../lib/engine/post.js');
    const { textTexture, glyphAtlas, asciiPass, textOverlay, TEXT_WGSL } = await import('../../lib/engine/text.js');
    const { LIT_WGSL, lights, lightsParams, LIGHTS_PACK, MATERIAL_PACK, litPipeline } = await import('../../lib/engine/shading.js');
    const { Mesh, primitives, Camera } = await import('../../lib/engine/index.js');
    assert(LIGHTS_PACK.size === 256 && MATERIAL_PACK.size === 32, `packed sizes ${LIGHTS_PACK.size} ${MATERIAL_PACK.size}`);
    const rig = lights.studio();
    const lp = lightsParams(rig);
    assert(rig.length === 4 && lp.count === 3 && lp.sky[0] > 0 && lp.l0int > 0, `studio rig packs as 3 lights + sky: ${JSON.stringify(lp).slice(0, 80)}`);
    assert(/struct Lights \{ count: f32, ambient: vec3f, sky: vec3f, ground: vec3f, l0pos: vec3f, l0kind: f32/.test(LIT_WGSL), 'Lights struct layout');
    e.shaders.module(`#include <math>\n#include <color>\n${LIT_WGSL}\n${TEXT_WGSL}\n@compute @workgroup_size(1) fn main() {}`, 'lit-standalone');
    const txt = textTexture(e, { text: 'Hi', font: '700 32px sans-serif' });
    const atlas = glyphAtlas(e, { font: '400 16px monospace' });
    const quad = new Mesh(e, { label: 'quad', ...primitives.quad() });
    const cam = new Camera({ fov: 40 }); cam.lookAt([0, 0, 3], [0, 0, 0]);
    // a text texture on a lit quad: `textures` bind by name, text_sample linearises
    const lit = litPipeline(e, { label: 'text-quad', textures: { txt: txt.texture }, extra: TEXT_WGSL, cull: 'none', depth: false,
      fs: `@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f { let t = text_sample(txt, linear, i.uv); return vec4f(lit(i, front) * t.a + t.rgb * 0.5, 1.0); }` });
    const g = e.beginFrame({ frame: 7, time: 0.3, seed: 5 }, cam);
    const hdr = g.texture('hdr');
    scene(e, g, hdr, `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(i.uv.x, i.uv.y, 0.5 + 0.5 * sin(i.uv.x * 40.0), 1.0); }`);
    g.pass('quad', { color: [{ handle: hdr, load: 'load' }] }, (pass) => lit.draw(pass, quad));
    let cur = post.chain(g, hdr, [['fxaa'], ['fxaa', { quality: 'console' }], ['fxaa', { quality: 'extreme' }], ['grade', { lift: 0.02, gamma: 1.1, gain: [1.1, 1, 0.9], saturation: 1.2, hueShift: 20, temperature: 0.3, contrast: 1.1 }],
      ['sharpen', { amount: 0.6 }], ['pixelate', { size: 4 }], ['pixelate', { size: 6, shape: 'circle' }], ['posterize', { levels: 5 }], ['threshold', { level: 0.4, soft: 0.1 }],
      ['scanlines', { period: 3, strength: 0.4, phase: 0.2 }], ['vhs', { wobble: 1, noise: 0.6, bleed: 4, tracking: 0.5, seed: 3 }], ['glitch', { blocks: 16, shift: 0.1, seed: 1, amount: 0.5 }], (gr, s) => post.blur(gr, s, { radius: 1 })]);
    cur = asciiPass(g, cur, atlas, { cell: 8 });
    cur = textOverlay(g, cur, txt, { pos: [0.5, 0.5], height: 0.3 });
    post.display(g, cur, { tonemap: 'agx' });
    const rb = e.readback(); e.endFrame(g);
    await e.shaders.check();
    const px = await rb;
    let finite = 0; for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3] === 255) finite++;
    assert(finite === 64 * 64, 'every pixel written');
  },
};
