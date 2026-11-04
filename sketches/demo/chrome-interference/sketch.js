// Recreation of arena-32412084 ("havok_in.png": the INTERFERENCE logo, an Amiga picture in 30 colours).
// The process, not the picture: black chrome letters raytraced in a studio whose sky is black and whose floor is a
// dark teal, the camera's eye at the height of the letters' lower third (a flat mirror shows the horizon exactly
// at the eye's height, so the teal fills the bottom of every letter); the word turned 18° so each letter shows its
// pale right-hand wall, seen through a long lens; the right half fading to grey as copper bars would paint it.
// Behind: a white ribbon that folds back at the F and shades the ribbon after the fold, recessed panels and
// construction lines. Last, the whole frame forced into the logo's own 30-colour palette with an ordered dither,
// the way the paint program held it.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post, screenPass } from '../../../lib/engine/index.js';
import { layoutText } from '../../../lib/engine/text.js';
import { text3d, amiga } from '../../../lib/engine/textsdf.js';

// every colour in the reference (all 30), 12-bit Amiga values
const PALETTE = ['#000000', '#f0f0f0', '#202020', '#d0e0e0', '#001020', '#303030', '#002030', '#201010', '#101010', '#505050',
  '#a0c0d0', '#909090', '#707070', '#90b0c0', '#e0e0e0', '#7090a0', '#d0d0d0', '#b0b0b0', '#a0a0a0', '#100000',
  '#606060', '#302020', '#808080', '#103040', '#306070', '#407080', '#104050', '#508090', '#205060', '#403030'];
const FONT = 'condensed 700 200px Bahnschrift';
const PX = 100;                                   // pixels per world unit in the letters' plane
const CAPS = { left: 45, right: 690, top: 358, bottom: 453 };   // where the reference's capitals sit (px)

// the flat things behind the letters, drawn in the reference's colours (pixel coordinates)
const BACKDROP = /* wgsl */ `
fn rgb8(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn inside(p: vec2f, r: vec4f) -> bool { return p.x >= r.x && p.x <= r.z && p.y >= r.y && p.y <= r.w; }
// a recessed panel: a 1 px light rim, a dark inner shadow along its top and left, the fill
fn panel(p: vec2f, r: vec4f, fill: vec3f, rim: vec3f, shade: vec3f, c: vec3f) -> vec3f {
  if (!inside(p, r)) { return c; }
  if (!inside(p, vec4f(r.xy + 1.0, r.zw - 1.0))) { return rgb8(rim); }
  if (p.x < r.x + 5.0 || p.y < r.y + 5.0) { return rgb8(shade); }
  return rgb8(fill);
}
fn hline(p: vec2f, y: f32, x0: f32, x1: f32) -> bool { return p.y == y && p.x >= x0 && p.x <= x1; }
fn vline(p: vec2f, x: f32, y0: f32, y1: f32) -> bool { return p.x == x && p.y >= y0 && p.y <= y1; }
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = floor(i.pos.xy);
  var c = vec3f(0.0);
  // construction lines
  if (vline(p, 356.0, 0.0, 236.0) || vline(p, 276.0, 160.0, 290.0) || hline(p, 103.0, 340.0, 415.0) || hline(p, 250.0, 217.0, 295.0)
      || vline(p, 60.0, 476.0, 548.0) || hline(p, 508.0, 4.0, 60.0) || vline(p, 616.0, 300.0, 548.0) || hline(p, 540.0, 560.0, 704.0)
      || vline(p, 540.0, 280.0, 330.0) || hline(p, 290.0, 480.0, 704.0)) { c = rgb8(vec3f(48.0)); }
  // panels, back to front
  c = panel(p, vec4f(252.0, 116.0, 517.0, 161.0), vec3f(32.0), vec3f(48.0), vec3f(16.0), c);
  c = panel(p, vec4f(294.0, 76.0, 339.0, 261.0), vec3f(32.0, 16.0, 16.0), vec3f(48.0, 32.0, 32.0), vec3f(16.0, 0.0, 0.0), c);
  c = panel(p, vec4f(170.0, 176.0, 445.0, 235.0), vec3f(0.0, 16.0, 32.0), vec3f(0.0, 32.0, 48.0), vec3f(0.0, 8.0, 16.0), c);
  c = panel(p, vec4f(28.0, 292.0, 85.0, 510.0), vec3f(32.0), vec3f(48.0), vec3f(16.0), c);
  c = panel(p, vec4f(538.0, 320.0, 611.0, 531.0), vec3f(32.0), vec3f(48.0), vec3f(16.0), c);
  c = panel(p, vec4f(612.0, 292.0, 649.0, 319.0), vec3f(32.0), vec3f(48.0), vec3f(16.0), c);
  // the ribbon: white over a pale cyan lower band, a pale tab with a teal gradient at its left end
  if (p.y >= 336.0 && p.y <= 469.0 && (p.x < 322.0 || p.x > 350.0)) {
    var b = select(rgb8(vec3f(240.0)), rgb8(vec3f(208.0, 224.0, 224.0)), p.y >= 424.0);
    if (p.x < 28.0) {
      b = rgb8(vec3f(208.0, 224.0, 224.0));
      if (p.x >= 8.0 && p.y >= 372.0 && p.y <= 440.0) { b = mix(rgb8(vec3f(16.0, 48.0, 64.0)), rgb8(vec3f(208.0, 224.0, 224.0)), (p.y - 372.0) / 68.0); }
    }
    // the fold throws a shadow on the ribbon after it: black (teal below the band line) fading out over 130 px
    if (p.x > 350.0) { b = mix(select(vec3f(0.0), rgb8(vec3f(0.0, 32.0, 48.0)), p.y >= 424.0), b, smoothstep(350.0, 480.0, p.x)); }
    c = b;
  }
  // the fold: the ribbon turns back between x 322 and 350, opening up and down as it turns
  if (p.x >= 322.0 && p.x <= 350.0) {
    let k = (p.x - 322.0) / 28.0;
    if (p.y >= mix(336.0, 318.0, k * k) && p.y <= mix(469.0, 487.0, k * k)) { c = mix(rgb8(vec3f(240.0)), rgb8(vec3f(150.0)), k); }
  }
  return vec4f(c, 1.0);
}`;

