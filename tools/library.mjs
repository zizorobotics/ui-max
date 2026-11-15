// The library: everything a bot can build with, in one index, with its origin, its vibes and how much it is used.
//   atoms       the foundation's vocabulary, read from the engine's own source: rules, emitters, shades, generators,
//               finishing passes, field ops and systems, document systems, bitmap patterns, SDF kinds
//   templates   the recipes (recipes/): proven pieces as data, scored against their reference
//   plugins     bot-made additions (plugins/<kind>/<name>/plugin.json)
// Every entry carries origin "foundation" (ultramarine on the page) or "bot-made" (vermilion), its vibes (curated in
// library/curated.json, plus the vibes of the templates that use it), an importance tier (core / common / niche: curated,
// else from how many templates and pieces use it), and for atoms the code that matters.
//   node tools/library.mjs build                         → library/index.json + index.data.js (the page reads the latter)
//   node tools/library.mjs search <words…> [--kind k] [--vibe v] [--limit n]   the deep check before building anything
//   node tools/library.mjs list [--kind rules|emitters|shades|generators|passes|fields|systems|patterns|sdf|templates|plugins]
//                                [--vibe "paper & ink"] [--origin foundation|bot-made] [--section A|B|other]
//   node tools/library.mjs show <id | name>              everything about one entry, code included
//   node tools/library.mjs check                         every entry has a doc, an origin and vibes; stale curated keys; notes
//   node tools/library.mjs previews [name…] [--force]   small pictures of templates and plugin examples (GPU, one at a time)
// Notes: library/notes/<kind>/<name>.md (free text, any bot may add one) show under the entry. The page: library/index.html
// (serve the repo: node tools/serve.mjs → http://127.0.0.1:8417/library/).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, resolve, dirname, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadRecipes, vibeNames, vibeNamesB, derivePiece } from './recipes.mjs';

// Sections: A the art collection (the default, every entry without a section), B the UI reference set, other a project
// outside both (a website, a game, a product UI: the entry also names its "project"). The library is shared by all three.
export const SECTIONS = ['A', 'B', 'other'];
export const sectionOf = (m) => (SECTIONS.includes(m?.section) ? m.section : 'A');

export const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const LIB = join(ROOT, 'lib', 'engine');
const OUT = join(ROOT, 'library');
export const COLOURS = { foundation: '#3457d5', 'bot-made': '#d2462e' };
export const ORIGINS = Object.keys(COLOURS);
export const ATOM_KINDS = ['rules', 'emitters', 'shades', 'generators', 'passes', 'fields', 'systems', 'patterns', 'sdf'];
const FIELD_TYPES = ['trailField', 'fluid', 'reaction', 'automaton'];
const rel = (p) => relative(ROOT, p).split('\\').join('/');
const read = (f) => readFileSync(join(LIB, f), 'utf8');

