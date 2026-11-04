// The recipe library (templates): proven pieces as documents, tagged by vibe, with their scores against a reference.
// A bot's first choice is to reuse one, then to mix two, then to change values (docs/engine-for-bots.md, "Choosing").
//   node tools/recipes.mjs list [--vibe "paper & ink"] [--family score-diagram] [--json]
//   node tools/recipes.mjs show <name>                       the note, vibe, reference, scores, lineage, editable paths
//   node tools/recipes.mjs new <name> <sketch dir> [--set path=value …] [--ref arena-…] [--as new-name]
//                                                            a runnable piece folder (piece.json derived with lineage)
//   node tools/recipes.mjs check                             every recipe: vibe tag from docs/vibes.md, family, note
// No GPU. <name> is a recipe's file name without .json (or its document name).
// A recipe's own files (a traced mask, a scan, a long shader) sit in a folder named after it, recipes/<family>/<name>/, and
// the document names them relative to the recipe file ("images": { "logo": "<name>/logo-mask.png" }, "fs": "file:<name>/fs.wgsl");
// new copies them into the piece folder at the same relative path, so the derived piece runs as it is.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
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
  if (!Array.isArray(meta.vibe) || !meta.vibe.length) p.push('"recipe.vibe" must list one or more of the 13 vibes');
  else for (const v of meta.vibe) if (!vibes.includes(v)) p.push(`unknown vibe "${v}" (known: ${vibes.join(', ')})`);
  if (!meta.family) p.push('"recipe.family" is missing');
  if (!meta.note) p.push('"recipe.note" is missing (what process makes the look)');
  if (!r.doc.name) p.push('the document has no "name"');
  if (!r.doc.systems && !r.doc.post && !meta.code) p.push('the document draws nothing (no systems, no post, no code)');
  return p;
}
const score = (m) => (m && typeof m.overall === 'number' ? m.overall.toFixed(2) : '–');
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
    const name = opt('as') ?? basename(dir);
    const doc = derive(r.doc, edits, { name });
    doc.recipe = { ...(r.doc.recipe ?? {}), derivedFrom: r.key, verified: null, metrics: null };
    if (opt('ref')) doc.ref = opt('ref');
    else if (r.doc.recipe?.reference) doc.ref = r.doc.recipe.reference;
    mkdirSync(dir, { recursive: true });
    if (existsSync(join(dir, 'piece.json')) && !args.includes('--force')) throw new Error(`${relative(ROOT, dir)}/piece.json exists (add --force to overwrite)`);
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
    console.log(`${relative(ROOT, dir).split('\\').join('/')}: piece.json from "${r.key}" with ${Object.keys(edits).length} edit(s)${copied.length ? `, ${copied.length} file(s) copied` : ''}${doc.ref ? `, ref ${doc.ref}` : ''}\n  next: node tools/capture.mjs ${relative(ROOT, dir).split('\\').join('/')} --frames 0,30,60`);
  } else if (cmd === 'check') {
    const vibes = vibeNames(); let bad = 0;
    if (vibes.length !== 13) { console.log(`docs/vibes.md lists ${vibes.length} vibes, expected 13`); bad++; }
    for (const r of all) { const p = checkRecipe(r, vibes); if (p.length) { bad++; console.log(`${r.rel}\n  ${p.join('\n  ')}`); } }
    console.log(bad ? `${bad} recipe(s) need attention` : `${all.length} recipes ok`);
    process.exitCode = bad ? 1 : 0;
  } else { console.error(`unknown command "${cmd}" (list, show, new, check)`); process.exitCode = 1; }
}
