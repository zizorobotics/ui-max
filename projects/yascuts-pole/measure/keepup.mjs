// Does the page judge its own speed rightly? (site/pole.js: keeping up.) It draws its canvas with fewer pixels when it
// cannot keep its frames, puts them back if that did not help, and must not be fooled by a page that is merely held
// back (a browser gives a tab in the background a frame a second: the first version of this halved the pole's
// sharpness for good in exactly that case). The browser's frames are replaced here by a clock we set, three ways:
//   held back        a frame a second                           → nothing judged, the canvas untouched
//   a slow screen    30 ms a frame whatever the canvas is       → one step tried, found no help, put back, left alone
//   a heavy canvas   8 + 24 × (its share of pixels)² ms a frame → down to three quarters, then to half, and it stays
//   node projects/yascuts-pole/measure/keepup.mjs [--page live.html]
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const pageName = arg('page', '');
let failed = 0;
const ok = (name, cond, detail = '') => { console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   (${detail})` : ''}`); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CASES = [
  { name: 'held back', gap: 'return 1000;', wait: 9000,
    check: (s) => ok('a page held back to a frame a second is not judged', s.quality === 1 && s.verdicts.length === 0, `drawn at ${s.quality}, ${s.verdicts.length} verdicts`) },
  { name: 'a slow screen', gap: 'return 30;', wait: 10500,
    // (its last count is the one at three quarters: after putting the canvas back it judges no more)
    check: (s) => ok('frames slow whatever the canvas: one step tried, put back, left alone', s.quality === 1 && s.canvas[0] === s.full && s.verdicts.filter((v) => v.quality === 0.75).length === 1 && s.verdicts.at(-1).quality === 0.75, `drawn at ${s.quality}, ${JSON.stringify(s.verdicts)}`) },
  { name: 'a heavy canvas', gap: 'const q = window.pole && window.pole.state ? window.pole.state().quality : 1; return 8 + 24 * q * q;', wait: 16000,
    check: (s) => ok('frames slow because of the canvas: it is drawn smaller, twice, and stays', s.quality === 0.5 && s.canvas[0] < 0.55 * s.full, `drawn at ${s.quality}, canvas ${s.canvas.join('×')}, ${JSON.stringify(s.verdicts)}`) },
];

await withGpuLock('pole page keeping up', async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--ignore-gpu-blocklist', '--no-first-run', '--window-size=1280,800'] });
  for (const c of CASES) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // the browser's frames, replaced: the page is called back after the gap this case sets
    await page.evaluateOnNewDocument((body) => {
      const gap = new Function(body), waiting = new Map(); let n = 0;
      window.requestAnimationFrame = (cb) => { const k = ++n; waiting.set(k, setTimeout(() => { waiting.delete(k); cb(performance.now()); }, gap())); return k; };
      window.cancelAnimationFrame = (k) => { clearTimeout(waiting.get(k)); waiting.delete(k); };
    }, c.gap);
    await page.goto(`${server.url}/${pageName}?intro=0`);
    await page.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 });
    await page.evaluate(() => window.pole.ready);
    await sleep(c.wait);
    const s = await page.evaluate(() => ({ ...window.pole.state(), full: Math.round(window.pole.layout().frameW * window.pole.state().dpr) }));
    c.check(s);
    if (errors.length) ok(`${c.name}: no error in the page`, false, errors[0]);
    await page.close();
  }
  await browser.close(); server.close();
});
console.log(failed ? `\n${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
