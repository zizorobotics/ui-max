// Meshes: interleaved position/normal/uv vertex buffers, index buffers, instancing, primitives.
// Vertex layout matches VertexLayouts.mesh; instance layout matches VertexLayouts.instance.

import { Buffer, BufferUsage as U } from './resources.js';
import { mat4 } from './math.js';

export class Mesh {
  // positions: Float32Array xyz, normals: xyz, uvs: uv, indices: Uint32Array; topology 'triangle-list' | 'line-list' | 'line-strip' | 'point-list'
  constructor(engine, { label = 'mesh', positions, normals, uvs, indices, topology = 'triangle-list' }) {
    this.engine = engine; this.label = label; this.topology = topology;
    const n = positions.length / 3;
    const v = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      v[i * 8] = positions[i * 3]; v[i * 8 + 1] = positions[i * 3 + 1]; v[i * 8 + 2] = positions[i * 3 + 2];
      v[i * 8 + 3] = normals ? normals[i * 3] : 0; v[i * 8 + 4] = normals ? normals[i * 3 + 1] : 1; v[i * 8 + 5] = normals ? normals[i * 3 + 2] : 0;
      v[i * 8 + 6] = uvs ? uvs[i * 2] : 0; v[i * 8 + 7] = uvs ? uvs[i * 2 + 1] : 0;
    }
    this.vertexCount = n;
    this.vbo = new Buffer(engine, { label: label + '/vertices', data: v, usage: U.VERTEX | U.COPY_DST });
    this.ibo = indices ? new Buffer(engine, { label: label + '/indices', data: indices instanceof Uint32Array ? indices : new Uint32Array(indices), usage: U.INDEX | U.COPY_DST }) : null;
    this.indexCount = indices ? indices.length : 0;
  }
  // bind and draw; instances: a count, or an InstanceBuffer
  draw(pass, instances = 1, { firstInstance = 0 } = {}) {
    pass.setVertexBuffer(0, this.vbo.gpu);
    let count = instances;
    if (typeof instances === 'object') { pass.setVertexBuffer(1, instances.gpu); count = instances.count; }
    if (this.ibo) { pass.setIndexBuffer(this.ibo.gpu, 'uint32'); pass.drawIndexed(this.indexCount, count, 0, 0, firstInstance); }
    else pass.draw(this.vertexCount, count, 0, firstInstance);
    this.engine.stats.draws++;
  }
  destroy() { this.vbo.destroy(); this.ibo?.destroy(); }
}

// per-instance data: a model matrix and a colour each (80 bytes), written from JS each frame or once
export class InstanceBuffer {
  constructor(engine, capacity, label = 'instances') {
    this.engine = engine; this.capacity = capacity; this.count = 0;
    this.data = new Float32Array(capacity * 20);
    this.buf = new Buffer(engine, { label, size: capacity * 80, usage: U.VERTEX | U.COPY_DST });
  }
  get gpu() { return this.buf.gpu; }
  set(i, matrix, color = [1, 1, 1, 1]) { this.data.set(matrix, i * 20); this.data.set(color, i * 20 + 16); if (i >= this.count) this.count = i + 1; }
  upload(count = this.count) { this.count = count; this.buf.write(this.data.subarray(0, count * 20)); }
}

// --- primitives: all return { positions, normals, uvs, indices } ---------------------------------

