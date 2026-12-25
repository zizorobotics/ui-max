// The hero alone at several widths (it re-lays itself: the marquee strip finds its route from the page), so the strip,
// the scissors and the words can be checked against each other without the app's browser pane. The site must be running
// on :3000.   node projects/yascuts-v1/shots-hero.mjs [--ar] [width …]     → projects/yascuts-v1/shots/hero-<width>.png
// --twice also takes a second picture 0.45 s on (the strip in the wind); --click picks the scissors up at each width.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'shots');
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const arabic = args.includes('--ar');
// a size is a width (its usual height is taken) or WIDTHxHEIGHT
const sizes = args.filter((a) => /^\d+(x\d+)?$/.test(a)).map((a) => a.split('x').map(Number));
const SIZES = (sizes.length ? sizes : [[1440], [1024], [700], [390]]).map(([w, h]) => (w < 500
  ? { width: w, height: h ?? 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { width: w, height: h ?? (w >= 1200 ? 900 : 820), deviceScaleFactor: 1 }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'] });
for (const size of SIZES) {
  const page = await browser.newPage();
  await page.setViewport(size);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && m.text().startsWith('tape'))) errors.push(m.text()); });
  if (arabic) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('yascuts_locale', 'ar'); } catch {} });
  await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await sleep(6000);
  const name = `hero-${arabic ? 'ar-' : ''}${size.width}`;
  await page.screenshot({ path: join(out, `${name}.png`) });
  if (args.includes('--twice')) { await sleep(450); await page.screenshot({ path: join(out, `${name}-b.png`) }); }
  const info = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
    const c = document.querySelector('.v1-tape');
    return { hero: r('.v1-hero'), shears: r('.v1-shears'), copy: r('.v1-hero-copy'), tape: c ? [c.width, c.height] : null, overflowX: document.documentElement.scrollWidth - window.innerWidth };
  });
  console.log(`${name}: hero ${info.hero}, shears ${info.shears}, strip canvas ${info.tape}, sideways overflow ${info.overflowX} px, ${errors.length} errors`);
  for (const e of errors.slice(0, 6)) console.log(`   ! ${e.slice(0, 220)}`);
  if (args.includes('--click')) {
    // pick the scissors up: three looks at the flight, then where the page came to rest
    const box = info.shears;
    const at = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    if (size.hasTouch) await page.touchscreen.tap(at[0], at[1]); else await page.mouse.click(at[0], at[1]);
    for (const [label, wait] of [['fly-a', 200], ['fly-b', 350], ['fly-c', 350]]) { await sleep(wait); await page.screenshot({ path: join(out, `${name}-${label}.png`) }); }
    await sleep(2600);
    const rest = await page.evaluate(() => ({ y: Math.round(window.scrollY), salons: Math.round(document.querySelector('#salons')?.getBoundingClientRect().top ?? NaN) }));
    console.log(`${name}: after the pick-up the page is at ${rest.y} px, the salons section ${rest.salons} px from the top`);
  }
  await page.close();
}
await browser.close();
