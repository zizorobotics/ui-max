// Shared helpers for the in-browser GPU tests. Each test makes its own engine on its own canvas.
import { createEngine } from '../../lib/engine/index.js';

export const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
export const near = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;

export function canvas(w = 64, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; document.body.appendChild(c); return c;
}
export async function engine(w, h, opts = {}) { return createEngine({ canvas: canvas(w, h), debug: true, ...opts }); }

// an 8-bit readback pixel as [r, g, b, a]
export function pixel(rb, x, y) { const i = (y * rb.width + x) * 4; return [rb.data[i], rb.data[i + 1], rb.data[i + 2], rb.data[i + 3]]; }
// a raw (float) readback texel as [r, g, b, a]
export function texel(rb, x, y) { const i = (y * rb.width + x) * 4; return [rb.data[i], rb.data[i + 1], rb.data[i + 2], rb.data[i + 3]]; }
// mean of one channel over a float or 8-bit readback
export function mean(rb, channel = 0) { let s = 0; const n = rb.width * rb.height; for (let i = 0; i < n; i++) s += rb.data[i * 4 + channel]; return s / n; }
