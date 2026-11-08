// generator/hull (noir-line-1, for arena-1417254): the outline of a group of circles as closed contours, ready to dash.
// Every disc grown by `pad`, joined to its neighbours by a smooth web (`smooth` px, the exponential smooth minimum of the
// discs' distances), traced as the zero level of that field by marching squares on a `cell` px grid. Loops come out
// clockwise on screen and start at their top-most point (a dash phase and a label on points[0] stay put as circles move).
// DESIGN.md has the process; test.mjs proves the radius, the joining and the bounds.

// the field: the distance (px, + outside) to the smooth union of the padded discs
function fieldAt(x, y, circles, pad, k) {
  if (k <= 0) {
    let m = Infinity;
    for (const [cx, cy, r] of circles) m = Math.min(m, Math.hypot(x - cx, y - cy) - (r + pad));
    return m;
  }
  // -k ln Σ exp(-d / k), shifted by the nearest distance so the exponentials never overflow
  let dmin = Infinity;
  const ds = circles.map(([cx, cy, r]) => { const d = Math.hypot(x - cx, y - cy) - (r + pad); if (d < dmin) dmin = d; return d; });
  let s = 0;
  for (const d of ds) s += Math.exp(-(d - dmin) / k);
  return dmin - k * Math.log(s);
}

// marching squares on the grid of values v (nx × ny nodes, cell px, origin x0, y0) → closed loops of [x, y]
function trace(v, nx, ny, x0, y0, cell, centreAt) {
  const P = (i, j) => [x0 + i * cell, y0 + j * cell];
  const lerp = (a, b, va, vb) => { const t = va / (va - vb); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const segs = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = v[j * nx + i], b = v[j * nx + i + 1], c = v[(j + 1) * nx + i + 1], d = v[(j + 1) * nx + i];
      const code = (a < 0 ? 8 : 0) | (b < 0 ? 4 : 0) | (c < 0 ? 2 : 0) | (d < 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      // edge points, keyed by the edge so neighbouring cells share them exactly
      const top = () => ({ k: `h${i},${j}`, p: lerp(P(i, j), P(i + 1, j), a, b) });
      const right = () => ({ k: `v${i + 1},${j}`, p: lerp(P(i + 1, j), P(i + 1, j + 1), b, c) });
      const bottom = () => ({ k: `h${i},${j + 1}`, p: lerp(P(i, j + 1), P(i + 1, j + 1), d, c) });
      const left = () => ({ k: `v${i},${j}`, p: lerp(P(i, j), P(i, j + 1), a, d) });
      const add = (e0, e1) => segs.push([e0, e1]);
      switch (code) {
        case 1: case 14: add(left(), bottom()); break;
        case 2: case 13: add(bottom(), right()); break;
        case 3: case 12: add(left(), right()); break;
        case 4: case 11: add(top(), right()); break;
        case 6: case 9: add(top(), bottom()); break;
        case 7: case 8: add(left(), top()); break;
        case 5: case 10: {   // a saddle: the cell's centre decides which corners join
          const inside = centreAt(x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell) < 0;
          if ((code === 5) === inside) { add(left(), top()); add(bottom(), right()); } else { add(left(), bottom()); add(top(), right()); }
          break;
        }
        default: break;
      }
    }
  }
  // chain the segments into loops through their shared edge keys
  const at = new Map();
  segs.forEach((s, n) => { for (const e of s) { if (!at.has(e.k)) at.set(e.k, []); at.get(e.k).push(n); } });
  const used = new Uint8Array(segs.length), loops = [];
  for (let n0 = 0; n0 < segs.length; n0++) {
    if (used[n0]) continue;
    used[n0] = 1;
    const loop = [segs[n0][0].p, segs[n0][1].p];
    let key = segs[n0][1].k;
    for (let guard = 0; guard < segs.length; guard++) {
      const next = (at.get(key) ?? []).find((m) => !used[m]);
      if (next == null) break;
      used[next] = 1;
      const s = segs[next], e = s[0].k === key ? s[1] : s[0];
      if (e.k === segs[n0][0].k) break;   // back at the start: closed
      loop.push(e.p);
      key = e.k;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

// clockwise on screen (y down: positive shoelace area) and starting at the top-most point
function tidy(loop) {
  let area = 0;
  for (let n = 0; n < loop.length; n++) { const [x0, y0] = loop[n], [x1, y1] = loop[(n + 1) % loop.length]; area += x0 * y1 - x1 * y0; }
  const pts = area < 0 ? loop.slice().reverse() : loop.slice();
  let top = 0;
  for (let n = 1; n < pts.length; n++) if (pts[n][1] < pts[top][1] - 1e-9 || (Math.abs(pts[n][1] - pts[top][1]) <= 1e-9 && pts[n][0] < pts[top][0])) top = n;
  return pts.slice(top).concat(pts.slice(0, top));
}

// the hull of circles [[x, y, r], …] → [[x, y], …] closed loops, clockwise, each starting at its top
export function hullContours(circles, { pad = 10, smooth = 10, cell = 3, maxCells = 400 } = {}) {
  const cs = (circles ?? []).filter((c) => Array.isArray(c) && c.length >= 3 && c.every(Number.isFinite));
  if (!cs.length) return [];
  const k = Math.max(0, smooth), reach = pad + 2 * k + 2 * cell + 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, r] of cs) { x0 = Math.min(x0, x - r - reach); y0 = Math.min(y0, y - r - reach); x1 = Math.max(x1, x + r + reach); y1 = Math.max(y1, y + r + reach); }
  const step = Math.max(cell, (x1 - x0) / maxCells, (y1 - y0) / maxCells);   // bounded: never more than maxCells a side
  const nx = Math.ceil((x1 - x0) / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1;
  const v = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = fieldAt(x0 + i * step, y0 + j * step, cs, pad, k);
  return trace(v, nx, ny, x0, y0, step, (x, y) => fieldAt(x, y, cs, pad, k)).map(tidy);
}

export default {
  name: 'generator/hull',
  generators: {
    hull: {
      doc: 'The outline of a group of circles ([[x, y, r], ...]): each grown by pad px, joined by a smooth web (smooth px; 0: sharp cusps), traced as closed loops (clockwise, starting at the top) to dash: diagram groups, Venn sets, a cluster boundary.',
      defaults: { circles: [], pad: 10, smooth: 10, cell: 3, maxCells: 400 },
      make(o) {
        return hullContours(o.circles, { pad: o.pad, smooth: o.smooth, cell: o.cell, maxCells: o.maxCells }).map((points) => ({ points, closed: true }));
      },
    },
  },
};
