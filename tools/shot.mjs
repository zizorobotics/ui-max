// Screenshot any page of the repo on the real GPU (for checking the preview tool and pieces from the CLI).
//   node tools/shot.mjs "tools/preview/?piece=sketches/demo/particle-field" out.png [--wait 3000] [--size 1600x900] [--base http://127.0.0.1:8417]
import puppeteer from 'puppeteer-core';
import { startServer, findBrowser } from './browser.mjs';
import { withGpuLock } from './gpu-lock.mjs';

const [, , path, out = 'shot.png'] = process.argv;
const opt = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const [w, h] = opt('size', '1600x900').split('x').map(Number);
const base = opt('base', null);   // a running dev server (tools/serve.mjs), needed for the preview tool
await withGpuLock(`shot ${path}`, async () => {
const server = base ? { url: base, close() {} } : await startServer();
const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio', `--window-size=${w},${h}`] });
const page = await browser.newPage();
await page.setViewport({ width: w, height: h });
page.on('pageerror', (e) => console.log('  [page error]', e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('  [browser]', m.text().split('\n')[0]); });
await page.goto(`${server.url}/${path}`);
await new Promise((r) => setTimeout(r, +opt('wait', 3000)));
await page.screenshot({ path: out });
console.log(out);
await browser.close(); server.close();
});
