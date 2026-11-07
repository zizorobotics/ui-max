// Plugins: the bot-made additions to the vocabulary. The foundation (lib/engine) is what the integrator built; a plugin is
// what a bot adds when the library has nothing for a reference: a rule, a particle shade, a finishing step, a strokes
// generator or a document system type, each in its own folder, never an edit of lib/.
//   plugins/<kind>/<name>/   plugin.json (the manifest: summary, vibe, origin "bot-made", by, since, status), index.js (the
//                            definitions, below), DESIGN.md (the design note), test.mjs, example/ (a piece that uses it)
// index.js exports one object:
//   export default { name: 'rule/sway',
//     rules:      { sway: { phase: 'update', doc: '…', params: { amp: 1 }, wgsl: '…' } },       // rules.js definitions
//     shades:     { bead: 'fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { … }' },  // particles.js SHADES
//     effects:    { frost: (graph, src, params) => handle },                                    // post.js finishing steps
//     generators: { zigzag: { doc, defaults, make(o, tol) } },                                  // strokes.js generators
//     systems:    { ribbon: (ctx, spec, { name, t0, ref, raw }) => ({ render(graph, io) {} }) }, // document.js system types
//   }
// A document names what it uses: "plugins": ["rule/sway"]; pieceFromDocument loads them before its systems are checked. A
// code piece calls loadPlugins(['rule/sway']) in setup. Names are <kind>/<name>: kind one of rule, shade, effect, generator,
// system, mixed; the name lowercase with hyphens. Loading is cached: a plugin registers once per page.
//   node tools/library.mjs search "…"   always first: what exists already (atoms, templates, plugins)
//   node tools/plugins.mjs new | check   the scaffold and the gate (the manifest, the design note, tests, loops)
import { registerRule, validateRule } from './rules.js';
import { checkLoops } from './guard.js';

