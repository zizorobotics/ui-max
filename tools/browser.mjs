// Shared: find a Chromium-based browser and serve the project root for automation.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];

export function findBrowser() {
  if (process.env.BROWSER_PATH && existsSync(process.env.BROWSER_PATH)) return process.env.BROWSER_PATH;
  const hit = CANDIDATES.find((p) => existsSync(p));
  if (!hit) throw new Error('no Chrome/Edge found; set BROWSER_PATH');
  return hit;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.wgsl': 'text/plain', '.glsl': 'text/plain', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };

// a tiny static server for the repo (no caching, so edits show up at once)
export function startServer(port = 0) {
  return new Promise((ok) => {
    const srv = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      let p = join(ROOT, decodeURIComponent(url.pathname));
      if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
      try {
        if (statSync(p).isDirectory()) p = join(p, 'index.html');
        const body = readFileSync(p);
        res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store',
          'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
        res.end(body);
      } catch { res.writeHead(404); res.end('not found'); }
    });
    srv.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() }));
  });
}
