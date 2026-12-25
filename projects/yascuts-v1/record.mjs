// Records a short video of the local yascuts homepage as a visitor meets it: from the first moment of loading, a few
// seconds on the hero (the film, the marquee), then one steady scroll to the foot. One landscape, one phone.
// It is recorded live, in real time, with no window on the screen.
// The site must be running on :3000; ffmpeg on PATH.
//   node projects/yascuts-v1/record.mjs      → projects/yascuts-v1/videos/homepage-landscape.mp4, homepage-mobile.mp4
import { mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'videos');
mkdirSync(out, { recursive: true });
const HERO = 7500, SCROLL = 9000, REST = 800;   // ms: loading and the hero, the way down, the foot (about 17 s in all)
const SIZES = {
  landscape: { width: 1920, height: 1080, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new',
  args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'] });
for (const [name, size] of Object.entries(SIZES)) {
  const page = await browser.newPage();
  await page.setViewport(size);
  // the dev server's own badge is not part of the design
  await page.evaluateOnNewDocument(() => {
    const hide = () => { const s = document.createElement('style'); s.textContent = 'nextjs-portal { display: none !important; }'; (document.head || document.documentElement).appendChild(s); };
    if (document.documentElement) hide(); else document.addEventListener('readystatechange', hide, { once: true });
  });
  // this machine asks pages for reduced motion (Windows' "animation effects" are off), and the homepage then holds
  // everything still, as it should; the recording asks for full motion, which is what most visitors get
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  const webm = join(out, `homepage-${name}.webm`);
  const rec = await page.screencast({ path: webm, scale: size.isMobile ? 2 : 1 });
  const began = Date.now();
  await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await sleep(Math.max(0, HERO - (Date.now() - began)));
  // one steady scroll to the foot, easing in and out, on the page's own clock
  await page.evaluate((ms) => new Promise((done) => {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.1 ? 5 * t * t : t > 0.9 ? 1 - 5 * (1 - t) * (1 - t) : 0.05 + (t - 0.1) * 1.125;
      window.scrollTo(0, end * e);
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }), SCROLL);
  await sleep(REST);
  await rec.stop();
  await page.close();
  const mp4 = join(out, `homepage-${name}.mp4`);
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-movflags', '+faststart', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', mp4], { stdio: 'inherit' });
  if (r.status === 0) rmSync(webm);
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration,size', '-of', 'default=nw=1', mp4], { encoding: 'utf8' });
  console.log(`${name}: ${r.status === 0 ? mp4.replace(here, '.') : 'mp4 failed, kept ' + webm}\n${probe.stdout.trim().split('\n').map((l) => '   ' + l.trim()).join('\n')}`);
}
await browser.close();
