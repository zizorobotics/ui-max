// Plugins: the scaffold and the gate for bot-made additions (lib/engine/plugins.js has the contract).
//   node tools/plugins.mjs new <kind>/<name> --summary "…" --vibe "<vibe>" [--vibe …] --by <bot> [--for arena-<id>] [--replaces a,b] [--force]
//                                            [--section B | --section other --project <name>]   (Section A is the default)
//        the folder plugins/<kind>/<name>/ with plugin.json, index.js (a stub of that kind), DESIGN.md (the design note to fill
//        in first), test.mjs, example/ (a piece that uses it). Refuses a name the library already has (extend or compose instead)
//        and prints what the library has that is close, so the search is never skipped.
//   node tools/plugins.mjs check <kind>/<name> | --all [--gpu]
//        the manifest (vibes from the section's list: A the 13, B docs/vibes-b.md, other either; origin, by, since), the design note (every section written, no TODO), the definitions
//        (shape, bounded loops, no clash with the foundation unless "replaces" says so), the plugin's own test, the example
//        piece; --gpu also captures the example. On success the manifest's status becomes "checked" and the library rebuilds.
//   node tools/plugins.mjs list
// Kinds: rule, shade, effect, generator, system, mixed. Never edit lib/ for a plugin: a plugin is its own folder.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { vibeNames, vibeNamesB } from './recipes.mjs';
import { ROOT, loadIndex, buildIndex, searchEntries, readAtoms, ORIGINS } from './library.mjs';
import { validatePlugin, PLUGIN_KINDS, PLUGIN_NAME } from '../lib/engine/plugins.js';

const rel = (p) => relative(ROOT, p).split('\\').join('/');
const today = () => new Date().toISOString().slice(0, 10);
const SECTIONS = ['What it makes', 'The process', 'Library search', 'Cost', 'Refuses'];
const camel = (s) => s.replace(/-([a-z0-9])/g, (m, c) => c.toUpperCase());

// ---- scaffold ------------------------------------------------------------------------------------------------------
const STUBS = {
  rule: (id) => `    ${id}: {
      phase: 'update',   // emit | update | neighbor | death | post (rules.js explains each)
      doc: 'SUMMARY',
      params: { strength: 1 },
      // p is the particle (p.pos, p.vel, p.life, p.color, p.aux, p.misc); R.name reads a param; $name is a private local; dt, F.time, rnd
      wgsl: \`p.vel += vec3f(0.0, R.strength, 0.0) * dt;\`,
    },`,
  shade: (id) => `    ${id}: \`fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f {
      // uv runs -1..1 over the sprite; p.color is the particle's colour, p.aux.w its light. Return premultiplied or straight to match the blend.
      let a = smoothstep(1.0, 0.6, length(uv));
      return p.color * a * p.aux.w;
    }\`,`,
  effect: (id) => `    // a finishing step: (graph, src, params) → the output handle. screenPass binds textures and U.params for you.
    ${id}(graph, src, { amount = 1 } = {}) {
      const out = graph.texture('${id}', src);
      screenPass(graph, { name: '${id}', out, inputs: { src }, params: { amount },
        fs: \`@fragment fn fs(i: VSOut) -> @location(0) vec4f { let c = textureSample(src, nearest, i.uv); return vec4f(c.rgb * U.amount, c.a); }\` });
      return out;
    },`,
  generator: (id) => `    ${id}: {
      doc: 'SUMMARY',
      defaults: { center: [0, 0], size: 100, count: 12 },
      // return [{ points: [[x, y], …], closed?: true, layout?: 'xy' | 'xyz' }] in the strokes system's pixels
      make(o, tol) {
        const pts = [];
        for (let k = 0; k <= o.count; k++) pts.push([o.center[0] + (k / o.count - 0.5) * o.size, o.center[1] + (k % 2 ? -1 : 1) * o.size * 0.1]);
        return [{ points: pts }];
      },
    },`,
  system: (id) => `    // a document system type: (ctx, spec, { name, t0, ref, raw }) → { render(graph, { target, load, clear, t, ref }), set?(live) }
    ${id}(ctx, spec, { name }) {
      let params = { amount: 1, ...(spec.params ?? {}) };
      return {
        set(live) { if (live.params) params = { ...params, ...live.params }; },
        render(graph, { target, load, clear }) {
          screenPass(graph, { name, out: target, params, load, clear, blend: load === 'load' ? 'alpha' : 'opaque',
            fs: \`@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(i.uv, U.amount * 0.5, 1.0); }\` });
        },
      };
    },`,
};
const GROUP = { rule: 'rules', shade: 'shades', effect: 'effects', generator: 'generators', system: 'systems', mixed: 'rules' };

