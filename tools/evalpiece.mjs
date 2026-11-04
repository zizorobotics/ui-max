// Run a JS snippet against a loaded piece, headless on the real GPU, and print the result as JSON.
//   node tools/evalpiece.mjs sketches/demo/particle-field --tier master --flags slow=150 "await __piece.seekTo(80); return await __piece.state.ps.counts()"
// The snippet runs inside the page as an async function body; `__piece` is the piece API (see lib/engine/sketch.js).
import puppeteer from 'puppeteer-core';
import { resolve, relative } from 'node:path';
import { startServer, findBrowser, ROOT } from './browser.mjs';
import { withGpuLock } from './gpu-lock.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const positional = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const [sketch, snippet] = positional;
if (!sketch || !snippet) { console.error('usage: node tools/evalpiece.mjs <sketch dir> [--tier t] [--flags a=1&b=2] "<async js body using __piece>"'); process.exit(1); }
await withGpuLock(`evalpiece ${sketch}`, async () => {
const server = await startServer();
const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', protocolTimeout: 1800000,
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'] });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('  [browser]', m.text().split('\n')[0]); });
page.on('pageerror', (e) => console.log('  [page error]', e.message));
const rel = relative(ROOT, resolve(sketch)).split('\\').join('/');
const flags = opt('flags', '');
await page.goto(`${server.url}/${rel}/index.html?capture=1&tier=${opt('tier', 'web')}${flags ? '&' + flags : ''}`);
await page.waitForFunction(() => window.__piece != null, { timeout: 120000 });
const result = await page.evaluate(async (code) => { const fn = new Function('__piece', `return (async () => { ${code} })()`); return await fn(window.__piece); }, snippet);
console.log(JSON.stringify(result, null, 1));
await browser.close(); server.close();
});
