// The compressor. Measures a piece at every tier on this GPU, predicts what each target class can
// run live, bakes the master tier to video for the rest, and emits a self-contained dist/<piece>/
// with a player that picks live-if-possible, else video.
//   node tools/compress.mjs sketches/line-geometry/406-dot-swirl [--targets web,mobile] [--frames 0:300] [--bench 90]
import { mkdirSync, writeFileSync, cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer, findBrowser, ROOT } from './browser.mjs';
import { capture } from './capture.mjs';
import { withGpuLock } from './gpu-lock.mjs';
import { COST_FACTORS, FRAME_BUDGET_MS, TIERS } from '../lib/engine/quality.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };

// measuring runs a browser on the GPU: it waits for the GPU lock like every GPU tool
export async function measure(sketch, opts = {}) { return withGpuLock(`measure ${sketch}`, () => measureLocked(sketch, opts)); }
async function measureLocked(sketch, { bench = 90 } = {}) {
  const server = await startServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', protocolTimeout: 1800000,
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  const rel = relative(ROOT, sketch).replace(/\\/g, '/');
  const out = {};
  for (const tier of TIERS) {
    await page.goto(`${server.url}/${rel}/index.html?capture=1&tier=${tier}`);
    await page.waitForFunction(() => window.__piece != null, { timeout: 120000 });
    const r = await page.evaluate((n) => window.__piece.bench(n), bench);
    const info = await page.evaluate(() => window.__piece.info());
    out[tier] = { ...r, width: info.width, height: info.height, quality: info.quality };
    console.log(`  ${tier.padEnd(7)} ${info.width}x${info.height}  gpu ${r.gpuMs.toFixed(2)} ms  cpu ${r.cpuMs.toFixed(2)} ms`);
  }
  await browser.close(); server.close();
  return out;
}

// which tier (if any) a target class can run live, from this machine's GPU time × the class's cost factor
export function decide(measured, target) {
  const budget = FRAME_BUDGET_MS[target];
  for (const tier of TIERS.slice(TIERS.indexOf(target))) {           // never give a target a heavier tier than itself
    const predicted = measured[tier].gpuMs * COST_FACTORS[target];
    const cpuOk = measured[tier].cpuMs * (target === 'mobile' ? 4 : 2) <= budget;
    if (predicted <= budget && cpuOk) return { mode: 'live', tier, predictedMs: +predicted.toFixed(2) };
  }
  return { mode: 'video', tier: null, predictedMs: +(measured[target].gpuMs * COST_FACTORS[target]).toFixed(2) };
}

const PLAYER = `// picks the live piece when this device can run it, else the baked video
(async () => {
  const m = await (await fetch(new URL('manifest.json', import.meta.url))).json();
  const host = document.querySelector('[data-piece]') || document.body;
  const mobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const target = mobile ? 'mobile' : 'web';
  const d = m.targets[target];
  let live = false;
  if (d.mode === 'live' && navigator.gpu) { try { live = !!(await navigator.gpu.requestAdapter()); } catch {} }
  if (live) {
    const f = document.createElement('iframe');
    f.src = new URL(\`\${m.piece}/index.html?tier=\${d.tier}&embed=1\`, import.meta.url);
    f.style.cssText = 'width:100%;aspect-ratio:' + m.width + '/' + m.height + ';border:0;background:#000;display:block';
    f.setAttribute('title', m.name); host.appendChild(f);
  } else {
    const v = document.createElement('video');
    v.autoplay = v.loop = v.muted = v.playsInline = true; v.poster = new URL('poster.png', import.meta.url);
    v.style.cssText = 'width:100%;display:block;background:#000';
    for (const [src, type] of [['render.webm', 'video/webm'], ['render.mp4', 'video/mp4']]) { const s = document.createElement('source'); s.src = new URL(src, import.meta.url); s.type = type; v.appendChild(s); }
    host.appendChild(v);
  }
})();
`;

// the whole compression holds the GPU lock once (measure and capture inside re-enter it)
export async function compress(sketch, opts = {}) { return withGpuLock(`compress ${sketch}`, () => compressLocked(sketch, opts)); }
async function compressLocked(sketch, { targets = ['web', 'mobile'], frames = null, bench = 90, out = null } = {}) {
  sketch = resolve(sketch);
  const name = basename(sketch);
  const outDir = resolve(out ?? join(ROOT, 'dist', name));
  console.log(`measuring ${name} at every tier (${bench} frames each)`);
  const measured = await measure(sketch, { bench });
  const decisions = Object.fromEntries(targets.map((t) => [t, decide(measured, t)]));
  for (const [t, d] of Object.entries(decisions)) console.log(`  ${t.padEnd(7)} → ${d.mode}${d.tier ? ' at ' + d.tier : ''}  (predicted ${d.predictedMs} ms, budget ${FRAME_BUDGET_MS[t]} ms)`);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  // the baked media, from the master tier
  console.log('baking the master tier to video');
  const cap = await capture({ sketch, frames, tier: 'master', video: true, outDir: join(outDir, '_frames') });
  for (const f of ['render.mp4', 'render.webm']) if (existsSync(join(cap.outDir, f))) cpSync(join(cap.outDir, f), join(outDir, f));   // no gif in a web build
  const mid = `frame_${String(Math.floor((frames?.length ?? cap.frames) / 2)).padStart(3, '0')}.png`;
  cpSync(join(cap.outDir, existsSync(join(cap.outDir, mid)) ? mid : 'frame_000.png'), join(outDir, 'poster.png'));
  rmSync(join(cap.outDir), { recursive: true, force: true });
  // the live piece, self-contained: the engine + the piece at the same relative paths
  const rel = relative(ROOT, sketch).replace(/\\/g, '/');
  if (Object.values(decisions).some((d) => d.mode === 'live')) {
    cpSync(join(ROOT, 'lib', 'engine'), join(outDir, 'lib', 'engine'), { recursive: true });
    cpSync(sketch, join(outDir, rel), { recursive: true, filter: (p) => !/[\\/]renders([\\/]|$)/.test(p) });
  }
  const manifest = { name, piece: rel, width: cap.info.baseWidth, height: cap.info.baseHeight, fps: cap.info.fps, loop: cap.info.loop, measured, targets: decisions, builtAt: new Date().toISOString() };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  writeFileSync(join(outDir, 'player.js'), PLAYER);
  writeFileSync(join(outDir, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name}</title>
<style>html,body{margin:0;background:#000;min-height:100vh;display:grid;place-items:center}[data-piece]{width:min(100vw,calc(100vh*${cap.info.baseWidth}/${cap.info.baseHeight}))}</style></head>
<body><div data-piece></div><script type="module" src="player.js"></script></body></html>\n`);
  console.log(`  -> ${outDir}`);
  return manifest;
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const sketch = args.find((a) => !a.startsWith('--'));
  if (!sketch) { console.error('usage: node tools/compress.mjs <sketch dir> [--targets web,mobile] [--frames a:b] [--bench n]'); process.exit(1); }
  const fr = opt('frames', null);
  const frames = fr ? (fr.includes(':') ? (([a, b, st = 1]) => Array.from({ length: Math.ceil((b - a) / st) }, (_, i) => a + i * st))(fr.split(':').map(Number)) : fr.split(',').map(Number)) : null;
  await compress(sketch, { targets: opt('targets', 'web,mobile').split(','), frames, bench: +opt('bench', 90), out: opt('out', null) });
}
