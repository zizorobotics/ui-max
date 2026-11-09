// arena-9602191 (colour-bloom-1): an audio visualiser's Gray-Scott pattern pulled downward as it grows, under the tool's
// translucent slider panel. Process: one reaction-diffusion field (A, B) stepped as a cellular automaton whose rule is
// Gray-Scott plus a drip (each step a cell also takes a share of what the cell above holds, so every lobe trails a drip
// beneath it); the field lives at a quarter of the frame and is shown smooth; its B is read through a ramp of the
// reference's colours (blue, lilac, a teal-grey and amber fringe at the lobes' edges, pink) and lit from above (a lobe's
// lower edge faces down: dark blue under every lobe, lightening down the drip). The past is applied at birth: the
// pattern is grown on the CPU in setup with the same rule, so frame 0 already holds lobes and drips. The panel is drawn
// once on a 2D canvas (bars and labels measured off the gif, measure/panel.py) over the pattern darkened beneath it.
// Refuses: sharp edges, bloom, film grain, a still pattern.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { screenPass } from '../../../lib/engine/post.js';
import scanGrainPlugin from '../../../plugins/effect/scan-grain/index.js';

const W = 720, H = 720;
// the maze regime of Gray-Scott (rounded worm lobes) at a sixth of the frame; the past grown with a drip of 0.08 per
// step; during the clip a weaker drip and a feed that breathes on the generation (the music feeding the growth: the
// reference re-forms in place, it does not stream down: its frames show no vertical shift)
const RD = { scale: 6, feed: 0.039, kill: 0.058, dA: 1, dB: 0.5, drip: 0.07, dripLive: 0.03, steps: 8, pre: 3000, seedP: 0.1, seedBlock: 3,
  breathe: 0.0015, breatheRate: 0.09, vary: 0.0025 };
// the feed varies slowly over the field (the same sum of sines on the CPU and the GPU), so the pattern mixes holes,
// worms and lobes of many sizes instead of settling into a lattice
const fieldVary = (x, y) => Math.sin(x * 0.071 + 1.3) * Math.cos(y * 0.053 + 0.7) + 0.5 * Math.sin((x + 0.6 * y) * 0.113 + 2.1);
const N = { w: W / RD.scale, h: H / RD.scale };
// the panel, measured: bars every 50.6 px from y 12, 9 px tall, x 7.5 … 188.5; the light part's right end per bar;
// a label 21 px under each bar's top
const PANEL = { x1: 199.5, dim: [0.44, 0.45, 0.6], track: '#1c1b26', bar: '#dcdce0', text: '#d6d6da' };
const SLIDERS = [['feedRate', '0.0118', 18.5], ['c1r', '1.0', 188.5], ['c1g', '0.4167', 81.5], ['c1b', '0.3944', 77.5],
  ['c2r', '0.4722', 91.5], ['c2g', '0.2889', 57.5], ['c2b', '0.1111', 25.5], ['c3r', '0.5', 96.5], ['c3g', '0.5', 96.5],
  ['c3b', '0.0167', 10.5], ['c4r', '0.3167', 62.5], ['c4g', '0.1611', 33.5], ['c4b', '0.75', 142.5], ['distance', '0.9444', 39.5]];
const BAR_Y = [12, 62, 113, 163, 214, 264, 315, 366, 416, 467, 517, 568, 618, 670, 719];

const RULE = /* wgsl */ `
const RD_FEED: f32 = ${RD.feed};
const RD_KILL: f32 = ${RD.kill};
const RD_DA: f32 = ${RD.dA.toFixed(4)};
const RD_DB: f32 = ${RD.dB.toFixed(4)};
const RD_DRIP: f32 = ${RD.dripLive};
const RD_BREATHE: f32 = ${RD.breathe};
const RD_RATE: f32 = ${RD.breatheRate};
const RD_VARY: f32 = ${RD.vary};
fn rule(c: vec4f, n: array<vec4f, 8>, coord: vec2i) -> vec4f {
  let lap = (n[0] + n[2] + n[4] + n[6]) * 0.2 + (n[1] + n[3] + n[5] + n[7]) * 0.05 - c;
  let abb = c.r * c.g * c.g;
  let g = U.gen;
  let x = f32(coord.x); let y = f32(coord.y);
  let fv = sin(x * 0.071 + 1.3) * cos(y * 0.053 + 0.7) + 0.5 * sin((x + 0.6 * y) * 0.113 + 2.1);
  let feed = RD_FEED + RD_VARY * fv + RD_BREATHE * (sin(g * RD_RATE) + 0.5 * sin(g * RD_RATE * 2.7 + 1.3));
  let na = c.r + RD_DA * lap.r - abb + feed * (1.0 - c.r);
  let nb = c.g + RD_DB * lap.g + abb - (RD_KILL + feed) * c.g;
  // the drip: a share of the cell above (n[0] is up on screen) comes down every step
  return vec4f(clamp(mix(na, n[0].r, RD_DRIP), 0.0, 1.0), clamp(mix(nb, n[0].g, RD_DRIP), 0.0, 1.0), 0.0, 1.0);
}`;

