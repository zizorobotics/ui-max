// Recreation of arena-4083612 (mr. wax to rough, 1994: the zine-flyer "photo-and-letter collage"): a mail-art
// page pasted up from photo fragments, a die-cut logo label, ruled lines and a handwritten letter, then run
// through a copier, so every photo turns to toner grit. The recipe (recipes/zine-flyer/toner-mailer.json) is
// the page as a document; this code piece renders that same document with direct calls (the pebble 'photo' is
// its shader, the portrait a collection original loaded as a scan), so the two cannot drift apart.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import * as print from '../../../lib/engine/print.js';
import { loadImage, resolveImageRefs } from '../../../lib/engine/image.js';

const doc = await (await fetch(new URL('../../../recipes/zine-flyer/toner-mailer.json', import.meta.url))).json();

const piece = definePiece({
  name: 'toner-mailer',
  width: doc.width, height: doc.height, fps: doc.fps, loop: doc.loop, seed: doc.seed,
  seekable: true,
  async setup(ctx) {
    const images = {};
    for (const [name, url] of Object.entries(doc.images)) images[name] = await loadImage(ctx.engine, url, { mips: true });
    return { images };
  },
  frame(graph, ctx, t, s) {
    const sys = doc.systems.pebbles;
    const pebbles = graph.texture('layer: pebbles');
    screenPass(graph, { name: 'pebbles', out: pebbles, params: sys.params, fs: sys.fs });
    const hdr = graph.texture('hdr');
    graph.pass('clear', { color: [{ handle: hdr, clear: { r: 1, g: 1, b: 1, a: 1 } }] }, () => {});
    const refs = { pebbles, ...s.images };
    const steps = doc.post.map(([name, p]) => [print[name] ?? name, resolveImageRefs(p, refs)]);
    post.display(graph, post.chain(graph, hdr, steps), doc.display);
  },
});

export default piece;
runPiece(piece);
