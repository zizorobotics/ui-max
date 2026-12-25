// Arabic area names as mask pictures. text3d lays a text out glyph by glyph, which cannot join Arabic letters, so the
// browser's own text layout writes each name (white on black, 4x the tag's pixels) and text3d extrudes the picture.
// No GPU: a plain 2D canvas in a headless page.   node projects/yascuts-v1/pieces/tags/masks.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../../../tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const NAMES = { salmiya: 'السالمية', hawally: 'حولي', kuwait_city: 'مدينة الكويت', farwaniya: 'الفروانية', jabriya: 'الجابرية', mishref: 'مشرف' };
const H = 384, MARGIN = 150, FONT = '700 215px "Segoe UI", Tahoma, Arial, sans-serif';

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--disable-gpu', '--no-first-run'] });
const page = await browser.newPage();
const sizes = {};
for (const [key, text] of Object.entries(NAMES)) {
  const out = await page.evaluate(({ text, H, MARGIN, FONT }) => {
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = FONT; probe.direction = 'rtl';
    const m = probe.measureText(text);
    const w = 2 * Math.ceil((m.actualBoundingBoxLeft + m.actualBoundingBoxRight + 2 * MARGIN) / 8) * 4;   // a multiple of 8
    const c = document.createElement('canvas'); c.width = w; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, H);
    g.font = FONT; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    // centre the ink box vertically
    const y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    g.fillText(text, w / 2, y);
    return { w, url: c.toDataURL('image/png') };
  }, { text, H, MARGIN, FONT });
  const dir = join(here, `${key}-ar`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'mask.png'), Buffer.from(out.url.split(',')[1], 'base64'));
  sizes[key] = { width: out.w, height: H };
  console.log(`${key}-ar: mask ${out.w} x ${H}`);
}
await browser.close();
writeFileSync(join(here, 'masks.json'), JSON.stringify(sizes, null, 1) + '\n');
