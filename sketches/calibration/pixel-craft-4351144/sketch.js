// pixel craft, arena-4351144 (Kronbits 1-bit game assets): a house with a hip roof and porch, and a row of props.
// Process: a pixel artist's drawing on a Canvas2D at output size. Every element sits on its own integer grid: the
// house on 3 px art pixels (mirror-symmetric about art x = 83.5, its roofs a running bond of bricks in a 2:1 shear,
// the porch balusters a translated copy), the props as 4 px sprites, each with its own grid origin. The canvas is
// shown 1:1 (one texel per pixel, no filtering), forced to two tones, no tone map and no dither.
// Refuses: anti-aliasing, blur, grain, any grey.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';

const SIZE = 506;
const M = (x) => 167 - x;   // the house's mirror (art pixels)

// a pen on an integer grid: s px per art pixel, origin (ox, oy) in output px; rects are inclusive art-pixel boxes
function pen(g, s, ox = 0, oy = 0) {
  const box = (x0, y0, x1, y1, c) => { g.fillStyle = c; g.fillRect(ox + x0 * s, oy + y0 * s, (x1 - x0 + 1) * s, (y1 - y0 + 1) * s); };
  const p = {
    ink: (x0, y0, x1 = x0, y1 = y0) => box(x0, y0, x1, y1, '#000'),
    paper: (x0, y0, x1 = x0, y1 = y0) => box(x0, y0, x1, y1, '#fff'),
    // a row of runs: each run a column or [from, to]; mirror: also at 167 - x; shift: also at x + shift
    row(y, runs, { mirror = false, shift = 0 } = {}) {
      for (const r of runs) {
        const [a, b] = Array.isArray(r) ? r : [r, r];
        p.ink(a, y, b, y);
        if (mirror) p.ink(M(b), y, M(a), y);
        if (shift) p.ink(a + shift, y, b + shift, y);
      }
    },
    rows(y0, y1, runs, opts) { for (let y = y0; y <= y1; y++) p.row(y, runs, opts); },
    sprite(rows) { rows.forEach((line, r) => [...line].forEach((ch, c) => { if (ch === '#') box(c, r, c, r, '#000'); })); },
  };
  return p;
}

