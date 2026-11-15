// Dev server: serves the repo with no caching and pushes a reload event when lib/, sketches/ or
// tools/preview change. The preview tool and any piece page listen on /__events.
//   node tools/serve.mjs [--port 8417]
import { createServer } from 'node:http';
import { watch, existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT } from './browser.mjs';

const port = +(process.argv[process.argv.indexOf('--port') + 1] || 8417);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.md': 'text/plain; charset=utf-8' };
const clients = new Set();

const srv = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write('retry: 500\n\n');
    clients.add(res); req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/__list') {   // pieces on disk, for the preview tool's picker
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(listPieces()));
  }
  if (url.pathname === '/__app-stamp') {   // the app asks how many captures are newer than its build (?since=<ms>)
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(appStamp(+url.searchParams.get('since') || 0)));
  }
  if (url.pathname === '/__build-app' && req.method === 'POST') {   // the app's "rebuild" button: node tools/app.mjs build
    const section = url.searchParams.get('section') === 'B' ? ['--section', 'B'] : [];   // the Section B app (app-b/) rebuilds its own set
    execFile(process.execPath, [join(ROOT, 'tools/app.mjs'), 'build', ...section], { cwd: ROOT, timeout: 600000 }, (err, stdout, stderr) => {
      res.writeHead(err ? 500 : 200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`${stdout || ''}${stderr || ''}${err ? `\n${err.message}` : ''}`);
    });
    return;
  }
  let p = join(ROOT, decodeURIComponent(url.pathname));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  let body;
  try {
    if (statSync(p).isDirectory()) p = join(p, 'index.html');
    body = readFileSync(p);
  } catch { res.writeHead(404); return res.end('not found: ' + url.pathname); }
  res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(body);
});

function listPieces() {
  const out = [];
  const walk = (dir, depth) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      if (!name.isDirectory() || name.name.startsWith('_') || name.name === 'renders') continue;
      const full = join(dir, name.name);
      if (existsSync(join(full, 'index.html')) && existsSync(join(full, 'sketch.js'))) out.push(full.slice(ROOT.length + 1).replace(/\\/g, '/'));
      else if (depth < 3) walk(full, depth + 1);
    }
  };
  walk(join(ROOT, 'sketches'), 0);
  return out;
}

function appStamp(since = 0) {   // captured pieces on disk: how many, the newest capture's time, how many are newer than `since`
  let versions = 0, newest = 0, newer = 0;
  const sk = join(ROOT, 'sketches');
  if (!existsSync(sk)) return { versions, newest, newer };
  for (const fam of readdirSync(sk, { withFileTypes: true })) {
    if (!fam.isDirectory() || fam.name.startsWith('_')) continue;
    for (const piece of readdirSync(join(sk, fam.name), { withFileTypes: true })) {
      if (!piece.isDirectory()) continue;
      for (const f of ['render.gif', 'render.png', 'render.mp4', 'compare.png']) {
        const fp = join(sk, fam.name, piece.name, 'renders', f);
        if (!existsSync(fp)) continue;
        const t = statSync(fp).mtimeMs;
        versions++; newest = Math.max(newest, t); if (t > since) newer++;
        break;
      }
    }
  }
  return { versions, newest, newer };
}

let timer = null;
const notify = (file) => { clearTimeout(timer); timer = setTimeout(() => { for (const c of clients) c.write(`event: change\ndata: ${JSON.stringify({ file })}\n\n`); }, 80); };
for (const dir of ['lib', 'sketches', 'tools/preview']) {
  const full = join(ROOT, dir);
  if (existsSync(full)) watch(full, { recursive: true }, (_, file) => { if (file && !/renders[\\/]/.test(file)) notify(`${dir}/${file}`.replace(/\\/g, '/')); });
}
srv.listen(port, '127.0.0.1', () => console.log(`serving ${ROOT} at http://127.0.0.1:${port}/  (preview: /tools/preview/?piece=sketches/<family>/<piece>)`));
