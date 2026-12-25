// A bounding volume hierarchy over the skin's triangles, for the path tracer: built on the CPU with the surface area
// heuristic over binned centroids (Wald 2007), flattened depth-first so a node's left child follows it, and refit on
// the GPU each frame when the simulation moves the skin (the topology never changes, only the boxes grow and shrink).
//
//   buildBVH(positions, indices, { leaf, bins }) → { nodes: Float32Array (8 per node), tris: Uint32Array (4 per
//       triangle, in leaf order: i0, i1, i2, original index), count, depth, levels: node indices by depth (for refit) }
//
// Node layout (32 bytes, read as f32 and bitcast where needed):
//   [min.x, min.y, min.z, a, max.x, max.y, max.z, b]
//   inner node: a = index of the right child (the left child is the next node), b = 0
//   leaf:       a = first triangle in `tris`, b = triangle count (≥ 1)

export function buildBVH(positions, indices, { leaf = 4, bins = 16 } = {}) {
  const nTri = indices.length / 3;
  const cen = new Float32Array(nTri * 3), bmin = new Float32Array(nTri * 3), bmax = new Float32Array(nTri * 3);
  for (let t = 0; t < nTri; t++) {
    for (let k = 0; k < 3; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let c = 0; c < 3; c++) { const v = positions[indices[t * 3 + c] * 3 + k]; if (v < lo) lo = v; if (v > hi) hi = v; }
      bmin[t * 3 + k] = lo; bmax[t * 3 + k] = hi; cen[t * 3 + k] = (lo + hi) * 0.5;
    }
  }
  const order = new Uint32Array(nTri); for (let t = 0; t < nTri; t++) order[t] = t;
  const nodes = [];            // { lo: [3], hi: [3], left, right, first, count }
  const area = (lo, hi) => { const x = hi[0] - lo[0], y = hi[1] - lo[1], z = hi[2] - lo[2]; return x > 0 ? 2 * (x * y + y * z + z * x) : 0; };
  const boundsOf = (s, e) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < e; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { if (bmin[t * 3 + k] < lo[k]) lo[k] = bmin[t * 3 + k]; if (bmax[t * 3 + k] > hi[k]) hi[k] = bmax[t * 3 + k]; } }
    return [lo, hi];
  };
  const binCount = new Int32Array(bins), binLo = new Float32Array(bins * 3), binHi = new Float32Array(bins * 3);
  // iterative build with an explicit stack (deep recursion on 240k triangles is fine, but this keeps it flat)
  const stack = [{ s: 0, e: nTri, parent: -1, side: 0 }];
  let maxDepth = 0;
  while (stack.length) {
    const { s, e, parent, side, depth = 0 } = stack.pop();
    const [lo, hi] = boundsOf(s, e);
    const id = nodes.length;
    nodes.push({ lo, hi, left: -1, right: -1, first: s, count: e - s, depth });
    if (depth > maxDepth) maxDepth = depth;
    if (parent >= 0) { if (side === 0) nodes[parent].left = id; else nodes[parent].right = id; }
    const n = e - s;
    if (n <= leaf) continue;
    // centroid bounds
    const clo = [Infinity, Infinity, Infinity], chi = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < e; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { const c = cen[t * 3 + k]; if (c < clo[k]) clo[k] = c; if (c > chi[k]) chi[k] = c; } }
    let best = { cost: Infinity, axis: -1, split: 0 };
    for (let axis = 0; axis < 3; axis++) {
      const ext = chi[axis] - clo[axis];
      if (ext <= 1e-9) continue;
      binCount.fill(0); binLo.fill(Infinity); binHi.fill(-Infinity);
      for (let i = s; i < e; i++) {
        const t = order[i];
        const b = Math.min(bins - 1, Math.floor((cen[t * 3 + axis] - clo[axis]) / ext * bins));
        binCount[b]++;
        for (let k = 0; k < 3; k++) { if (bmin[t * 3 + k] < binLo[b * 3 + k]) binLo[b * 3 + k] = bmin[t * 3 + k]; if (bmax[t * 3 + k] > binHi[b * 3 + k]) binHi[b * 3 + k] = bmax[t * 3 + k]; }
      }
      // sweep: areas and counts to the left of each split, then to the right
      const leftA = new Float64Array(bins), leftN = new Int32Array(bins);
      let lo2 = [Infinity, Infinity, Infinity], hi2 = [-Infinity, -Infinity, -Infinity], cnt = 0;
      for (let b = 0; b < bins - 1; b++) {
        cnt += binCount[b];
        if (binCount[b]) for (let k = 0; k < 3; k++) { lo2[k] = Math.min(lo2[k], binLo[b * 3 + k]); hi2[k] = Math.max(hi2[k], binHi[b * 3 + k]); }
        leftA[b] = cnt ? area(lo2, hi2) : 0; leftN[b] = cnt;
      }
      lo2 = [Infinity, Infinity, Infinity]; hi2 = [-Infinity, -Infinity, -Infinity]; cnt = 0;
      for (let b = bins - 1; b > 0; b--) {
        cnt += binCount[b];
        if (binCount[b]) for (let k = 0; k < 3; k++) { lo2[k] = Math.min(lo2[k], binLo[b * 3 + k]); hi2[k] = Math.max(hi2[k], binHi[b * 3 + k]); }
        const rightA = cnt ? area(lo2, hi2) : 0;
        const cost = leftA[b - 1] * leftN[b - 1] + rightA * cnt;
        if (leftN[b - 1] > 0 && cnt > 0 && cost < best.cost) best = { cost, axis, split: b };
      }
    }
    let mid;
    if (best.axis < 0) mid = s + (n >> 1);        // all centroids coincide: split the list in half
    else {
      const axis = best.axis, ext = chi[axis] - clo[axis];
      let i = s, j = e - 1;
      while (i <= j) {
        const t = order[i];
        const b = Math.min(bins - 1, Math.floor((cen[t * 3 + axis] - clo[axis]) / ext * bins));
        if (b < best.split) i++; else { order[i] = order[j]; order[j] = t; j--; }
      }
      mid = i;
      if (mid === s || mid === e) mid = s + (n >> 1);
    }
    nodes[id].count = 0;
    // push right first so the left child is built (and numbered) right after its parent
    stack.push({ s: mid, e, parent: id, side: 1, depth: depth + 1 });
    stack.push({ s, e: mid, parent: id, side: 0, depth: depth + 1 });
  }
  const out = new Float32Array(nodes.length * 8), u = new Uint32Array(out.buffer);
  nodes.forEach((nd, i) => {
    out.set(nd.lo, i * 8); out.set(nd.hi, i * 8 + 4);
    if (nd.count > 0) { u[i * 8 + 3] = nd.first; u[i * 8 + 7] = nd.count; }
    else { u[i * 8 + 3] = nd.right; u[i * 8 + 7] = 0; if (nd.left !== i + 1) throw new Error('bvh: the left child must follow its parent'); }
  });
  const tris = new Uint32Array(nTri * 4);
  for (let i = 0; i < nTri; i++) { const t = order[i]; tris.set([indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2], t], i * 4); }
  // nodes grouped by depth, deepest first, for a bottom-up refit one level per pass
  const levels = Array.from({ length: maxDepth + 1 }, () => []);
  nodes.forEach((nd, i) => levels[nd.depth].push(i));
  return { nodes: out, tris, count: nodes.length, depth: maxDepth, levels: levels.reverse() };
}
