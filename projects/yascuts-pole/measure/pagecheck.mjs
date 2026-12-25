// Is the live pole the path-traced pole? The page (the pole turned live from its light passes) is opened in a real
// browser, held at moments of the intro, and its picture of the pole at each is set against the film frame the path
// tracer rendered WHOLE for that same moment (the reference frames: stage.js stateAt gives both the same turn).
//   node projects/yascuts-pole/measure/pagecheck.mjs --ref projects/yascuts-pole/renders/master2 [--page live.html]
//        [--at 0.2,1,1.5,3,5] [--size 1920x1080] [--dpr 1] [--out projects/yascuts-pole/renders/check] [--pick 1080]
// Prints, per moment, how far the page is from the reference in steps of the screen's 255 (pagecheck.py), and writes
// page | reference | difference × 8 for each. The caps' rivets turn in the reference and stand still on the page.
import puppeteer from 'puppeteer-core';
import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';
import { INTRO_END, FPS } from '../stage.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'projects/yascuts-pole/renders/check')), ref = resolve(arg('ref', 'projects/yascuts-pole/renders/master2'));
const [W, H] = arg('size', '1920x1080').split('x').map(Number), dpr = +arg('dpr', 1), pick = arg('pick', null), pageName = arg('page', '');
const times = arg('at', '0.2,1,1.5,3,5').split(',').map(Number);
mkdirSync(out, { recursive: true });
const pad = (n) => String(n).padStart(3, '0');
const refFrame = (f) => ['a', 'b', 'color', '.'].map((d) => join(ref, d, `anim_${pad(f)}.png`)).find(existsSync);

const moments = [];
await withGpuLock('pole page check', async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--ignore-gpu-blocklist', '--no-first-run', `--window-size=${W},${H}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: dpr });
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('  [browser]', m.text().split('\n')[0]); });
  await page.goto(`${server.url}/${pageName}?intro=1&t=0${pick ? `&size=${pick}` : ''}`);
  await page.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 });
  await page.evaluate(() => window.pole.ready);
  const info = await page.evaluate(() => ({ assets: new URL(document.querySelector('link[rel=preload][as=fetch]').href).pathname.replace(/[^/]*$/, ''), size: window.pole.size, close: window.pole.bake.close, live: window.pole.bake.live }));
  const here = (f) => join(HERE, '..', 'site', info.assets, f);
  const set = (s) => ({ black: here(s.black), gold: here(s.gold), ivory: here(s.ivory), mask: here(s.mask) });   // the very pictures the page loaded
  for (const t of times) {
    const frame = Math.round(t * FPS), file = refFrame(frame);
    if (!file) { console.log(`  no reference frame ${frame} for ${t} s`); continue; }
    // (stood on a whole pixel: between two the page shifts its picture by the fraction, and a reference cannot follow)
    const pose = await page.evaluate((tt, end) => window.pole.renderAt(tt <= end ? tt : end - tt, { whole: true }), frame / FPS, INTRO_END);
    // (the screenshot is cut on whole CSS pixels: the canvas can stand on a half one where the screen has two to a pixel)
    const fw = pose.canvas[0] / dpr, x0 = Math.ceil(Math.max(0, pose.left)), x1 = Math.floor(Math.min(W, pose.left + fw));
    const shot = join(out, `page-${t}.png`);
    await page.screenshot({ path: shot, clip: { x: x0, y: 0, width: x1 - x0, height: H } });
    moments.push({ t, frame, zoom: pose.zoom, phase: pose.phase, shot, ref: file, from: Math.round((x0 - pose.left) * dpr), canvas: pose.canvas, turn: pose.turn, span: pose.span,
      live: info.live, close: info.close, whole: set(info.size), closeUp: set(info.size.close), sheet: join(out, `check-${t}.png`) });
  }
  await browser.close(); server.close();
});
const list = join(out, 'moments.json');
writeFileSync(list, JSON.stringify(moments, null, 1));
const r = spawnSync('python', [join(HERE, 'pagecheck.py'), list], { stdio: 'inherit' });
process.exit(r.status ?? 1);
