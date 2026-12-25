// The area names and their corner marks, in a real browser on the page's own server. Measured: how far each mark
// stands from the LETTERS at rest and opened out (the gap is a designed thing here, so it is measured, on all four
// sides); that pointing at a name moves nothing else on the page; that it opens out and comes back in the time it
// should; on a touch screen, that a tap does the same and the names are tall enough for a finger. It also draws a
// sheet of the motion, moment by moment, to look at.
//   node projects/yascuts-pole/measure/areas.mjs [--size 1356x1192] [--dpr 2.5] [--touch] [--name 0] [--out renders/areas]
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../../../tools/browser.mjs';
import { withGpuLock } from '../../../tools/gpu-lock.mjs';
import { startSiteServer } from '../serve.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const [W, H] = arg('size', '1356x1192').split('x').map(Number), dpr = +arg('dpr', 2.5), touch = has('touch'), which = +arg('name', 0);
const out = resolve(here, '..', arg('out', 'renders/areas'), `${W}x${H}@${dpr}${touch ? '-touch' : ''}`);
mkdirSync(out, { recursive: true });
let failed = 0;
const ok = (name, cond, detail = '') => { console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   (${detail})` : ''}`); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f2 = (v) => v.toFixed(2);

// In the page: every name's box, its letters' own edges (from the font: the ink, not the line), and where its two
// marks stand now (from their computed styles, so a paused moment of the motion can be read too).
const read = () => {
  const ctx = document.createElement('canvas').getContext('2d');
  // where the letters stand inside a name's box, from a copy of one laid out beside the list with a mark on its
  // baseline (the browser rounds a font's height to the screen's pixels, so this is asked of it, not worked out)
  const first = document.querySelector('.areas a'), copy = first.cloneNode(true), probe = document.createElement('span');
  copy.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0'; probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  copy.querySelector('.name').appendChild(probe); first.parentNode.appendChild(copy);
  const baseIn = probe.getBoundingClientRect().top - copy.getBoundingClientRect().top;
  copy.remove();
  return [...document.querySelectorAll('.areas a')].map((a) => {
    const name = a.querySelector('.name'), cs = getComputedStyle(name), box = a.getBoundingClientRect(), nb = name.getBoundingClientRect();
    // (measured on type a thousand pixels tall and scaled down: the browser gives these edges in whole pixels)
    const em = parseFloat(cs.fontSize), k = em / 1000;
    ctx.font = `${cs.fontWeight} 1000px ${cs.fontFamily}`;
    const big = ctx.measureText(name.textContent), m = { actualBoundingBoxLeft: big.actualBoundingBoxLeft * k, actualBoundingBoxRight: big.actualBoundingBoxRight * k, actualBoundingBoxAscent: big.actualBoundingBoxAscent * k, actualBoundingBoxDescent: big.actualBoundingBoxDescent * k };
    const cap = ctx.measureText('H').actualBoundingBoxAscent * k;
    const base = box.top + baseIn;
    const mark = (pseudo) => {
      const s = getComputedStyle(a, pseudo), t = new DOMMatrixReadOnly(s.transform === 'none' ? undefined : s.transform);
      return { dx: t.e, dy: t.f, leg: parseFloat(s.width), legY: parseFloat(s.height), opacity: +s.opacity,
        stroke: Math.max(parseFloat(s.borderTopWidth), parseFloat(s.borderBottomWidth)), color: pseudo === '::after' ? s.borderTopColor : s.borderBottomColor };
    };
    const tr = mark('::after'), bl = mark('::before');
    const ink = { left: nb.left - m.actualBoundingBoxLeft, right: nb.left + m.actualBoundingBoxRight, capTop: base - cap, base, top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent };
    return { text: name.textContent, em, line: { cap: (base - cap - box.top - parseFloat(getComputedStyle(a).paddingTop)) / em, base: (box.bottom - parseFloat(getComputedStyle(a).paddingBottom) - base) / em }, box: [box.left, box.top, box.width, box.height], name: [nb.left, nb.top, nb.width, nb.height], ink, tr, bl,
      // the clear space between the inside edge of each stroke and the letters
      gap: { right: box.right + tr.dx - tr.stroke - ink.right, top: ink.capTop - (box.top + tr.dy + tr.stroke), left: ink.left - (box.left + bl.dx + bl.stroke), bottom: box.bottom + bl.dy - bl.stroke - ink.base },
      position: cs.backgroundPositionX, hover: a.matches(':hover'), active: a.matches(':active') };
  });
};
// every transition and animation on the names, stopped and set to one moment after they began
const freezeAt = (ms) => { for (const a of document.getAnimations()) { if (a.effect && a.effect.target && a.effect.target.closest('.areas')) { a.pause(); a.currentTime = ms; } } };
const running = () => document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest('.areas')).map((a) => ({ what: `${a.effect.pseudoElement || ''} ${a.transitionProperty || a.animationName}`.trim(), end: a.effect.getComputedTiming().endTime }));
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