// the same rule on the CPU (wrap boundary, the 3 x 3 Laplacian of fields.js): the pattern's past, grown before frame 0
function pregrow(rng) {
  const { w, h } = N, n = w * h;
  let A = new Float32Array(n).fill(1), B = new Float32Array(n), A2 = new Float32Array(n), B2 = new Float32Array(n);
  const bs = RD.seedBlock;
  for (let y = 0; y < h; y += bs) for (let x = 0; x < w; x += bs) {
    if (rng() >= RD.seedP) continue;          // sparse seeds: A 0.5, B 0.25 in a block (a dense seed uses A up and dies)
    for (let j = 0; j < bs; j++) for (let i = 0; i < bs; i++) if (y + j < h && x + i < w) { A[(y + j) * w + x + i] = 0.5; B[(y + j) * w + x + i] = 0.25; }
  }
  for (let s = 0; s < RD.pre; s++) {
    for (let y = 0; y < h; y++) {
      const ym = ((y - 1 + h) % h) * w, y0 = y * w, yp = ((y + 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1 + w) % w, xp = (x + 1) % w, k = y0 + x;
        const a = A[k], b = B[k];
        const la = (A[ym + x] + A[y0 + xp] + A[yp + x] + A[y0 + xm]) * 0.2 + (A[ym + xp] + A[yp + xp] + A[yp + xm] + A[ym + xm]) * 0.05 - a;
        const lb = (B[ym + x] + B[y0 + xp] + B[yp + x] + B[y0 + xm]) * 0.2 + (B[ym + xp] + B[yp + xp] + B[yp + xm] + B[ym + xm]) * 0.05 - b;
        const abb = a * b * b;
        const f = RD.feed + RD.vary * fieldVary(x, y);
        const na = a + RD.dA * la - abb + f * (1 - a);
        const nb = b + RD.dB * lb + abb - (RD.kill + f) * b;
        A2[k] = Math.min(1, Math.max(0, na + (A[ym + x] - na) * RD.drip));
        B2[k] = Math.min(1, Math.max(0, nb + (B[ym + x] - nb) * RD.drip));
      }
    }
    [A, A2] = [A2, A]; [B, B2] = [B2, B];
  }
  const data = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { data[k * 4] = A[k]; data[k * 4 + 1] = B[k]; data[k * 4 + 3] = 1; }
  return data;
}

