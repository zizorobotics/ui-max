// The idea sketches (objects.html, site.html) as pictures: one PNG for each .idea section, caption included, so a
// single idea can be looked at on its own, also on a phone. It says which typefaces arrived, since they come from
// Google Fonts and a face that did not load would show its fallback and give the wrong feel.
//   node projects/yas-marketplace/ideas/capture.mjs [objects] [site] [--dpr 1.25]
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dprAt = argv.indexOf('--dpr');
const dpr = dprAt >= 0 ? +argv[dprAt + 1] : 1.25;
const named = argv.filter((a, i) => !a.startsWith('--') && (dprAt < 0 || i !== dprAt + 1));
const pages = named.length ? named : ['objects', 'site'];
const out = join(here, 'renders');
mkdirSync(out, { recursive: true });

await withGpuLock('marketplace idea sketches', async () => {
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--no-first-run', '--window-size=1680,1200', '--allow-file-access-from-files'] });
  let bad = false;
  for (const name of pages) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1680, height: 1200, deviceScaleFactor: dpr });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (r) => errors.push(`not fetched: ${r.url().slice(0, 90)}`));
    await page.goto(pathToFileURL(join(here, `${name}.html`)).href, { waitUntil: 'networkidle0', timeout: 90000 });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 700));

    const arrived = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')))]);
    const wanted = await page.evaluate(() => window.wanted || []);
    const missing = wanted.filter((f) => !arrived.includes(f));
    const ideas = await page.evaluate(() => [...document.querySelectorAll('.idea')].map((s) => {
      const b = s.getBoundingClientRect(), f = s.querySelector('.frame');
      // text that runs past its frame would be cut in the picture without anybody noticing
      const fb = f.getBoundingClientRect();
      const past = [...f.querySelectorAll('.t, .bar')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > fb.right + 1 || r.left < fb.left - 1; }).map((e) => (e.textContent || '').trim().slice(0, 28));
      return { id: s.id, x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height, past };
    }));
    for (const s of ideas) {
      // a margin of the sheet's own colour on every side, so the caption does not sit on the picture's edge
      const clip = { x: 16, y: s.y + 6, width: 1648, height: s.h + 18 };
      writeFileSync(join(out, `${s.id}.png`), await page.screenshot({ clip }));
      console.log(`  ${s.id.padEnd(4)} ${Math.round(clip.width * dpr)} x ${Math.round(clip.height * dpr)} px${s.past.length ? `   RUNS PAST THE FRAME: ${s.past.join(' | ')}` : ''}`);
      if (s.past.length) bad = true;
    }
    console.log(missing.length ? `  FAIL  ${name}: did not load: ${missing.join(', ')}` : `  ok    ${name}: every face arrived (${arrived.length})`);
    if (errors.length) console.log('  page said: ' + errors.join(' | '));
    if (missing.length || errors.length) bad = true;
    await page.close();
  }
  await browser.close();
  console.log(`  wrote to ${out}`);
  if (bad) process.exitCode = 1;
});