await withGpuLock('pole page areas', async () => {
  const server = await startSiteServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--ignore-gpu-blocklist', '--no-first-run', `--window-size=${W},${H}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().split('\n')[0]); });
  await page.goto(`${server.url}/?intro=0`);
  await page.waitForFunction(() => !!(window.pole && window.pole.ready), { timeout: 20000 });
  await page.evaluate(() => window.pole.ready);
  await page.evaluate(() => document.fonts.ready);
  await sleep(500);

  const rest = await page.evaluate(read);
  const em = rest[0].em, t = rest[which];
  console.log(`\n${W}×${H} at ${dpr}${touch ? ', a touch screen' : ''}: names ${f2(em)} px, strokes ${f2(t.tr.stroke)} px, legs ${f2(t.tr.leg)} px`);
  console.log(`  in a line as tall as the type, the capitals' top lies ${t.line.cap.toFixed(3)} em under its top and the baseline ${t.line.base.toFixed(3)} em over its bottom`);
  console.log('  at rest, the clear space from each mark to the letters, px (and in ems):');
  for (const n of rest) console.log(`    ${n.text.padEnd(18)} right ${f2(n.gap.right)}  top ${f2(n.gap.top)}  left ${f2(n.gap.left)}  bottom ${f2(n.gap.bottom)}   (${f2(n.gap.right / em)} ${f2(n.gap.top / em)} ${f2(n.gap.left / em)} ${f2(n.gap.bottom / em)} em)`);
  const all = rest.flatMap((n) => [n.gap.right, n.gap.top, n.gap.left, n.gap.bottom]);
  ok('at rest every mark stands clear of the letters, and tight on them', Math.min(...all) > 0.12 * em && Math.max(...all) < 0.4 * em, `${f2(Math.min(...all) / em)} to ${f2(Math.max(...all) / em)} em`);
  const rows = [...new Set(rest.map((n) => Math.round(n.box[1])))];
  const clear = rest.every((n, i) => rest.every((o, j) => i === j || Math.round(o.box[1]) !== Math.round(n.box[1]) || o.box[0] + o.box[2] <= n.box[0] + 0.01 || n.box[0] + n.box[2] <= o.box[0] + 0.01));
  ok('no name lies over another', clear, `${rows.length} row${rows.length > 1 ? 's' : ''}`);
  const within = rest.every((n) => n.box[0] + n.name[0] - n.box[0] >= 0 && n.box[0] + n.box[2] <= W + 0.01);
  ok('every name is inside the screen', within);

  const clipOf = (n, pad) => { const x = Math.max(0, Math.floor(n.box[0] - pad)), y = Math.floor(n.box[1] - pad); return { x, y, width: Math.ceil(n.box[2] + 2 * pad), height: Math.ceil(n.box[3] + 2 * pad) }; };
  const shots = [];
  const shoot = async (label) => shots.push({ label, png: await page.screenshot({ clip: clipOf(t, 14), encoding: 'base64' }) });
  const row = { x: 0, y: Math.floor(Math.min(...rest.map((n) => n.box[1])) - 40), width: Math.min(W, Math.ceil(Math.max(...rest.map((n) => n.box[0] + n.box[2])) + 40)), height: Math.ceil(Math.max(...rest.map((n) => n.box[1] + n.box[3])) - Math.min(...rest.map((n) => n.box[1])) + 70) };
  writeFileSync(join(out, 'row-rest.png'), await page.screenshot({ clip: row }));
  await shoot('rest');

  // pointed at (a tap, on a touch screen)
  const cx = t.box[0] + t.box[2] / 2, cy = t.box[1] + t.box[3] / 2;
  if (touch) await page.touchscreen.tap(cx, cy); else await page.mouse.move(cx, cy);
  await frame(page);
  const anims = await page.evaluate(running);
  const longest = Math.max(0, ...anims.map((a) => a.end));
  ok('pointed at, it starts to move', anims.length >= 6, `${anims.length} running, the longest ${longest.toFixed(0)} ms: ${[...new Set(anims.map((a) => a.what))].join(', ')}`);
  ok('and is done "within a second"', longest > 400 && longest <= 1000, `${longest.toFixed(0)} ms`);
  const enter = [];
  for (const ms of [0, 60, 120, 180, 240, 320, 420, 520, 620, 700]) {
    await page.evaluate(freezeAt, ms); await frame(page);
    const now = await page.evaluate(read); enter.push({ ms, now });
    await shoot(`in ${ms}`);
  }
  // let them run out: the state it ends in
  await page.evaluate(() => { for (const a of document.getAnimations()) if (a.effect && a.effect.target && a.effect.target.closest('.areas')) a.finish(); });
  await frame(page);
  const open = await page.evaluate(read);
  writeFileSync(join(out, 'row-open.png'), await page.screenshot({ clip: row }));
  const o = open[which];
  ok('the page knows it is pointed at', o.hover, `hover ${o.hover}`);
  ok('opened out: the marks on the corners of its box, longer, gold', Math.abs(o.tr.dx) < 0.01 && Math.abs(o.tr.dy) < 0.01 && Math.abs(o.bl.dx) < 0.01 && Math.abs(o.bl.dy) < 0.01 && o.tr.leg > 1.3 * t.tr.leg && o.tr.opacity === 1 && o.tr.color !== t.tr.color,
    `legs ${f2(t.tr.leg)} → ${f2(o.tr.leg)} px, clear space right ${f2(o.gap.right)} top ${f2(o.gap.top)} left ${f2(o.gap.left)} bottom ${f2(o.gap.bottom)} px (${f2(o.gap.right / em)} ${f2(o.gap.top / em)} ${f2(o.gap.left / em)} ${f2(o.gap.bottom / em)} em)`);
  ok('the name gilded from end to end', parseFloat(o.position) === 0 && parseFloat(t.position) === 100, `picture at ${o.position}, was ${t.position}`);
  // nothing else moved, at any moment
  const moved = (a, b) => Math.max(...a.map((n, i) => Math.max(...n.box.map((v, k) => Math.abs(v - b[i].box[k])), ...n.name.map((v, k) => Math.abs(v - b[i].name[k])))));
  const worst = Math.max(moved(rest, open), ...enter.map((e) => moved(rest, e.now)));
  ok('pointing at a name moves no name, its own included', worst < 0.01, `${worst.toFixed(3)} px at most, over ${enter.length + 1} moments`);
  const others = open.filter((n, i) => i !== which);
  ok('the other names stay as they were', others.every((n, i) => { const r = rest.filter((_, k) => k !== which)[i]; return Math.abs(n.tr.dx - r.tr.dx) < 0.01 && n.tr.leg === r.tr.leg && n.position === r.position; }));
  // the order of things: the name shines first, the marks go after
  const at = (ms) => enter.find((e) => e.ms === ms).now[which];
  ok('the name starts first, the marks a beat after', parseFloat(at(60).position) < 99 && Math.abs(at(60).tr.dx - t.tr.dx) < 0.01 && Math.abs(at(240).tr.dx) < Math.abs(t.tr.dx) - 0.5,
    `at 60 ms the picture is at ${at(60).position} and the marks have not moved; at 240 ms they are ${f2(Math.abs(t.tr.dx) - Math.abs(at(240).tr.dx))} px out of ${f2(Math.abs(t.tr.dx))}`);

  // left again
  if (touch) await page.touchscreen.tap(8, 8); else await page.mouse.move(8, 8);
  await frame(page);
  const back = await page.evaluate(running);
  const backLongest = Math.max(0, ...back.map((a) => a.end));
  for (const ms of [0, 80, 160, 240, 320]) { await page.evaluate(freezeAt, ms); await frame(page); await shoot(`out ${ms}`); }
  await page.evaluate(() => { for (const a of document.getAnimations()) if (a.effect && a.effect.target && a.effect.target.closest('.areas')) a.finish(); });
  await frame(page);
  const after = await page.evaluate(read);
  const a = after[which];
  ok('left, it comes back, quicker than it went', back.length >= 6 && backLongest < longest && backLongest >= 200, `${backLongest.toFixed(0)} ms`);
  ok('and is as it was', Math.abs(a.tr.dx - t.tr.dx) < 0.01 && Math.abs(a.bl.dy - t.bl.dy) < 0.01 && a.tr.leg === t.tr.leg && a.position === t.position && a.tr.color === t.tr.color && moved(rest, after) < 0.01);

  // a pointer only passing over: in and out again within a tenth of a second
  if (!touch) {
    await page.mouse.move(cx, cy); await sleep(100);
    const mid = (await page.evaluate(read))[which];
    await page.mouse.move(8, 8); await frame(page);
    const left = (await page.evaluate(read))[which];
    ok('a pointer only passing over leaves no jump', Math.abs(parseFloat(left.position) - parseFloat(mid.position)) < 25 && Math.abs(left.tr.dx - mid.tr.dx) < 2, `the picture ${mid.position} → ${left.position}, the mark ${f2(mid.tr.dx)} → ${f2(left.tr.dx)} px, a frame after leaving`);
    await sleep(500);
  }

  // a finger: tall enough, and not one name's answer lying over another's
  if (touch) {
    const targets = await page.evaluate(() => [...document.querySelectorAll('.areas a')].map((el) => { const b = el.getBoundingClientRect(), p = getComputedStyle(el.querySelector('.name'), '::after'); const grow = p.content === 'none' ? 0 : -parseFloat(p.top); return { top: b.top - grow, bottom: b.bottom + grow, left: b.left, right: b.right }; }));
    const tall = Math.min(...targets.map((r) => r.bottom - r.top));
    // (a twentieth of a pixel is let by: the browser lays out in sixty-fourths of one, so two that touch can seem to cross)
    const overlap = targets.some((r, i) => targets.some((q, j) => i < j && r.left < q.right - 0.05 && q.left < r.right - 0.05 && r.top < q.bottom - 0.05 && q.top < r.bottom - 0.05));
    ok('each name is tall enough for a finger', tall >= 38, `${tall.toFixed(1)} px`);
    ok('and no two answer the same place', !overlap);
  }
  ok('no error in the page', errors.length === 0, errors.slice(0, 3).join(' | '));

  // the sheets: the moments side by side, each about 620 px wide (going in, and coming back)
  const clip = clipOf(t, 14), wide = 620, cols = 3;
  for (const [file, set] of [['sheet-in.png', shots.filter((s) => !s.label.startsWith('out'))], ['sheet-out.png', shots.filter((s) => s.label.startsWith('out'))]]) {
    const sheet = await browser.newPage();
    await sheet.setViewport({ width: (wide + 16) * cols + 16, height: 100, deviceScaleFactor: 1 });
    await sheet.setContent(`<body style="margin:0;padding:8px;background:#000;font:13px/1.5 Consolas,monospace;color:#9a938a"><div style="display:grid;grid-template-columns:repeat(${cols},max-content);gap:10px 16px">${
      set.map((s) => `<figure style="margin:0"><img src="data:image/png;base64,${s.png}" style="display:block;width:${wide}px;height:${Math.round(wide * clip.height / clip.width)}px"><figcaption>${s.label}${/\d/.test(s.label) ? ' ms' : ''}</figcaption></figure>`).join('')}</div></body>`);
    await sheet.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    writeFileSync(join(out, file), await sheet.screenshot({ fullPage: true }));
    await sheet.close();
  }
  console.log(`  pictures in ${out}`);
  await browser.close(); server.close();
});
console.log(failed ? `\n${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
