// The app: the collection as cards in a window of its own (no browser chrome), two sets that switch in place.
//   Calibration Set — the authentic pieces: the 13 family rows of the calibration set, the bonus pack, then
//                     everything else in the stash, by family, off-target last.
//   Digitised Set   — the same slots, each showing the best code version of that piece so far (its render,
//                     its score and the key of its code), or an empty slot where none exists yet.
//
//   node tools/app.mjs            build what is missing, then open the window (Chrome or Edge in app mode)
//   node tools/app.mjs build      rebuild app/index.data.js and the thumbnails (a thumbnail newer than its source is kept)
//   node tools/app.mjs open       open the window without rebuilding
//   … --section B                 the same for Section B, the UI reference set: collection-ui/manifest.json,
//                                 sketches-b/, research/build-b/results → app-b/ (its own page, data and thumbnails;
//                                 the two sections never mix, the library they build with is the same)
//
// Data: collection/manifest.json (every piece, its family, role in the calibration set, bonus tag, palette),
// sketches/<family>/<piece>/piece.json + renders/ (code versions, a reference via "ref", "recipe.reference"
// or the id in the folder name), research/build/results/<id>.json (the bot, its minutes, the by-eye score and
// what carried the code). Thumbnails: app/thumbs/ (gitignored), made by tools/app_thumbs.py.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT, findBrowser } from './browser.mjs';

const SECTION = process.argv.includes('--section') ? String(process.argv[process.argv.indexOf('--section') + 1] || 'A').toUpperCase() : 'A';
const B = SECTION === 'B';
const APP_DIR = B ? 'app-b' : 'app', COLL = B ? 'collection-ui' : 'collection', SK = B ? 'sketches-b' : 'sketches', RESULTS = B ? 'research/build-b/results' : 'research/build/results';
const APP = join(ROOT, APP_DIR), THUMBS = join(APP, 'thumbs'), PORT = 8417, URL = `http://127.0.0.1:${PORT}/${APP_DIR}/`;
const ARENA = /^arena-\d+$/;
// one line out of a paragraph: its first sentence, plus the next while the line is under 40 characters (a stop inside a
// name, as in recipes.mjs, does not end a sentence), 160 characters at most
const firstSentence = (s) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const parts = t.match(/[^.!?]*(?:[.!?]+(?!\s|$)[^.!?]*)*[.!?]*(?=\s|$)/g)?.map((p) => p.trim()).filter(Boolean) || [t];
  let out = '';
  for (const p of parts) { if (out.length >= 40) break; out = out ? `${out} ${p}` : p; }
  if (out.length > 160) out = out.slice(0, 157).replace(/\s+\S*$/, '') + '…';
  return out;
};

