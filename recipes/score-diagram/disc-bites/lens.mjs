// disc-bites (flat-editorial-1): each cell's black disc clipped by its pale circle, as shape items for the document.
// The lens A ∩ B is two SVG arcs (library/notes/systems/shape.md has the geometry). Input: a JSON list of cells
// [{ "c": [cx, cy], "b": [bx, by] }] (the pale circle's centre and the black disc's centre, measured off the reference:
// fit each bite edge as a circle). usage: node lens.mjs cells.json [Ra 78.105] [Rb 77.13] → prints the path items.
import { readFileSync } from 'node:fs';

const cells = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const RA = Number(process.argv[3] ?? 78.105), RB = Number(process.argv[4] ?? 77.13);
const TAU = 2 * Math.PI;
const f = (v) => Math.round(v * 1000) / 1000;
// sweep flag for the arc about c from p to q that passes through m (1 = increasing angle, y down)
function sweepFlag(c, p, m, q) {
  const ang = (v) => Math.atan2(v[1] - c[1], v[0] - c[0]);
  const norm = (a) => ((a % TAU) + TAU) % TAU;
  const a1 = ang(p);
  return norm(ang(m) - a1) < norm(ang(q) - a1) ? 1 : 0;
}
const items = [];
for (const { c, b } of cells) {
  const dx = b[0] - c[0], dy = b[1] - c[1], d = Math.hypot(dx, dy);
  if (d >= RA + RB || d < 1e-9) continue;                       // no overlap (or a whole eclipse: draw a circle)
  const u = [dx / d, dy / d], n = [-u[1], u[0]];
  const a = (d * d + RA * RA - RB * RB) / (2 * d), h = Math.sqrt(Math.max(0, RA * RA - a * a));
  const P1 = [c[0] + a * u[0] + h * n[0], c[1] + a * u[1] + h * n[1]];
  const P2 = [c[0] + a * u[0] - h * n[0], c[1] + a * u[1] - h * n[1]];
  const M = [c[0] + RA * u[0], c[1] + RA * u[1]], N = [b[0] - RB * u[0], b[1] - RB * u[1]];
  const d1 = `M ${f(P1[0])} ${f(P1[1])} A ${RA} ${RA} 0 ${a < 0 ? 1 : 0} ${sweepFlag(c, P1, M, P2)} ${f(P2[0])} ${f(P2[1])}`;
  const d2 = ` A ${RB} ${RB} 0 ${d - a < 0 ? 1 : 0} ${sweepFlag(b, P2, N, P1)} ${f(P1[0])} ${f(P1[1])} Z`;
  items.push({ shape: 'path', d: d1 + d2, fill: '#000000', tolerance: 0.02, note: `black disc at [${f(dx)}, ${f(dy)}]` });
}
console.log(JSON.stringify(items, null, 1));