export const PLUGIN_KINDS = ['rule', 'shade', 'effect', 'generator', 'system', 'mixed'];
export const PLUGIN_NAME = /^(rule|shade|effect|generator|system|mixed)\/[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const GROUPS = ['rules', 'shades', 'effects', 'generators', 'systems'];
const SHADE_SIG = /\bfn\s+shade\s*\(\s*p\s*:\s*Particle\s*,\s*uv\s*:\s*vec2f\s*,\s*depthFade\s*:\s*f32\s*\)\s*->\s*vec4f/;
const loaded = new Map();   // name → { manifest, rules, shades, effects, generators, systems }
export function loadedPlugins() { return [...loaded.entries()].map(([name, v]) => ({ name, ...v })); }

// problems with a plugin module's definitions (empty when fine). Pure: `plugins check` runs it in Node before anything runs
// on the GPU, and the same list stops a broken plugin from registering in a page.
export function validatePlugin(def, name = 'plugin') {
  if (!def || typeof def !== 'object') return [`${name}: index.js must export default an object`];
  const p = [];
  const have = GROUPS.filter((g) => def[g] && typeof def[g] === 'object' && Object.keys(def[g]).length);
  if (!have.length) p.push(`${name}: defines nothing (one or more of ${GROUPS.join(', ')})`);
  for (const g of GROUPS) for (const k of Object.keys(def[g] ?? {})) if (!/^[a-zA-Z]\w*$/.test(k)) p.push(`${name}: ${g}.${k} is not a name (letters, digits, _)`);
  for (const [k, r] of Object.entries(def.rules ?? {})) p.push(...validateRule(r, `${name}: rules.${k}`));
  for (const [k, s] of Object.entries(def.shades ?? {})) {
    if (typeof s !== 'string' || !SHADE_SIG.test(s)) p.push(`${name}: shades.${k} must be WGSL with fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f`);
    else { const m = checkLoops(s); if (m) p.push(`${name}: shades.${k}: ${m}`); }
  }
  for (const [k, f] of Object.entries(def.effects ?? {})) if (typeof f !== 'function') p.push(`${name}: effects.${k} must be a function (graph, src, params) → handle`);
  for (const [k, g] of Object.entries(def.generators ?? {})) if (!g || typeof g.doc !== 'string' || typeof g.make !== 'function' || !g.defaults || typeof g.defaults !== 'object') p.push(`${name}: generators.${k} needs { doc, defaults, make(o, tol) }`);
  for (const [k, s] of Object.entries(def.systems ?? {})) if (typeof s !== 'function') p.push(`${name}: systems.${k} must be a factory (ctx, spec, { name, t0, ref, raw }) → { render(graph, io) }`);
  return p;
}

// register a plugin's definitions with the engine. The registries live with their systems and load on demand, so this module
// stays pure for the check tool. replaces: the names it may override on purpose (plugin.json "replaces").
export async function installPlugin(def, name = def?.name ?? 'plugin', { replaces = [] } = {}) {
  const problems = validatePlugin(def, name);
  if (problems.length) throw new Error(problems.join('\n'));
  const may = (k) => replaces.includes(k);
  const did = { rules: [], shades: [], effects: [], generators: [], systems: [] };
  for (const [k, r] of Object.entries(def.rules ?? {})) { registerRule(k, r, { replaces: may(k) }); did.rules.push(k); }
  if (Object.keys(def.shades ?? {}).length) {
    const { SHADES } = await import('./particles.js');
    for (const [k, s] of Object.entries(def.shades)) {
      if (SHADES[k] && !may(k)) throw new Error(`${name}: shade "${k}" exists (a plugin that means to replace it names it in plugin.json "replaces")`);
      SHADES[k] = s; did.shades.push(k);
    }
  }
  if (Object.keys(def.effects ?? {}).length) {
    const { registerEffect } = await import('./post.js');
    for (const [k, f] of Object.entries(def.effects)) { registerEffect(k, f, { replaces: may(k) }); did.effects.push(k); }
  }
  if (Object.keys(def.generators ?? {}).length) {
    const { registerGenerator } = await import('./strokes.js');
    for (const [k, g] of Object.entries(def.generators)) { registerGenerator(k, g, { replaces: may(k) }); did.generators.push(k); }
  }
  if (Object.keys(def.systems ?? {}).length) {
    const { registerSystemType, DRAWABLES } = await import('./document.js');
    for (const [k, s] of Object.entries(def.systems)) {
      if (DRAWABLES[k] && !may(k)) throw new Error(`${name}: system type "${k}" exists (a plugin that means to replace it names it in plugin.json "replaces")`);
      registerSystemType(k, s); did.systems.push(k);
    }
  }
  return did;
}

// load plugins by name from plugins/ (next to lib/), over http when served or from disk in Node; cached per page
export async function loadPlugins(names, { base = new URL('../../plugins/', import.meta.url) } = {}) {
  const out = [];
  for (const name of Array.isArray(names) ? names : [names]) {
    if (typeof name !== 'string' || !PLUGIN_NAME.test(name)) throw new Error(`plugins: "${name}" is not a plugin name (<kind>/<name>: kind one of ${PLUGIN_KINDS.join(', ')}, the name lowercase with hyphens)`);
    if (!loaded.has(name)) {
      const url = new URL(`${name}/index.js`, base).href;
      let mod;
      try { mod = await import(url); } catch (e) { throw new Error(`plugins: cannot load "${name}" from ${url}: ${e.message}`); }
      const def = mod.default ?? mod;
      let manifest = null;
      try { const r = await fetch(new URL(`${name}/plugin.json`, base)); if (r.ok) manifest = await r.json(); } catch { /* Node reads no file: URLs here; the manifest is optional at load */ }
      const did = await installPlugin(def, name, { replaces: manifest?.replaces ?? def.replaces ?? [] });
      loaded.set(name, { ...did, manifest });
    }
    out.push({ name, ...loaded.get(name) });
  }
  return out;
}
