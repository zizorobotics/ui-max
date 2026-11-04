// letters-drawon: brush calligraphy written on over the loop and extruded into chrome every frame. The code-piece form of a
// document's text3d { mask: "@ink" }: the strokes draw into a frame texture, text3d gets that handle at render and jump-floods
// it (framed whole: its centre at `position`, `size` = its world height), `grow` gives the pen weight, env stops paint the
// airbrushed bands. Refuses: bloom, grain.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';

const LETTERS = [{"points":[[177.9,144,0.7],[189,154.5,0.9],[189,180,1.1],[177.8,205.5,0.9],[162.1,216,0.7],[151,205.5,0.9],[151,180,1.1],[162.2,154.5,0.9],[177.9,144,0.7]],"smooth":"smooth"},{"points":[[243.9,153,0.5],[229.9,144,0.8],[208.5,154.8,1],[206.6,172.8,0.9],[220,180,0.8],[233,189,0.9],[231.5,205.2,1],[212.1,216,0.8],[194.1,207,0.4]],"smooth":"smooth"},{"points":[[293.9,153,0.5],[279.9,144,0.8],[258.5,154.8,1],[256.6,172.8,0.9],[270,180,0.8],[283,189,0.9],[281.5,205.2,1],[262.1,216,0.8],[244.1,207,0.4]],"smooth":"smooth"},{"points":[[301.6,181.8,0.6],[338.4,178.2,0.8],[340.8,158.4,1],[327.9,144,0.9],[307.8,158.4,1],[299.2,183.6,1],[304.1,207,0.9],[318.1,216,0.7],[334.5,205.2,0.3]],"smooth":"smooth"},{"points":[[393.9,153,0.5],[379.9,144,0.8],[358.5,154.8,1],[356.6,172.8,0.9],[370,180,0.8],[383,189,0.9],[381.5,205.2,1],[362.1,216,0.8],[344.1,207,0.4]],"smooth":"smooth"},{"points":[[443.9,153,0.5],[429.9,144,0.8],[408.5,154.8,1],[406.6,172.8,0.9],[420,180,0.8],[433,189,0.9],[431.5,205.2,1],[412.1,216,0.8],[394.1,207,0.4]],"smooth":"smooth"},{"points":[[451.6,181.8,0.6],[488.4,178.2,0.8],[490.8,158.4,1],[477.9,144,0.9],[457.8,158.4,1],[449.2,183.6,1],[454.1,207,0.9],[468.1,216,0.7],[484.5,205.2,0.3]],"smooth":"smooth"},{"points":[[312,202,0.2],[320.9,165,1.2],[330.5,128,0.05]],"smooth":"smooth","width":10},{"points":[[460,202,0.2],[468.6,166,1.2],[478,130,0.05]],"smooth":"smooth","width":10},{"points":[[442,200,0.2],[449.7,168,1.2],[458,136,0.05]],"smooth":"smooth","width":10},{"points":[[258,170,0.2],[250.6,201,1.2],[242.5,232,0.05]],"smooth":"smooth","width":8},{"points":[[364,168,0.2],[356.6,199,1.2],[348.5,230,0.05]],"smooth":"smooth","width":8}];
// the studio: a dark ground, a hard bright line at the horizon, a cool band above (elevations in degrees)
const STOPS = [[-90, '#2a2238'], [-8, '#54486a'], [-2, '#1a1424'], [0, '#0c0812'], [0, '#f2ecff'], [4, '#9a8cc0'], [12, '#5c5280'], [90, '#d8d0f0']];

const piece = definePiece({
  name: 'letters-drawon', width: 640, height: 360, fps: 30, loop: 120, seed: 3, seekable: true,
  setup(ctx) {
    const pen = ctx.strokes({ paths: LETTERS, width: 9, cap: 'round', join: 'round', color: '#ffffff', blend: 'max', stagger: 1, pace: 'length' });
    const logo = ctx.text3d({ mask: '@ink', size: 2, grow: 2.5, depth: 0.1, bevel: 0.022, bevelShape: 'round',
      material: { preset: 'chrome' }, env: { preset: 'black', stops: STOPS }, reflections: 1, lights: [], ambient: [0, 0, 0], shadows: 'none', ao: false });
    return { pen, logo };
  },
  frame(graph, ctx, t, { pen, logo }) {
    ctx.camera.fov = 30;
    ctx.camera.lookAt([0, 0.12, 1 / Math.tan(15 * Math.PI / 180)], [0, 0, 0]);   // size 2 framed 1:1 by a 30° lens
    const ink = graph.texture('ink');
    pen.set({ trim: [0, Math.min(1, t.phase * 1.4)] });                          // written on, then held
    pen.render(graph, { target: ink, load: 'clear', clear: [0, 0, 0, 0] });
    const hdr = graph.texture('hdr');
    graph.pass('ground', { color: [{ handle: hdr, clear: { r: 0.012, g: 0.008, b: 0.02, a: 1 } }] }, () => {});
    logo.render(graph, { target: hdr, depth: graph.depthTexture('z'), mask: ink });
    post.display(graph, hdr, { tonemap: 'none' });
  },
});
export default piece;
runPiece(piece);