function scaffold(name, { summary, vibe, by, forRef = null, replaces = [], root = join(ROOT, 'plugins'), section = 'A', project = null }) {
  const [kind, short] = name.split('/'), id = camel(short), dir = join(root, kind, short);
  const needsPost = kind === 'effect' || kind === 'system';
  const depth = relative(dir, join(ROOT, 'lib', 'engine')).split('\\').join('/');
  const index = `// ${name}: ${summary}
// The contract is lib/engine/plugins.js; rules.js, particles.js (SHADES), post.js (screenPass), strokes.js (generators) and
// document.js (system types) say what each kind may do. Keep the process in here; values a piece may change go in params.
${needsPost ? `// post.js reads GPU enums when it loads and Node has none, so the gate's node test could not import this file with a
// plain import (bots 1-bit-stipple-1 and op-warp-1 hit that): load it only where a GPU exists, else leave the name empty.
const { screenPass } = globalThis.GPUBufferUsage ? await import('${depth}/post.js') : { screenPass: null };
` : ''}
export default {
  name: '${name}',
  ${GROUP[kind]}: {
${STUBS[kind === 'mixed' ? 'rule' : kind](id).replace('SUMMARY', summary.replace(/'/g, "\\'"))}
  },
};
`;
  const manifest = { name, kind, summary, vibe, origin: 'bot-made', by, since: today(), for: forRef, status: 'proposed', params: {}, seeAlso: [], replaces,
    ...(section !== 'A' ? { section } : {}), ...(project ? { project } : {}) };
  const design = `# ${name}

Write this note before the code (the gate reads it). Replace every TODO; a section left as TODO fails \`plugins check\`.

## What it makes
TODO: the look, in a sentence, and the reference(s) it was built for (${forRef ?? 'arena-…'}).

## The process
TODO: the process that makes the look (a physical or mechanical analogy), not a formula that paints it.

## Library search (what exists, why it is not enough)
TODO: the \`node tools/library.mjs search …\` queries you ran and what came back: the nearest atoms, templates and plugins,
and the one thing each lacks. (If something was close enough, extend or compose it instead of this plugin.)

## Cost
TODO: what it costs per particle or per pixel; textures, neighbour loops, extra passes.

## Refuses
TODO: what it deliberately does not do.
`;
  const testFile = `// ${name}: the plugin's own test (node --test ${rel(join(dir, 'test.mjs'))}; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '${depth}/plugins.js';
${kind === 'rule' || kind === 'mixed' ? `import { compileRules } from '${depth}/rules.js';\n` : ''}
test('${name}: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, '${name}'), []);
});
${kind === 'rule' || kind === 'mixed' ? `
test('${name}: the composer compiles the rule and a live change keeps the numbers', () => {
  const c = compileRules([{ rule: plugin.rules.${id}, id: '${id}' }]);
  assert.ok(c.update.length || c.emit.length || c.post.length || c.neighbor, 'the rule contributes code');
  const inst = c.instances[0];
  const first = Object.keys(plugin.rules.${id}.params ?? {})[0];
  if (first) { inst.set({ [first]: inst.values[first] }); assert.ok(first in inst.values); }
});
` : ''}`;
  const sys = kind === 'system' ? `"${id}": { "type": "${id}", "params": { "amount": 1 } }`
    : kind === 'shade' ? `"dots": { "type": "particles", "capacity": 20000, "size": 0.02, "blend": "additive", "shade": "${id}", "emitters": [{ "shape": "sphere", "radius": 0.8, "emit": 8000, "life": [100, 100], "color": "#d8c8a8" }], "rules": [{ "rule": "curl", "scale": 1.5, "strength": 0.3 }, { "rule": "drag", "k": 0.5 }] }`
    : kind === 'generator' ? `"lines": { "type": "strokes", "color": "#e8e4dc", "width": 2, "generate": [{ "shape": "${id}", "center": [320, 180], "size": 300 }] }`
    : kind === 'effect' ? `"fill": { "type": "shader", "fs": "@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(i.uv, 0.5, 1.0); }" }`
    : `"dots": { "type": "particles", "capacity": 20000, "size": 0.02, "blend": "additive", "shade": "soft", "emitters": [{ "shape": "sphere", "radius": 0.8, "emit": 8000, "life": [100, 100], "color": "#d8c8a8", "storeHome": true }], "rules": [{ "rule": "${id}" }, { "rule": "springHome", "stiffness": 2, "damping": 0.5 }, { "rule": "drag", "k": 0.5 }] }`;
  const piece = `{
  "name": "${short}-example",
  "width": 640, "height": 360, "fps": 30, "loop": 120, "seed": 3,
  "background": "#07080a",
  "plugins": ["${name}"],
  "camera": { "preset": "front", "distance": 3 },
  "systems": { ${sys} }${kind === 'effect' ? `,\n  "post": [["${id}", { "amount": 0.8 }]]` : ''},
  "display": { "tonemap": "agx", "exposure": 1 }
}
`;
  mkdirSync(join(dir, 'example'), { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(dir, 'index.js'), index);
  writeFileSync(join(dir, 'DESIGN.md'), design);
  writeFileSync(join(dir, 'test.mjs'), testFile);
  writeFileSync(join(dir, 'example', 'piece.json'), piece);
  writeFileSync(join(dir, 'example', 'sketch.js'), `// the example piece of ${rel(dir)}: a document that names the plugin and uses it\nimport { runDocumentAt } from '${relative(join(dir, 'example'), join(ROOT, 'lib', 'engine')).split('\\').join('/')}/document.js';\nrunDocumentAt(new URL('piece.json', import.meta.url));\n`);
  writeFileSync(join(dir, 'example', 'index.html'), readFileSync(join(ROOT, 'sketches', '_template', 'index.html'), 'utf8').replace('<title>sketch</title>', `<title>${short} example</title>`));
  return dir;
}

// ---- the gate --------------------------------------------------------------------------------------------------------
export async function checkPlugin(name, { gpu = false, root = join(ROOT, 'plugins'), foundation = null } = {}) {
  const p = [];
  if (!PLUGIN_NAME.test(name)) return [`"${name}" is not a plugin name (<kind>/<name>: kind one of ${PLUGIN_KINDS.join(', ')}, lowercase with hyphens)`];
  const [kind, short] = name.split('/'), dir = join(root, kind, short);
  if (!existsSync(dir)) return [`${rel(dir)} does not exist`];
  // the manifest
  let m = null;
  try { m = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8')); } catch (e) { return [`plugin.json: ${e.message}`]; }
  // the section decides which vibe words are valid: A (the default) the 13 of docs/vibes.md, B the Section B vibes of
  // docs/vibes-b.md, other (a project outside both, which names its "project") either list
  const section = m.section ?? 'A';
  if (!['A', 'B', 'other'].includes(section)) p.push('plugin.json section must be "A" (the default), "B" (the UI reference set) or "other" (a project outside both, with "project")');
  if (section === 'other' && (typeof m.project !== 'string' || !m.project.trim())) p.push('plugin.json project: a Section other plugin names its project (e.g. "yescuts-marketplace")');
  const vibes = section === 'B' ? vibeNamesB() : section === 'other' ? [...vibeNames(), ...vibeNamesB()] : vibeNames();
  const which = section === 'B' ? 'Section B vibes (docs/vibes-b.md)' : section === 'other' ? 'Section A or Section B vibes' : '13 vibes';
  if (m.name !== name) p.push(`plugin.json name "${m.name}" must be "${name}" (the folder)`);
  if (!PLUGIN_KINDS.includes(m.kind)) p.push(`plugin.json kind must be one of ${PLUGIN_KINDS.join(', ')}`);
  if (typeof m.summary !== 'string' || m.summary.trim().length < 20) p.push('plugin.json summary: one plain sentence of at least 20 characters');
  if (!Array.isArray(m.vibe) || !m.vibe.length) p.push(`plugin.json vibe: one or more of the ${which}`); else for (const v of m.vibe) if (!vibes.includes(v)) p.push(`plugin.json vibe "${v}" is not one of the ${which}: ${vibes.join(', ')}`);
  if (!ORIGINS.includes(m.origin)) p.push('plugin.json origin must be "bot-made" (or "foundation" for the integrator\'s worked examples)');
  if (typeof m.by !== 'string' || !m.by.trim()) p.push('plugin.json by: who made it (the bot\'s name)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.since ?? '')) p.push('plugin.json since: a date YYYY-MM-DD');
  if (m.replaces != null && !Array.isArray(m.replaces)) p.push('plugin.json replaces: a list of the foundation names it overrides on purpose');
  // the design note
  const dn = join(dir, 'DESIGN.md');
  if (!existsSync(dn)) p.push('DESIGN.md is missing (the design note comes before the code)');
  else {
    const text = readFileSync(dn, 'utf8');
    for (const s of SECTIONS) {
      const i = text.indexOf(`## ${s}`);
      if (i < 0) { p.push(`DESIGN.md: section "## ${s}" is missing`); continue; }
      const body = text.slice(i + s.length + 3, text.indexOf('\n## ', i + 1) < 0 ? undefined : text.indexOf('\n## ', i + 1)).trim();
      if (!body || /\bTODO\b/.test(body)) p.push(`DESIGN.md: "${s}" is not written yet`);
      if (s === 'Library search' && body && !/library\.mjs search|search/i.test(body)) p.push('DESIGN.md: "Library search" must say what was searched and what came back');
    }
  }
  // the definitions
  let def = null;
  if (!existsSync(join(dir, 'index.js'))) p.push('index.js is missing');
  else {
    try { const mod = await import(pathToFileURL(join(dir, 'index.js')).href + `?t=${Date.now()}`); def = mod.default ?? mod; }
    catch (e) { p.push(`index.js does not load in Node: ${e.message.split('\n')[0]} (a plugin that needs the browser still has to import cleanly; keep GPU work inside functions)`); }
    if (def) {
      p.push(...validatePlugin(def, name));
      const f = foundation ?? await foundationNames();
      const may = (k) => (m.replaces ?? []).includes(k);
      for (const [g, set] of Object.entries(f)) for (const k of Object.keys(def[g] ?? {})) if (set.has(k) && !may(k)) p.push(`${g}.${k} exists in the foundation: extend or compose it, pick another name, or list it in plugin.json "replaces" with the reason in DESIGN.md`);
    }
  }
  // the test
  const tf = join(dir, 'test.mjs');
  if (!existsSync(tf)) p.push('test.mjs is missing (the plugin tests itself)');
  else { const t = spawnSync(process.execPath, ['--test', tf], { encoding: 'utf8', cwd: ROOT }); if (t.status !== 0) p.push(`test.mjs fails:\n${(t.stdout + t.stderr).split('\n').filter((l) => /not ok|Error|assert|✖/.test(l)).slice(0, 8).join('\n')}`); }
  // the example
  const ex = join(dir, 'example');
  if (!existsSync(join(ex, 'piece.json')) || !existsSync(join(ex, 'index.html'))) p.push('example/piece.json and example/index.html are missing (a piece that uses the plugin)');
  else {
    try { const doc = JSON.parse(readFileSync(join(ex, 'piece.json'), 'utf8')); if (!Array.isArray(doc.plugins) || !doc.plugins.includes(name)) p.push(`example/piece.json must list the plugin: "plugins": ["${name}"]`); }
    catch (e) { p.push(`example/piece.json: ${e.message}`); }
    if (gpu && !p.length) {
      const cap = spawnSync(process.execPath, [join(ROOT, 'tools', 'capture.mjs'), ex, '--frames', '0,30'], { encoding: 'utf8', cwd: ROOT });
      if (cap.status !== 0) p.push(`the example does not capture: ${String(cap.stderr || cap.stdout).trim().split(/\r?\n/).pop()}`);
    }
  }
  if (!p.length && m.status !== 'reviewed') { m.status = 'checked'; m.checked = today(); writeFileSync(join(dir, 'plugin.json'), JSON.stringify(m, null, 2) + '\n'); }
  return p;
}
// the foundation's names per group, so a plugin cannot shadow one by accident
export async function foundationNames() {
  const atoms = await readAtoms();
  const of = (kind) => new Set(atoms.filter((a) => a.kind === kind).map((a) => a.name));
  return { rules: of('rules'), shades: of('shades'), effects: of('passes'), generators: of('generators'), systems: new Set([...of('systems'), ...atoms.filter((a) => a.kind === 'fields' && a.systemType).map((a) => a.name)]) };
}
function listPlugins(root = join(ROOT, 'plugins')) {
  const out = [];
  if (!existsSync(root)) return out;
  for (const kind of readdirSync(root)) { const kd = join(root, kind); if (!statSync(kd).isDirectory()) continue; for (const name of readdirSync(kd)) { const mf = join(kd, name, 'plugin.json'); if (existsSync(mf)) { try { out.push(JSON.parse(readFileSync(mf, 'utf8'))); } catch { out.push({ name: `${kind}/${name}`, error: 'plugin.json is not JSON' }); } } } }
  return out;
}

// ---- CLI --------------------------------------------------------------------------------------------------------------
const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2), cmd = args[0];
  const opt = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const opts = (n) => args.map((a, i) => (a === '--' + n ? args[i + 1] : null)).filter(Boolean);
  const root = opt('root') ? resolve(opt('root')) : join(ROOT, 'plugins');
  if (cmd === 'new') {
    const name = args[1];
    if (!name || !PLUGIN_NAME.test(name)) { console.error(`usage: node tools/plugins.mjs new <kind>/<name> --summary "…" --vibe "<vibe>" --by <bot> [--for arena-<id>]\n  kind: ${PLUGIN_KINDS.join(', ')}; name lowercase with hyphens`); process.exit(1); }
    const summary = opt('summary'), vibe = opts('vibe'), by = opt('by');
    const section = opt('section') ?? 'A', project = opt('project');
    if (!['A', 'B', 'other'].includes(section)) { console.error('--section must be A (the default), B (the UI reference set) or other (a project outside both, with --project <name>)'); process.exit(1); }
    if (section === 'other' && !project) { console.error('a Section other plugin needs --project <name> (the project it is made for, e.g. yescuts-marketplace)'); process.exit(1); }
    const vibes = section === 'B' ? vibeNamesB() : section === 'other' ? [...vibeNames(), ...vibeNamesB()] : vibeNames();
    const bad = vibe.filter((v) => !vibes.includes(v));
    if (!summary || summary.length < 20 || !vibe.length || bad.length || !by) { console.error(`new needs --summary (a sentence), one or more --vibe from [${vibes.join(', ')}]${bad.length ? ` (not: ${bad.join(', ')})` : ''} and --by <bot>`); process.exit(1); }
    const [kind, short] = name.split('/');
    if (existsSync(join(root, kind, short))) { console.error(`${name} exists (${rel(join(root, kind, short))}); extend it or pick another name`); process.exit(1); }
    // the library check: the same name anywhere, and what is close
    let idx = null; try { idx = loadIndex(); } catch { idx = await buildIndex(); }
    const same = idx.entries.filter((e) => e.name.toLowerCase() === short.toLowerCase() || e.name.toLowerCase() === camel(short).toLowerCase() || e.name.toLowerCase().endsWith('/' + short.toLowerCase()));
    if (same.length && !args.includes('--force')) { console.error(`the library already has ${same.map((e) => e.id).join(', ')}: extend or compose it (node tools/library.mjs show ${same[0].id}); --force only with the reason in DESIGN.md`); process.exit(1); }
    const near = searchEntries(idx.entries, `${short.replace(/-/g, ' ')} ${summary}`, { limit: 6 });
    const dir = scaffold(name, { summary, vibe, by, forRef: opt('for'), replaces: (opt('replaces') ?? '').split(',').map((s) => s.trim()).filter(Boolean), root, section, project });
    console.log(`${rel(dir)}/: plugin.json, index.js, DESIGN.md, test.mjs, example/`);
    if (near.length) { console.log('close in the library (read these before writing a line; one of them may be enough):'); for (const e of near) console.log(`  ${e.id.padEnd(34)} ${(e.when ?? e.doc).replace(/\s+/g, ' ').slice(0, 90)}`); }
    console.log(`next: write DESIGN.md (every section), then the code in index.js, then: node tools/plugins.mjs check ${name} --gpu`);
  } else if (cmd === 'check') {
    const names = args.includes('--all') ? listPlugins(root).map((m) => m.name) : args.slice(1).filter((a) => !a.startsWith('--') && PLUGIN_NAME.test(a));
    if (!names.length) { console.error('usage: node tools/plugins.mjs check <kind>/<name> | --all [--gpu]'); process.exit(1); }
    const foundation = await foundationNames();
    let bad = 0;
    for (const n of names) {
      const problems = await checkPlugin(n, { gpu: args.includes('--gpu'), root, foundation });
      if (problems.length) { bad++; console.log(`${n}: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`); } else console.log(`${n}: ok${args.includes('--gpu') ? ' (example captured)' : ' (no GPU run; add --gpu to capture the example)'}`);
    }
    if (root === join(ROOT, 'plugins')) { const idx = await buildIndex(); console.log(`library rebuilt: ${idx.counts.plugins} plugin(s)`); }
    process.exitCode = bad ? 1 : 0;
  } else if (cmd === 'list' || !cmd) {
    const all = listPlugins(root);
    if (!all.length) console.log('no plugins yet (node tools/plugins.mjs new <kind>/<name> …)');
    for (const m of all) console.log(`${String(m.name).padEnd(30)} ${String(m.status ?? '?').padEnd(9)} ${String(m.origin ?? '').padEnd(10)} ${String((m.vibe ?? []).join(' + ')).padEnd(26)} ${m.by ?? ''}  ${(m.summary ?? m.error ?? '').slice(0, 70)}`);
  } else { console.error(`unknown command "${cmd}" (new, check, list)`); process.exitCode = 1; }
}
