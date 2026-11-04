// Recreation of arena-14871647 (mwrc-dither.gif, the dither-1bit trio's "dither ring"): a torus turning about
// the vertical axis, lit from the front right, rendered at 77 cells across and put through an 8 × 8 Bayer
// screen: black ink on a warm grey paper, the cells upscaled to 7.8 px. The process, not the picture: a
// small lit render and an ordered screen. The recipe (recipes/dither-1bit/dither-ring.json) is the same
// scene as a document; this code piece reads its shader and its finishing so the two cannot drift apart.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import * as print from '../../../lib/engine/print.js';

const doc = await (await fetch(new URL('../../../recipes/dither-1bit/dither-ring.json', import.meta.url))).json();
const ring = doc.systems.ring;
const [, screen] = doc.post[0];
// the recipe's finishing chain; print.js effects by function until post.js re-exports them by name
const chain = doc.post.map(([name, p]) => [print[name] ?? name, p]);

const piece = definePiece({
  name: 'dither-ring',
  width: doc.width, height: doc.height, fps: doc.fps, loop: doc.loop, seed: doc.seed,
  seekable: true, pixelated: true,
  params: {
    intensity: { value: ring.params.intensity, min: 0, max: 3, step: 0.01 },
    ambient: { value: ring.params.ambient, min: 0, max: 0.5, step: 0.005 },
    scale: { value: screen.scale, min: 2, max: 16, step: 0.01 },
  },
  frame(graph, ctx, t) {
    const hdr = graph.texture('hdr');
    screenPass(graph, { name: 'ring', out: hdr, params: { ...ring.params, intensity: t.params.intensity, ambient: t.params.ambient }, fs: ring.fs });
    const out = post.chain(graph, hdr, chain.map(([fn, p], k) => [fn, k === 0 ? { ...p, scale: t.params.scale } : p]));
    post.display(graph, out, doc.display);
  },
});

export default piece;
runPiece(piece);