export function build({ log = console.log } = {}) {
  mkdirSync(THUMBS, { recursive: true });
  const jobs = [];
  const manifest = JSON.parse(readFileSync(join(ROOT, COLL, 'manifest.json'), 'utf8')).items.filter((e) => e.channels?.length);

  // the pieces
  const items = manifest.map((e) => {
    const dir = join(ROOT, e.dir);
    let src = null, gifMiddle = false;
    if (e.frames && existsSync(join(dir, 'frames'))) {            // a gif's sampled frames: the middle one, like the sheets
      const fr = readdirSync(join(dir, 'frames')).filter((f) => f.endsWith('.png')).sort();
      if (fr.length) src = join(dir, 'frames', fr[fr.length >> 1]);
    }
    if (!src && e.file && existsSync(join(dir, e.file))) { src = join(dir, e.file); gifMiddle = /\.gif$/i.test(e.file); }
    if (!src && e.preview && existsSync(join(dir, e.preview))) src = join(dir, e.preview);
    const thumb = src ? `thumbs/${e.id}.jpg` : null;
    if (src) jobs.push({ src, dst: join(APP, thumb), gif_middle: gifMiddle });
    const media = e.file && existsSync(join(dir, e.file)) ? `${e.dir}/${e.file}` : e.preview && existsSync(join(dir, e.preview)) ? `${e.dir}/${e.preview}` : null;
    return {
      id: e.id, title: e.title || 'Untitled', kind: e.kind, family: e.family || 'untagged',
      role: typeof e.calibration === 'string' ? e.calibration : null, bonus: e.tags.includes('bonus'), fav: e.tags.includes('fav'),
      tags: e.tags.slice(1, 4), palette: e.palette || [], source: e.source, provider: e.provider || 'are.na', channel: e.channels[0],
      w: e.width, h: e.height, url: e.url, author: e.author || null, added: e.added || null, thumb, media,
    };
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  // family order as the sheets have it: first appearance in the manifest; off-target and untagged last
  const seen = [];
  for (const i of items) if (!seen.includes(i.family)) seen.push(i.family);
  const families = seen.filter((f) => f !== 'off-target' && f !== 'untagged');
  const otherFamilies = seen.filter((f) => f === 'untagged' || f === 'off-target');

  // the code versions
  const results = new Map();
  const resDir = join(ROOT, RESULTS);
  if (existsSync(resDir)) for (const f of readdirSync(resDir)) if (f.endsWith('.json')) {
    try { const r = JSON.parse(readFileSync(join(resDir, f), 'utf8')); if (r.piece) results.set(r.piece.replace(/\\/g, '/').replace(/\/$/, ''), r); } catch { /* a bot's half-written file */ }
  }
  // for the label when the bot wrote none: the library's best template per reference, the recipe's note, the sketch's header comment
  const templatesByRef = new Map();
  try {
    const lib = JSON.parse(readFileSync(join(ROOT, 'library/index.json'), 'utf8'));
    for (const e of (Array.isArray(lib) ? lib : lib.entries || [])) {
      if (e.group !== 'templates' || !e.reference) continue;
      const cur = templatesByRef.get(e.reference);
      if (!cur || (e.score ?? -1) > (cur.score ?? -1)) templatesByRef.set(e.reference, e);
    }
  } catch { /* no library built yet */ }
  const pluginSummary = (name) => { try { return JSON.parse(readFileSync(join(ROOT, 'plugins', name, 'plugin.json'), 'utf8')).summary || ''; } catch { return ''; } };
  const recipeNote = (piece) => {
    if (piece.recipe && typeof piece.recipe === 'object') return piece.recipe.note || '';
    if (typeof piece.recipe === 'string' && existsSync(join(ROOT, piece.recipe))) {
      try { return JSON.parse(readFileSync(join(ROOT, piece.recipe), 'utf8')).recipe?.note || ''; } catch { return ''; }
    }
    return '';
  };
  const sketchComment = (dir) => {           // the leading // lines of sketch.js; from "Process:" on when the comment has it
    const p = join(dir, 'sketch.js');
    if (!existsSync(p)) return '';
    const lines = [];
    for (const l of readFileSync(p, 'utf8').split(/\r?\n/)) { if (!/^\s*\/\//.test(l)) break; lines.push(l.replace(/^\s*\/\/\s?/, '')); }
    const text = lines.join(' ').replace(/\s+/g, ' ').trim();
    const proc = text.match(/Process:\s*([\s\S]+)/);
    return proc ? proc[1] : text;
  };

  const versions = [];
  const sk = join(ROOT, SK);
  for (const fam of existsSync(sk) ? readdirSync(sk) : []) {
    if (fam.startsWith('_') || !statSync(join(sk, fam)).isDirectory()) continue;
    for (const name of readdirSync(join(sk, fam))) {
      const dir = join(sk, fam, name), pj = join(dir, 'piece.json');
      if (!existsSync(pj)) continue;
      let piece; try { piece = JSON.parse(readFileSync(pj, 'utf8')); } catch { continue; }
      const fromName = (name.match(/^(\d{3,})-/) || [])[1];
      const ref = [piece.ref, piece.reference, piece.recipe?.reference, fromName && `arena-${fromName}`].find((r) => typeof r === 'string' && ARENA.test(r) && byId.has(r));
      if (!ref) continue;
      const rd = join(dir, 'renders');
      const files = existsSync(rd) ? readdirSync(rd) : [];
      const frames = files.filter((f) => /^frame_\d+\.png$/.test(f)).sort();
      const render = ['render.gif', 'render.png', 'render.mp4'].find((f) => files.includes(f)) || null;
      const compare = files.includes('compare.png') ? 'compare.png' : null;
      if (!render && !frames.length && !compare) continue;              // never captured: not a version yet
      let overall = null;
      if (files.includes('metrics.json')) { try { overall = JSON.parse(readFileSync(join(rd, 'metrics.json'), 'utf8')).overall ?? null; } catch { /* keep null */ } }
      const src = frames.length ? join(rd, frames[frames.length >> 1]) : render && render !== 'render.mp4' ? join(rd, render) : join(rd, compare || render);
      const thumb = `thumbs/sketch-${fam}-${name}.jpg`;
      jobs.push({ src, dst: join(APP, thumb), gif_middle: true, palette: true });
      const path = `${SK}/${fam}/${name}`, r = results.get(path);
      const vibe = piece.vibe || piece.recipe?.vibe || [];
      // the key of the code, one line: what the bot says carries the piece. A "label" the bot wrote (piece.json, then
      // the result file) wins; after that the recipe's note, the bot's inline trick, what helped, the library's
      // template for this reference, the sketch's own header comment.
      const newPlugin = r?.made?.plugins?.[0];
      const candidates = [
        ['the bot (piece.json)', piece.label], ['the bot (result file)', r?.label],
        ['the bot\'s inline trick', firstSentence(r?.made?.inline?.[0])],
        ['the new plugin', newPlugin ? firstSentence(`${newPlugin}: ${pluginSummary(newPlugin)}`) : ''],
        ['the recipe note', firstSentence(recipeNote(piece))], ['what helped', firstSentence(r?.what_helped)],
        ['the library template', firstSentence(templatesByRef.get(ref)?.doc)], ['the sketch header', firstSentence(sketchComment(dir))],
      ];
      const [labelFrom, label] = candidates.find(([, v]) => v && String(v).trim()) || [null, null];
      versions.push({
        ref, path, name, by: r?.bot || piece.recipe?.by || null, origin: piece.recipe?.origin || null, vibe: Array.isArray(vibe) ? vibe : [vibe],
        overall: typeof overall === 'number' ? +overall.toFixed(3) : null, byEye: r?.reached?.by_eye ?? null, predicted: r?.predicted?.expected ?? null,
        minutes: r?.minutes ?? null, label, labelFrom, made: r?.made || null, thumb,
        render: render ? `${path}/renders/${render}` : null, compare: compare ? `${path}/renders/${compare}` : null, live: `${path}/`,
        tier: fam === 'demo' ? 2 : fam === 'calibration' ? 1 : 0, mtime: statSync(src).mtimeMs,
      });
    }
  }
  // the best version per reference: the highest score, then a real piece before a calibration run before a demo, then the newest
  versions.sort((a, b) => ((b.overall ?? -1) - (a.overall ?? -1)) || (a.tier - b.tier) || (b.mtime - a.mtime));
  const digitised = {};
  for (const v of versions) (digitised[v.ref] ??= []).push(v);

  // thumbnails and the code palettes
  const jobsPath = join(THUMBS, '.jobs.json'), palPath = join(THUMBS, '.palettes.json');
  writeFileSync(jobsPath, JSON.stringify({ jobs, palettes: palPath }));
  let run = spawnSync('python', ['-P', '-E', join(ROOT, 'tools/app_thumbs.py'), jobsPath], { stdio: 'inherit' });
  if (run.status === 2) run = spawnSync('python', ['-E', join(ROOT, 'tools/app_thumbs.py'), jobsPath], { stdio: 'inherit' });  // an older python without -P
  if (run.status !== 0) log('thumbnails: python failed (' + run.status + '); the cards show what exists');
  let palettes = {};
  try { palettes = JSON.parse(readFileSync(palPath, 'utf8')); } catch { /* none */ }
  for (const v of versions) { v.palette = palettes[`sketch-${v.path.split('/')[1]}-${v.name}.jpg`] || []; delete v.mtime; }
  for (const i of items) if (i.thumb && !existsSync(join(APP, i.thumb))) i.thumb = null;

  const counts = {
    pieces: items.length, onTarget: items.filter((i) => i.family !== 'off-target').length,
    calibration: items.filter((i) => i.role).length, bonus: items.filter((i) => i.bonus && !i.role).length,
    digitised: Object.keys(digitised).length, digitisedCalibration: items.filter((i) => i.role && digitised[i.id]).length,
    versions: versions.length,
  };
  const data = { built: new Date().toISOString(), section: SECTION, families, otherFamilies, counts, items, digitised };
  writeFileSync(join(APP, 'index.data.js'), `// built by node tools/app.mjs build${B ? ' --section B' : ''} on ${data.built}\nwindow.APP = ${JSON.stringify(data)};\n`);
  if (B) {
    // the Section B page is the Section A page with its words changed: same cards, same two sets, its own data
    const html = readFileSync(join(ROOT, 'app', 'index.html'), 'utf8')
      .replace('<title>Calibration Set · UI Max</title>', '<title>Section B · UI Max</title>')
      .replace("document.title = `${d ? 'Digitised Set' : 'Calibration Set'} · UI Max`;", "document.title = `${d ? 'Digitised Set' : 'Calibration Set'} · Section B · UI Max`;")
      .replace("$('#sub').textContent = d ? 'the code versions, as far as they go' : 'the authentic pieces, as collected';",
        "$('#sub').textContent = 'Section B, the UI reference set · ' + (d ? 'the code versions, as far as they go' : 'the authentic pieces, as collected');")
      .replace("fetch('/__build-app', { method: 'POST' })", "fetch('/__build-app?section=B', { method: 'POST' })")
      .replace('<code>node tools/app.mjs build</code>', '<code>node tools/app.mjs build --section B</code>')
      .replace('<code>collection/manifest.json</code>', '<code>collection-ui/manifest.json</code>')
      .replace('<code>sketches/*/*/piece.json</code>', '<code>sketches-b/*/*/piece.json</code>')
      .replace('<code>research/build/results</code>', '<code>research/build-b/results</code>');
    writeFileSync(join(APP, 'index.html'), html);
  }
  log(`app${B ? ' (Section B)' : ''}: ${counts.pieces} pieces (${counts.calibration} calibration, ${counts.bonus} bonus), ${counts.digitised} with a code version (${counts.versions} versions) → ${APP_DIR}/index.data.js`);
  return data;
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function up() { try { const r = await fetch(URL, { signal: AbortSignal.timeout(800) }); return r.ok; } catch { return false; } }

export async function ensureServer() {
  if (await up()) return 'running';
  const child = spawn(process.execPath, [join(ROOT, 'tools/serve.mjs'), '--port', String(PORT)], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  for (let i = 0; i < 40; i++) { await sleep(150); if (await up()) return 'started'; }
  throw new Error(`the server did not answer on ${URL}`);
}

export function openWindow() {
  const exe = findBrowser(), profile = join(APP, '.profile');
  mkdirSync(profile, { recursive: true });
  // app mode: a window of its own with the page title in the title bar, no tabs, no address bar. Its own profile
  // folder keeps it apart from the user's browser windows and lets it have its own taskbar entry.
  const child = spawn(exe, [`--app=${URL}`, `--user-data-dir=${profile}`, '--window-size=1500,1000', '--no-first-run', '--no-default-browser-check'],
    { detached: true, stdio: 'ignore' });
  child.unref();
  return exe;
}

if (process.argv[1] && /app\.mjs$/.test(process.argv[1].replace(/\\/g, '/'))) {
  const cmd = process.argv[2] || 'run';
  if (cmd === 'build') build();
  else if (cmd === 'open' || cmd === 'run') {
    if (cmd === 'run' || !existsSync(join(APP, 'index.data.js'))) build();
    const state = await ensureServer();
    const exe = openWindow();
    console.log(`server ${state} on ${URL}; window opened with ${exe}`);
  } else { console.log('usage: node tools/app.mjs [build | open] [--section B]'); process.exit(2); }
}
