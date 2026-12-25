// How evenly does the page give its frames? In a real browser on the page's own server: the gaps between the page's
// frames (requestAnimationFrame) through the intro and then at rest: how many a second, the middle gap, the long ones.
// A headless browser has no screen to wait for, so the numbers say how much work a frame is and how steady, not what
// a given screen will show; they set two pages side by side under the same load.
//   node projects/yascuts-pole/measure/pacing.mjs [--page live.html] [--size 1356x1192] [--dpr 2.5] [--seconds 6]
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('size', '1356x1192').split('x').map(Number), dpr = +arg('dpr', 2.5), pageName = arg('page', ''), seconds = +arg('seconds', 6);

await withGpuLock('pole page pacing', async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--ignore-gpu-blocklist', '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: dpr });
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
    const gaps = [], when = []; let last = performance.now(); const t0 = last;
    const tick = (now) => {
      gaps.push(now - last); const s = window.pole.state(); when.push({ at: +((now - t0) / 1000).toFixed(2), ms: +(now - last).toFixed(1), mode: s.mode, zoom: s.zoom === undefined ? undefined : +s.zoom.toFixed(2) }); last = now;
      if (now - t0 < ms) { requestAnimationFrame(tick); return; }
      gaps.shift(); when.shift();
      const long = when.filter((w) => w.ms > 25).sort((a, b) => b.ms - a.ms).slice(0, 4);     // the long ones, and what the pole was doing
      gaps.sort((a, b) => a - b); const q = (p) => +gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))].toFixed(1);
      done({ fps: +(gaps.length / ((now - t0) / 1000)).toFixed(1), middle: q(0.5), p95: q(0.95), p99: q(0.99), worst: +gaps[gaps.length - 1].toFixed(1), over25ms: gaps.filter((g) => g > 25).length, frames: gaps.length, long });
    };
    requestAnimationFrame(tick);
  }), ms);
  const line = (name, s) => console.log(`  ${name.padEnd(10)} ${String(s.fps).padStart(5)} frames a second   middle gap ${s.middle} ms   95th ${s.p95}   99th ${s.p99}   worst ${s.worst}   over 25 ms: ${s.over25ms} of ${s.frames}`
    + s.long.map((w) => `\n             a gap of ${w.ms} ms at ${w.at} s (${w.mode}${w.zoom === undefined ? '' : `, zoom ${w.zoom}`})`).join(''));
  await page.goto(`${server.url}/${pageName}?intro=1`);
  await page.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 });
  await page.evaluate(() => window.pole.ready);
  console.log(`${pageName || 'index.html'} at ${W}×${H}, ${dpr} device pixels a pixel`);
  line('the intro', await sample(3700));
  await new Promise((r) => setTimeout(r, 1500));
  line('at rest', await sample(seconds * 1000));
  const st = await page.evaluate(() => { const c = document.getElementById('pole'), s = window.pole.state(); return { canvas: [c.width, c.height], quality: s.quality, size: s.size ?? window.pole.size?.height, mode: s.mode }; });
  console.log(`  canvas ${st.canvas.join('×')}${st.quality === undefined ? '' : `, drawn at ${st.quality} of its pixels`}, ${st.mode}`);
  await browser.close(); server.close();
});