function house(p) {
  // left roof plane, light: brick courses along u = x + 2y (2 px mortar lines at u mod 8 = 6, 7), the vertical joints
  // every 10 px, staggered course to course (a running bond seen in a 2:1 isometric shear)
  for (let y = 2; y <= 67; y++) for (let x = 33; x <= 80; x++) {
    const u = x + 2 * y; if (u < 86) continue;
    const k = Math.floor(u / 8), line = u % 8 >= 6;
    if (line || x === 33 || x % 10 === (k % 2 ? 3 : 9)) p.ink(x, y);
  }
  // right roof plane, dark: the same bond along v = x - 2y, inverted (white mortar on black brick)
  for (let y = 2; y <= 67; y++) for (let x = 87; x <= 134; x++) {
    const v = x - 2 * y; if (v > 81) continue;
    const m = ((v % 8) + 8) % 8, k = Math.floor((v - 4) / 8);
    const white = m === 2 || m === 3 || x % 10 === (((k % 2) + 2) % 2 ? 4 : 8);
    if (!white || x === 134) p.ink(x, y);
  }
  // the hip ridge, seen end-on: a white strip outlined in black
  p.ink(81, 2, 86, 2); p.ink(81, 3, 81, 43); p.ink(86, 3, 86, 43); p.paper(82, 3, 85, 43);
  // a dormer on the dark plane: white face, black window, a sill bar, its dark front down to the roof
  p.paper(106, 22, 119, 34); p.ink(109, 24, 116, 28); p.ink(107, 31, 118, 33);
  for (let y = 35; y <= 40; y++) for (let x = 109; x <= 116; x++) if (x - 2 * y >= 36) p.ink(x, y);   // cut by the course line below it
  p.paper(117, 35, 117, 40);
  // the front gable: a 12 px black band down both slopes from the apex, white inside
  for (let y = 44; y <= 67; y++) {
    const xo = 166 - 2 * y, xi = xo + 11;
    if (y <= 48) { p.ink(Math.max(xo, 33), y, Math.min(M(xo), 134), y); continue; }
    p.paper(xi + 1, y, M(xi) - 1, y);
    p.ink(Math.max(xo, 33), y, xi, y); p.ink(M(xi), y, Math.min(M(xo), 134), y);
  }
  p.paper(40, 67, 41, 67);
  // the arched gable window: four panes, the top two rounded
  p.ink(80, 51, 87, 51); p.ink(79, 52); p.ink(88, 52); p.ink(78, 53); p.ink(89, 53);
  p.ink(77, 54, 77, 64); p.ink(90, 54, 90, 64); p.ink(77, 65, 90, 65); p.ink(78, 66, 89, 66);
  p.ink(81, 54, 86, 54); p.ink(80, 55, 82, 55); p.ink(85, 55, 87, 55);
  p.ink(79, 56, 82, 58); p.ink(85, 56, 88, 58); p.ink(79, 60, 82, 63); p.ink(85, 60, 88, 63);
  // walls and the beam under the eaves
  p.ink(28, 48, 33, 48); p.ink(134, 48, 139, 48); p.ink(28, 48, 28, 117); p.ink(139, 48, 139, 117);
  p.ink(31, 68, 136, 68); p.paper(38, 68, 41, 68); p.ink(31, 69, 31, 73); p.ink(136, 69, 136, 73); p.ink(31, 74, 136, 74);
  // the porch, left half, mirrored: corner posts, windows, the post beside the door, the rail
  const mir = { mirror: true };
  p.row(75, [[33, 37], [49, 59], [62, 66]], mir);
  p.rows(76, 77, [[33, 39], 49, [51, 57], 59, [62, 66]], mir);
  p.row(78, [[33, 37], 49, 59, [62, 66]], mir);
  p.rows(79, 80, [33, [37, 40], 49, [51, 57], 59, 62, 66], mir);
  p.row(81, [33, 37, 49, 59, 62, 66], mir);
  p.row(82, [33, [37, 39], 49, 59, 62, 66], mir);
  p.row(83, [33, [37, 39], [49, 59], 62, 66], mir);
  p.row(84, [33, 37, 62, 66], mir);
  p.rows(85, 86, [33, [37, 40], 62, 66], mir);
  p.rows(87, 88, [33, [37, 62], [66, 74]], mir);
  p.rows(89, 91, [33, 37, 62, 66], mir);
  p.row(92, [[31, 33], [37, 39], [60, 62], [66, 68]], mir);
  p.row(93, [31, 33, 37, 39, 60, 62, 66, 68], mir);
  p.row(94, [31, 33, 37, [39, 60], 62, 66, 68], mir);
  p.row(95, [31, [33, 37], 39, 60, [62, 66], 68], mir);
  p.row(96, [31, 39, 60, 68], mir);
  p.row(97, [31, [39, 60], 68], mir);
  // the balustrade: the right one is the left one moved 68 px, not mirrored
  const sh = { shift: 68 };
  p.rows(98, 99, [31, [37, 39], [42, 45], [48, 51], [54, 57], 60, [66, 68]], sh);
  p.row(100, [[31, 33], 39, 42, 45, 48, 51, 54, 57, [60, 62], 68], sh);
  p.row(101, [[31, 33], [36, 39], 42, 45, 48, 51, 54, 57, [60, 62], [65, 68]], sh);
  p.row(102, [31, [36, 39], 42, 45, 48, 51, 54, 57, 60, [65, 68]], sh);
  p.row(103, [[31, 68]], sh);
  // the door: notched posts either side, five bars, the letterbox window below
  const posts = { 75: [[74, 76], [90, 93]], 76: [[72, 76], [90, 95]], 77: [[72, 76], [90, 95]], 78: [[74, 76], [90, 93]], 79: [[71, 76], 90, [93, 96]],
    80: [[71, 76], 90, [93, 96]], 81: [[74, 76], [90, 93]], 82: [[72, 76], [90, 95]], 83: [[72, 76], [90, 95]], 84: [[74, 76], [90, 93]], 85: [[71, 76], [90, 96]] };
  for (const [y, runs] of Object.entries(posts)) p.row(+y, runs);
  for (let x = 78; x <= 87; x += 3) p.ink(x, 75, x + 1, 85);
  p.ink(71, 86, 96, 86);
  p.ink(76, 89, 91, 89); p.ink(76, 90, 76, 96); p.ink(91, 90, 91, 96); p.ink(78, 91, 89, 95); p.ink(76, 97, 91, 97);
  // steps and the brick foundation
  p.rows(106, 107, [[71, 96]]);
  p.rows(108, 109, [[28, 71], [96, 139]]);
  p.row(110, [[28, 139]]);
  p.row(111, [28, [32, 45], [49, 68], [71, 96], [100, 115], [119, 135], 139]);
  p.row(112, [28, [32, 45], [49, 68], 71, 96, [100, 115], [119, 135], 139]);
  p.row(113, [[28, 71], [96, 139]]);
  p.rows(114, 115, [28, 31, [35, 43], 47, [51, 66], [71, 96], 99, [103, 117], [121, 132], 136, 139]);
  p.rows(116, 117, [[28, 71], [96, 139]]);
}

