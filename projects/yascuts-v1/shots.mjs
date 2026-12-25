// Screenshots of the local yascuts site, section by section, at a desktop and a phone size, so the V1 page can be
// looked at without the app's browser pane. A plain headless page (no WebGPU); the site must be running on :3000.
//   node projects/yascuts-v1/shots.mjs [desktop|phone] [--ar]      → projects/yascuts-v1/shots/<size>-<n>-<section>.png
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
const SIZES = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const wanted = Object.keys(SIZES).filter((k) => !args.some((a) => SIZES[a]) || args.includes(k));
// a section alone lands 60 px above its top; [selector, k, name] lands with the selector's top k viewport-heights down the screen
const ALL = ['.v1-hero', '.v1-why', '.v1-salons', '.v1-owners', '.v1-steps', '.v1-voices', '.v1-closing', '.v1-foot'];
// --why: only the hero and the WHY section (--burst looks at the spray itself, three times as it plays)
const SECTIONS = args.includes('--why') ? ALL.slice(0, 2) : ALL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'] });
for (const size of wanted) {
  const page = await browser.newPage();
  await page.setViewport(SIZES[size]);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (arabic) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('yascuts_locale', 'ar'); } catch {} });
  await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await sleep(6000);
  let n = 0;
  if (args.includes('--burst')) {
    // the WHY? spray plays by itself when its place comes on screen: jump there and look at it three times
    const top = await page.evaluate(() => document.querySelector('.v1-why').getBoundingClientRect().top + window.scrollY);
    await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, top - 60));
    for (const [label, wait] of [['burst-a', 420], ['burst-b', 300], ['burst-done', 2600]]) {
      await sleep(wait);
      const file = join(out, `${size}${arabic ? '-ar' : ''}-${label}.png`);
      await page.screenshot({ path: file });
      console.log(`${size}: ${label} -> ${file.replace(here, '.')}`);
    }
    await page.close();
    continue;
  }
  for (const entry of SECTIONS) {
    const [sel, k, label] = Array.isArray(entry) ? entry : [entry, null, null];
    const top = await page.evaluate((s) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().top + window.scrollY : null; }, sel);
    if (top == null) { console.log(`${size}: ${sel} not found`); continue; }
    // come up to the section the way a reader does, so what follows the scroll (the splash, the cubes, the cuts) plays
    const from = await page.evaluate(() => window.scrollY);
    const target = Math.max(0, k != null ? top - k * SIZES[size].height : top - (sel === '.v1-hero' ? 0 : 60));
    for (let i = 1; i <= 12; i++) {
      await page.evaluate((y) => window.scrollTo(0, y), from + ((target - from) * i) / 12);
      await sleep(90);
    }
    await sleep(k != null ? 500 : 1600);
    const file = join(out, `${size}${arabic ? '-ar' : ''}-${n++}-${label ?? sel.replace('.v1-', '')}.png`);
    await page.screenshot({ path: file });
    console.log(`${size}: ${sel} -> ${file.replace(here, '.')}`);
  }
  const info = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth - window.innerWidth }));
  console.log(`${size}: page ${info.height} px tall, sideways overflow ${info.overflowX} px, ${errors.length} console errors`);
  for (const e of errors.slice(0, 6)) console.log(`   ! ${e.slice(0, 200)}`);
  await page.close();
}
await browser.close();
