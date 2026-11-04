// pixelScale: a 48 × 32 pixel drawing (Canvas2D at art resolution) shown at exactly 4 × 4 screen pixels per art pixel in a
// 202 × 140 frame, which is not a multiple of it: every block is 4 px, none is 3 or 5 (a nearest blit through uv would
// slip one every few blocks). The art's corner sits at (5, 6); round it, the background. Flat colour out: no tone map,
// no dither. Canvas colours are written linear, so the display's sRGB encoding gives back the drawn hex.
import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { pixelScale } from '../../../lib/engine/looks.js';   // post.pixelScale once it is registered in post.js

const lin = (hex) => { const n = parseInt(hex.slice(1), 16); return [16, 8, 0].map((s) => { const v = ((n >> s) & 255) / 255; return Math.round(255 * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); }); };
const fill = (g, hex) => { const [r, gg, b] = lin(hex); g.fillStyle = `rgb(${r}, ${gg}, ${b})`; };

const piece = definePiece({
  name: 'finish-pixel', width: 202, height: 140, fps: 12, loop: 24, seed: 1, pixelated: true,
  setup(ctx) {
    const art = ctx.source2d({ width: 48, height: 32, pixelated: true });
    return { art };
  },
  frame(graph, ctx, t, st) {
    const g = st.art.ctx2d;
    g.imageSmoothingEnabled = false;
    // sky in three bands, a sun that bobs, hills, a house with a lit window
    fill(g, '#2b2d42'); g.fillRect(0, 0, 48, 32);
    fill(g, '#3d405b'); g.fillRect(0, 10, 48, 22);
    fill(g, '#e07a5f'); const sy = 5 + Math.round(Math.sin(t.phase * Math.PI * 2) * 1.5);
    g.fillRect(36, sy, 4, 4); g.fillRect(35, sy + 1, 6, 2);
    fill(g, '#81b29a'); for (let x = 0; x < 48; x++) { const h = 22 + Math.round(2 * Math.sin(x * 0.35) + Math.sin(x * 0.9)); g.fillRect(x, h, 1, 32 - h); }
    fill(g, '#f4f1de'); g.fillRect(10, 15, 12, 9);
    fill(g, '#e07a5f'); for (let k = 0; k < 7; k++) g.fillRect(9 + k, 14 - k, 14 - 2 * k, 1);
    fill(g, '#2b2d42'); g.fillRect(14, 19, 3, 5);
    fill(g, t.frame % 12 < 6 ? '#f2cc8f' : '#3d405b'); g.fillRect(18, 17, 2, 2);
    st.art.upload();
    const big = pixelScale(graph, st.art.use(graph), { scale: 4, offset: [5, 6], background: '#14141c' });
    post.display(graph, big, { tonemap: 'none', dither: 0 });
  },
});

export default piece;
runPiece(piece);