export const primitives = {
  plane(w = 1, h = 1, segX = 1, segY = 1) {
    const positions = [], normals = [], uvs = [], indices = [];
    for (let y = 0; y <= segY; y++) for (let x = 0; x <= segX; x++) {
      positions.push((x / segX - 0.5) * w, 0, (y / segY - 0.5) * h); normals.push(0, 1, 0); uvs.push(x / segX, y / segY);
    }
    for (let y = 0; y < segY; y++) for (let x = 0; x < segX; x++) {
      const a = y * (segX + 1) + x, b = a + 1, c = a + segX + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
    return pack(positions, normals, uvs, indices);
  },
  box(sx = 1, sy = 1, sz = 1) {
    const positions = [], normals = [], uvs = [], indices = [];
    const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
    const hs = [sx / 2, sy / 2, sz / 2];
    faces.forEach(([n, up, right]) => {
      const base = positions.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        positions.push(...[0, 1, 2].map((k) => hs[k] * (n[k] + right[k] * u + up[k] * v))); normals.push(...n); uvs.push(u * 0.5 + 0.5, v * 0.5 + 0.5);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    return pack(positions, normals, uvs, indices);
  },
  sphere(r = 1, segW = 48, segH = 32) {
    const positions = [], normals = [], uvs = [], indices = [];
    for (let y = 0; y <= segH; y++) {
      const v = y / segH, phi = v * Math.PI;
      for (let x = 0; x <= segW; x++) {
        const u = x / segW, th = u * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
        positions.push(r * nx, r * ny, r * nz); normals.push(nx, ny, nz); uvs.push(u, v);
      }
    }
    for (let y = 0; y < segH; y++) for (let x = 0; x < segW; x++) {
      const a = y * (segW + 1) + x, b = a + segW + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return pack(positions, normals, uvs, indices);
  },
  torus(R = 1, r = 0.35, segU = 96, segV = 32) {
    const positions = [], normals = [], uvs = [], indices = [];
    for (let i = 0; i <= segU; i++) {
      const u = i / segU * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= segV; j++) {
        const v = j / segV * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        positions.push((R + r * cv) * cu, r * sv, (R + r * cv) * su); normals.push(cv * cu, sv, cv * su); uvs.push(i / segU, j / segV);
      }
    }
    for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j, b = a + segV + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return pack(positions, normals, uvs, indices);
  },
  // (p, q) torus knot as a tube: the trefoil is (2, 3)
  torusKnot(p = 2, q = 3, R = 1, tube = 0.25, segU = 256, segV = 16) {
    const positions = [], normals = [], uvs = [], indices = [];
    const P = (t) => { const r = R * (2 + Math.cos(q * t)) / 3; return [r * Math.cos(p * t), r * Math.sin(p * t), R * Math.sin(q * t) / 3]; };
    for (let i = 0; i <= segU; i++) {
      const t = i / segU * Math.PI * 2, c = P(t), n = P(t + 0.001);
      const T = norm3([n[0] - c[0], n[1] - c[1], n[2] - c[2]]);
      const N = norm3(cross3(T, [0, 0, 1].every((v, k) => Math.abs(T[k]) < 0.9 || k !== 2) ? [0, 0, 1] : [0, 1, 0]));
      const B = cross3(T, N);
      for (let j = 0; j <= segV; j++) {
        const v = j / segV * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        const nx = N[0] * cv + B[0] * sv, ny = N[1] * cv + B[1] * sv, nz = N[2] * cv + B[2] * sv;
        positions.push(c[0] + tube * nx, c[1] + tube * ny, c[2] + tube * nz); normals.push(nx, ny, nz); uvs.push(i / segU, j / segV);
      }
    }
    for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j, b = a + segV + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return pack(positions, normals, uvs, indices);
  },
  // a grid of line segments (for wire sheets); returns a line-list mesh description
  wireGrid(w = 1, h = 1, nx = 32, ny = 32) {
    const positions = [], indices = [];
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) positions.push((x / nx - 0.5) * w, 0, (y / ny - 0.5) * h);
    for (let y = 0; y <= ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x; indices.push(a, a + 1); }
    for (let y = 0; y < ny; y++) for (let x = 0; x <= nx; x++) { const a = y * (nx + 1) + x; indices.push(a, a + nx + 1); }
    return { positions: new Float32Array(positions), indices: new Uint32Array(indices), topology: 'line-list' };
  },
  // unit quad for billboards (triangle-list, 6 verts, no index)
  quad() {
    return { positions: new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0]) };
  },
};

function pack(p, n, u, i) { return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(u), indices: new Uint32Array(i) }; }
function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

// the standard mesh vertex shader prologue: model from instance attributes, world position and normal
export const MESH_VS = /* wgsl */ `
#include <frame>
@group(0) @binding(0) var<uniform> F: Frame;
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f,
  @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f, @location(6) m3: vec4f, @location(7) color: vec4f };
struct VOut { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) color: vec4f, @location(4) local: vec3f };
fn mesh_vertex(v: VIn) -> VOut {
  let M = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let w = M * vec4f(v.pos, 1.0);
  var o: VOut; o.clip = F.viewProj * w; o.world = w.xyz; o.nrm = normalize((M * vec4f(v.nrm, 0.0)).xyz); o.uv = v.uv; o.color = v.color; o.local = v.pos; return o;
}
`;
export const identityInstance = () => { const d = new Float32Array(20); d.set(mat4.create()); d.set([1, 1, 1, 1], 16); return d; };
