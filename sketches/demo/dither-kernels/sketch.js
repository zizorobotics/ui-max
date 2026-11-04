// Engine demo, not a recreation: one lit sphere over a tone ramp, put through every screen print.js has, so a
// bot can see each texture before choosing. Row 1: error diffusion (Floyd–Steinberg, Atkinson, Jarvis,
// Stucki). Row 2: Burkes, Sierra, Sierra Lite, Atkinson compensated (Atkinson's texture, the input's tones).
// Row 3: blue noise, Bayer 8 × 8, hatch (two families), stipple. Each cell is 240 px, at scale 1.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import { errorDiffuse, hatch, stipple, collage } from '../../../lib/engine/print.js';
import { imagePass } from '../../../lib/engine/image.js';

const INK = '#14130f', PAPER = '#f1eee6', C = 240;
const CELLS = [
  ['floyd', (g, s) => errorDiffuse(g, s, { kernel: 'floyd', ink: INK, paper: PAPER })],
  ['atkinson', (g, s) => errorDiffuse(g, s, { kernel: 'atkinson', ink: INK, paper: PAPER })],
  ['jarvis', (g, s) => errorDiffuse(g, s, { kernel: 'jarvis', ink: INK, paper: PAPER })],
  ['stucki', (g, s) => errorDiffuse(g, s, { kernel: 'stucki', ink: INK, paper: PAPER })],
  ['burkes', (g, s) => errorDiffuse(g, s, { kernel: 'burkes', ink: INK, paper: PAPER })],
  ['sierra', (g, s) => errorDiffuse(g, s, { kernel: 'sierra', ink: INK, paper: PAPER })],
  ['sierralite', (g, s) => errorDiffuse(g, s, { kernel: 'sierralite', ink: INK, paper: PAPER })],
  ['atkinson compensated', (g, s) => errorDiffuse(g, s, { kernel: 'atkinson', compensate: 1, ink: INK, paper: PAPER })],
  ['bluenoise', (g, s) => errorDiffuse(g, s, { kernel: 'bluenoise', ink: INK, paper: PAPER })],
  ['bayer', (g, s) => errorDiffuse(g, s, { kernel: 'bayer', ink: INK, paper: PAPER })],
  ['hatch 45 / -45', (g, s) => hatch(g, s, { angles: [45, -45], spacing: 5, ink: INK, paper: PAPER })],
  ['stipple', (g, s) => stipple(g, s, { spacing: 5, ink: INK, paper: PAPER })],
];

// a sphere lit from the upper left over a left-to-right tone ramp (the bottom fifth)
const SCENE = `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy / ${C}.0;
  if (p.y > 0.8) { return vec4f(vec3f(pow(p.x, 2.2)), 1.0); }
  let q = (p - vec2f(0.5, 0.4)) / 0.36;
  let r2 = dot(q, q);
  if (r2 > 1.0) { return vec4f(vec3f(0.92 - 0.25 * p.y), 1.0); }
  let n = vec3f(q.x, -q.y, sqrt(1.0 - r2));
  let l = normalize(vec3f(-0.6, 0.6, 0.55));
  return vec4f(vec3f(0.03 + 0.8 * max(dot(n, l), 0.0)), 1.0);
}`;

const piece = definePiece({
  name: 'dither-kernels',
  width: C * 4, height: C * 3, fps: 30, loop: 0, seed: 1,
  seekable: true, pixelated: true,
  frame(graph) {
    const src = graph.texture('scene', { width: C, height: C });
    screenPass(graph, { name: 'scene', out: src, fs: SCENE });
    const sheet = graph.texture('sheet');
    graph.pass('sheet-clear', { color: [{ handle: sheet, clear: { r: 0.88, g: 0.86, b: 0.81, a: 1 } }] }, () => {});
    CELLS.forEach(([, fn], k) => imagePass(graph, fn(graph, src), { out: sheet, rect: [(k % 4) * C, Math.floor(k / 4) * C, C, C], filter: 'nearest', name: `cell-${k}` }));
    // labels: small tags pasted on each cell, with a lifted shadow
    const out = collage(graph, sheet, { seed: 2, layers: CELLS.map(([name], k) => ({
      src: { text: ` ${name} `, font: '600 15px Consolas, monospace', color: '#14130f', background: '#f1eee6', padding: 3 },
      mask: 'rect', rect: [(k % 4) * C + 6, Math.floor(k / 4) * C + 6, 0.62 * name.length * 15 / 1.6 + 16, 0], fit: 'stretch', shadow: { offset: [2, 2], blur: 2, opacity: 0.3 } })) });
    post.display(graph, out, { tonemap: 'none', dither: 0 });
  },
});

export default piece;
runPiece(piece);
