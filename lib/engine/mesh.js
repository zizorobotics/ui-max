// Meshes: interleaved position/normal/uv vertex buffers, index buffers, instancing, primitives.
// Vertex layout matches VertexLayouts.mesh; instance layout matches VertexLayouts.instance.
// Every primitive is wound counter-clockwise seen from outside (WebGPU's default front face), so
// `primitive: { cullMode: 'back' }` shows the outside and normals point out.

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
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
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
      indices.push(a, a + 1, b, a + 1, b + 1, b);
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
      indices.push(a, a + 1, b, a + 1, b + 1, b);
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
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return pack(positions, normals, uvs, indices);
  },
  // a cylinder along Y, centred, with flat caps (caps: false for an open pipe); radius may differ at the two ends
  cylinder(r = 0.5, h = 1, segs = 32, { caps = true, rTop = r, rBottom = r } = {}) {
    const positions = [], normals = [], uvs = [], indices = [];
    const slope = (rBottom - rTop) / h;   // side normals tilt when the ends differ (a frustum)
    for (let y = 0; y <= 1; y++) {
      const rr = y ? rTop : rBottom, py = (y - 0.5) * h;
      for (let i = 0; i <= segs; i++) {
        const a = i / segs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        positions.push(rr * c, py, rr * s); normals.push(...norm3([c, slope, s])); uvs.push(i / segs, 1 - y);
      }
    }
    for (let i = 0; i < segs; i++) {   // a collapsed ring (a cone's apex) gets one triangle per segment, never a degenerate one
      const a = i, b = i + segs + 1;
      if (rBottom > 0) indices.push(a, b, a + 1);
      if (rTop > 0) indices.push(a + 1, b, b + 1);
    }
    if (caps) for (const [sign, rr] of [[1, rTop], [-1, rBottom]]) {
      if (rr <= 0) continue;
      const centre = positions.length / 3;
      positions.push(0, sign * h / 2, 0); normals.push(0, sign, 0); uvs.push(0.5, 0.5);
      for (let i = 0; i <= segs; i++) {
        const a = i / segs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        positions.push(rr * c, sign * h / 2, rr * s); normals.push(0, sign, 0); uvs.push(c * 0.5 + 0.5, s * 0.5 + 0.5);
      }
      for (let i = 0; i < segs; i++) { const a = centre + 1 + i; if (sign > 0) indices.push(centre, a + 1, a); else indices.push(centre, a, a + 1); }
    }
    return pack(positions, normals, uvs, indices);
  },
  // a cone along Y: base at -h/2, apex at +h/2
  cone(r = 0.5, h = 1, segs = 32, { cap = true } = {}) { return primitives.cylinder(r, h, segs, { caps: cap, rTop: 0, rBottom: r }); },
  // a sphere from a subdivided icosahedron: even triangles everywhere, no pole pinch (use this for
  // displacement and for anything viewed from above); subdivisions 0..6 → 20 · 4^n triangles
  icosphere(r = 1, subdivisions = 3) {
    const t = (1 + Math.sqrt(5)) / 2;
    let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm3);
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let s = 0; s < Math.min(subdivisions, 6); s++) {
      const cache = new Map(), next = [];
      const mid = (a, b) => { const k = a < b ? `${a}:${b}` : `${b}:${a}`; if (cache.has(k)) return cache.get(k); const v = norm3([verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]]); verts.push(v); cache.set(k, verts.length - 1); return verts.length - 1; };
      for (const [a, b, c] of faces) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      faces = next;
    }
    const positions = [], normals = [], uvs = [], indices = [];
    for (const v of verts) { positions.push(v[0] * r, v[1] * r, v[2] * r); normals.push(...v); uvs.push(0.5 + Math.atan2(v[2], v[0]) / (2 * Math.PI), 0.5 - Math.asin(Math.max(-1, Math.min(1, v[1]))) / Math.PI); }
    for (const f of faces) indices.push(f[0], f[1], f[2]);
    return pack(positions, normals, uvs, indices);
  },
  // a polyline swept into a tube: trails, strokes, ribbons of light. pathPoints: [[x,y,z], ...] or a flat
  // Float32Array; radius: a number or (t, i) => number (t 0..1 along the path, so strokes can taper);
  // segments: vertices around the ring. Frames are parallel-transported, so the tube never twists on its
  // own; closed: true joins the last point back to the first (a loop); caps close the ends.
  tube(pathPoints, radius = 0.05, segments = 8, { closed = false, caps = true, radiusFn = null } = {}) {
    const pts = [];
    if (ArrayBuffer.isView(pathPoints) || typeof pathPoints[0] === 'number') for (let i = 0; i + 2 < pathPoints.length; i += 3) pts.push([pathPoints[i], pathPoints[i + 1], pathPoints[i + 2]]);
    else for (const p of pathPoints) pts.push([p[0], p[1], p[2]]);
    for (let i = pts.length - 1; i > 0; i--) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]) < 1e-7) pts.splice(i, 1);   // drop repeated points: no zero tangents
    const n = pts.length;
    if (n < 2) return pack([], [], [], []);
    const rad = typeof radius === 'function' ? radius : radiusFn ?? (() => radius);
    const at = (i) => pts[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
    // tangents (central differences), then a rotation-minimising frame carried along the path
    const T = [];
    for (let i = 0; i < n; i++) { const a = at(i - 1), b = at(i + 1); T.push(norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]])); }
    const rings = closed ? n + 1 : n, frames = [];
    let N = norm3(cross3(T[0], Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    for (let i = 0; i < rings; i++) {
      const t = T[i % n];
      if (i > 0) {   // project the previous normal off the new tangent (parallel transport); a hairpin needs a fresh one
        const p = sub3(N, scale3(t, dot3(N, t)));
        N = Math.hypot(p[0], p[1], p[2]) > 1e-6 ? norm3(p) : norm3(cross3(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      }
      frames.push([N, cross3(t, N)]);
    }
    if (closed && rings > 2) {   // transport around a loop comes back twisted (its holonomy): spread that twist over the rings so the seam closes
      const [N0, B0] = frames[0], Nn = frames[rings - 1][0];
      const twist = Math.atan2(dot3(Nn, B0), dot3(Nn, N0));
      for (let i = 0; i < rings; i++) {
        const a = -twist * i / (rings - 1), ca = Math.cos(a), sa = Math.sin(a), [Nf, Bf] = frames[i];
        frames[i] = [[Nf[0] * ca + Bf[0] * sa, Nf[1] * ca + Bf[1] * sa, Nf[2] * ca + Bf[2] * sa], [Bf[0] * ca - Nf[0] * sa, Bf[1] * ca - Nf[1] * sa, Bf[2] * ca - Nf[2] * sa]];
      }
    }
    const positions = [], normals = [], uvs = [], indices = [];
    for (let i = 0; i < rings; i++) {
      const k = i % n, c = pts[k], [N, B] = frames[i], r = rad(rings > 1 ? i / (rings - 1) : 0, k);
      for (let j = 0; j <= segments; j++) {
        const a = j / segments * Math.PI * 2, cv = Math.cos(a), sv = Math.sin(a);
        const nx = N[0] * cv + B[0] * sv, ny = N[1] * cv + B[1] * sv, nz = N[2] * cv + B[2] * sv;
        positions.push(c[0] + r * nx, c[1] + r * ny, c[2] + r * nz); normals.push(nx, ny, nz); uvs.push(i / Math.max(1, rings - 1), j / segments);
      }
    }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j, b = a + segments + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
    if (caps && !closed) for (const [ring, sign] of [[0, -1], [n - 1, 1]]) {
      const c = pts[ring], t = T[ring], base = positions.length / 3;
      positions.push(c[0], c[1], c[2]); normals.push(t[0] * sign, t[1] * sign, t[2] * sign); uvs.push(ring / (n - 1), 0.5);
      const start = ring * (segments + 1);
      for (let j = 0; j <= segments; j++) {
        positions.push(positions[(start + j) * 3], positions[(start + j) * 3 + 1], positions[(start + j) * 3 + 2]); normals.push(t[0] * sign, t[1] * sign, t[2] * sign); uvs.push(ring / (n - 1), j / segments);
      }
      for (let j = 0; j < segments; j++) { const a = base + 1 + j; if (sign > 0) indices.push(base, a, a + 1); else indices.push(base, a + 1, a); }
    }
    return pack(positions, normals, uvs, indices);
  },
  // a capsule along Y: a cylinder of length h between two hemispheres of radius r (total length h + 2r), centred. Rings
  // run pole to pole (u round, v along); the poles are single vertices (no slivers). h = 0 is a sphere. The two
  // equator rings stay separate even then, so a vertex shader can stretch the cylinder without touching the caps
  // (instances.js does: short fat capsules keep round ends at any length).
  capsule(r = 0.5, h = 1, segments = 24, rings = 8) {
    const positions = [], normals = [], uvs = [], indices = [];
    const S = Math.max(3, segments | 0), R = Math.max(1, rings | 0), half = Math.max(0, h) / 2, total = Math.max(1e-9, h + Math.PI * r);
    const ringAt = (phi, y0) => {   // phi: polar angle from +Y; y0: the hemisphere's centre
      const base = positions.length / 3, sp = Math.sin(phi), cp = Math.cos(phi);
      const v = (y0 > 0 ? r * phi : h + r * phi) / total;   // arc length from the top pole
      for (let j = 0; j <= S; j++) {
        const th = j / S * Math.PI * 2, nx = sp * Math.cos(th), nz = sp * Math.sin(th);
        positions.push(r * nx, y0 + r * cp, r * nz); normals.push(nx, cp, nz); uvs.push(j / S, v);
      }
      return base;
    };
    const top = positions.length / 3; positions.push(0, half + r, 0); normals.push(0, 1, 0); uvs.push(0.5, 0);
    const rows = [];
    for (let i = 1; i <= R; i++) rows.push(ringAt(i / R * Math.PI / 2, half));                // top cap, down to its equator
    for (let i = 0; i < R; i++) rows.push(ringAt(Math.PI / 2 + i / R * Math.PI / 2, -half));  // bottom cap, from its equator
    const bottom = positions.length / 3; positions.push(0, -half - r, 0); normals.push(0, -1, 0); uvs.push(0.5, 1);
    // winding as in sphere(): counter-clockwise seen from outside
    for (let j = 0; j < S; j++) indices.push(top, rows[0] + j + 1, rows[0] + j);
    for (let k = 0; k + 1 < rows.length; k++) {
      if (k === R - 1 && h <= 0) continue;   // the cylinder wall: nothing to draw when the caps touch
      const a0 = rows[k], b0 = rows[k + 1];
      for (let j = 0; j < S; j++) { const a = a0 + j, b = b0 + j; indices.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const last = rows[rows.length - 1];
    for (let j = 0; j < S; j++) indices.push(last + j, last + j + 1, bottom);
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
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

// the standard mesh vertex shader prologue: model from instance attributes, world position and normal.
// Normals go through the cofactor matrix of the model's upper 3×3 (= det · inverse-transpose, which is
// what a normal needs under non-uniform scale; WGSL has no inverse(), and the cofactor also survives a
// zero scale). The length is thrown away by the normalize, so the det factor costs nothing. A mirrored
// instance (negative determinant) also reverses triangle winding: flip cullMode for those.
export const MESH_VS = /* wgsl */ `
#include <frame>
@group(0) @binding(0) var<uniform> F: Frame;
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f,
  @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f, @location(6) m3: vec4f, @location(7) color: vec4f };
struct VOut { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) color: vec4f, @location(4) local: vec3f };
// cofactor matrix of a 3×3: each column is the cross product of the other two
fn cofactor3(m: mat3x3f) -> mat3x3f { return mat3x3f(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])); }
fn mesh_normal(M: mat4x4f, n: vec3f) -> vec3f {
  let w = cofactor3(mat3x3f(M[0].xyz, M[1].xyz, M[2].xyz)) * n;
  let l2 = dot(w, w);
  return select(vec3f(0.0, 1.0, 0.0), w * inverseSqrt(l2), l2 > 1e-24);   // never a NaN normal
}
fn mesh_vertex(v: VIn) -> VOut {
  let M = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let w = M * vec4f(v.pos, 1.0);
  var o: VOut; o.clip = F.viewProj * w; o.world = w.xyz; o.nrm = mesh_normal(M, v.nrm); o.uv = v.uv; o.color = v.color; o.local = v.pos; return o;
}
`;
export const identityInstance = () => { const d = new Float32Array(20); d.set(mat4.create()); d.set([1, 1, 1, 1], 16); return d; };
