// The type sheet (site/type.html) as pictures: the whole sheet, and each row of cards on its own (easier to read on a
// phone). It also says which faces arrived, since the candidates come from Google Fonts and a face that did not load
// would show its fallback and mislead the choice.
//   node projects/yascuts-pole/measure/typesheet.mjs [--width 1920] [--dpr 1.5] [--out renders/type]
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('width', 1920), dpr = +arg('dpr', 1.5);
const out = resolve(here, '..', arg('out', 'renders/type'));
mkdirSync(out, { recursive: true });

await withGpuLock('pole type sheet', async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--no-first-run', `--window-size=${W},1200`] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: 1200, deviceScaleFactor: dpr });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`not fetched: ${r.url().slice(0, 90)}`));
  await page.goto(`${server.url}/type.html`, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => window.sheet && window.sheet.ready, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 600));

  const sheet = await page.evaluate(() => window.sheet);
  const cards = await page.evaluate(() => [...document.querySelectorAll('.card')].map((c) => {
    const b = c.getBoundingClientRect(), h = c.querySelector('.head').getBoundingClientRect();
    return { k: c.querySelector('.k').textContent, name: c.querySelector('.n').textContent, x: b.left, y: b.top + scrollY, w: b.width, h: b.height, headW: h.width, headH: h.height, over: c.scrollWidth > c.clientWidth + 1 };
  }));
  for (const c of cards) console.log(`  ${c.k}  ${c.name.padEnd(26)} headline ${Math.round(c.headW)} x ${Math.round(c.headH)} px${c.over ? '   RUNS PAST ITS CARD' : ''}`);
  console.log(sheet.missing.length ? `  FAIL  did not load: ${sheet.missing.join(', ')}` : '  ok    every face arrived');
  if (errors.length) console.log('  page said: ' + errors.join(' | '));

  writeFileSync(join(out, 'sheet.png'), await page.screenshot({ fullPage: true }));
  // one picture a row of cards
  const rows = [...new Set(cards.map((c) => Math.round(c.y)))].sort((a, b) => a - b);
  const pageW = await page.evaluate(() => document.documentElement.scrollWidth);
  for (let i = 0; i < rows.length; i++) {
    const inRow = cards.filter((c) => Math.round(c.y) === rows[i]), h = Math.max(...inRow.map((c) => c.h));
    writeFileSync(join(out, `row-${i + 1}.png`), await page.screenshot({ clip: { x: 0, y: rows[i] - 8, width: pageW, height: h + 8 } }));
  }
  console.log(`  wrote sheet.png and ${rows.length} rows to ${out}`);
  await browser.close(); server.close();
  if (sheet.missing.length || errors.length) process.exitCode = 1;
});
