// The recipe library (templates): proven pieces as documents, tagged by vibe, with their scores against a reference.
// A bot's first choice is to reuse one, then to mix two, then to change values (docs/engine-for-bots.md, "Choosing").
//   node tools/recipes.mjs list [--vibe "paper & ink"] [--family score-diagram] [--json]
//   node tools/recipes.mjs show <name>                       the note, vibe, reference, scores, lineage, editable paths
//   node tools/recipes.mjs new <name> <sketch dir> [--set path=value …] [--ref arena-…] [--as new-name]
//                                                            a runnable piece folder (piece.json derived with lineage)
//   node tools/recipes.mjs check                             every recipe: vibe tag from docs/vibes.md, family, note
//   node tools/recipes.mjs verify [name …] [--frames 0:12] [--dry]
//                                                            derive into sketches/_verify/, capture, compare with today's
//                                                            comparer, write metrics + verified back (GPU, one at a time)
// No GPU except verify. <name> is a recipe's file name without .json (or its document name).
// A recipe's own files (a traced mask, a scan, a long shader) sit in a folder named after it, recipes/<family>/<name>/, and
// the document names them relative to the recipe file ("images": { "logo": "<name>/logo-mask.png" }, "fs": "file:<name>/fs.wgsl");
// new copies them into the piece folder at the same relative path, so the derived piece runs as it is.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { derive, listPaths } from '../lib/engine/paths.js';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const RECIPES = join(ROOT, 'recipes');

// the thirteen vibes, read from the table in docs/vibes.md (first column, bold)
export function vibeNames() {
  const md = readFileSync(join(ROOT, 'docs', 'vibes.md'), 'utf8');
  const names = [...md.matchAll(/^\| \*\*([^*]+)\*\* \|/gm)].map((m) => m[1].trim());
  return [...new Set(names)];
}
// Section B's vibes (the UI reference set), read the same way from docs/vibes-b.md; a recipe or plugin with
// "section": "B" is checked against these, everything else against the thirteen
export function vibeNamesB() {
  const f = join(ROOT, 'docs', 'vibes-b.md');
  if (!existsSync(f)) return [];
  const names = [...readFileSync(f, 'utf8').matchAll(/^\| \*\*([^*]+)\*\* \|/gm)].map((m) => m[1].trim());
  return [...new Set(names)];
}
export function loadRecipes(dir = RECIPES) {
  const out = [];
  // a folder next to a recipe of the same name holds that recipe's files, not recipes
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (!existsSync(p + '.json')) walk(p); } else if (f.endsWith('.json')) out.push(p); } };
  if (existsSync(dir)) walk(dir);
  return out.map((file) => {
    let doc = null, error = null;
    try { doc = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { error = `not JSON: ${e.message}`; }
    return { file, rel: relative(ROOT, file).split('\\').join('/'), key: basename(file, '.json'), doc, error };
  });
}
// the files a document names relative to itself: relative "images" and every "file:" string (as loadDocument reads them)
export function assetsOf(doc) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { if (v.startsWith('file:')) out.add(v.slice(5)); } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(doc);
  for (const v of Object.values(doc?.images ?? {})) {
    const u = typeof v === 'string' ? v : v?.url;
    if (typeof u === 'string' && !/^(\/|[a-z]+:)/i.test(u)) out.add(u);
  }
  return [...out];
}
// problems with one recipe (empty when it is fine)
export function checkRecipe(r, vibes = vibeNames()) {
  if (r.error) return [r.error];
  const p = [], meta = r.doc?.recipe;
  for (const a of assetsOf(r.doc)) {
    if (a.split(/[\\/]/).includes('..')) p.push(`"${a}" reaches outside the recipe: put the file in ${r.key}/ next to the recipe and name it "${r.key}/…"`);
    else if (!existsSync(join(dirname(r.file), a))) p.push(`"${a}" is missing (named relative to ${r.rel})`);
  }
  if (!meta || typeof meta !== 'object') return ['no "recipe" block'];
  if (meta.section !== undefined && !['A', 'B', 'other'].includes(meta.section)) p.push('"recipe.section" must be "A" (the art collection, the default), "B" (the UI reference set) or "other" (a project outside both, named in "recipe.project")');
  if (meta.section === 'other' && !meta.project) p.push('"recipe.project" is missing (a Section other recipe names its project, e.g. "yescuts-marketplace")');
  const known = meta.section === 'B' ? vibeNamesB() : meta.section === 'other' ? [...vibes, ...vibeNamesB()] : vibes;
  const which = meta.section === 'B' ? 'Section B vibes (docs/vibes-b.md)' : meta.section === 'other' ? 'Section A or Section B vibes' : '13 vibes';
  if (!Array.isArray(meta.vibe) || !meta.vibe.length) p.push(`"recipe.vibe" must list one or more of the ${which}`);
  else for (const v of meta.vibe) if (!known.includes(v)) p.push(`unknown vibe "${v}" (known: ${known.join(', ')})`);
  if (!meta.family) p.push('"recipe.family" is missing');
  if (!meta.note) p.push('"recipe.note" is missing (what process makes the look)');
  // origin: the foundation's recipes (the build days) or bot-made (a build bot's, with its name): the library colours by it
  if (!['foundation', 'bot-made'].includes(meta.origin)) p.push('"recipe.origin" must be "foundation" or "bot-made"');
  if (meta.origin === 'bot-made' && !meta.by) p.push('"recipe.by" is missing (a bot-made recipe names its bot)');
  if (!r.doc.name) p.push('the document has no "name"');
  if (!r.doc.systems && !r.doc.post && !meta.code) p.push('the document draws nothing (no systems, no post, no code)');
  return p;
}
const score = (m) => (m && typeof m.overall === 'number' ? m.overall.toFixed(2) : '–');
const lastLine = (s) => String(s ?? '').trim().split(/\r?\n/).filter(Boolean).pop() ?? '';

