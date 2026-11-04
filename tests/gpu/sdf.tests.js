// SDF kit: raymarching (camera rays, reversed-Z depth, lighting), the WGSL library, baked distance textures
import { engine, assert, near, texel } from './harness.js';
import { Texture, TextureUsage as T, Buffer, BufferUsage as B, Camera, primitives } from '../../lib/engine/index.js';
import { sdfPass, bakeSDF, SDF_WGSL, SDF_MARCH_WGSL } from '../../lib/engine/sdf.js';

const persistent = (e, label, format, w = 64, h = 64) => new Texture(e, { label, width: w, height: h, format, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC });
// read a persistent texture in a frame of its own (a readback resolves after that frame's submit)
async function readTex(e, tex) {
  const g = e.beginFrame({ frame: 99, time: 0 }, null, { offscreen: true });
  const rb = e.readback(tex, { raw: true });
  g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
  e.endFrame(g);
  return rb;
}
// a depth32float readback is raw bytes (4 per texel) today; decode floats either way
function depthAt(rb, x, y) {
  const i = y * rb.width + x;
  if (rb.data instanceof Float32Array) return rb.data.length === rb.width * rb.height ? rb.data[i] : rb.data[i * 4];
  return new DataView(rb.data.buffer, rb.data.byteOffset, rb.data.byteLength).getFloat32(i * 4, true);
}
const SPHERE = 'fn map(p: vec3f) -> vec2f { return vec2f(sd_sphere(p, 1.0), 1.0); }';
function camera() { const cam = new Camera({ fov: 45, near: 0.05 }); cam.lookAt([0, 0, 3], [0, 0, 0]); return cam; }

