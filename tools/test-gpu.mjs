// Run the in-browser GPU tests (tests/gpu/) on the real GPU through headless Chrome/Edge.
//   node tools/test-gpu.mjs [--headed] [--filter text] [--module name]
//   --filter keeps the tests whose names contain the text; --module strokes loads tests/gpu/strokes.tests.js
//   alone (a module that is not registered in tests/gpu/all.js yet, or one you want to run by itself).
import puppeteer from 'puppeteer-core';
import { startServer, findBrowser } from './browser.mjs';
import { withGpuLock } from './gpu-lock.mjs';

const headed = process.argv.includes('--headed');
const fi = process.argv.indexOf('--filter');
const filter = fi > 0 ? process.argv[fi + 1] : '';
const mi = process.argv.indexOf('--module');
const only = mi > 0 ? process.argv[mi + 1] : '';
if (only && !/^[\w.-]+$/.test(only)) { console.error(`--module takes a file name in tests/gpu (strokes or strokes.tests.js), got "${only}"`); process.exit(1); }
await withGpuLock(`gpu tests${only ? ` [${only}]` : ''}${filter ? ` (${filter})` : ''}`, async () => {
const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: findBrowser(), headless: headed ? false : 'new', protocolTimeout: 600000,
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', ...(process.env.USE_DXC ? ['--enable-dawn-features=use_dxc'] : []), '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio', '--window-size=1280,900'],
});
const page = await browser.newPage();
page.on('console', (m) => {
  const t = m.type(), text = m.text();
  if (/powerPreference option is currently ignored|favicon|404/.test(text)) return;
  if (t === 'error' || t === 'warn') console.log(`  [browser ${t}] ${text.split('\n')[0]}`);
});
page.on('pageerror', (e) => console.log('  [page error]', e.message));
await page.goto(`${server.url}/tests/gpu/index.html?filter=${encodeURIComponent(filter)}${only ? `&module=${encodeURIComponent(only)}` : ''}`);
await page.waitForFunction(() => window.__done === true, { timeout: 300000 });
const results = await page.evaluate(() => window.__results);
let fail = 0;
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ms != null ? `  (${r.ms.toFixed(0)} ms)` : ''}${r.ok ? '' : `\n      ${r.error}`}`);
  if (!r.ok) fail++;
}
console.log(`\n${results.length - fail} passed, ${fail} failed`);
if (!headed) { await browser.close(); server.close(); }
process.exitCode = fail ? 1 : 0;
});
