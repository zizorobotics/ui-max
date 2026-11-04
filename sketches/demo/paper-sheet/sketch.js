// Engine demo (paper & ink), not a recreation: a plotter drawing on an old sheet, drawing itself on at a plotter's
// pace (trim with stagger 1, pace 'length': one pen, constant speed). Everything drawn is ink coverage; paper()
// lays it on cream stock that has yellowed from its edges, wicks it along the grain, lets a drier pen skip, leans
// the sheet in the scan. The kit in one page: generators (harmonograph, hand circle, hatch in a polygon, flow lines,
// waves), an SVG path, a dashed construction line, two pens (a fine dip pen and a broad nib).

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { strokes } from '../../../lib/engine/strokes.js';
import { paper } from '../../../lib/engine/paper.js';

const piece = definePiece({
  name: 'paper-sheet',
  width: 1280, height: 720, fps: 30, loop: 150, seed: 5,
  seekable: true,
  params: {
    bleed: { value: 1.1, min: 0, max: 4, step: 0.05 },
    fibre: { value: 0.7, min: 0, max: 1.5, step: 0.05 },
    age: { value: 0.55, min: 0, max: 1, step: 0.01 },
    dry: { value: 0.25, min: 0, max: 1, step: 0.01 },
    skew: { value: 0.6, min: -3, max: 3, step: 0.05 },
  },

  setup(ctx) {
    const stage = [ctx.baseWidth, ctx.baseHeight];
    const pen = { stage, color: [1, 1, 1], blend: 'additive', stagger: 1, pace: 'length', seed: 9 };
    const fine = strokes(ctx.engine, { ...pen, label: 'dip pen', width: 1.3, tremor: { amp: 0.35, wavelength: 90, jitter: 0.3, weight: 0.25 },
      generate: [
        { shape: 'harmonograph', center: [470, 360], radius: [210, 190], duration: 14 },
        { shape: 'handCircle', center: [470, 360], radius: 245, overshoot: 0.1, wobble: 0.025, seed: 4, width: 1.8 },
        { shape: 'hatch', polygon: [[860, 140], [1160, 190], [1010, 420]], angle: 32, spacing: 5.5 },
        { shape: 'flow', rect: [850, 450, 330, 200], spacing: 11, scale: 180, seed: 3, step: 2 },
        { shape: 'waves', rect: [120, 640, 700, 40], rows: 3, amplitude: 5, wavelength: 46, shift: 70 },
        { shape: 'line', from: [745, 95], to: [868, 150], arrow: 'end', arrowFill: true, arrowSize: 16, arrowAngle: 18 },
      ],
      paths: [{ points: [[860, 140], [1160, 190], [1010, 420]], closed: true, width: 1.6 },
        { points: [[700, 600], [740, 540], [835, 525]], smooth: 'smooth', arrow: 'end', arrowSize: 12 }] });
    const broad = strokes(ctx.engine, { ...pen, label: 'broad nib', width: 4.5, taper: [0.08, 0.2], cap: 'round', tremor: { amp: 0.6, wavelength: 140, weight: 0.3 },
      svg: [{ d: 'M 30 10 C 90 -20 160 40 220 12 S 330 -12 390 20', translate: [840, 470] }] });
    const rule = strokes(ctx.engine, { ...pen, label: 'construction', width: 1, dash: [9, 6], cap: 'butt', paths: [[[90, 360], [1190, 360]], [[470, 70], [470, 650]]] });
    return { pens: [fine, broad, rule] };
  },

  frame(graph, ctx, t, st) {
    // the plotter: each pen draws its paths one after another at constant speed over the first 85 % of the loop
    const p = Math.min(1, t.phase / 0.85);
    const [fine, broad, rule] = st.pens;
    rule.set({ trim: [0, Math.min(1, p * 3)] });
    fine.set({ trim: [0, Math.max(0, (p - 0.1) / 0.9)] });
    broad.set({ trim: [0, Math.max(0, (p - 0.75) / 0.25)] });
    const ink = graph.texture('ink');
    st.pens.forEach((s, k) => s.render(graph, { target: ink, load: k ? 'load' : 'clear', clear: [0, 0, 0, 1] }));
    const page = paper(graph, ink, { tone: '#e9dcc0', ink: '#2a1d14', bleed: t.params.bleed, fibre: t.params.fibre, fibreAngle: 8, fibreScale: 22,
      age: t.params.age, dry: t.params.dry, vignette: 0.28, skew: t.params.skew, noise: 0.02, seed: 2 });
    post.display(graph, page, { tonemap: 'none' });
  },
});

export default piece;
runPiece(piece);
