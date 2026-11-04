// op & warp, after arena-2886122 (a twisted line cube). Process: a cube lattice of short lit capsules, each
// turned along a slowly drifting 3D curl-noise flow with a few big vortices, so the lattice reads as fur
// combed into whorls over the faces. The lit pipeline has no shadows, so occlusion is faked per instance by
// how deep it sits below the cube's surface. Refuses: colour, bloom, grain.
// A code piece because a document has no instanced-mesh system (a lattice of lit meshes oriented by a field).

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { litPipeline, lights } from '../../../lib/engine/shading.js';

const DEG = Math.PI / 180;
const SEGS = 6, OVERLAP = 1.7;   // capsules per streamline, and how far each overlaps the next (hides the joints)

const piece = definePiece({
  name: 'op-warp-2886122', width: 500, height: 512, fps: 20, loop: 60, seed: 4,
  seekable: true,
  params: {
    n: { value: 20, min: 6, max: 32, step: 1 },              // lattice points per side (set once)
    len: { value: 4.5, min: 0.3, max: 8, step: 0.05 },        // streamline length, in cells
    radius: { value: 0.16, min: 0.05, max: 1, step: 0.01 },   // tube radius, in cells
    scale: { value: 0.55, min: 0.1, max: 3, step: 0.01 },     // flow frequency over the cube (side 2)
    drift: { value: 0.35, min: 0, max: 2, step: 0.01 },       // how far the flow moves through its noise over the loop
    depthFlow: { value: 0.35, min: 0, max: 1, step: 0.01 },   // share of the flow's z component kept (1 = fully 3D)
    yaw: { value: -28, min: -180, max: 180, step: 1 },        // camera azimuth at frame 0, degrees
    turn: { value: -10, min: -90, max: 90, step: 1 },         // camera azimuth change over the loop, degrees
    elevation: { value: 12, min: -60, max: 60, step: 1 },
    distance: { value: 11.5, min: 4, max: 20, step: 0.1 },
    ao: { value: 0.92, min: 0, max: 1, step: 0.01 },          // darkening of the lattice's interior
    rig: { value: 0.55, min: 0, max: 3, step: 0.05 },
    exposure: { value: 0.9, min: 0.2, max: 3, step: 0.05 },
  },

  setup(ctx) {
    const N = Math.round(ctx.params.n), rings = 12;
    // a unit capsule along +Y: a tube whose radius closes to the axis at both ends
    const path = Array.from({ length: rings }, (_, i) => [0, i / (rings - 1) - 0.5, 0]);
    const mesh = ctx.mesh(ctx.primitives.tube(path, (t) => Math.pow(Math.max(Math.sin(Math.PI * t), 0), 0.2), 10, { caps: false }), { label: 'capsule' });
    const inst = ctx.instances(N * N * N * SEGS, 'lattice');
    const lit = litPipeline(ctx.engine, { label: 'lattice', material: { albedo: [1, 1, 1], roughness: 0.25, metallic: 0 }, lights: rig(ctx.params.rig) });
    ctx.camera.fov = 30;
    return { N, mesh, inst, lit, m: new Float32Array(16) };
  },

  frame(graph, ctx, t, st) {
    const P = t.params, { N, m } = st;
    const yaw = (P.yaw + P.turn * t.phase) * DEG, el = P.elevation * DEG, d = P.distance;
    ctx.camera.lookAt([d * Math.cos(el) * Math.sin(yaw), d * Math.sin(el), d * Math.cos(el) * Math.cos(yaw)], [0, 0, 0]);
    st.lit.set({ lights: rig(P.rig) });

    // the flow: curl of a noise vector potential (divergence-free, so it forms vortices), drifting along w
    const nz = ctx.noise.noise3, s = P.scale, w = P.drift * t.phase, e = 0.02;
    const psi = (k, x, y, z) => nz(x * s + k * 31.7 + w, y * s - k * 17.3, z * s + k * 7.9 - w * 0.6);
    const cell = 2 / (N - 1), half = cell * P.radius, K = SEGS, h = cell * P.len / K;
    const flow = (x, y, z) => {
      const vx = (psi(2, x, y + e, z) - psi(2, x, y - e, z)) - (psi(1, x, y, z + e) - psi(1, x, y, z - e));
      const vy = (psi(0, x, y, z + e) - psi(0, x, y, z - e)) - (psi(2, x + e, y, z) - psi(2, x - e, y, z));
      const vz = (psi(1, x + e, y, z) - psi(1, x - e, y, z)) - (psi(0, x, y + e, z) - psi(0, x, y - e, z));
      const vzf = vz * P.depthFlow;   // the flow mostly stays in planes parallel to one face: layered whorls
      const vl = Math.hypot(vx, vy, vzf) || 1; return [vx / vl, vy / vl, vzf / vl];
    };
    let i = 0;
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) for (let c = 0; c < N; c++) {
      const x0 = -1 + a * cell, y0 = -1 + b * cell, z0 = -1 + c * cell;
      // occlusion stand-in: the deeper below the surface, the less light gets in
      const inside = 1 - Math.max(Math.abs(x0), Math.abs(y0), Math.abs(z0));
      const g = 0.45 * (1 - P.ao * smooth(0, 0.12, inside));
      // a short streamline through the lattice point: half a length back, then K segments forward
      let v = flow(x0, y0, z0);
      let px = x0 - v[0] * h * K * 0.5, py = y0 - v[1] * h * K * 0.5, pz = z0 - v[2] * h * K * 0.5;
      for (let k = 0; k < K; k++) {
        const u = flow(px + v[0] * h * 0.5, py + v[1] * h * 0.5, pz + v[2] * h * 0.5);   // midpoint step
        const qx = px + u[0] * h, qy = py + u[1] * h, qz = pz + u[2] * h;
        const [vx, vy, vz] = u;
        // a frame around the segment: the capsule's Y axis follows it
        let nx = vy, ny = -vx, nz2 = 0;                    // u × z
        if (nx * nx + ny * ny < 1e-6) { nx = 0; ny = vz; nz2 = -vy; }   // u ∥ z: use u × x
        const nl = Math.hypot(nx, ny, nz2); nx /= nl; ny /= nl; nz2 /= nl;
        const bx = ny * vz - nz2 * vy, by = nz2 * vx - nx * vz, bz = nx * vy - ny * vx;
        const long = h * OVERLAP;
        m[0] = nx * half; m[1] = ny * half; m[2] = nz2 * half; m[3] = 0;
        m[4] = vx * long; m[5] = vy * long; m[6] = vz * long; m[7] = 0;
        m[8] = bx * half; m[9] = by * half; m[10] = bz * half; m[11] = 0;
        m[12] = (px + qx) / 2; m[13] = (py + qy) / 2; m[14] = (pz + qz) / 2; m[15] = 1;
        st.inst.set(i++, m, [g, g, g, 1]);
        px = qx; py = qy; pz = qz; v = u;
      }
    }
    st.inst.upload(i);

    const hdr = graph.texture('hdr');
    graph.pass('lattice', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: graph.depthTexture('z') } },
      (pass) => st.lit.draw(pass, st.mesh, st.inst));
    const out = post.chain(graph, hdr, [['fxaa'], ['grade', { saturation: 0, contrast: 1.2 }]]);
    post.display(graph, out, { tonemap: 'agx', exposure: P.exposure });
  },
});

// key high front-left, a dim fill right, a rim from behind, a little sky
function rig(k) {
  return [
    lights.key([-5, 6, 6], [1, 1, 1], 70 * k),
    lights.fill([6, 0.5, 4], [1, 1, 1], 2 * k),
    lights.rim([2, 4, -7], [1, 1, 1], 20 * k),
    lights.hemi([0.02 * k, 0.02 * k, 0.02 * k], [0.0, 0.0, 0.0]),
  ];
}
function smooth(a, b, x) { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); }

export default piece;
runPiece(piece);
