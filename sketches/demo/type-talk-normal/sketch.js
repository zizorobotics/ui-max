// Recreation of arena-179933 ("tn.gif", a Usine Genève concert poster in the Swiss manner): black condensed type
// on off-white paper, the words "talk normal" broken into fragments set on a loose grid so the gaps read as rests.
// The process is the typesetter's: every fragment is set in its face (Bahnschrift condensed for the tall N O, the
// date and the venue; Impact for the heavy "talk normal"; Times for the small notes) and then fitted to the box it
// occupies on the sheet (glyphLayer `box`), the condensed faces stretched the way a phototypesetter's anamorphic
// lens would. `drift` > 0 turns the poster kinetic: every glyph sways on its own phase (a seamless loop).

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import { glyphLayer } from '../../../lib/engine/text.js';

const TALL = 'condensed 500 200px Bahnschrift', HEAVY = '400 160px Impact', SERIF = '400 48px "Times New Roman"';
const BOLD = 'condensed 700 200px Bahnschrift', MEDIUM = 'condensed 600 160px Bahnschrift', SMALL = '400 40px Arial';
// each fragment and the box its ink fills on the 495 × 700 sheet (measured from the reference)
const SETTING = [
  { text: 'N', font: TALL, box: [70, 31, 112, 171] },
  { text: 'O', font: TALL, box: [382, 29, 426, 173] },
  { text: 'WAVE', font: SERIF, letterSpacing: 10, box: [230, 95, 264, 101] },
  { text: 't', font: HEAVY, box: [128, 236, 164, 310] },
  { text: 'a', font: HEAVY, box: [193, 249, 241, 310] },
  { text: 'lk', font: HEAVY, box: [304, 232, 365, 310] },
  { text: 'no', font: HEAVY, box: [44, 341, 129, 402] },
  { text: 'r', font: HEAVY, box: [187, 342, 226, 400] },
  { text: 'ma', font: HEAVY, box: [287, 341, 403, 402] },
  { text: 'l', font: HEAVY, box: [434, 324, 450, 400] },
  { text: '(us)', font: SERIF, box: [436, 404, 452, 414] },
  { text: '19.04', font: BOLD, box: [184, 434, 311, 492] },
  { text: '2010', font: SERIF, box: [237, 505, 254, 511] },
  { text: 'Usine', font: MEDIUM, box: [224, 608, 267, 629] },
  { text: '21h  10.–    4, place des Volontaires    1204 Genève    Co-production Kab & Cave12    lekab.ch    cave12.org', font: SMALL, box: [87, 663, 406, 670] },
];

const piece = definePiece({
  name: 'type-talk-normal', width: 495, height: 700, fps: 30, loop: 120, seed: 4, seekable: true,
  params: {
    drift: { value: 0, min: 0, max: 30, step: 0.5 },     // px: 0 is the poster; more sways every glyph on its own phase
    ink: [0, 0, 0],
  },
  setup(ctx) {
    const layers = SETTING.map((s, i) => glyphLayer(ctx.engine, { ...s, color: '#000000', label: `type ${i}`,
      motion: [{ type: 'wave', amp: [0, 0], rotate: 0, freq: 0.37, cycles: 1, phase: i * 0.13 }] }));
    return { layers };
  },
  frame(graph, ctx, t, st) {
    const hdr = graph.texture('hdr');
    // the sheet and the rule under "N O"
    screenPass(graph, { name: 'paper', out: hdr, params: { paper: 246 / 255 },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = floor(i.pos.xy);
  let rule = p.x >= 70.0 && p.x < 425.0 && p.y >= 198.0 && p.y < 204.0;
  return vec4f(select(srgb_to_linear(vec3f(U.paper)), vec3f(0.0), rule), 1.0);
}` });
    const d = t.params.drift;
    for (const layer of st.layers) {
      layer.set({ color: t.params.ink, motion: [{ type: 'wave', amp: [d * 0.3, d], rotate: d * 0.4, freq: 0.37, cycles: 1, phase: layer.o.motion[0].phase }] });
      layer.render(graph, { target: hdr });
    }
    post.display(graph, hdr, { tonemap: 'none', dither: 0 });
  },
});

export default piece;
runPiece(piece);
