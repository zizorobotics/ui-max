// Look at the pole page at exact moments: stills, or a stretch of it frame by frame as a film of the PAGE (the pole
// turned live on it, the text's matte).
//   node projects/yascuts-pole/measure/frames.mjs --out <dir> --at 0.2,0.7,1.3,2.6,d1 [--size 1920x1080] [--dpr 1]
//   node projects/yascuts-pole/measure/frames.mjs --out <dir> --film 0:4.4 [--fps 60] [--name intro]
// A time is the intro at that many seconds ("d1": at rest, 1 s on; a film simply runs on past the intro's end into
// rest: window.pole.renderAt). --crop x,y,w,h cuts each still to a region in CSS px (with --dpr 2: a 2× zoom);
// --pick 1080 chooses which bake the page loads.
import puppeteer from 'puppeteer-core';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';
import { INTRO_END } from '../stage.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const nums = (s) => (s ? s.split(',').map(Number) : null);
const out = resolve(arg('out', 'projects/yascuts-pole/renders/page'));
const [W, H] = arg('size', '1920x1080').split('x').map(Number), dpr = +arg('dpr', 1);
const film = arg('film', null), fps = +arg('fps', 60), name = arg('name', 'intro'), pick = arg('pick', null);
const pageName = arg('page', '');            // which page of the site (default: its index)
const crop = nums(arg('crop', null));
const times = (arg('at', 'd1')).split(',').map((s) => ({ label: s, t: s.startsWith('d') ? -(+s.slice(1)) : +s }));
mkdirSync(out, { recursive: true });

await withGpuLock(`pole page ${film ? 'film' : 'stills'}`, async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--ignore-gpu-blocklist', '--no-first-run', `--window-size=${W},${H}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: dpr });
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('  [browser]', m.text().split('\n')[0]); });
  await page.goto(`${server.url}/${pageName}?intro=1&t=0${pick ? `&size=${pick}` : ''}`);
  page.on('requestfailed', (r) => console.log('  [request failed]', r.url().split('/').pop(), r.failure()?.errorText));
  // (a yes or no: handed the promise itself, the wait would take what it resolves to, which is nothing)
  try { await page.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 }); } catch (e) {
    // say why the page never came up, then stop
    const why = await page.evaluate(() => ({ html: document.documentElement.className, pole: typeof window.pole, webgl2: !!document.createElement('canvas').getContext('webgl2') }));
    console.log('  the page did not come up:', JSON.stringify(why));
    await browser.close(); server.close(); throw e;
  }
  await page.evaluate(() => window.pole.ready);
  await page.evaluate(() => document.fonts.ready);
  const shown = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  // (renderAt takes the intro's seconds, or, below zero, seconds at rest: a time past the intro's end is that much rest)
  const at = async (t) => { const pose = await page.evaluate((tt) => window.pole.renderAt(tt), t > INTRO_END ? INTRO_END - t : t); await shown(); return pose; };
  const clip = crop ? { x: crop[0], y: crop[1], width: crop[2], height: crop[3] } : undefined;

  if (film) {
    const [a, b] = film.split(':').map(Number), n = Math.round((b - a) * fps);
    for (let i = 0; i < n; i++) { await at(a + i / fps); await page.screenshot({ path: join(out, `f${String(i).padStart(4, '0')}.png`), clip }); }
    const mp4 = join(out, `${name}.mp4`);
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-start_number', '0', '-i', join(out, 'f%04d.png'),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '15', '-preset', 'slow', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
    console.log(ff.status === 0 ? `film: ${n} frames at ${fps} fps → ${mp4}` : 'film: ffmpeg failed');
  } else {
    for (const { label, t } of times) {
      const pose = await at(t);
      const file = join(out, `page-${label}.png`);
      await page.screenshot({ path: file, clip });
      // a film's page says which frame it showed; the live page says the pole's turn
      const what = pose.frame === undefined ? `turn ${pose.turn.toFixed(1)}°  looks ${pose.looks}  canvas ${pose.canvas.join('×')}` : `${pose.film} frame ${pose.frame}${pose.shownFrame === pose.frame ? '' : ` (SHOWN: ${pose.shownFrame})`}`;
      console.log(`${file}   ${what}  x ${pose.x.toFixed(1)}  zoom ${pose.zoom.toFixed(2)}  ${pose.phase}  matte ${typeof pose.reveal === 'number' ? pose.reveal.toFixed(0) : pose.reveal}`);
    }
  }
  await browser.close(); server.close();
});