export const tests = {
  async 'sdf: a unit sphere seen from z = 3 hits the centre at t = 2 with reversed-Z depth, misses the corner'() {
    const e = await engine(64, 64);
    const col = persistent(e, 'col', 'rgba16float'), z = persistent(e, 'z', 'depth32float');
    const g = e.beginFrame({ frame: 0, time: 0 }, camera(), { offscreen: true });
    sdfPass(g, { name: 'sphere', out: g.import('col', col), depth: g.import('z', z), scene: SPHERE, debug: 't' });
    e.endFrame(g);
    await e.shaders.check();
    const zb = await readTex(e, z), cb = await readTex(e, col);
    const dc = depthAt(zb, 32, 32), dk = depthAt(zb, 0, 0);
    assert(dc > 0, 'centre depth should be > 0, got ' + dc);
    assert(near(dc, 0.05 / 2, 2e-3), 'reversed-Z depth of the hit should be near / dist = 0.025, got ' + dc);
    assert(dk === 0, 'the corner misses: depth should stay at the clear value 0, got ' + dk);
    const t = texel(cb, 32, 32)[0], miss = texel(cb, 0, 0);
    assert(near(t, 2.0, 1e-2), 'hit distance should be 2.0, got ' + t);
    assert(miss[0] === 0 && miss[3] === 0, 'a miss should leave the transparent clear colour, got ' + Array.from(miss));
  },

  async 'sdf: a sphere lit from +X is brighter on its +X side'() {
    const e = await engine(64, 64);
    const col = persistent(e, 'col', 'rgba16float');
    const g = e.beginFrame({ frame: 0, time: 0 }, camera(), { offscreen: true });
    sdfPass(g, { name: 'lit', out: g.import('col', col), scene: SPHERE, lights: [{ pos: [6, 0, 3], color: [1, 1, 1], intensity: 40 }], ambient: [0.01, 0.01, 0.01] });
    e.endFrame(g);
    await e.shaders.check();
    const cb = await readTex(e, col);
    const px = texel(cb, 48, 32)[0], nx = texel(cb, 16, 32)[0];
    assert(Number.isFinite(px) && Number.isFinite(nx), `non-finite colour ${px} ${nx}`);
    assert(px > 0.05 && px > nx * 2, `the +X side (${px.toFixed(3)}) should be clearly brighter than the -X side (${nx.toFixed(3)})`);
  },

  async 'sdf: every library function compiles'() {
    const e = await engine(8, 8);
    e.shaders.module(`${SDF_WGSL}\n${SPHERE}\n${SDF_MARCH_WGSL}
@group(0) @binding(0) var vol: texture_3d<f32>; @group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main() {
  let p = vec3f(0.3, 0.2, 0.1); let q = vec2f(0.3, 0.2); var s = 0.0;
  s += sd_sphere(p, 1.0) + sd_box(p, vec3f(1.0)) + sd_round_box(p, vec3f(1.0), 0.1) + sd_box_frame(p, vec3f(1.0), 0.1);
  s += sd_torus(p, 1.0, 0.3) + sd_capped_torus(p, 1.0, 0.3, 1.0) + sd_capsule(p, vec3f(0.0), vec3f(0.0, 1.0, 0.0), 0.2);
  s += sd_cylinder(p, 1.0, 0.5) + sd_capped_cone(p, 1.0, 0.5, 0.2) + sd_cone(p, 0.5, 1.0) + sd_cut_sphere(p, 1.0, 0.2);
  s += sd_plane(p, vec3f(0.0, 1.0, 0.0), 0.5) + sd_ellipsoid(p, vec3f(1.0, 0.5, 0.7)) + sd_octahedron(p, 1.0) + sd_hex_prism(p, vec2f(0.5, 1.0)) + sd_link(p, 0.5, 0.4, 0.1);
  s += sd2_circle(q, 1.0) + sd2_box(q, vec2f(1.0)) + sd2_segment(q, vec2f(0.0), vec2f(1.0)) + sd2_ngon(q, 1.0, 6.0);
  s += op_extrude(sd2_circle(q, 1.0), p.z, 0.5) + sd2_circle(op_revolve(p, 1.0), 0.2);
  s += op_union(s, 1.0) + op_intersect(s, 1.0) + op_subtract(s, 1.0) + op_smooth_union(s, 1.0, 0.2) + op_smooth_subtract(s, 1.0, 0.2) + op_smooth_intersect(s, 1.0, 0.2);
  s += op_round(s, 0.1) + op_onion(s, 0.1) + op_displace(s, p, 0.1, 2.0) + op_displace_fbm(s, p, 0.1, 2.0, 3);
  s += sd_sphere(op_elongate(p, vec3f(0.2)), 1.0) + sd_sphere(op_repeat(p, vec3f(2.0)), 1.0) + sd_sphere(op_repeat_limited(p, vec3f(2.0), vec3f(1.0)), 1.0);
  s += sd_sphere(op_twist(p, 1.0), 1.0) + sd_sphere(op_bend(p, 1.0), 1.0) + sd_sphere(op_mirror(p, vec3f(1.0, 0.0, 0.0)), 1.0) + sd_sphere(op_sym(p, vec3f(1.0, 0.0, 0.0)), 1.0);
  s += sd_sphere(rot_x(p, 1.0), 1.0) + sd_sphere(rot_y(p, 1.0), 1.0) + sd_sphere(rot_z(p, 1.0), 1.0);
  let a = vec2f(s, 1.0); let b = vec2f(0.5, 2.0);
  s += op_u2(a, b).x + op_i2(a, b).y + op_s2(a, b).x + op_smooth_u2(a, b, 0.1).x + op_smooth_i2(a, b, 0.1).y + op_smooth_s2(a, b, 0.1).x;
  s += sdf_tex(vol, samp, p, vec3f(-1.0), vec3f(1.0));
  let m = sdf_march(vec3f(0.0, 0.0, 3.0), vec3f(0.0, 0.0, -1.0), 10.0, 64, 1e-3);
  let n = sdf_normal(p) + sdf_normal_h(p, 1e-3);
  s += m.x + m.y + n.y + sdf_ao(p, n, 5, 0.3) + sdf_soft_shadow(p, n, 0.01, 5.0, 16.0) + sdf_march_ex(p, n, 10.0, 32, 1e-3, 0.8).z;
  out[0] = s;
}`, 'sdf-all');
    await e.shaders.check();
  },

  async 'bake: a unit box at 32³ reads -0.5 at the centre and +0.5 one unit out, through read() and sdf_tex()'() {
    const e = await engine(8, 8);
    const box = primitives.box(1, 1, 1);
    const r = await bakeSDF(e, { positions: box.positions, indices: box.indices, resolution: 32, bounds: { min: [-1.5, -1.5, -1.5], max: [1.5, 1.5, 1.5] }, label: 'box' });
    await e.shaders.check();
    assert(r.texture.desc.dimension === '3d' && r.texture.format === 'r16float' && r.resolution.join() === '32,32,32', 'expected a 32³ r16float 3D texture');
    const vol = await r.read();
    const at = (x, y, z) => { const i = [x, y, z].map((v, k) => Math.min(31, Math.floor((v - r.bounds.min[k]) / r.voxel[k]))); return vol[(i[2] * 32 + i[1]) * 32 + i[0]]; };
    const centre = at(0, 0, 0), outside = at(1, 0, 0);
    assert(near(centre, -0.5, 0.08), 'centre voxel should be about -0.5 (inside), got ' + centre);
    assert(near(outside, 0.5, 0.08), 'the voxel at (1, 0, 0) should be about +0.5, got ' + outside);
    let nan = 0; for (let i = 0; i < vol.length; i++) if (vol[i] !== vol[i]) nan++;
    assert(nan === 0, nan + ' NaN voxels');
    // and through the sampler, at the exact points
    const out = new Buffer(e, { label: 'probe', size: 16, usage: B.STORAGE | B.COPY_SRC });
    const layout = e.layouts.get([{ texture: 'float', dim: '3d' }, { sampler: 'filtering' }, { buffer: 'storage' }]);
    const g = e.beginFrame({ frame: 0, time: 0 });
    g.compute('probe', { sideEffects: true }, (pass) => {
      const p = e.shaders.computePipeline({ label: 'sdf-probe', layouts: [layout], src: `${SDF_WGSL}
@group(0) @binding(0) var vol: texture_3d<f32>; @group(0) @binding(1) var samp: sampler; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main() {
  let bmin = vec3f(-1.5); let bmax = vec3f(1.5);
  out[0] = sdf_tex(vol, samp, vec3f(0.0), bmin, bmax);
  out[1] = sdf_tex(vol, samp, vec3f(1.0, 0.0, 0.0), bmin, bmax);
  out[2] = sdf_tex(vol, samp, vec3f(0.0, 0.5, 0.0), bmin, bmax);     // on the surface
  out[3] = sdf_tex(vol, samp, vec3f(5.0, 0.0, 0.0), bmin, bmax);     // outside the bounds: the box distance
}` });
      pass.setPipeline(p); pass.setBindGroup(0, g.bindGroup(layout, [r.texture, e.samplers.linear, out])); pass.dispatchWorkgroups(1);
    });
    e.endFrame(g);
    await e.shaders.check();
    const v = new Float32Array(await out.read());
    assert(near(v[0], -0.5, 0.08) && near(v[1], 0.5, 0.08), `sdf_tex: centre ${v[0]}, (1,0,0) ${v[1]}`);
    assert(Math.abs(v[2]) < 0.08, 'on the surface sdf_tex should be about 0, got ' + v[2]);
    assert(near(v[3], 3.5, 1e-3), 'outside the bounds sdf_tex should return the box distance 3.5, got ' + v[3]);
    // and marched through sdfPass with the volume bound as a resource: from z = 3 the box's front face (z = 0.5) is hit at t = 2.5
    const col = persistent(e, 'col', 'rgba16float');
    const g2 = e.beginFrame({ frame: 1, time: 0 }, camera(), { offscreen: true, width: 64, height: 64 });
    sdfPass(g2, { name: 'baked', out: g2.import('col', col), resources: { vol: r.texture }, debug: 't',
      scene: 'fn map(p: vec3f) -> vec2f { return vec2f(sdf_tex(vol, linear, p, vec3f(-1.5), vec3f(1.5)), 1.0); }' });
    e.endFrame(g2);
    await e.shaders.check();
    const t = texel(await readTex(e, col), 32, 32)[0];
    assert(near(t, 2.5, 0.08), 'through sdfPass the baked box face should be hit at t = 2.5, got ' + t);
    r.destroy();
  },
};