const piece = definePiece({
  name: 'chrome-interference', width: 704, height: 548, fps: 1, loop: 0, seed: 1, seekable: true, pixelated: true,
  params: {
    turn: { value: -18, min: -40, max: 0, step: 1 },          // degrees about Y: how much of each right-hand wall shows
    eye: { value: -0.12, min: -0.5, max: 0.5, step: 0.01 },   // camera height = the horizon line on the letters (world, caps centre 0)
    depth: { value: 0.32, min: 0.05, max: 0.6, step: 0.01 },
    dither: { value: 0.45, min: 0, max: 2, step: 0.05 },      // ordered-dither strength: gradients only, flat areas stay flat
    spacing: { value: 28, min: 0, max: 60, step: 1 },          // px between letters at 200 px (the reference keeps gaps)
  },

  setup(ctx) {
    const logo = text3d(ctx.engine, {
      text: 'iNTERFERENCE', font: FONT, letterSpacing: ctx.params.spacing, depth: 0.2, bevel: 0.006, bevelShape: 'round', label: 'interference',
      material: { albedo: [1, 1, 1], metallic: 1, roughness: 0.02 },                    // a black mirror: it shows the studio
      side: { albedo: '#a8c8dc', metallic: 0, roughness: 0.8 },                          // the walls are pale painted metal
      ramp: { stops: [[0, '#000000'], [0.5, '#000000'], [1, '#8a8a8a']], axis: 'x', into: 'emissive' },
      env: { preset: 'black', zenith: [0, 0, 0], sky: [0, 0, 0], ground: '#002030', nadir: '#001018', sharp: 1, horizon: 0 },
      lights: [{ pos: [14, 7, 12], color: [1, 1, 1], intensity: 800, radius: 1 }], ambient: [0, 0, 0],
      reflections: 0, ao: false, shadows: 'none',
    });
    // size the capitals to the reference: cap height and width in world units at PX pixels per unit
    const L = layoutText({ text: 'N', font: FONT }), cap = (L.glyphs[0].bbox[3] - L.glyphs[0].bbox[1]) / L.metrics.size;
    const size = (CAPS.bottom - CAPS.top) / PX / cap;
    logo.set({ size });
    // the ink box is centred on the object origin; move it so the capitals' centre is the origin instead
    const s = logo.sdf, n = s.layout.glyphs.find((g) => g.ch === 'N'), wpp = size / L.metrics.size;
    const capMid = s.padding + (n.bbox[1] + n.bbox[3]) / 2, inkMid = (s.ink[1] + s.ink[3]) / 2;
    return { logo, wpp, lift: (capMid - inkMid) * wpp };
  },

  frame(graph, ctx, t, st) {
    const turn = t.params.turn * Math.PI / 180, b = st.logo.bounds;
    const sx = (CAPS.right - CAPS.left) / PX / (b.width * Math.cos(turn) + t.params.depth * Math.abs(Math.sin(turn)));
    st.logo.set({ rotate: [0, t.params.turn, 0], scale: [sx, 1, 1], position: [0, st.lift, 0], depth: t.params.depth });
    // a long lens; the world origin (the capitals' centre) lands on the reference's caps centre
    const D = 30, cx = ((CAPS.left + CAPS.right) / 2 - 352) / PX, cy = ((CAPS.top + CAPS.bottom) / 2 - 274) / PX;
    ctx.camera.fov = 2 * Math.atan(548 / 2 / PX / D) * 180 / Math.PI;
    ctx.camera.lookAt([-cx, t.params.eye, D], [-cx, cy, 0]);

    const hdr = graph.texture('hdr');
    screenPass(graph, { name: 'backdrop', out: hdr, fs: BACKDROP });
    st.logo.render(graph, { target: hdr });
    // the reference is a low-res picture shown at 2×: 2 px cells, then its own palette
    const pal = amiga(graph, hdr, { colors: PALETTE, dither: 'bayer4', spread: t.params.dither, cell: 2 });
    post.display(graph, pal, { tonemap: 'none', exposure: 1, dither: 0 });
  },
});

export default piece;
runPiece(piece);
