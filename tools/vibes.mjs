// The vibe pick for a project outside Sections A and B (Section other): a small page in a window of its own, titled
// with the project, where the user picks two or three vibes; the pick lands in the project's vibes.json and on stdout,
// so the session that asked reads it and builds with it. No GPU.
//   node tools/vibes.mjs pick --project <name> [--min 2] [--max 3] [--timeout 30] [--no-open] [--dir <folder>]
//        starts a small server, opens the picker as "<name>" in an app window, waits for the pick (Enter or the button),
//        writes <home>/vibes.json, prints it as one JSON line, exits 0. --no-open prints the URL instead of opening a
//        window (the picker then runs in any browser, the Claude pane included). --timeout in minutes (default 30):
//        after it, exits 2 with nothing written. <home> is games/<name>/ when that folder exists, else projects/<name>/.
//   node tools/vibes.mjs set --project <name> --vibe "<vibe>" [--vibe …] [--by ai|user] [--note "…"] [--dir <folder>]
//        records a pick without the page (the AI's own choice, when the user asked it to choose).
//   node tools/vibes.mjs show --project <name> [--dir <folder>]     prints the recorded pick
//   node tools/vibes.mjs list [--section A|B]                        the vibes with their feel, from docs/vibes.md and docs/vibes-b.md
// A project name is lowercase with hyphens (yescuts-marketplace). The page: tools/picker/index.html.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, extname, resolve, relative } from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, findBrowser } from './browser.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (n, d = null) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] != null ? args[i + 1] : d; };
const opts = (n) => args.map((a, i) => (a === '--' + n ? args[i + 1] : null)).filter(Boolean);
const has = (n) => args.includes('--' + n);
const PROJECT = /^[a-z0-9][a-z0-9-]{1,40}$/;
const rel = (p) => relative(ROOT, p).split('\\').join('/');

// ---- the vibes: the bold first column of the vibe tables, with the feel beside it -----------------------------------
function readTable(file, section) {
  if (!existsSync(file)) return [];
  const out = [];
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\| \*\*([^*]+)\*\* \|(.*)\|\s*$/);
    if (!m) continue;
    const cells = m[2].split('|').map((s) => s.trim());
    const texts = cells.filter((c) => c && !/^\d+$/.test(c));
    out.push({ name: m[1].trim(), section, feel: texts[0] ?? '', mechanics: texts[1] ?? '', lives: texts[2] ?? '' });
  }
  return [...new Map(out.map((v) => [v.name, v])).values()];
}
export function listVibes() {
  return [...readTable(join(ROOT, 'docs', 'vibes.md'), 'A'), ...readTable(join(ROOT, 'docs', 'vibes-b.md'), 'B')];
}
// three pictures per vibe: Section A from the library's template previews, Section B from the B app's thumbnails of
// the best-scored items without people (both regenerable; a vibe without pictures shows its words only)
function withPictures(vibes) {
  let templates = [], items = [];
  try { templates = JSON.parse(readFileSync(join(ROOT, 'library', 'index.json'), 'utf8')).entries.filter((e) => e.group === 'templates' && e.image); } catch { /* no index */ }
  try { items = JSON.parse(readFileSync(join(ROOT, 'collection-ui', 'manifest.json'), 'utf8')).items; } catch { /* no UI set */ }
  return vibes.map((v) => {
    const pictures = [];
    if (v.section === 'A') {
      for (const t of templates.filter((e) => (e.vibes || []).includes(v.name)).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3))
        pictures.push({ src: '/library/' + t.image, title: t.name });
    } else {
      const best = items.filter((e) => (e.vibe || [])[0] === v.name && !(e.tags || []).includes('people')).sort((a, b) => ((b.judge || {}).expected || 0) - ((a.judge || {}).expected || 0));
      for (const e of best) { if (existsSync(join(ROOT, 'app-b', 'thumbs', `${e.id}.jpg`))) pictures.push({ src: `/app-b/thumbs/${e.id}.jpg`, title: e.title || e.id }); if (pictures.length >= 3) break; }
    }
    return { ...v, pictures };
  });
}

// ---- the record --------------------------------------------------------------------------------------------------------
function homeOf(project) {
  if (opt('dir')) return resolve(opt('dir'));
  const g = join(ROOT, 'games', project);
  return existsSync(g) ? g : join(ROOT, 'projects', project);
}
function record(project, picked, by, note) {
  const all = listVibes();
  const chosen = picked.map((n) => {
    const v = all.find((x) => x.name.toLowerCase() === String(n).trim().toLowerCase());
    if (!v) throw new Error(`unknown vibe "${n}" (node tools/vibes.mjs list)`);
    return { name: v.name, section: v.section, feel: v.feel };
  });
  const dir = homeOf(project);
  mkdirSync(dir, { recursive: true });
  const out = {
    project, vibes: chosen, picked_by: by, at: new Date().toISOString(), note: note || '',
    how_to_use: 'read each vibe\'s row (docs/vibes.md for A, docs/vibes-b.md for B), then node tools/library.mjs list --vibe "<vibe>" and search; build in this folder; tag anything new section other + project',
  };
  const file = join(dir, 'vibes.json');
  writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  return { file: rel(file), out };
}

