// The marquee strip's lettering, as a picture: the WORDS below, each followed by a diamond, three times over, white on
// black, 2048 x 64 (a power of two each way, so the page's WebGL can repeat it along the strip). The page
// (home-v1/Tape.tsx) reads it by arc length along the strip, the way the library's system/ribbon fills a band. Baked
// here, in the tags' own lettering (Bahnschrift, bold), so every phone shows the same letters.
// Writes the picture (public/uimax/tape.png) and how long a stretch of strip it covers (home-v1/lettering.ts).
// No GPU: a plain 2D canvas in a headless page.   node projects/yascuts-v1/pieces/tape/mask.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../../../tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, '..', '..', '..', '..', 'yascuts-import');
// what the strip says, over and over (the user's line, 2026-11-15)
const WORDS = ['YAS CUTS', '3000+ SALONS!'];
const ACROSS = 36;   // art pixels across the strip (the page takes it from here); the picture's 64 rows are spread over them

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--disable-gpu', '--no-first-run'] });
const page = await browser.newPage();
const out = await page.evaluate((WORDS) => {
  const W = 2048, H = 64, N = 3, CAP = 32, D = 10, GAP = 24;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // the size at which a capital is CAP pixels tall
  let size = 48;
  const set = () => { g.font = `700 condensed ${size}px Bahnschrift, "Arial Narrow", sans-serif`; try { g.letterSpacing = `${(size * 0.07).toFixed(2)}px`; } catch {} };
  set();
  size *= CAP / g.measureText('H').actualBoundingBoxAscent; set();
  const widths = WORDS.map((w) => g.measureText(w).width);
  // one round: every word, a space, a diamond, a space; laid out at its own size, then the whole row fitted to the
  // picture's width (the page is told how long a stretch of strip that is, so the letters keep their shape)
  const round = widths.reduce((a, b) => a + b, 0) + WORDS.length * (2 * GAP + 2 * D);
  const natural = N * round;
  const y = Math.round(H / 2 + g.measureText('H').actualBoundingBoxAscent / 2);
  g.scale(W / natural, 1);
  let x = GAP / 2;
  for (let k = 0; k < N; k++) {
    WORDS.forEach((word, i) => {
      g.fillText(word, x, y);
      x += widths[i] + GAP;
      const cx = x + D, cy = H / 2;
      g.beginPath(); g.moveTo(cx - D, cy); g.lineTo(cx, cy - D); g.lineTo(cx + D, cy); g.lineTo(cx, cy + D); g.closePath(); g.fill();
      x += 2 * D + GAP;
    });
  }
  return { url: c.toDataURL('image/png'), size: +size.toFixed(2), natural, rows: H };
}, WORDS);
await browser.close();
const png = Buffer.from(out.url.split(',')[1], 'base64');
const unit = +(out.natural * ACROSS / out.rows).toFixed(1);
writeFileSync(join(here, 'mask.png'), png);
mkdirSync(join(site, 'public', 'uimax'), { recursive: true });
writeFileSync(join(site, 'public', 'uimax', 'tape.png'), png);
// (not "tape.ts": on a file system that ignores case that is Tape.tsx's own name)
writeFileSync(join(site, 'src', 'components', 'home-v1', 'lettering.ts'),
  '// Written by UI-Design/projects/yascuts-v1/pieces/tape/mask.mjs: the marquee strip\'s lettering picture.\n'
  + '// unit: the art pixels of strip one picture covers before it repeats.\n'
  + '// across: how wide the strip is, in art pixels.\n'
  + `export const TAPE = ${JSON.stringify({ src: '/uimax/tape.png', unit, across: ACROSS, says: WORDS.join(' * ') })} as const;\n`);
console.log(`tape: "${WORDS.join(' * ')}" at ${out.size} px, ${png.length} bytes; one picture covers ${unit} art pixels of strip`);
