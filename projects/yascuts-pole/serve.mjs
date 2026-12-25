// A static server for the pole page (site/). It answers byte-range requests, as a real host does (the page was first
// a film, and a browser can only seek and loop a film on a server that does; the repo's own dev servers send whole
// files only). Nothing is cached (no-store): what is on the screen is what is on the disk.
//   node projects/yascuts-pole/serve.mjs [--port 8418]
//   import { startSiteServer } from './serve.mjs'  → { url, close }
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, extname, resolve, dirname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), 'site');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };

export function startSiteServer(port = 0) {
  return new Promise((ok) => {
    const srv = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      let p = normalize(join(SITE, decodeURIComponent(url.pathname)));
      if (p !== SITE && !p.startsWith(SITE + sep)) { res.writeHead(403); return res.end(); }
      let st;
      try { st = statSync(p); if (st.isDirectory()) { p = join(p, 'index.html'); st = statSync(p); } } catch { res.writeHead(404); return res.end('not found'); }
      const head = { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (m && (m[1] !== '' || m[2] !== '')) {
        const a = m[1] === '' ? Math.max(0, st.size - +m[2]) : +m[1];
        const b = m[1] !== '' && m[2] !== '' ? Math.min(+m[2], st.size - 1) : st.size - 1;
        if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
        res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
        if (req.method === 'HEAD') return res.end();
        return createReadStream(p, { start: a, end: b }).pipe(res);
      }
      res.writeHead(200, { ...head, 'Content-Length': st.size });
      if (req.method === 'HEAD') return res.end();
      createReadStream(p).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const s = await startSiteServer(i > 0 ? +process.argv[i + 1] : 8418);
  console.log(`the pole page at ${s.url}/`);
}
