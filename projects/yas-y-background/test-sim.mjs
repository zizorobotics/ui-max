// The skin simulation on the GPU, checked (raster preview, small tier: the simulation does not depend on either):
//   hard before the release   frame 30 (1.0 s) is the rest shape exactly
//   it moves, and stays sane  frames 45, 54, 66, 90 (1.5–3 s): no NaN, edge strain bounded, away from rest
//   deterministic             frame 54 replayed from a reset gives the same bits
//   the loop closes           frame 545 (18.2 s) is the rest shape exactly again
// usage: node projects/yas-y-background/test-sim.mjs [--frames 30,45,54,66,90,545]
import puppeteer from 'puppeteer-core';
import { relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, findBrowser, ROOT } from '../../tools/browser.mjs';
import { withGpuLock } from '../../tools/gpu-lock.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const frames = arg('frames', '30,45,54,66,90,545').split(',').map(Number);
const extra = arg('params', '');

let failed = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failed++; };

await withGpuLock('test-sim yas-y-background', async () => {
  const server = await startServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', protocolTimeout: 1800000,
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const text = m.text();
      if (/status of 404/.test(text) && /favicon|Failed to load resource/.test(text)) return;   // the server has no favicon
      console.log('  [browser]', text.split('\n')[0]); errors.push(text);
    });
    page.on('pageerror', (e) => { console.log('  [page error]', e.message); errors.push(e.message); });
    const rel = relative(ROOT, HERE).replace(/\\/g, '/');
    await page.goto(`${server.url}/${rel}/index.html?capture=1&tier=mobile&p.pt=0${extra}`);
    await page.waitForFunction(() => window.__piece != null, { timeout: 120000 });
    const results = {};
    for (const f of frames) {
      const t0 = Date.now();
      const r = await page.evaluate(async (f) => { await window.__piece.seekTo(f); return window.__piece.state.sim.check(); }, f);
      results[f] = r;
      console.log(`  frame ${f} (${(f / 30).toFixed(2)} s, ${((Date.now() - t0) / 1000).toFixed(1)} s to reach): dev max ${r.maxDev.toExponential(2)} mean ${r.meanDev.toExponential(2)}, strain ${r.minStrain.toFixed(3)} … ${r.maxStrain.toFixed(3)}, nan ${r.nan}, hash ${r.hash}`);
      if (r.where) console.log(`      worst strain at ${JSON.stringify(r.where)}; furthest from rest at ${JSON.stringify(r.devWhere)}`);
    }
    const prof = await page.evaluate(() => window.__piece.info().profiler);
    console.log('  gpu ms, last frame:', JSON.stringify(prof));
    for (const [f, r] of Object.entries(results)) {
      const sec = f / 30;
      ok(r.nan === 0, `frame ${f}: no NaN`);
      if (sec < 1.15 || sec > 18.05) ok(r.maxDev === 0, `frame ${f}: the rest shape exactly (max deviation ${r.maxDev})`);
      else {
        ok(r.maxDev > 1e-3, `frame ${f}: the skin has moved (${r.maxDev.toFixed(4)})`);
        // the bound that matters on screen: no edge off its rest length by more than 0.01 (a thirtieth of the bar, a few
        // pixels). Relative strain is reported, not bounded: the slack grows bar edges by ~0.2 by design, and the short
        // bevel edges at the 56° mitres (0.006) run ±0.6 there, which is 0.004, where core contact, anchor and pressure meet
        console.log(`  info frame ${f}: relative strain on edges ≥ 0.005: ${r.minStrain.toFixed(3)} … ${r.maxStrain.toFixed(3)}`);
        ok(r.maxAbs < 0.01, `frame ${f}: no edge off its rest length by more than 0.01 (${r.maxAbs.toFixed(4)})`);
      }
    }
    // determinism: a replay from the start lands on the same bits
    const mid = frames.find((f) => f / 30 > 1.3 && f / 30 < 3);
    if (mid != null) {
      const again = await page.evaluate(async (f) => { window.__piece.reset(); await window.__piece.seekTo(f); return window.__piece.state.sim.check(); }, mid);
      ok(again.hash === results[mid].hash, `frame ${mid} replayed: the same bits (${again.hash} vs ${results[mid].hash})`);
    }
    ok(errors.length === 0, `no browser errors (${errors.length})`);
  } finally {
    await browser.close(); server.close();
  }
});
console.log(failed ? `\n${failed} check(s) failed` : '\nall ok');
process.exitCode = failed ? 1 : 0;
