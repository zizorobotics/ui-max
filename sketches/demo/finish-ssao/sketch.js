// ssao on the scene calibration F asked for (op & warp, arena-2886122): a cube lattice of short, fat, glossy capsules
// turned by a curl-noise flow. Without occlusion F's short capsules read as "a white box, because nothing darkened the
// gaps"; with ssao the gaps, the contacts between capsules and the lattice's inside go dark and the layers separate.
// Capture both: --param ao=0 and --param ao=1 (strength). Refuses colour, bloom and grain, like F's piece.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { litPipeline, lights } from '../../../lib/engine/shading.js';
import { ssao } from '../../../lib/engine/looks.js';   // post.ssao once it is registered in post.js

const DEG = Math.PI / 180;

// a capsule along +Y: hemispheres of radius r on a cylinder of half-length hl, exact normals
function capsule(r, hl, seg = 20, cap = 8) {
  const P = [], N = [], UV = [], I = [], rings = [];
  for (let k = 0; k <= cap; k++) { const a = (k / cap) * Math.PI / 2; rings.push([hl + r * Math.cos(a), Math.cos(a), Math.sin(a)]); }
  for (let k = 0; k <= cap; k++) { const a = Math.PI / 2 + (k / cap) * Math.PI / 2; rings.push([-hl + r * Math.cos(a), Math.cos(a), Math.sin(a)]); }
  rings.forEach(([y, ny, s], i) => {
    for (let j = 0; j <= seg; j++) { const t = (j / seg) * Math.PI * 2, nx = Math.cos(t) * s, nz = Math.sin(t) * s; P.push(nx * r, y, nz * r); N.push(nx, ny, nz); UV.push(j / seg, i / (rings.length - 1)); }
  });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV), indices: new Uint32Array(I) };
}

const piece = definePiece({
  name: 'finish-ssao', width: 512, height: 512, fps: 20, loop: 60, seed: 4,
  seekable: true,
  params: {
    ao: { value: 1, min: 0, max: 2, step: 0.05 },             // ssao strength (0 = off)
    radius: { value: 0.3, min: 0.02, max: 1, step: 0.01 },    // ssao radius, world units (a cell is 0.22)
    n: { value: 10, min: 4, max: 16, step: 1 },               // lattice points per side (set once)
    scale: { value: 0.55, min: 0.1, max: 3, step: 0.01 },
    drift: { value: 0.35, min: 0, max: 2, step: 0.01 },
    yaw: { value: -28, min: -180, max: 180, step: 1 },
    elevation: { value: 14, min: -60, max: 60, step: 1 },
    exposure: { value: 0.9, min: 0.2, max: 3, step: 0.05 },
  },

  setup(ctx) {
    const N = Math.round(ctx.params.n), cell = 2 / (N - 1);
    const mesh = ctx.mesh(capsule(0.36 * cell, 0.5 * cell), { label: 'capsule' });
    const inst = ctx.instances(N * N * N, 'lattice');
    const lit = litPipeline(ctx.engine, { label: 'lattice', material: { albedo: [1, 1, 1], roughness: 0.25, metallic: 0 }, lights: rig() });
    ctx.camera.fov = 30;
    return { N, cell, mesh, inst, lit, m: new Float32Array(16) };
  },

  frame(graph, ctx, t, st) {
    const P = t.params, { N, cell, m } = st;
    const yaw = (P.yaw - 10 * t.phase) * DEG, el = P.elevation * DEG, d = 11.5;
    ctx.camera.lookAt([d * Math.cos(el) * Math.sin(yaw), d * Math.sin(el), d * Math.cos(el) * Math.cos(yaw)], [0, 0, 0]);
    // the curl of a noise potential, drifting over the loop: each capsule lies along it
    const nz = ctx.noise.noise3, s = P.scale, w = P.drift * t.phase, e = 0.02;
    const psi = (k, x, y, z) => nz(x * s + k * 31.7 + w, y * s - k * 17.3, z * s + k * 7.9 - w * 0.6);
    let i = 0;
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) for (let c = 0; c < N; c++) {
      const x = -1 + a * cell, y = -1 + b * cell, z = -1 + c * cell;
      let vx = (psi(2, x, y + e, z) - psi(2, x, y - e, z)) - (psi(1, x, y, z + e) - psi(1, x, y, z - e));
      let vy = (psi(0, x, y, z + e) - psi(0, x, y, z - e)) - (psi(2, x + e, y, z) - psi(2, x - e, y, z));
      let vz = ((psi(1, x + e, y, z) - psi(1, x - e, y, z)) - (psi(0, x, y + e, z) - psi(0, x, y - e, z))) * 0.35;
      const vl = Math.hypot(vx, vy, vz) || 1; vx /= vl; vy /= vl; vz /= vl;
      // a frame round the flow: the capsule's Y axis follows it
      let ax = vy, ay = -vx, az = 0;
      if (ax * ax + ay * ay < 1e-6) { ax = 0; ay = vz; az = -vy; }
      const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
      const bx = ay * vz - az * vy, by = az * vx - ax * vz, bz = ax * vy - ay * vx;
      m.set([ax, ay, az, 0, vx, vy, vz, 0, bx, by, bz, 0, x, y, z, 1]);
      st.inst.set(i++, m, [0.5, 0.5, 0.5, 1]);
    }
    st.inst.upload(i);
    const hdr = graph.texture('hdr');
    graph.pass('lattice', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: graph.depthTexture('z') } },
      (pass) => st.lit.draw(pass, st.mesh, st.inst));
    // ssao reads this frame's 'z' by itself; fxaa after it so the occlusion's edges are smoothed with the image's
    const occluded = P.ao > 0 ? ssao(graph, hdr, { radius: P.radius, strength: P.ao }) : hdr;
    const out = post.chain(graph, occluded, [['fxaa'], ['grade', { saturation: 0, contrast: 1.2 }]]);
    post.display(graph, out, { tonemap: 'agx', exposure: P.exposure });
  },
});

// F's rig: key high front-left, a dim fill right, a rim from behind, a little sky
function rig() {
  return [lights.key([-5, 6, 6], [1, 1, 1], 38), lights.fill([6, 0.5, 4], [1, 1, 1], 1.1), lights.rim([2, 4, -7], [1, 1, 1], 11),
    lights.hemi([0.011, 0.011, 0.011], [0, 0, 0])];
}

export default piece;
runPiece(piece);
