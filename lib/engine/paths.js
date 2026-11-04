// Pure helpers over piece documents (no GPU, no DOM): paths, parameter references, derivation.
// document.js builds on these; tools and unit tests use them directly.

// "$name" → the parameter's current value; nested objects and arrays are resolved recursively
export function resolveParams(obj, params) {
  if (typeof obj === 'string') return obj.startsWith('$') ? paramValue(params[obj.slice(1)]) : obj;
  if (Array.isArray(obj)) return obj.map((v) => resolveParams(v, params));
  if (obj && typeof obj === 'object') { const out = {}; for (const [k, v] of Object.entries(obj)) out[k] = resolveParams(v, params); return out; }
  return obj;
}
export const paramValue = (p) => (p && typeof p === 'object' && !Array.isArray(p) && 'value' in p ? p.value : p);

// only the fields of a spec that reference parameters (what changes per frame)
export function liveValues(spec, params) {
  let out = null;
  for (const [k, v] of Object.entries(spec)) if (typeof v === 'string' && v.startsWith('$') && k !== 'rule' && k !== 'id') (out ??= {})[k] = paramValue(params[v.slice(1)]);
  return out;
}

// paths: "systems.ink.rules[1].strength" or ["systems", "ink", "rules", 1, "strength"]
export function parsePath(path) {
  if (Array.isArray(path)) return path;
  return path.replace(/\[(\d+)\]/g, '.$1').split('.').filter((s) => s.length).map((s) => (/^\d+$/.test(s) ? +s : s));
}
export function getPath(doc, path) { let cur = doc; for (const k of parsePath(path)) { if (cur == null) return undefined; cur = cur[k]; } return cur; }
export function setPath(doc, path, v) {
  const keys = parsePath(path); let cur = doc;
  for (let i = 0; i < keys.length - 1; i++) { const k = keys[i]; if (cur[k] == null) cur[k] = typeof keys[i + 1] === 'number' ? [] : {}; cur = cur[k]; }
  cur[keys[keys.length - 1]] = v;
  return doc;
}
// a new document from an old one plus edits { "path": value } (a value of undefined deletes); lineage recorded
export function derive(doc, edits, { name } = {}) {
  const out = JSON.parse(JSON.stringify(doc));
  for (const [path, v] of Object.entries(edits)) {
    if (v === undefined) { const keys = parsePath(path); const parent = getPath(out, keys.slice(0, -1)); if (Array.isArray(parent)) parent.splice(keys[keys.length - 1], 1); else if (parent) delete parent[keys[keys.length - 1]]; }
    else setPath(out, path, v);
  }
  if (name) out.name = name;
  out.derivedFrom = { name: doc.name, edits: Object.keys(edits) };
  return out;
}
// every leaf path with its value: what a bot reads to know what it can change
export function listPaths(doc, prefix = '') {
  const out = [];
  const walk = (v, p) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p ? `${p}.${k}` : k);
    else out.push([p, v]);
  };
  walk(doc, prefix);
  return out;
}