// ---- reading source ---------------------------------------------------------------------------------------------
// the text of `const NAME = {…}` (balanced braces; strings and template literals skipped)
export function literal(text, name) {
  const m = new RegExp(`(?:export )?const ${name} = \\{`).exec(text);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  const end = closeOf(text, start);
  return end < 0 ? null : text.slice(start, end + 1);
}
// index of the brace that closes the one at `open`, skipping ' " ` strings (and ${…} inside template literals)
export function closeOf(text, open) {
  const stack = [];   // 'code' frames count braces; string frames remember their quote
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i], top = stack[stack.length - 1];
    if (top && top.q) {   // inside a string
      if (c === '\\') { i++; continue; }
      if (c === top.q) stack.pop();
      else if (top.q === '`' && c === '$' && text[i + 1] === '{') { stack.push({ code: true, depth: 0 }); i++; }
      continue;
    }
    if (top && top.code) {   // inside ${…}
      if (c === '{') top.depth++;
      else if (c === '}') { if (top.depth === 0) { stack.pop(); continue; } top.depth--; }
      else if (c === "'" || c === '"' || c === '`') stack.push({ q: c });
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { stack.push({ q: c }); continue; }
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i) + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}
const evalLiteral = (text, prelude = '') => new Function(`${prelude}; return (${text});`)();
// the keys at the first level of an object literal's text (nested objects and strings skipped)
export function topKeys(lit) {
  const keys = [];
  let i = lit.indexOf('{') + 1;
  while (i < lit.length) {
    const m = /^[\s,]*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*(?::|\()/.exec(lit.slice(i));
    if (!m) break;
    keys.push(m[1] ?? m[2] ?? m[3]);
    i += m[0].length;
    // skip the value: to the next top-level comma or the closing brace
    let depth = 0, q = null;
    for (; i < lit.length; i++) {
      const c = lit[i];
      if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
      if (c === "'" || c === '"' || c === '`') { q = c; continue; }
      if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (depth === 0) return keys; depth--; }
      else if (c === ',' && depth === 0) { i++; break; }
    }
  }
  return keys;
}
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
// the // comment lines directly above a line
function commentAbove(text, index, max = 12) {
  const lines = text.slice(0, index).split('\n'); lines.pop();
  const out = [];
  while (lines.length && out.length < max) {
    const l = lines.pop();
    if (/^\s*\/\//.test(l)) out.unshift(l.replace(/^\s*\/\/\s?/, '')); else break;
  }
  return out.join('\n').trim();
}
// `export function name(graph, src, { a = 1, b = [2, 3] } = {})` → { params: { a: '1', b: '[2, 3]' }, line, doc }
function fnSig(text, name) {
  const m = new RegExp(`export function ${name}\\(`).exec(text);
  if (!m) return null;
  const sigStart = m.index + m[0].length;
  const paren = text.indexOf(')', sigStart);
  let params = {};
  const brace = text.indexOf('{', sigStart);
  if (brace > 0 && brace < text.indexOf(') {', sigStart)) {
    const end = closeOf(text, brace);
    if (end > 0) for (const part of splitTop(text.slice(brace + 1, end))) {
      const k = part.indexOf('=');
      if (k > 0) params[part.slice(0, k).trim().replace(/^(\w+):\s*\w+$/, '$1')] = part.slice(k + 1).trim();
      else if (part.trim()) params[part.trim()] = '';
    }
  }
  const args = text.slice(sigStart, paren).split(',').map((s) => s.trim()).filter(Boolean);
  return { params, args: args.slice(0, 2), line: lineOf(text, m.index), doc: commentAbove(text, m.index) };
}
// split "a = 1, b = [2, 3], c = { d: 1 }" at top-level commas
function splitTop(s) {
  const out = []; let depth = 0, cur = '', q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') { cur += s[++i]; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue; }
    if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// ---- the atoms --------------------------------------------------------------------------------------------------
export async function readAtoms() {
  const atoms = [];
  const push = (kind, name, e) => atoms.push({ id: `${kind}/${name}`, kind, group: 'atoms', name, origin: 'foundation', ...e });

  // rules: the module itself (pure), file lines from the text
  const rulesText = read('rules.js');
  const { RULES, SDF_KINDS } = await import(pathToFileURL(join(LIB, 'rules.js')).href);
  for (const [name, r] of Object.entries(RULES)) {
    const at = new RegExp(`^  ${name}: \\{`, 'm').exec(rulesText);
    const code = r.phase === 'neighbor' ? ['pre', 'each', 'post'].filter((k) => r[k]).map((k) => `// ${k}\n${r[k].trim()}`).join('\n') : (r.wgsl ?? (r.build ? '// code built per spec (build(spec))' : '')).trim();
    push('rules', name, { title: name, doc: r.doc ?? '', phase: r.phase, params: r.params ?? {}, enums: r.enums ?? null, code,
      file: 'lib/engine/rules.js', line: at ? lineOf(rulesText, at.index) : null });
  }
  for (const [name, n] of Object.entries(SDF_KINDS)) {
    push('sdf', name, { title: name, doc: `distance-field shape ${n}: a morph target for particles (rules morph / shapeDistance) and an sdf primitive in WGSL (<sdf>)`, params: {}, code: '', file: 'lib/engine/rules.js', line: lineOf(rulesText, rulesText.indexOf('export const SDF_KINDS')) });
  }

  // emitters and shades from particles.js
  const pt = read('particles.js');
  const SHAPES = evalLiteral(literal(pt, 'SHAPES')), VEL = evalLiteral(literal(pt, 'VEL'));
  const SHAPE_DOCS = evalLiteral(literal(pt, 'SHAPE_DOCS') ?? '{}'), VEL_DOCS = evalLiteral(literal(pt, 'VEL_DOCS') ?? '{}');
  const eparams = Object.fromEntries([...(literal(pt, 'EMITTER_PARAMS') ?? '').matchAll(/(?:^|[{,\s])(\w+):\s*([^,}]+)/g)].map((m) => [m[1], m[2].trim()]));
  const ew = (() => { const i = pt.indexOf('const EMITTER_WGSL'); const j = pt.indexOf('`;', i); return pt.slice(pt.indexOf('`', i) + 1, j); })();
  const tex = (() => { const i = pt.indexOf('const TEXTURE_EMIT'); const j = pt.indexOf('`;', i); return pt.slice(pt.indexOf('`', i) + 1, j); })();
  const velBlock = ew.slice(ew.indexOf('  let vm'), ew.indexOf('p.vel = dir * speed;') + 'p.vel = dir * speed;'.length);
  for (const [name, n] of Object.entries(SHAPES)) {
    const branch = n === 8 ? tex.trim() : n === 0 ? '  var pos = R.center;   // point: every particle at center' : (ew.split('\n').find((l) => l.includes(`shape == ${n}u`)) ?? '').trim();
    push('emitters', name, { title: name, doc: SHAPE_DOCS[name] ?? `emitter shape ${n}`, params: eparams, velocity: VEL_DOCS, code: `// where it is born (shape ${n})\n${branch}\n\n// how fast and which way (velocity: ${Object.keys(VEL).join(' | ')})\n${velBlock.trim()}`,
      file: 'lib/engine/particles.js', line: lineOf(pt, pt.indexOf('const SHAPES')) });
  }
  const SHADES = evalLiteral(literal(pt, 'SHADES'));
  const shadesAt = pt.indexOf('export const SHADES');
  for (const [name, wgsl] of Object.entries(SHADES)) {
    const at = pt.indexOf(`  ${name}: \``, shadesAt);
    push('shades', name, { title: name, doc: commentAbove(pt, at) || `the ${name} sprite: how one particle's pixels are shaded (uv −1..1 over the sprite, p.color, p.aux.w its light)`, params: {}, code: wgsl.trim(), file: 'lib/engine/particles.js', line: lineOf(pt, at) });
  }

  // strokes generators: name, doc and defaults from the GENERATORS block
  const st = read('strokes.js');
  const gen = literal(st, 'GENERATORS');
  const genStart = st.indexOf(gen);
  for (const m of gen.matchAll(/^  (\w+): \{/gm)) {
    const name = m[1], open = m.index + m[0].length - 1, end = closeOf(gen, open), body = gen.slice(open, end + 1);
    const doc = /doc:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/.exec(body)?.[2] ?? '';
    const di = body.indexOf('defaults:');
    let defaults = {};
    if (di >= 0) { const b = body.indexOf('{', di), e = closeOf(body, b); try { defaults = evalLiteral(body.slice(b, e + 1)); } catch { defaults = { raw: body.slice(b, e + 1).replace(/\s+/g, ' ') }; } }
    push('generators', name, { title: name, doc: doc.replace(/\\'/g, "'"), params: defaults, code: '', file: 'lib/engine/strokes.js', line: lineOf(st, genStart + m.index) });
  }

  // finishing passes: the EFFECTS names, each function's signature and the comment above it
  const post = read('post.js');
  const sources = { 'post.js': post, 'looks.js': read('looks.js'), 'print.js': read('print.js'), 'textsdf.js': read('textsdf.js'), 'warp.js': read('warp.js'), 'paper.js': read('paper.js') };
  const effects = [...(literal(post, 'EFFECTS') ?? '').matchAll(/\b([a-zA-Z]\w*)\b/g)].map((m) => m[1]).filter((n, i, l) => l.indexOf(n) === i);
  for (const name of effects) {
    let hit = null;
    for (const [file, text] of Object.entries(sources)) { const s = fnSig(text, name); if (s) { hit = { ...s, file: `lib/engine/${file}` }; break; } }
    push('passes', name, { title: name, doc: hit?.doc || `finishing step "${name}" (post.${name})`, params: hit?.params ?? {}, code: '', file: hit?.file ?? 'lib/engine/post.js', line: hit?.line ?? null });
  }

  // fields: the ops and the four systems
  const ft = read('fields.js');
  for (const name of ['advect', 'diffuse', 'decay', 'gradient', 'curlOf', 'divergenceOf', 'splat', 'flowField', 'fillField']) {
    const s = fnSig(ft, name);
    push('fields', name, { title: name, doc: s?.doc || `field op ${name}`, params: s?.params ?? {}, code: '', file: 'lib/engine/fields.js', line: s?.line ?? null, op: true });
  }
  const classDoc = (cls) => { const i = ft.indexOf(`export class ${cls}`); return { doc: commentAbove(ft, i, 40).slice(0, 700), line: lineOf(ft, i) }; };
  for (const [type, cls] of [['trailField', 'TrailField'], ['fluid', 'Fluid2D'], ['reaction', 'ReactionDiffusion'], ['automaton', 'Automaton']]) {
    const d = classDoc(cls);
    push('fields', type, { title: type, doc: d.doc, params: {}, code: '', file: 'lib/engine/fields.js', line: d.line, systemType: true });
  }

  // document systems: the header comment of document.js names each type
  const dt = read('document.js');
  const sysDocs = {};
  let cur = null;
  for (const l of dt.split('\n').slice(0, 80)) {
    const m = /^\/\/   (\w+)\s{2,}(\S.*)$/.exec(l);
    if (m) { cur = m[1]; sysDocs[cur] = m[2].trim(); continue; }
    const c = /^\/\/ {12,}(\S.*)$/.exec(l);
    if (c && cur) sysDocs[cur] += ' ' + c[1].trim(); else cur = null;
  }
  const drawables = [...(literal(dt, 'DRAWABLES') ?? '').matchAll(/^  (\w+):/gm)].map((m) => m[1]);
  push('systems', 'particles', { title: 'particles', doc: 'particles as data: emitters, rules, a shade, self-shadowing, streaks; draws into the image or a layer ("draw": { "into" }), deposits into a field ("deposit"); capacity, size, blend, sort (particles.js + rules.js)', params: {}, code: '', file: 'lib/engine/document.js', line: lineOf(dt, dt.indexOf("type !== 'particles'")) });
  for (const name of drawables) push('systems', name, { title: name, doc: sysDocs[name] ?? `document system "${name}"`, params: {}, code: '', file: 'lib/engine/document.js', line: lineOf(dt, dt.indexOf(`  ${name}:`, dt.indexOf('const DRAWABLES'))) });

  // bitmap patterns: id and the comment after it
  const pa = read('patterns.js');
  const pl = literal(pa, 'PATTERNS');
  for (const m of pl.matchAll(/^\s*(?:'([^']+)'|(\w+)):\s*(\d+),?\s*(?:\/\/\s*(.*))?$/gm)) { const name = m[1] ?? m[2]; push('patterns', name, { title: name, doc: m[4]?.trim() || `bitmap fill ${m[3]} (<pattern>, "fill": { "pattern": "${name}" })`, params: {}, code: '', file: 'lib/engine/patterns.js', line: lineOf(pa, pa.indexOf(pl) + m.index) }); }
  return atoms;
}

// ---- templates and plugins --------------------------------------------------------------------------------------
export function readTemplates() {
  return loadRecipes().filter((r) => r.doc?.recipe).map((r) => {
    const m = r.doc.recipe;
    const preview = join(OUT, 'previews', `${r.key}.png`);
    return { id: `templates/${r.key}`, kind: 'templates', group: 'templates', name: r.key, title: r.doc.name ?? r.key, doc: m.note ?? '', vibes: m.vibe ?? [], family: m.family ?? null, section: sectionOf(m), project: m.project ?? null,
      reference: m.reference ?? null, score: typeof m.metrics?.overall === 'number' ? m.metrics.overall : null, region: typeof m.metrics?.region === 'number' ? m.metrics.region : null,
      verified: m.verified ?? null, rounds: m.rounds ?? null, derivedFrom: m.derivedFrom ?? null, code: m.code ?? null, origin: ORIGINS.includes(m.origin) ? m.origin : 'foundation', by: m.by ?? null, since: m.verified ?? null,
      file: r.rel, image: existsSync(preview) ? `previews/${r.key}.png` : null, doc_: r.doc };
  });
}
export function readPlugins() {
  const base = join(ROOT, 'plugins');
  if (!existsSync(base)) return [];
  const out = [];
  for (const kind of readdirSync(base)) {
    const kd = join(base, kind);
    if (!statSync(kd).isDirectory() || kind.startsWith('_')) continue;
    for (const name of readdirSync(kd)) {
      const dir = join(kd, name), mf = join(dir, 'plugin.json');
      if (!existsSync(mf)) continue;
      let m = {}, error = null;
      try { m = JSON.parse(readFileSync(mf, 'utf8')); } catch (e) { error = `plugin.json: ${e.message}`; }
      const idx = existsSync(join(dir, 'index.js')) ? readFileSync(join(dir, 'index.js'), 'utf8') : '';
      const defines = {};
      for (const g of ['rules', 'shades', 'effects', 'generators', 'systems']) {
        const lit = literal(idx, g) ?? (() => { const i = idx.search(new RegExp(`\\b${g}:\\s*\\{`)); if (i < 0) return null; const b = idx.indexOf('{', i); const e = closeOf(idx, b); return e > 0 ? idx.slice(b, e + 1) : null; })();
        if (lit) defines[g] = topKeys(lit);
      }
      const preview = join(OUT, 'previews', 'plugins', `${kind}-${name}.png`);
      out.push({ id: `plugins/${kind}/${name}`, kind: 'plugins', group: 'plugins', name: `${kind}/${name}`, title: m.name ?? `${kind}/${name}`, doc: m.summary ?? '', vibes: Array.isArray(m.vibe) ? m.vibe : [],
        pluginKind: m.kind ?? kind, origin: ORIGINS.includes(m.origin) ? m.origin : 'bot-made', by: m.by ?? null, since: m.since ?? null, status: m.status ?? 'proposed', for: m.for ?? null, section: sectionOf(m), project: m.project ?? null,
        params: m.params ?? {}, seeAlso: m.seeAlso ?? [], defines, file: rel(mf), dir: rel(dir), image: existsSync(preview) ? `previews/plugins/${kind}-${name}.png` : null,
        design: existsSync(join(dir, 'DESIGN.md')) ? readFileSync(join(dir, 'DESIGN.md'), 'utf8').slice(0, 1500) : null, error });
    }
  }
  return out;
}

// ---- usage: which templates and pieces use each atom ----------------------------------------------------------
function walkDocs() {
  const docs = [];
  const add = (file, name, doc, vibes, kind) => docs.push({ file: rel(file), name, doc, vibes, kind });
  for (const r of loadRecipes()) if (r.doc) add(r.file, r.key, r.doc, r.doc.recipe?.vibe ?? [], 'template');
  const sk = join(ROOT, 'sketches');
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === 'renders' || f === '_verify' || f === 'node_modules') continue; if (statSync(p).isDirectory()) walk(p); else if (f === 'piece.json') { try { const doc = JSON.parse(readFileSync(p, 'utf8')); add(p, basename(d), doc, doc.recipe?.vibe ?? [], 'piece'); } catch { /* not a document */ } } else if (f === 'sketch.js') { const t = readFileSync(p, 'utf8'); if (/definePiece/.test(t)) docs.push({ file: rel(p), name: basename(d), text: t, vibes: [], kind: 'code' }); } } };
  if (existsSync(sk)) walk(sk);
  const pb = join(ROOT, 'plugins');
  if (existsSync(pb)) walk(pb);
  return docs;
}
function atomsOfDoc(doc, names) {
  const hit = new Set();
  const strings = (v, fn, key = null) => { if (typeof v === 'string') fn(key, v); else if (Array.isArray(v)) v.forEach((x) => strings(x, fn, key)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, fn, k); };
  for (const s of Object.values(doc.systems ?? {})) {
    if (!s || typeof s !== 'object') continue;
    const t = s.type;
    if (FIELD_TYPES.includes(t)) hit.add(`fields/${t}`); else if (typeof t === 'string') hit.add(`systems/${t}`);
    if (t === 'particles') {
      for (const r of s.rules ?? []) if (typeof r?.rule === 'string') hit.add(`rules/${r.rule}`);
      const ems = s.emitters?.length ? s.emitters : [{ shape: 'sphere' }];
      for (const e of ems) hit.add(`emitters/${typeof e?.shape === 'string' ? e.shape : 'sphere'}`);
      if (typeof s.shade === 'string' && names.shades.has(s.shade)) hit.add(`shades/${s.shade}`); else if (!s.shade) hit.add('shades/soft');
      if (s.shadow) hit.add('rules/__shadow');
    }
    if (t === 'strokes') strings(s.paths ?? s, (k, v) => { if (k === 'shape' && names.generators.has(v)) hit.add(`generators/${v}`); });
    if (t === 'finish') for (const st of s.post ?? []) hit.add(`passes/${Array.isArray(st) ? st[0] : st}`);
    strings(s, (k, v) => { if ((k === 'pattern' || k === 'fill' || k === 'screen') && names.patterns.has(v)) hit.add(`patterns/${v}`); if (k === 'shape' && t !== 'strokes' && t !== 'particles' && names.sdf.has(v)) hit.add(`sdf/${v}`); });
  }
  for (const st of doc.post ?? []) hit.add(`passes/${Array.isArray(st) ? st[0] : st}`);
  for (const p of doc.plugins ?? []) hit.add(`plugins/${p}`);
  hit.delete('rules/__shadow');
  return hit;
}
function atomsOfCode(text, names) {
  const hit = new Set();
  for (const m of text.matchAll(/\brule:\s*['"](\w+)['"]/g)) if (names.rules.has(m[1])) hit.add(`rules/${m[1]}`);
  for (const m of text.matchAll(/\bshade:\s*['"](\w+)['"]/g)) if (names.shades.has(m[1])) hit.add(`shades/${m[1]}`);
  for (const m of text.matchAll(/\bpost\.(\w+)\(/g)) if (names.passes.has(m[1])) hit.add(`passes/${m[1]}`);
  for (const m of text.matchAll(/\bshape:\s*['"](\w+)['"]/g)) { if (names.generators.has(m[1]) && /strokes\(|\.strokes\b/.test(text)) hit.add(`generators/${m[1]}`); if (names.emitters.has(m[1]) && /particles\(/.test(text)) hit.add(`emitters/${m[1]}`); }
  for (const f of ['trailField', 'fluid', 'reaction', 'automaton']) if (new RegExp(`ctx\\.${f}\\(|new ${f[0].toUpperCase()}${f.slice(1)}`).test(text)) hit.add(`fields/${f}`);
  for (const f of ['advect', 'diffuse', 'decay', 'gradient', 'curlOf', 'divergenceOf', 'splat', 'flowField', 'fillField']) if (new RegExp(`\\b${f}\\(`).test(text)) hit.add(`fields/${f}`);
  for (const m of text.matchAll(/loadPlugins\(\[([^\]]*)\]/g)) for (const p of m[1].matchAll(/['"]([\w/-]+)['"]/g)) hit.add(`plugins/${p[1]}`);
  if (/ctx\.particles\(|particles\(/.test(text)) hit.add('systems/particles');
  return hit;
}

// ---- the index --------------------------------------------------------------------------------------------------
export async function buildIndex({ write = true } = {}) {
  const atoms = await readAtoms(), templates = readTemplates(), plugins = readPlugins();
  const names = Object.fromEntries(ATOM_KINDS.map((k) => [k, new Set(atoms.filter((a) => a.kind === k).map((a) => a.name))]));
  const byId = new Map([...atoms, ...templates, ...plugins].map((e) => [e.id, e]));
  // usage
  const usage = new Map();   // id → { by: [{ name, kind, file }], vibes: {…} }
  for (const d of walkDocs()) {
    const hits = d.text ? atomsOfCode(d.text, names) : atomsOfDoc(d.doc, names);
    for (const id of hits) {
      const u = usage.get(id) ?? { by: [], vibes: {} };
      if (!u.by.some((b) => b.file === d.file)) { u.by.push({ name: d.name, kind: d.kind, file: d.file }); for (const v of d.vibes) u.vibes[v] = (u.vibes[v] ?? 0) + 1; }
      usage.set(id, u);
    }
    if (d.kind === 'template') { const t = templates.find((x) => x.file === d.file); if (t) t.madeOf = [...hits].filter((id) => byId.has(id)).sort(); }
  }
  // curated vibes, importance, when
  const curatedPath = join(OUT, 'curated.json');
  const curated = existsSync(curatedPath) ? JSON.parse(readFileSync(curatedPath, 'utf8')) : {};
  const vibes = vibeNames(), vibesB = vibeNamesB();
  const entries = [];
  for (const e of [...atoms, ...templates, ...plugins]) {
    const u = usage.get(e.id) ?? { by: [], vibes: {} };
    const c = curated[e.id] ?? null;
    const usageVibes = Object.entries(u.vibes).sort((a, b) => b[1] - a[1]).map(([v]) => v);
    const own = e.vibes ?? [];
    // Section A entries (the atoms and everything without a section) carry the 13 vibes of docs/vibes.md; Section B
    // entries (recipes and plugins made for the UI reference set, "section": "B") carry the vibes of docs/vibes-b.md;
    // a Section other entry (a project outside both) may carry either list's words
    const section = sectionOf(e);
    const known = section === 'B' ? vibesB : section === 'other' ? [...vibes, ...vibesB] : vibes;
    const merged = [...new Set([...(own.length ? own : []), ...(c?.vibes ?? []), ...usageVibes])].filter((v) => known.includes(v));
    const uses = u.by.length;
    const importance = e.group !== 'atoms' ? (e.score != null ? (e.score >= 0.9 ? 'core' : e.score >= 0.8 ? 'common' : 'niche') : 'niche') : (c?.importance ?? (uses >= 6 ? 'core' : uses >= 2 ? 'common' : 'niche'));
    const notePath = join(OUT, 'notes', `${e.id}.md`);
    const { doc_, ...rest } = e;
    entries.push({ ...rest, section, vibes: merged, vibesFrom: own.length ? 'own' : c?.vibes?.length && usageVibes.length ? 'curated + usage' : c?.vibes?.length ? 'curated' : usageVibes.length ? 'usage' : 'none',
      importance, importanceFrom: e.group !== 'atoms' ? 'score' : c?.importance ? 'curated' : 'usage', when: c?.when ?? null, uses, usedBy: u.by.slice(0, 40), usageVibes: u.vibes,
      notes: existsSync(notePath) ? readFileSync(notePath, 'utf8') : null });
  }
  const index = { built: new Date().toISOString(), vibes, vibesB, colours: COLOURS, kinds: [...ATOM_KINDS, 'templates', 'plugins'],
    counts: { atoms: atoms.length, templates: templates.length, plugins: plugins.length, 'bot-made': entries.filter((e) => e.origin === 'bot-made').length,
      'section B': entries.filter((e) => e.section === 'B').length, 'section other': entries.filter((e) => e.section === 'other').length }, entries };
  if (write) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
    writeFileSync(join(OUT, 'index.data.js'), `// generated by node tools/library.mjs build — do not edit\nwindow.LIBRARY = ${JSON.stringify(index)};\n`);
  }
  return index;
}
export function loadIndex() {
  const p = join(OUT, 'index.json');
  if (!existsSync(p)) throw new Error('library/index.json is missing: run node tools/library.mjs build');
  return JSON.parse(readFileSync(p, 'utf8'));
}

// ---- search ------------------------------------------------------------------------------------------------------
const camelSplit = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
const tokens = (s) => camelSplit(s).toLowerCase().split(/[^a-z0-9&]+/).filter((t) => t.length > 1);
export function searchEntries(entries, query, { kind = null, vibe = null, limit = 15 } = {}) {
  const q = tokens(query);
  const rows = [];
  for (const e of entries) {
    if (kind && e.kind !== kind) continue;
    if (vibe && !e.vibes.includes(vibe)) continue;
    const name = e.name.toLowerCase(), nameToks = tokens(e.name);
    const docToks = new Set([...tokens(e.doc), ...tokens(e.when), ...tokens(e.title)]);
    const paramToks = new Set(Object.keys(e.params ?? {}).flatMap((k) => [k.toLowerCase(), ...tokens(k)]));
    const vibeToks = new Set(e.vibes.flatMap(tokens)), noteToks = new Set(tokens(e.notes));
    let s = 0;
    for (const t of q) {
      if (name === t) s += 10; else if (nameToks.includes(t)) s += 6; else if (name.includes(t)) s += 3;
      if (docToks.has(t)) s += 2; if (paramToks.has(t)) s += 1.5; if (vibeToks.has(t)) s += 1; if (noteToks.has(t)) s += 1;
      for (const d of docToks) if (d !== t && d.length > 4 && (d.startsWith(t) || t.startsWith(d))) { s += 0.5; break; }
    }
    if (s > 0) rows.push({ e, s: s + Math.min(e.uses ?? 0, 10) * 0.05 });
  }
  return rows.sort((a, b) => b.s - a.s).slice(0, limit).map((r) => ({ score: +r.s.toFixed(2), ...r.e }));
}
export function findEntry(entries, key) {
  const k = key.toLowerCase();
  return entries.find((e) => e.id.toLowerCase() === k) ?? entries.find((e) => e.name.toLowerCase() === k) ?? entries.find((e) => e.id.toLowerCase().endsWith('/' + k)) ?? null;
}

// ---- check ------------------------------------------------------------------------------------------------------
export function checkIndex(index) {
  const problems = [], notes = [];
  const ids = new Set(index.entries.map((e) => e.id));
  for (const e of index.entries) {
    if (!e.doc || e.doc.trim().length < 8) problems.push(`${e.id}: no doc`);
    if (!ORIGINS.includes(e.origin)) problems.push(`${e.id}: origin must be foundation or bot-made`);
    if (!e.vibes.length) (e.group === 'atoms' ? notes : problems).push(`${e.id}: no vibe (curate it in library/curated.json${e.group === 'atoms' ? '' : ' or tag the recipe / plugin'})`);
    if (e.origin === 'bot-made' && (!e.by || !e.since)) problems.push(`${e.id}: bot-made entries need "by" and "since"`);
    if (e.group === 'plugins' && e.error) problems.push(`${e.id}: ${e.error}`);
    if (e.group === 'plugins' && e.status === 'proposed') notes.push(`${e.id}: proposed, not checked yet (node tools/plugins.mjs check ${e.name})`);
  }
  const curatedPath = join(OUT, 'curated.json');
  if (existsSync(curatedPath)) for (const k of Object.keys(JSON.parse(readFileSync(curatedPath, 'utf8')))) if (!ids.has(k)) problems.push(`curated.json names "${k}", which is not in the library`);
  const notesDir = join(OUT, 'notes');
  if (existsSync(notesDir)) {
    const walk = (d, pre) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p, pre + f + '/'); else if (f.endsWith('.md') && !ids.has(pre + f.slice(0, -3))) problems.push(`notes/${pre}${f} belongs to no entry`); } };
    walk(notesDir, '');
  }
  return { problems, notes };
}

// ---- previews (GPU, one capture at a time) ---------------------------------------------------------------------
function previewFrame(frames) {   // the middle of a recorded "a:b" or list; 0 for a still
  if (!frames) return 0;
  const parts = String(frames).split(',');
  const first = parts[0];
  if (first.includes(':')) { const [a, b] = first.split(':').map(Number); return Math.floor((a + b) / 2); }
  const nums = parts.map(Number).filter(Number.isFinite);
  return nums.length ? nums[Math.floor(nums.length / 2)] : 0;
}
export function makePreviews(names = [], { force = false, log = console.log } = {}) {
  const templates = readTemplates(), plugins = readPlugins();
  const pick = names.length ? [...templates, ...plugins].filter((e) => names.includes(e.name) || names.includes(e.id)) : [...templates, ...plugins];
  mkdirSync(join(OUT, 'previews', 'plugins'), { recursive: true });
  const rows = [];
  for (const e of pick) {
    const out = e.group === 'plugins' ? join(OUT, 'previews', 'plugins', `${e.name.replace('/', '-')}.png`) : join(OUT, 'previews', `${e.name}.png`);
    if (existsSync(out) && !force) { rows.push([e.id, 'kept']); continue; }
    let dir, frame = 30;
    if (e.group === 'plugins') dir = join(ROOT, e.dir, 'example');
    else if (e.code) dir = join(ROOT, dirname(e.code));
    else { const r = loadRecipes().find((x) => x.key === e.name); dir = join(ROOT, 'sketches', '_verify', e.name); derivePiece(r, dir, { name: e.name, force: true }); frame = previewFrame(r.doc.recipe.capture?.frames); }
    if (!existsSync(join(dir, 'index.html'))) { rows.push([e.id, `no piece at ${rel(dir)}`]); continue; }
    const cap = spawnSync(process.execPath, [join(ROOT, 'tools', 'capture.mjs'), dir, '--frames', String(frame)], { encoding: 'utf8' });
    if (cap.status !== 0) { rows.push([e.id, `capture failed: ${String(cap.stderr || cap.stdout).trim().split(/\r?\n/).pop()}`]); continue; }
    const png = join(dir, 'renders', `frame_${String(frame).padStart(3, '0')}.png`);
    const src = existsSync(png) ? png : (readdirSync(join(dir, 'renders')).filter((f) => /^frame_\d+\.png$/.test(f)).map((f) => join(dir, 'renders', f))[0] ?? null);
    if (!src) { rows.push([e.id, 'no frame written']); continue; }
    const th = spawnSync('python', [join(ROOT, 'tools', 'thumb.py'), src, out, '320'], { encoding: 'utf8' });
    rows.push([e.id, th.status === 0 ? `written ${rel(out)}` : `thumb failed: ${String(th.stderr).trim().split(/\r?\n/).pop()}`]);
    log(`${e.id.padEnd(40)} ${rows[rows.length - 1][1]}`);
  }
  return rows;
}

// ---- CLI --------------------------------------------------------------------------------------------------------
const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2), cmd = args[0] ?? 'build';
  const opt = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const words = args.slice(1).filter((a, i, l) => !a.startsWith('--') && !(l[i - 1] ?? '').startsWith('--'));
  const tag = (e) => `${e.origin === 'bot-made' ? 'B' : 'F'} ${{ core: 'C', common: 'c', niche: 'n' }[e.importance] ?? '?'}`;   // F/B origin; C core, c common, n niche
  const line = (e) => `${e.id.padEnd(34)} ${tag(e)}  ${String(e.vibes.slice(0, 2).join(' + ')).padEnd(26)} ${String(e.uses ?? 0).padStart(3)}  ${(e.when ?? e.doc ?? '').replace(/\s+/g, ' ').slice(0, 96)}`;
  if (cmd === 'build') {
    const idx = await buildIndex();
    console.log(`library: ${idx.counts.atoms} atoms, ${idx.counts.templates} templates, ${idx.counts.plugins} plugins (${idx.counts['bot-made']} bot-made) → library/index.json, index.data.js`);
  } else if (cmd === 'list') {
    const idx = loadIndex();
    let rows = idx.entries;
    if (opt('kind')) rows = rows.filter((e) => e.kind === opt('kind'));
    if (opt('vibe')) rows = rows.filter((e) => e.vibes.includes(opt('vibe')));
    if (opt('section')) rows = rows.filter((e) => String(e.section ?? 'A').toLowerCase() === opt('section').toLowerCase());
    if (opt('origin')) rows = rows.filter((e) => e.origin === opt('origin'));
    if (opt('group')) rows = rows.filter((e) => e.group === opt('group'));
    console.log('id                                 o i  vibes                      uses  when / doc      (o: F foundation, B bot-made; i: C core, c common, n niche)');
    for (const e of rows) console.log(line(e));
    console.log(`${rows.length} entries`);
  } else if (cmd === 'search') {
    if (!words.length) { console.error('usage: node tools/library.mjs search <words…> [--kind k] [--vibe v] [--limit n]'); process.exit(1); }
    const idx = loadIndex();
    const hits = searchEntries(idx.entries, words.join(' '), { kind: opt('kind'), vibe: opt('vibe'), limit: +(opt('limit') ?? 15) });
    if (!hits.length) { console.log(`nothing in the library matches "${words.join(' ')}": the foundation has no such atom, no template and no plugin. If it is more than a value or an inline rule, a plugin may be due (node tools/plugins.mjs new).`); process.exit(0); }
    for (const e of hits) console.log(`${String(e.score).padStart(5)}  ${line(e)}`);
    console.log(`${hits.length} of ${idx.entries.length} entries; node tools/library.mjs show <id> for the code and who uses it`);
  } else if (cmd === 'show') {
    const idx = loadIndex(), e = findEntry(idx.entries, words[0] ?? '');
    if (!e) { console.error(`no entry "${words[0]}" (try: node tools/library.mjs search ${words[0] ?? '<word>'})`); process.exit(1); }
    console.log(`${e.id}   ${e.origin}${e.by ? ` by ${e.by}` : ''}${e.since ? ` (${e.since})` : ''}   importance ${e.importance} (${e.importanceFrom})${e.status ? `   status ${e.status}` : ''}`);
    console.log(`  ${e.doc.replace(/\s+/g, ' ')}`);
    if (e.when) console.log(`  when: ${e.when}`);
    console.log(`  vibes: ${e.vibes.join(', ') || 'none yet'} (${e.vibesFrom})${Object.keys(e.usageVibes ?? {}).length ? `   used in: ${Object.entries(e.usageVibes).map(([v, n]) => `${v} ×${n}`).join(', ')}` : ''}`);
    console.log(`  where: ${e.file}${e.line ? `:${e.line}` : ''}${e.phase ? `   phase ${e.phase}` : ''}${e.reference ? `   reference ${e.reference}` : ''}${e.score != null ? `   score ${e.score}` : ''}`);
    if (e.params && Object.keys(e.params).length) console.log(`  params: ${Object.entries(e.params).map(([k, v]) => `${k} = ${typeof v === 'string' ? v : JSON.stringify(v)}`).join(', ').slice(0, 900)}`);
    if (e.enums) console.log(`  enums: ${JSON.stringify(e.enums)}`);
    if (e.defines) console.log(`  defines: ${Object.entries(e.defines).filter(([, v]) => v.length).map(([g, v]) => `${g}: ${v.join(', ')}`).join('; ')}`);
    if (e.uses) console.log(`  used by ${e.uses}: ${(e.usedBy ?? []).map((b) => b.name).slice(0, 20).join(', ')}${e.usedBy?.length > 20 ? ', …' : ''}`);
    if (e.group === 'templates') console.log(`  made of: ${(e.madeOf ?? []).join(', ') || '(code piece)'}\n  values: node tools/recipes.mjs show ${e.name}   start from it: node tools/recipes.mjs new ${e.name} sketches/<family>/<id>-<name>`);
    if (e.code) console.log(`  code:\n${e.code.split('\n').map((l) => '    ' + l).join('\n')}`);
    if (e.design) console.log(`  design note:\n${e.design.split('\n').slice(0, 30).map((l) => '    ' + l).join('\n')}`);
    if (e.notes) console.log(`  notes:\n${e.notes.split('\n').map((l) => '    ' + l).join('\n')}`);
  } else if (cmd === 'check') {
    const idx = await buildIndex({ write: !args.includes('--dry') });
    const { problems, notes } = checkIndex(idx);
    for (const n of notes) console.log(`  note: ${n}`);
    for (const p of problems) console.log(`  ${p}`);
    console.log(problems.length ? `${problems.length} problem(s)` : `library ok: ${idx.entries.length} entries, ${notes.length} note(s)`);
    process.exitCode = problems.length ? 1 : 0;
  } else if (cmd === 'previews') {
    const rows = makePreviews(words, { force: args.includes('--force') });
    const written = rows.filter(([, s]) => s.startsWith('written')).length;
    console.log(`${written} preview(s) written, ${rows.filter(([, s]) => s === 'kept').length} kept, ${rows.length - written - rows.filter(([, s]) => s === 'kept').length} failed`);
    for (const [id, s] of rows) if (!s.startsWith('written') && s !== 'kept') console.log(`  ${id}: ${s}`);
    await buildIndex();
  } else { console.error(`unknown command "${cmd}" (build, list, search, show, check, previews)`); process.exitCode = 1; }
}
