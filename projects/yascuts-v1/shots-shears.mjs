// Tries the hero's scissors on the local site in a headless page: moves the mouse round them (do the tips follow?),
// then picks them up (do they fly off, and does the page go to the salons?). Site on :3000.
//   node projects/yascuts-v1/shots-shears.mjs [phone]      → projects/yascuts-v1/shots/shears-*.png
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'shots');
mkdirSync(out, { recursive: true });
const phone = process.argv.includes('phone');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1440, height: 900, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
await sleep(6000);
const tag = phone ? 'phone' : 'desktop';
const box = await page.evaluate(() => { const r = document.querySelector('.v1-shears-hit canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const clip = { x: Math.max(0, box.x - 140), y: Math.max(0, box.y - 120), width: box.w + 280, height: box.h + 240 };
const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
if (!phone) {
  for (const [name, dx, dy] of [['right', 300, 0], ['up-left', -260, -200], ['down', 20, 260]]) {
    await page.mouse.move(cx + dx, cy + dy, { steps: 6 });
    await sleep(900);
    await page.screenshot({ path: join(out, `shears-${tag}-point-${name}.png`), clip });
    const frame = await page.evaluate(() => document.querySelector('.v1-shears-hit canvas') ? 'ok' : 'missing');
    console.log(`${tag}: mouse ${name} -> shears ${frame}`);
  }
}
await page.screenshot({ path: join(out, `shears-${tag}-before.png`) });
if (phone) await page.touchscreen.tap(cx, cy); else await page.mouse.click(cx, cy);
await sleep(330);
await page.screenshot({ path: join(out, `shears-${tag}-fly-a.png`) });
await sleep(380);
await page.screenshot({ path: join(out, `shears-${tag}-fly-b.png`) });
await sleep(2600);
const where = await page.evaluate(() => ({ y: Math.round(window.scrollY), salons: Math.round(document.querySelector('#salons').getBoundingClientRect().top) }));
await page.screenshot({ path: join(out, `shears-${tag}-after.png`) });
console.log(`${tag}: after the pick-up the page is at ${where.y} px, the salons section ${where.salons} px from the top of the screen; ${errors.length} console errors`);
for (const e of errors.slice(0, 5)) console.log('   ! ' + e.slice(0, 200));
await browser.close();