// the props, 4 px sprites: [grid origin x, y in output px, rows]
const PROPS = [
  [55, 363, ['', '', '.......####', '.....########', '....##########', '...############', '...############', '..#############', '..###..#...#.##',
    '..#.#..#...#.#', '..#.#........#', '..###########', '..####.....#', '..#..##....##', '..#..##....##', '...#####..##', '....########', '.....##..##']],
  [123, 363, ['', '', '......########', '.....#........#', '....##.........#', '...###.........#', '...###############', '..################', '..#####..#...#.##',
    '..###.#..#...#.#', '..###.#........#', '...############', '.....###....##', '....#..##...#.#', '....#..######.#', '.....##..#..##', '.....########', '.....###..###']],
  [211, 379, ['', '', '.......####', '.....##....##', '....#........#', '...#.........##', '...#..........#', '..#..#..##..#..#', '..#...##..##...#',
    '..##..........##', '..#..#..##..#..#', '...#..##..##..#', '...###..##..###', '....##########']],
  [291, 365, ['', '', '......######', '....##......##', '...#..######..#', '..#..#......#..#', '..#.#..####..#.#', '..#..#......#..#', '..##..######..##',
    '..#.##......##.#', '..#.#.######.#.#', '..##..#..#.#.#.#', '..##..##...#.#.#', '..##..##...#.#.#', '..##..##...#.#.#', '..#..#.#..#.#.##', '...###...##.###', '.....########']],
  [369, 375, ['', '', '.......#####', '......##...##', '.....#.......#', '....#.#...#..##', '....#......##.#', '...#.#..#.....##', '...#..##.....#.#',
    '..####.........##', '..#.........#...#', '..##.........##.#', '..###..#......###', '..#####...#..####', '..##.....######.#', '..####..#####..##', '...#############',
    '...######..#####', '....###########', '.....#########', '.......#####', '.......#####', '.....#.######.#', '.....#########', '....##########',
    '....###########', '.....#######.##', '.......####.##']],
  [60, 453, ['', '', '.....#', '.....##', '....###..#', '.....##.##', '..##..#.#', '...##']],
  [120, 465, ['', '', '.....#', '..##.##..##', '...##.#.##']],
  [178, 463, ['', '', '....##', '..##..##', '..##..##', '....##']],
  [230, 457, ['', '', '......####', '.....#....#', '', '...##', '..#..#...###', '........#...#']],
  [302, 453, ['', '', '..#.#', '..#.#']],
  [330, 473, ['', '', '..#.#', '..#.#']],
];

const piece = definePiece({
  name: 'pixel-craft-4351144', width: SIZE, height: SIZE, fps: 1, loop: 0, seed: 1, seekable: true, pixelated: true,
  setup(ctx) {
    const src = ctx.source2d({ width: SIZE, height: SIZE, pixelated: true });
    const g = src.ctx2d;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
    house(pen(g, 3));
    g.fillStyle = '#fff'; g.fillRect(243, 6, 18, 1);   // the ridge cap's top row is 2 px tall in the sheet, off the 3 px grid
    for (const [ox, oy, rows] of PROPS) pen(g, 4, ox, oy).sprite(rows);
    src.upload();
    return { src };
  },
  frame(graph, ctx, t, s) {
    const hdr = graph.texture('hdr');
    // 1:1, one texel per pixel (textureLoad, no sampler): integer placement survives exactly
    screenPass(graph, { name: 'pixels', out: hdr, inputs: { src: s.src.use(graph) },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(srgb_to_linear(textureLoad(src, vec2i(floor(i.pos.xy)), 0).rgb), 1.0); }` });
    const two = post.onebit(graph, hdr, { level: 0.5 });
    post.display(graph, two, { tonemap: 'none', dither: 0 });
  },
});
export default piece;
runPiece(piece);