const FS = /* wgsl */ `
fn hexc(r: f32, g: f32, b: f32) -> vec3f { return vec3f(r, g, b) / 255.0; }
// B (0 … ~0.4) through the reference's colours, display values
fn ramp(v: f32) -> vec3f {
  let t = clamp(v / U.bmax, 0.0, 1.0);
  var c = mix(hexc(120.0, 124.0, 218.0), hexc(100.0, 108.0, 219.0), smoothstep(0.0, 0.2, t));
  c = mix(c, hexc(156.0, 146.0, 219.0), smoothstep(0.2, 0.42, t));
  c = mix(c, hexc(165.0, 168.0, 190.0), smoothstep(0.42, 0.52, t));
  c = mix(c, hexc(190.0, 160.0, 140.0), smoothstep(0.52, 0.58, t));
  c = mix(c, hexc(186.0, 150.0, 216.0), smoothstep(0.58, 0.66, t));
  c = mix(c, hexc(201.0, 147.0, 217.0), smoothstep(0.66, 0.8, t));
  c = mix(c, hexc(222.0, 150.0, 222.0), smoothstep(0.8, 1.0, t));
  // thin bands high in the ramp: B ripples round every hole, so they draw the lobes' outlines in the pink
  c = mix(c, hexc(176.0, 160.0, 228.0), U.bands * exp(-pow((t - U.band1) / 0.022, 2.0)));
  c = mix(c, hexc(150.0, 170.0, 200.0), 0.7 * U.bands * exp(-pow((t - U.band2) / 0.018, 2.0)));
  return c;
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let px = i.uv * F.res;
  let du = vec2f(0.0, 1.0 / f32(textureDimensions(st).y));
  // (b below is B softened over its four neighbours: the reference's edges are soft, about 2.6 px)
  let ds = vec2f(1.0 / f32(textureDimensions(st).x), 0.0);
  let b = 0.6 * textureSampleLevel(st, linear, i.uv, 0.0).g + 0.1 * (textureSampleLevel(st, linear, i.uv + ds, 0.0).g
        + textureSampleLevel(st, linear, i.uv - ds, 0.0).g + textureSampleLevel(st, linear, i.uv + du, 0.0).g + textureSampleLevel(st, linear, i.uv - du, 0.0).g);
  let up = textureSampleLevel(st, linear, i.uv - du * U.reach, 0.0).g;
  let dn = textureSampleLevel(st, linear, i.uv + du * U.reach, 0.0).g;
  // lit from above: where B falls going down (a lobe's lower edge) the surface faces down and darkens
  let shade = clamp(1.0 + U.light * (dn - up) / U.bmax, U.floor, 1.25);
  var c = ramp(b) * shade;
  c = mix(c * vec3f(0.24, 0.26, 0.62), c, smoothstep(U.floor, 1.0, shade));
  // the panel: the pattern darkened beneath it, then its bars and labels (a display-encoded canvas)
  let inPanel = px.x < U.panelX;
  c = select(c, c * U.dim, inPanel);
  let ov = textureSampleLevel(panel, linear, i.uv, 0.0);
  c = mix(c, ov.rgb, ov.a);
  return vec4f(srgb_to_linear(clamp(c, vec3f(0.0), vec3f(1.0))), 1.0);
}`;

function drawPanel(s) {
  const g = s.ctx2d;
  g.clearRect(0, 0, W, H);
  BAR_Y.forEach((y, k) => {
    const sl = SLIDERS[k];
    g.fillStyle = PANEL.track; g.fillRect(7.5, y, 181, 9);
    g.fillStyle = PANEL.bar; g.fillRect(7.5, y, (sl ? sl[2] : 30) - 7.5, 9);
    if (!sl) return;
    g.fillStyle = PANEL.text; g.font = '11px Consolas, "Courier New", monospace'; g.textBaseline = 'alphabetic';
    g.fillText(`${sl[0]}: ${sl[1]}`, 7.5, y + 29);
  });
  s.upload();
}

const piece = definePiece({
  name: '9602191-drip-lobes', width: W, height: H, fps: 33.33, loop: 52, seed: 9602191, seekable: false,
  params: {
    bmax: { value: 0.36, min: 0.1, max: 0.6, step: 0.01 }, light: { value: 1.6, min: 0, max: 6, step: 0.05 },
    reach: { value: 1.5, min: 0.5, max: 4, step: 0.1 }, floor: { value: 0.45, min: 0, max: 1, step: 0.01 },
    bands: { value: 0.8, min: 0, max: 1, step: 0.01 }, band1: { value: 0.86, min: 0.5, max: 1, step: 0.005 },
    band2: { value: 0.72, min: 0.5, max: 1, step: 0.005 },
  },
  async setup(ctx) {
    const data = pregrow(ctx.rng);
    const ca = ctx.automaton({ label: 'drip', width: N.w, height: N.h, rule: { wgsl: RULE }, boundary: 'wrap', seed: { data } });
    const panel = ctx.source2d({ width: W, height: H });
    drawPanel(panel);
    return { ca, panel };
  },
  frame(graph, ctx, t, s) {
    const st = s.ca.step(graph, { steps: RD.steps });
    const hdr = graph.texture('hdr');
    const p = t.params;
    screenPass(graph, { name: 'lobes', out: hdr, inputs: { st, panel: s.panel.use(graph) },
      params: { bmax: p.bmax, light: p.light, reach: p.reach, floor: p.floor, bands: p.bands, band1: p.band1, band2: p.band2,
        panelX: PANEL.x1, dim: PANEL.dim }, fs: FS });
    const soft = post.blur(graph, hdr, { radius: 0.3 });
    const grained = scanGrainPlugin.effects.scanGrain(graph, soft, { amount: 0.034, mono: 0.3, soft: 0, block: 0, coverage: 1, dark: 0.3, seed: 3 });
    post.display(graph, grained, { tonemap: 'none', dither: 0 });
  },
});
export default piece;
runPiece(piece);