// a runnable piece folder from a recipe: piece.json derived with lineage, the recipe's own files, sketch.js, index.html
export function derivePiece(r, dir, { edits = {}, name = basename(dir), ref = null, force = false } = {}) {
  const doc = derive(r.doc, edits, { name });
  // a derived piece is a bot's: saved as a recipe it enters the library as bot-made (the bot fills in "by")
  doc.recipe = { ...(r.doc.recipe ?? {}), derivedFrom: r.key, verified: null, metrics: null, origin: 'bot-made', by: null };
  if (ref) doc.ref = ref;
  else if (r.doc.recipe?.reference) doc.ref = r.doc.recipe.reference;
  mkdirSync(dir, { recursive: true });
  if (existsSync(join(dir, 'piece.json')) && !force) throw new Error(`${relative(ROOT, dir)}/piece.json exists (add --force to overwrite)`);
  writeFileSync(join(dir, 'piece.json'), JSON.stringify(doc, null, 2) + '\n');
  const copied = [];
  for (const a of assetsOf(r.doc)) {
    const from = join(dirname(r.file), a), to = join(dir, a);
    if (a.split(/[\\/]/).includes('..') || !existsSync(from)) { console.warn(`  warning: "${a}" can't be copied (run: node tools/recipes.mjs check)`); continue; }
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    copied.push(a);
  }
  const depth = relative(dir, join(ROOT, 'lib', 'engine', 'document.js')).split('\\').join('/');
  writeFileSync(join(dir, 'sketch.js'), `// ${name}: derived from the recipe "${r.key}" (${r.rel}); "file:x.wgsl" strings in piece.json load from this folder\nimport { runDocumentAt } from '${depth}';\nrunDocumentAt(new URL('piece.json', import.meta.url));\n`);
  if (!existsSync(join(dir, 'index.html'))) writeFileSync(join(dir, 'index.html'), readFileSync(join(ROOT, 'sketches', '_template', 'index.html'), 'utf8'));
  return { doc, copied };
}