// ---- the server and the window ------------------------------------------------------------------------------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
function makeServer(project, min, max, onPick) {
  const page = readFileSync(join(ROOT, 'tools', 'picker', 'index.html'), 'utf8');
  const payload = JSON.stringify({ project, min, max, vibes: withPictures(listVibes()) });
  return createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/' || url.pathname === '/index.html') { res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' }); return res.end(page); }
    if (url.pathname === '/vibes.json') { res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' }); return res.end(payload); }
    if (url.pathname === '/pick' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 20000) req.destroy(); });
      req.on('end', () => {
        let j = null; try { j = JSON.parse(body || '{}'); } catch { /* below */ }
        const names = Array.isArray(j?.vibes) ? j.vibes.filter((s) => typeof s === 'string' && s.trim()) : [];
        if (!j || names.length < min || names.length > max) { res.writeHead(400, { 'Content-Type': 'text/plain' }); return res.end(`pick ${min} to ${max} vibes`); }
        res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('saved');
        onPick({ vibes: names, note: String(j.note || '').slice(0, 500) });
      });
      return;
    }
    // pictures and anything else the page needs, from the repo
    const p = resolve(ROOT, '.' + decodeURIComponent(url.pathname));
    if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(p));
  });
}
const listen = (server, port) => new Promise((ok, fail) => {
  server.once('error', (e) => (e.code === 'EADDRINUSE' && port < 8460 ? ok(listen(server, port + 1)) : fail(e)));
  server.listen(port, '127.0.0.1', () => ok(port));
});
function openWindow(url) {
  const exe = findBrowser(), profile = join(ROOT, 'app', '.profile');
  mkdirSync(profile, { recursive: true });
  const child = spawn(exe, [`--app=${url}`, `--user-data-dir=${profile}`, '--window-size=1180,900', '--no-first-run', '--no-default-browser-check'], { detached: true, stdio: 'ignore' });
  child.unref();
  return exe;
}

// ---- the commands --------------------------------------------------------------------------------------------------
const need = (project) => { if (!project || !PROJECT.test(project)) { console.error('--project <name>: lowercase with hyphens, e.g. yescuts-marketplace'); process.exit(1); } };

if (cmd === 'list') {
  const sec = opt('section');
  for (const v of listVibes()) if (!sec || v.section === sec.toUpperCase()) console.log(`${v.section}  ${v.name.padEnd(20)} ${v.feel}`);
} else if (cmd === 'show') {
  const project = opt('project'); need(project);
  const f = join(homeOf(project), 'vibes.json');
  if (!existsSync(f)) { console.log(`no pick yet for ${project} (${rel(f)})`); process.exit(1); }
  console.log(readFileSync(f, 'utf8').trim());
} else if (cmd === 'set') {
  const project = opt('project'); need(project);
  const vibes = opts('vibe');
  if (!vibes.length) { console.error('set needs one or more --vibe "<vibe>" (node tools/vibes.mjs list)'); process.exit(1); }
  const { file, out } = record(project, vibes, opt('by', 'ai'), opt('note', ''));
  console.log(JSON.stringify(out));
  console.log(`vibes for ${project}: ${out.vibes.map((v) => v.name).join(', ')} → ${file}`);
} else if (cmd === 'pick') {
  const project = opt('project'); need(project);
  const min = +(opt('min') ?? 2), max = +(opt('max') ?? 3), minutes = +(opt('timeout') ?? 30);
  let done; const picked = new Promise((r) => { done = r; });
  const server = makeServer(project, min, max, (p) => done(p));
  const port = await listen(server, 8421);
  const url = `http://localhost:${port}/`;
  if (has('no-open')) console.log(`picker for ${project}: ${url}  (waiting up to ${minutes} min for the pick)`);
  else { const exe = openWindow(url); console.log(`picker for ${project} opened with ${exe} at ${url}  (waiting up to ${minutes} min for the pick)`); }
  const timer = setTimeout(() => done(null), minutes * 60000);
  const pick = await picked;
  clearTimeout(timer);
  setTimeout(() => { server.closeAllConnections?.(); server.close(); }, 1500).unref();
  if (!pick) { console.error(`no pick for ${project} within ${minutes} minutes; nothing written`); process.exit(2); }
  const { file, out } = record(project, pick.vibes, 'user', pick.note);
  console.log(JSON.stringify(out));
  console.log(`vibes for ${project}: ${out.vibes.map((v) => v.name).join(', ')} → ${file}`);
  setTimeout(() => process.exit(0), 1600);
} else {
  console.log('usage: node tools/vibes.mjs pick --project <name> [--min 2] [--max 3] [--timeout 30] [--no-open]\n       node tools/vibes.mjs set --project <name> --vibe "<vibe>" [--vibe …] [--by ai|user] [--note "…"]\n       node tools/vibes.mjs show --project <name>\n       node tools/vibes.mjs list [--section A|B]');
  process.exit(2);
}
