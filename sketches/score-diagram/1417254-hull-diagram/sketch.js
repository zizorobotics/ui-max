// arena-1417254 (noir-line-1): a conference diagram whose nine labelled circles drift through a loop of layouts while every
// group's dashed hull is redrawn each frame round the circles that belong to it. Process: the circles' paths are measured
// off the gif (track.py: a ring correlation per frame, nine tracks; positions.json), each circle and its label move as one
// strokes item (motion only, nothing rebuilt); each group's hull is the padded smooth union of its circles traced by the
// generator/hull plugin (hullContours) every frame, dashed, labelled at its top, splitting when its circles drift apart;
// dotted arrows run circle edge to circle edge. Lines are Processing-thin (1.2 px, gamma srgb, max). Refuses: glow, grain,
// tremor, colour.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { hullContours } from '../../../plugins/generator/hull/index.js';

const R = 33;                       // the circles' radius (boxes.py: 621.4 … 687.6 across one)
// the groups and who is in them (read off the frames: a group's outline splits into one labelled loop per cluster)
const GROUPS = [
  { name: 'TALKS', members: [0, 1, 2], pad: 15, smooth: 14 },
  { name: 'WORKSHOPS', members: [0, 3, 4], pad: 8, smooth: 12 },
  { name: 'SIMULATION', members: [7, 8, 4, 6], pad: 21, smooth: 16 },
  { name: 'LIBRARY', members: [2, 5, 6], pad: 31, smooth: 22 },
];
// dotted arrows [from, to] (heads at "to")
const ARROWS = [[1, 2], [2, 3], [0, 3], [2, 4], [7, 4], [8, 5], [8, 6], [7, 6]];
const P = {
  line: 1.2, hull: 1.15, dash: [15, 6], dot: [0.1, 4], arrowW: 1.3, head: 6, headAngle: 28,
  label: 6.6, labelLead: 1.5, group: 12.5, groupGap: 6,
};

const piece = definePiece({
  name: '1417254-hull-diagram', width: 900, height: 691, fps: 14.29, loop: 201, seed: 1417254, seekable: true,
  async setup(ctx) {
    const pos = await (await fetch(new URL('positions.json', import.meta.url))).json();
    const P0 = pos.frames[0];
    const items = [];
    pos.names.forEach((nm, k) => {
      const lines = nm.split('\n'), n = lines.length;
      const longest = Math.max(...lines.map((l) => l.length));
      const y0 = P0[k][1] + P.label / 2 - (n - 1) * P.labelLead * P.label / 2;     // the block centred on the circle
      items.push({ shape: 'circle', center: P0[k], radius: R });
      items.push(n === 1
        ? { shape: 'text', text: nm, style: 'architect', at: [P0[k][0], y0], size: P.label, align: 'center', jitter: 0, pressure: 0 }
        : { shape: 'text', text: nm, style: 'architect', at: [P0[k][0] - longest * 0.45 * P.label, y0], size: P.label, align: 'left', lineHeight: P.labelLead, jitter: 0, pressure: 0 });
    });
    const pen = { color: '#ffffff', blend: 'max', gamma: 'srgb' };
    const nodes = ctx.strokes({ generate: items, width: P.line, ...pen });
    const hulls = ctx.strokes({ paths: [], width: P.hull, dash: P.dash, cap: 'butt', ...pen });
    const names = ctx.strokes({ generate: [], width: 1.1, ...pen });
    const dots = ctx.strokes({ paths: [], width: P.arrowW, dash: P.dot, cap: 'round', ...pen });
    const heads = ctx.strokes({ paths: [], width: 1.1, cap: 'round', join: 'round', ...pen });
    return { pos, items, nodes, hulls, names, dots, heads };
  },
  frame(graph, ctx, t, s) {
    const F = s.pos.frames, k = Math.min(F.length - 1, Math.max(0, t.frame));
    const C = F[k], C0 = F[0];
    s.nodes.set({ generate: s.items.map((it, n) => ({ ...it, offset: [C[n >> 1][0] - C0[n >> 1][0], C[n >> 1][1] - C0[n >> 1][1]] })) });
    const loops = [], labels = [];
    for (const g of GROUPS) {
      for (const L of hullContours(g.members.map((m) => [C[m][0], C[m][1], R]), { pad: g.pad, smooth: g.smooth, cell: 3 })) {
        loops.push({ points: L, closed: true });
        labels.push({ shape: 'text', text: g.name, style: 'architect', at: [L[0][0], L[0][1] - P.groupGap], size: P.group, align: 'center', jitter: 0, pressure: 0 });
      }
    }
    s.hulls.set({ paths: loops });
    s.names.set({ generate: labels });
    const lines = [], hs = [];
    const a = (P.headAngle * Math.PI) / 180;
    for (const [i, j] of ARROWS) {
      const dx = C[j][0] - C[i][0], dy = C[j][1] - C[i][1], d = Math.hypot(dx, dy);
      if (d < 2 * R + 10) continue;                       // overlapping circles: no room for an arrow
      const ux = dx / d, uy = dy / d;
      const s0 = [C[i][0] + ux * (R + 3), C[i][1] + uy * (R + 3)], e = [C[j][0] - ux * (R + 3), C[j][1] - uy * (R + 3)];
      lines.push([s0, e]);
      const back = (ang) => [e[0] - P.head * (ux * Math.cos(ang) - uy * Math.sin(ang)), e[1] - P.head * (uy * Math.cos(ang) + ux * Math.sin(ang))];
      hs.push([back(a), e, back(-a)]);
    }
    s.dots.set({ paths: lines });
    s.heads.set({ paths: hs });
    const hdr = graph.texture('hdr');
    s.nodes.render(graph, { target: hdr, load: 'clear', clear: [0, 0, 0, 1] });
    s.hulls.render(graph, { target: hdr, load: 'load' });
    s.names.render(graph, { target: hdr, load: 'load' });
    s.dots.render(graph, { target: hdr, load: 'load' });
    s.heads.render(graph, { target: hdr, load: 'load' });
    post.display(graph, hdr, { tonemap: 'none', dither: 0 });
  },
});
export default piece;
runPiece(piece);