// the frames to capture for a reference: all of an animated one, consecutive (motion numbers, and the region map averages
// the whole loop; capped at 120); when the gif holds frames, the piece frame where each gif frame starts (the trace's
// timing.starts), so the capture pairs 1:1 with the gif; frame 0 for a still
function framesFor(ref) {
  const runs = (list) => {
    const out = [];
    for (let k = 0; k < list.length;) {
      let j = k;
      while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      out.push(j > k ? `${list[k]}:${list[j] + 1}` : String(list[k]));
      k = j + 1;
    }
    return out.join(',');
  };
  const id = String(ref).replace(/^arena-/, '');
  const base = join(ROOT, 'collection', 'arena');
  if (!existsSync(base)) return '0';
  for (const fam of readdirSync(base)) {
    const fd = join(base, fam);
    if (!statSync(fd).isDirectory()) continue;
    for (const item of readdirSync(fd)) {
      if (item === id || item.startsWith(id + '-')) {
        const t = join(fd, item, 'trace.json');
        if (existsSync(t)) {
          try {
            const tr = JSON.parse(readFileSync(t, 'utf8')), n = tr.frames ?? 1;
            if (n > 1 && tr.timing?.holds?.length && Array.isArray(tr.timing.starts)) return runs(tr.timing.starts);
            return n > 1 ? `0:${Math.min(n, 120)}` : '0';
          } catch { return '0'; }
        }
      }
    }
  }
  return '0';
}
function find(name, all) {
  const hit = all.filter((r) => r.key === name || r.doc?.name === name);
  if (!hit.length) throw new Error(`no recipe "${name}" (have: ${all.map((r) => r.key).join(', ')})`);
  if (hit.length > 1) throw new Error(`"${name}" is ambiguous: ${hit.map((r) => r.rel).join(', ')}`);
  return hit[0];
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2), cmd = args[0];
  const opt = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const all = loadRecipes();
  if (!cmd || cmd === 'list') {
    let rows = all.filter((r) => r.doc);
    if (opt('vibe')) rows = rows.filter((r) => r.doc.recipe?.vibe?.includes(opt('vibe')));
    if (opt('family')) rows = rows.filter((r) => r.doc.recipe?.family === opt('family'));
    if (args.includes('--json')) { console.log(JSON.stringify(rows.map((r) => ({ name: r.key, file: r.rel, ...r.doc.recipe })), null, 1)); process.exit(0); }
    if (!rows.length) { console.log('no recipes match'); process.exit(0); }
    for (const r of rows) {
      const m = r.doc.recipe ?? {};
      console.log(`${r.key.padEnd(24)} ${String((m.vibe ?? []).join(' + ')).padEnd(28)} ${String(m.family ?? '').padEnd(16)} ${String(m.reference ?? '').padEnd(15)} score ${score(m.metrics).padEnd(5)} ${(m.note ?? '').slice(0, 70)}`);
    }
  } else if (cmd === 'show') {
    const r = find(args[1], all), m = r.doc.recipe ?? {};
    console.log(`${r.rel}\n  vibe: ${(m.vibe ?? []).join(', ')}   family: ${m.family}   reference: ${m.reference ?? '–'}   score: ${score(m.metrics)}`);
    console.log(`  note: ${m.note ?? ''}\n  lineage: ${JSON.stringify(m.derivedFrom ?? r.doc.derivedFrom ?? null)}`);
    if (m.metrics) console.log(`  metrics: ${JSON.stringify(m.metrics).slice(0, 400)}`);
    const paths = listPaths(r.doc).filter(([p]) => !p.startsWith('recipe.'));
    console.log(`  ${paths.length} editable values, e.g.:`);
    for (const [p, v] of paths.slice(0, 40)) console.log(`    ${p} = ${JSON.stringify(v)}`);
  } else if (cmd === 'new') {
    const r = find(args[1], all), dir = resolve(args[2] ?? '');
    if (!args[2]) throw new Error('usage: node tools/recipes.mjs new <recipe> <sketch dir> [--set path=value …] [--ref arena-…] [--as name]');
    const edits = {};
    args.forEach((a, i) => { if (a === '--set') { const s = args[i + 1], k = s.indexOf('='); let v = s.slice(k + 1); try { v = JSON.parse(v); } catch { /* a bare string */ } edits[s.slice(0, k)] = v; } });
    const { doc, copied } = derivePiece(r, dir, { edits, name: opt('as') ?? basename(dir), ref: opt('ref'), force: args.includes('--force') });
    console.log(`${relative(ROOT, dir).split('\\').join('/')}: piece.json from "${r.key}" with ${Object.keys(edits).length} edit(s)${copied.length ? `, ${copied.length} file(s) copied` : ''}${doc.ref ? `, ref ${doc.ref}` : ''}\n  next: node tools/capture.mjs ${relative(ROOT, dir).split('\\').join('/')} --frames 0,30,60`);
  } else if (cmd === 'verify') {
    // every recipe with a reference (or the named ones): derive, capture, compare with today's comparer, write the scores back
    const names = args.slice(1).filter((a, i, l) => !a.startsWith('--') && l[i - 1] !== '--frames');
    const pick = names.length ? names.map((n) => find(n, all)) : all.filter((r) => r.doc?.recipe?.reference);
    const dry = args.includes('--dry'), today = new Date().toISOString().slice(0, 10), rows = [];
    for (const r of pick) {
      const ref = r.doc?.recipe?.reference;
      if (!ref) { rows.push([r.key, null, null, 'no reference: nothing to verify against']); continue; }
      // a code recipe is verified in its own piece folder (the code is the recipe); a document recipe is derived first
      let dir;
      if (r.doc.recipe.code) {
        dir = join(ROOT, dirname(r.doc.recipe.code));
        if (!existsSync(join(dir, 'index.html'))) { rows.push([r.key, null, null, `its code piece ${r.doc.recipe.code} is missing`]); continue; }
      } else {
        if (!r.doc.systems && !r.doc.post) { rows.push([r.key, null, null, 'draws nothing and names no code']); continue; }
        dir = join(ROOT, 'sketches', '_verify', r.key);
        derivePiece(r, dir, { name: r.key, force: true });
      }
      // --frames a:b for all; --frames auto ignores the frames a recipe recorded; else the recorded ones, else the reference's length
      const fo = opt('frames');
      const frames = fo && fo !== 'auto' ? fo : (fo !== 'auto' && r.doc.recipe.capture?.frames) || framesFor(ref);
      const cap = spawnSync(process.execPath, [join(ROOT, 'tools', 'capture.mjs'), dir, '--frames', String(frames)], { encoding: 'utf8' });
      if (cap.status !== 0) { rows.push([r.key, null, null, `capture failed: ${lastLine(cap.stderr || cap.stdout)}`]); continue; }
      const cmp = spawnSync('python', [join(ROOT, 'tools', 'compare.py'), dir], { encoding: 'utf8' });
      const mf = join(dir, 'renders', 'metrics.json');
      if (cmp.status !== 0 || !existsSync(mf)) { rows.push([r.key, null, null, `compare failed: ${lastLine(cmp.stderr || cmp.stdout)}`]); continue; }
      const raw = JSON.parse(readFileSync(mf, 'utf8')), sims = {};
      for (const [k, v] of Object.entries(raw)) { const s = typeof v === 'number' ? v : v?.sim; if (typeof s === 'number' && Number.isFinite(s)) sims[k] = +s.toFixed(3); }
      const was = r.doc.recipe.metrics?.overall ?? null;
      if (!dry) {
        r.doc.recipe = { ...r.doc.recipe, metrics: sims, verified: today, comparer: 'region map (day 3)', capture: { frames: String(frames) } };
        writeFileSync(r.file, JSON.stringify(r.doc, null, 1) + '\n');
      }
      rows.push([r.key, was, sims.overall ?? null, (raw.deltas ?? [])[0] ?? '']);
    }
    for (const [k, was, now, note] of rows) console.log(`${k.padEnd(22)} ${was == null ? '  –  ' : was.toFixed(3)} → ${now == null ? '  –  ' : now.toFixed(3)}  ${String(note).slice(0, 90)}`);
    if (dry) console.log('(--dry: nothing written)');
  } else if (cmd === 'check') {
    const vibes = vibeNames(); let bad = 0;
    if (vibes.length !== 13) { console.log(`docs/vibes.md lists ${vibes.length} vibes, expected 13`); bad++; }
    for (const r of all) { const p = checkRecipe(r, vibes); if (p.length) { bad++; console.log(`${r.rel}\n  ${p.join('\n  ')}`); } }
    console.log(bad ? `${bad} recipe(s) need attention` : `${all.length} recipes ok`);
    process.exitCode = bad ? 1 : 0;
  } else { console.error(`unknown command "${cmd}" (list, show, new, verify, check)`); process.exitCode = 1; }
}
