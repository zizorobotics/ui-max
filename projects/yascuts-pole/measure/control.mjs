// Is the pole under control? In a real browser on the page's own server: it turns by itself at its own speed; an
// area hovered makes it faster; a hand on it turns it as far as the hand moves, a flick leaves it spinning and it
// settles back; window.pole can set its speed (either way), stand it at a turn and let it go; a replay plays the intro
// and comes back to rest.
//   node projects/yascuts-pole/measure/control.mjs [--page live.html] [--size 1920x1080] [--dpr 1]
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('size', '1920x1080').split('x').map(Number), dpr = +arg('dpr', 1), pageName = arg('page', '');
let failed = 0;
const ok = (name, cond, detail = '') => { console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   (${detail})` : ''}`); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, tol) => Math.abs(a - b) <= tol;

await withGpuLock('pole page control', async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--ignore-gpu-blocklist', '--no-first-run', `--window-size=${W},${H}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: dpr });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().split('\n')[0]); });
  const state = () => page.evaluate(() => ({ ...window.pole.state(), own: window.pole.rate, now: performance.now() }));
  await page.goto(`${server.url}/${pageName}?intro=0`);
  await page.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 });
  await page.evaluate(() => window.pole.ready);
  await sleep(600);

  // by itself
  const a = await state(); await sleep(1000); const b = await state();
  const turned = (b.turn - a.turn) * Math.PI / 180, took = (b.now - a.now) / 1000;
  ok('at rest it turns by itself at its own speed', a.mode === 'idle' && near(turned / took, a.own, 0.03 * a.own), `${(turned / took).toFixed(3)} rad/s, its own ${a.own.toFixed(3)}`);

  // an area hovered
  const link = await page.$('[data-spin]'); const lb = await link.boundingBox();
  await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2); await sleep(1500);
  const fast = await state();
  await page.mouse.move(40, 40); await sleep(3500);
  const slow = await state();
  ok('an area hovered makes it faster, and it comes back', fast.rate > 2.2 * a.own && near(slow.rate, a.own, 0.06 * a.own), `${fast.rate.toFixed(2)} then ${slow.rate.toFixed(2)} rad/s`);

  // a hand on it: slowly across 120 px, held still, let go
  const grab = await page.$('#pole-grab'); const g = await grab.boundingBox();
  const L = await page.evaluate(() => window.pole.layout());
  const cx = g.x + g.width / 2, cy = g.y + g.height / 2;
  ok('there is a handle over the drum', g.width > 20 && near(cx, L.xRight, 1) && g.height > 0.6 * H, `${g.width.toFixed(0)} × ${g.height.toFixed(0)} px at ${cx.toFixed(0)}`);
  await page.mouse.move(cx - 20, cy); await page.mouse.down(); await sleep(60);
  const h0 = await state();
  for (let i = 1; i <= 24; i++) { await page.mouse.move(cx - 20 + i * 5, cy); await sleep(16); }
  await sleep(350);
  const h1 = await state();
  const by = (h1.turn - h0.turn) * Math.PI / 180;
  ok('a hand on it turns it as far as the hand moves', near(by, 120 / L.drum, 0.03 * 120 / L.drum), `${by.toFixed(3)} rad for 120 px on a drum ${L.drum.toFixed(1)} px in radius (${(120 / L.drum).toFixed(3)})`);
  const h2 = await state();
  ok('held still, it stands', near(h2.turn, h1.turn, 0.05) && near(h2.rate, 0, 0.05), `rate ${h2.rate.toFixed(3)}`);
  await page.mouse.up(); await sleep(200);
  const h3 = await state();
  ok('let go at rest, it picks its own speed up again', h3.rate > 0 && h3.rate < a.own * 1.05, `rate ${h3.rate.toFixed(3)} after 0.2 s`);

  // a flick: fast, let go while moving
  await page.mouse.move(cx - 30, cy); await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(cx - 30 + i * 14, cy); await sleep(12); }
  await page.mouse.up(); await sleep(50);
  const f0 = await state(); await sleep(4000); const f1 = await state();
  // (what a flick added fades by 1 / e every 0.9 s: under a fortieth of it is left after four seconds)
  ok('a flick leaves it spinning, and it settles back to its own speed', f0.rate > 3 * a.own && Math.abs(f1.rate - a.own) < 0.025 * Math.abs(f0.rate - a.own), `${f0.rate.toFixed(2)} rad/s after the flick, ${f1.rate.toFixed(2)} four seconds on`);
  await page.mouse.move(cx + 20, cy); await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(cx + 20 - i * 14, cy); await sleep(12); }
  await page.mouse.up(); await sleep(50);
  const f2 = await state();
  ok('a flick the other way turns it the other way', f2.rate < -a.own, `${f2.rate.toFixed(2)} rad/s`);

  // from script
  await page.evaluate(() => { window.pole.rate = -1.2; }); await sleep(6000);      // the flick before this takes its seconds to fade
  const r0 = await state(); await sleep(500); const r1 = await state();
  ok('its own speed can be set, and turned round', near(r0.rate, -1.2, 0.06) && r1.turn < r0.turn, `rate ${r0.rate.toFixed(2)}`);
  await page.evaluate(() => window.pole.hold(90)); await sleep(300);
  const s0 = await state(); await sleep(400); const s1 = await state();
  ok('it can be stood at a turn', near(s0.turn, 90, 1e-6) && near(s1.turn, 90, 1e-6) && near(s1.rate, 0, 1e-6));
  await page.evaluate(() => { window.pole.rate = Math.PI / 3.5; window.pole.free(); }); await sleep(600);
  const s2 = await state();
  ok('and let go again', s2.turn > 90 && s2.rate > 0, `turn ${s2.turn.toFixed(1)}°`);

  // a replay
  await page.evaluate(() => document.querySelector('[data-replay]').click()); await sleep(300);
  const p0 = await state();
  ok('a replay plays the intro with the close-up loaded', p0.mode === 'intro' && p0.close === true && p0.zoom > 2.9, `mode ${p0.mode}, zoom ${p0.zoom.toFixed(2)}, close-up ${p0.close}`);
  const grabHidden = await page.evaluate(() => document.getElementById('pole-grab').hidden);
  await sleep(4200);
  const p1 = await state();
  ok('and comes back to rest, the close-up put away, the handle back', p1.mode === 'idle' && p1.close === false && grabHidden && !(await page.evaluate(() => document.getElementById('pole-grab').hidden)), `mode ${p1.mode}`);
  ok('no error in the page', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();

  // a slow line: the pole's pictures take five seconds. The page must not wait for its ornament.
  {
    const slow = await browser.newPage();
    await slow.setViewport({ width: W, height: H, deviceScaleFactor: dpr });
    await slow.setRequestInterception(true);
    slow.on('request', (r) => { if (r.url().includes('/assets/pole-') && !r.url().endsWith('.json')) setTimeout(() => r.continue(), 5000); else r.continue(); });
    await slow.goto(`${server.url}/${pageName}?intro=1`);
    await slow.waitForFunction(() => !!(window.pole && window.pole.state), { timeout: 20000 });
    const seen = (p) => p.evaluate(() => ({ cls: document.documentElement.className, mode: window.pole.state().mode, still: !!document.querySelector('.pole-still') }));
    await sleep(1500); const early = await seen(slow);
    await sleep(2800); const waited = await seen(slow);
    await sleep(3500); const there = await seen(slow);
    ok('a slow line: the page waits a little behind its matte', early.cls.includes('intro') && early.mode === 'loading', `${early.cls}, ${early.mode}`);
    ok('then is uncovered without the pole', waited.cls.includes('revealed') && waited.mode === 'loading', `${waited.cls}, ${waited.mode} at 4.3 s`);
    ok('and the pole arrives at rest, live, with no intro played over the reader', there.mode === 'idle' && there.cls.includes('revealed') && !there.still, `${there.mode}`);
    await slow.close();
  }
  // a dropped request: one of the pictures fails the first time it is asked for
  {
    const poor = await browser.newPage();
    await poor.setViewport({ width: W, height: H, deviceScaleFactor: dpr });
    await poor.setRequestInterception(true);
    let dropped = 0;
    poor.on('request', (r) => { if (!dropped && r.url().includes('/assets/pole-gold-') && !r.url().includes('close')) { dropped++; r.abort('failed'); } else r.continue(); });
    await poor.goto(`${server.url}/${pageName}?intro=0`);
    await poor.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 });
    await poor.evaluate(() => window.pole.ready); await sleep(400);
    const s = await poor.evaluate(() => ({ mode: window.pole.state().mode, still: !!document.querySelector('.pole-still') }));
    ok('a picture that fails once is asked for again: the pole is live, not a still', dropped === 1 && s.mode === 'idle' && !s.still, `dropped ${dropped}, ${s.mode}`);
    await poor.close();
  }
  await browser.close(); server.close();
});
console.log(failed ? `\n${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
