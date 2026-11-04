// Engine demo, not a recreation: a paste-up on grey card, every kind of layer post.collage has, from real scans
// in the collection. A colour xerox torn out (the light core of the paper shows along the tear), a photostat
// cut with scissors and pushed through toner, the same photostat keyed by brightness into a cut-out, a word
// printed twice in riso inks (blue and fluorescent pink, multiplied, plates out of register), a handwritten
// label, each lifted off the card by its own shadow; then the whole board through a colour copier's plates.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { collage } from '../../../lib/engine/print.js';
import { loadImage } from '../../../lib/engine/image.js';

const XEROX = '/collection/arena/xerographies-photostat-photocopy-xerox/5329014-sonia-landy-sheridan-telecopier-stretche/original.jpg';
const PHOTOSTAT = '/collection/arena/xerographies-photostat-photocopy-xerox/1371884-andy-warhol-self-portrait-1969/original.png';

const piece = definePiece({
  name: 'collage-board',
  width: 960, height: 640, fps: 30, loop: 0, seed: 9,
  seekable: true,
  async setup(ctx) {
    return { xerox: await loadImage(ctx.engine, XEROX, { mips: true }), stat: await loadImage(ctx.engine, PHOTOSTAT, { mips: true }) };
  },
  frame(graph, ctx, t, s) {
    const hdr = graph.texture('hdr');
    graph.pass('clear', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, () => {});
    const lift = { offset: [5, 7], blur: 6, opacity: 0.45 };
    const out = collage(graph, hdr, { background: '#8d877c', seed: 9,
      misregister: { r: [1.5, 0], b: [-1, 1] },
      layers: [
        { src: s.xerox, rect: [40, 40, 400, 520], rotate: -3.5, mask: 'torn', edge: { rough: 7, white: 3 }, shadow: lift },
        { src: s.stat, rect: [400, 70, 300, 380], crop: [0.25, 0.1, 1, 0.75], rotate: 2.5, shadow: lift,
          tone: { level: 0.48, contrast: 1.4, speckle: 0.5, grain: 1.8, ink: '#161513', paper: '#efece4' } },
        { src: s.stat, rect: [640, 300, 280, 300], crop: [0.3, 0.2, 1, 0.8], mask: 'luma', key: { level: 0.42, soft: 0.06, invert: 1 }, rotate: -6,
          tone: { level: 0.5, contrast: 1.6, speckle: 0.4, grain: 1.5, ink: '#161513', paper: '#f7f4ec' }, shadow: { offset: [4, 5], blur: 4, opacity: 0.35 } },
        { src: { text: '', background: '#f6f3ea', width: 8, height: 8 }, mask: 'torn', rect: [215, 455, 500, 170], rotate: -1.5, edge: { rough: 5, white: 2 }, shadow: { offset: [4, 5], blur: 5, opacity: 0.4 } },
        { src: { text: 'TONER', font: '900 150px Impact, "Arial Black", sans-serif', color: '#000' }, rect: [250, 470, 420, 0], ink: '#1f4fd8', paper: '#ffffff', blend: 'multiply', rotate: -1 },
        { src: { text: 'TONER', font: '900 150px Impact, "Arial Black", sans-serif', color: '#000' }, rect: [250, 470, 420, 0], ink: '#ff4f9a', paper: '#ffffff', blend: 'multiply', rotate: -1, offset: [6, -4], opacity: 0.85 },
        { src: { text: 'cut it out, paste it down,\ncopy it till it breaks', font: '400 34px "Ink Free", "Segoe Print", cursive', color: '#1a1917', background: '#f3efe2', align: 'left', padding: 12 },
          rect: [600, 30, 330, 0], rotate: 4, mask: 'rect', fit: 'stretch', shadow: { offset: [3, 4], blur: 3, opacity: 0.4 } },
      ] });
    post.display(graph, out, { tonemap: 'none' });
  },
});

export default piece;
runPiece(piece);
