// Look inside a frame the way a bot has to: every named texture of the frame graph as a PNG, plus
// statistics, plus what the piece is made of. Runs on the real GPU, headless, under the GPU lock.
//   node tools/inspect.mjs sketches/demo/particle-field --frame 40            → renders/inspect/<name>.png + inspect.json
//   node tools/inspect.mjs sketches/demo/particle-field --frame 40 --stats    → statistics only, no images
//   node tools/inspect.mjs sketches/demo/particle-field --describe            → the systems, rules and params as data
//   node tools/inspect.mjs --rules                                            → the rule vocabulary (no GPU)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import puppeteer from 'puppeteer-core';
import { startServer, findBrowser, ROOT } from './browser.mjs';
import { withGpuLock } from './gpu-lock.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const has = (name) => args.includes('--' + name);

if (has('rules')) {
  const { listRules } = await import('../lib/engine/rules.js');
  for (const r of listRules()) console.log(`${r.name.padEnd(16)} ${r.phase.padEnd(9)} ${r.doc}\n${''.padEnd(26)}${Object.entries(r.params).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join('  ')}`);
  process.exit(0);
}

const sketch = resolve(args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a)) ?? '');
if (!sketch) { console.error('usage: node tools/inspect.mjs <sketch dir> [--frame N] [--passes a,b] [--stats] [--describe] [--tier t] [--out dir]'); process.exit(1); }
const frame = +opt('frame', 0), tier = opt('tier', 'master');
const passes = opt('passes', null)?.split(',') ?? '*';

await withGpuLock(`inspect ${relative(ROOT, sketch)}`, async () => {
  const server = await startServer();
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', protocolTimeout: 1800000,
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'] });
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('  [browser]', m.text().split('\n')[0]); });
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  const rel = relative(ROOT, sketch).split('\\').join('/');
  // --inputs rec.json (a recording next to the piece) or --inputs live | script; captures default to the piece's script
  await page.goto(`${server.url}/${rel}/index.html?capture=1&tier=${tier}${opt('inputs', null) ? `&inputs=${encodeURIComponent(opt('inputs'))}` : ''}`);
  await page.waitForFunction(() => window.__piece != null, { timeout: 120000 });
  try {
    if (has('describe')) {
      const d = await page.evaluate(() => window.__piece.describe());
      console.log(JSON.stringify(d, null, 2));
      return;
    }
    if (has('stats')) {
      const st = await page.evaluate((f, names) => window.__piece.passStats(f, names), frame, passes);
      console.log(`frame ${frame}`);
      for (const [n, s] of Object.entries(st)) console.log(`  ${n.padEnd(28)} mean ${String(s.mean).padEnd(9)} max ${String(s.max).padEnd(9)} nonZero ${String(s.nonZero).padEnd(7)} ${s.nan ? 'NaN ' + s.nan : ''}`);
      return;
    }
    const r = await page.evaluate((f, names) => window.__piece.renderPasses(f, names), frame, passes);
    const outDir = resolve(opt('out', join(sketch, 'renders', 'inspect')));
    mkdirSync(outDir, { recursive: true });
    const safe = (n) => n.replace(/[^a-z0-9_.-]+/gi, '_');
    writeFileSync(join(outDir, `final_${frame}.png`), Buffer.from(r.final, 'base64'));
    const report = { frame, final: `final_${frame}.png`, passes: {} };
    for (const [n, p] of Object.entries(r.passes)) {
      const file = `${safe(n)}_${frame}.png`;
      writeFileSync(join(outDir, file), Buffer.from(p.png, 'base64'));
      report.passes[n] = { file, width: p.width, height: p.height, format: p.format, ...p.stats };
      console.log(`  ${n.padEnd(28)} ${String(p.width + 'x' + p.height).padEnd(10)} ${p.format.padEnd(12)} mean ${String(p.stats.mean).padEnd(9)} max ${String(p.stats.max).padEnd(9)} nonZero ${p.stats.nonZero}${p.stats.nan ? '  NaN ' + p.stats.nan : ''}`);
    }
    writeFileSync(join(outDir, `inspect_${frame}.json`), JSON.stringify(report, null, 2));
    console.log(`  -> ${outDir}`);
  } finally { await browser.close(); server.close(); }
});
