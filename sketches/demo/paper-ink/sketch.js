// Recreation of arena-670775 (score-diagram, calibration "easy"): the four elements, a square with a diamond on its
// midpoints, printed by letterpress on white stock and scanned. Process: a pen of ~3 px whose weight wanders along
// the line (the press squashes ink unevenly), mitred corners, lettering set in a bold old-style serif turned 45°,
// all as ink coverage; then the ink sits on the sheet (a touch of spread along the fibre), and the scan leans the
// sheet a tenth of a degree and softens it by half a pixel. Measured off the reference: the square's sides at
// x 58.0 / 344.4 and y 37.85 / 331.6, lines 2.2–3.5 px, the diamond's corners on the sides' midpoints.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import { strokes } from '../../../lib/engine/strokes.js';
import { paper } from '../../../lib/engine/paper.js';

const X0 = 58, Y0 = 37.85, X1 = 344.4, Y1 = 331.6, XM = (X0 + X1) / 2 + 0.6, YM = (Y0 + Y1) / 2 - 0.2;
// label centres and the angle they are set at (degrees, clockwise), read off the reference
const LABELS = [
  ['AIR', 40.5, 23.5], ['Hot', 189, 17.5], ['FIRE', 355, 29.5],
  ['Fluid', 33.5, 165], ['(moist)', 26.5, 185.5], ['Dry', 363.5, 195],
  ['WATER', 46, 343], ['Cold', 216, 351.5], ['EARTH', 366, 357],
];

const piece = definePiece({
  name: 'paper-ink',
  width: 400, height: 386, fps: 30, loop: 0, seed: 11,
  seekable: true,
  quality: { scale: { master: 1, web: 1, mobile: 1 } },
  params: {
    weight: { value: 2.3, min: 1, max: 5, step: 0.05 },
    squash: { value: 0.18, min: 0, max: 0.6, step: 0.01 },     // how much the press varies the line's weight
    bleed: { value: 0.1, min: 0, max: 3, step: 0.05 },
    soft: { value: 0, min: 0, max: 2, step: 0.05 },             // the scan's softness, px (0.3 measured worse: 0.884)
    font: { value: 14, min: 8, max: 24, step: 0.5 },
  },

  setup(ctx) {
    const pen = { stage: [ctx.baseWidth, ctx.baseHeight], color: [1, 1, 1], blend: 'max', join: 'miter', cap: 'butt', miterLimit: 4,
      tremor: { amp: 0.12, wavelength: 70, jitter: 0.2, weight: ctx.params.squash } };
    const figure = strokes(ctx.engine, { ...pen, label: 'figure', width: ctx.params.weight, seed: 2,
      paths: [
        { points: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]], closed: true },
        { points: [[XM, Y0], [X1, YM], [XM, Y1], [X0, YM]], closed: true },
      ] });
    // the lettering, set on a canvas as ink (white on clear)
    const type = ctx.source2d({ width: ctx.width, height: ctx.height });
    const set = (font) => {
      const g = type.ctx2d, k = ctx.width / ctx.baseWidth;
      g.clearRect(0, 0, type.width, type.height);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `700 ${font * k}px "Times New Roman", "Georgia", serif`;
      for (const [text, x, y] of LABELS) { g.save(); g.translate(x * k, y * k); g.rotate(Math.PI / 4); g.fillText(text, 0, 0); g.restore(); }
      type.upload();
    };
    set(ctx.params.font);
    return { figure, type, set, font: ctx.params.font };
  },

  frame(graph, ctx, t, st) {
    if (st.font !== t.params.font) { st.set(t.params.font); st.font = t.params.font; }
    st.figure.set({ width: t.params.weight, tremor: { weight: t.params.squash } });
    const ink = graph.texture('ink');
    st.figure.render(graph, { target: ink, load: 'clear', clear: [0, 0, 0, 1] });
    screenPass(graph, { name: 'lettering', out: ink, load: 'load', blend: 'max', inputs: { txt: st.type.texture },
      fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let a = textureSample(txt, linear, i.uv).a; return vec4f(a, a, a, 1.0); }' });
    let page = paper(graph, ink, { tone: '#ffffff', ink: '#0a0a0a', fibre: 0.02, vignette: 0, bleed: t.params.bleed, ragged: 0.7, level: 0.32, skew: -0.1, noise: 0.006, seed: 4 });
    if (t.params.soft > 0) page = post.blur(graph, page, { radius: t.params.soft });
    post.display(graph, page, { tonemap: 'none', dither: 1 });
  },
});

export default piece;
runPiece(piece);
