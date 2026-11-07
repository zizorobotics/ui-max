// The library: every atom, template and plugin indexed with a doc, an origin and vibes; search finds things by look and by
// param; the index on disk is current (node --test tests/unit/library.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildIndex, loadIndex, checkIndex, searchEntries, findEntry, literal, closeOf, topKeys, ATOM_KINDS, ORIGINS } from '../../tools/library.mjs';

const index = await buildIndex({ write: false });

test('the source scrapers: balanced braces skip strings and template literals; top-level keys', () => {
  const src = 'const X = { a: `fn f() { let q = "}"; }`, b: { c: 1 }, \'d-e\': 2 };\nconst Y = 1;';
  const lit = literal(src, 'X');
  assert.ok(lit.startsWith('{') && lit.endsWith('}') && lit.includes("'d-e': 2"), lit);
  assert.equal(closeOf('{ a: { b: "}" } }', 0), 16);
  assert.deepEqual(topKeys(lit), ['a', 'b', 'd-e']);
});

test('every atom kind is read from the engine, each with a doc, an origin, a file and vibes', () => {
  const atoms = index.entries.filter((e) => e.group === 'atoms');
  for (const k of ATOM_KINDS) assert.ok(atoms.some((e) => e.kind === k), `kind ${k} is read`);
  assert.ok(atoms.filter((e) => e.kind === 'rules').length >= 40, 'the rules are read from RULES');
  assert.ok(atoms.filter((e) => e.kind === 'passes').length >= 30, 'the finishing passes are read from EFFECTS');
  assert.equal(atoms.filter((e) => e.kind === 'patterns').length, 17, 'all 17 bitmap patterns, the quoted key too');
  for (const e of atoms) {
    assert.ok(e.doc && e.doc.length >= 8, `${e.id} has a doc`);
    assert.ok(ORIGINS.includes(e.origin), `${e.id} has an origin`);
    assert.ok(e.file && e.file.startsWith('lib/engine/'), `${e.id} names its file`);
    assert.ok(e.vibes.length, `${e.id} has vibes (curated or from usage)`);
    assert.ok(['core', 'common', 'niche'].includes(e.importance), `${e.id} has an importance tier`);
  }
  const curl = findEntry(index.entries, 'rules/curl');
  assert.equal(curl.phase, 'update'); assert.match(curl.code, /curl3\(/); assert.ok(curl.params.scale === 1);
  const ring = findEntry(index.entries, 'emitters/ring');
  assert.match(ring.code, /shape == 4u/); assert.ok(ring.velocity && ring.velocity.tangent, 'emitters carry the velocity modes');
  const bloom = findEntry(index.entries, 'passes/bloom');
  assert.equal(bloom.params.threshold, '1'); assert.ok(bloom.line > 0);
});

test('templates and plugins are entries too, with usage and "made of"', () => {
  const t = findEntry(index.entries, 'templates/smoke-fibres');
  assert.ok(t && t.vibes.includes('dust & smoke') && typeof t.score === 'number');
  assert.ok(t.madeOf.includes('rules/curlFlow') && t.madeOf.includes('shades/smoke'), t.madeOf.join(', '));
  const drag = findEntry(index.entries, 'rules/drag');
  assert.ok(drag.uses >= 5 && drag.usedBy.some((b) => b.name === 'smoke-fibres'), 'usage counts templates that use the rule');
  assert.ok(drag.usageVibes['dust & smoke'] >= 1, 'vibes flow from the templates that use it');
  const p = findEntry(index.entries, 'plugins/rule/sway');
  assert.ok(p && p.origin === 'foundation' && p.status === 'reviewed' && p.defines.rules.includes('sway'), JSON.stringify(p?.defines));
});

test('search finds by name, by look and by param; check passes on the repo', () => {
  const hits = searchEntries(index.entries, 'swirl smoke', { limit: 8 }).map((e) => e.id);
  assert.ok(hits.includes('rules/curl') || hits.includes('rules/curlFlow'), hits.join(', '));
  assert.equal(searchEntries(index.entries, 'bloom', { limit: 1 })[0].id, 'passes/bloom');
  assert.ok(searchEntries(index.entries, 'sensorAngle', { limit: 3 }).some((e) => e.id === 'rules/physarum'), 'a param name finds its rule');
  assert.ok(searchEntries(index.entries, 'paper & ink', { kind: 'templates', limit: 5 }).every((e) => e.kind === 'templates'));
  const { problems } = checkIndex(index);
  assert.deepEqual(problems, []);
});

test('the index on disk is built from the current source and recipes', () => {
  assert.ok(existsSync('library/index.json') && existsSync('library/index.data.js'), 'run node tools/library.mjs build');
  const disk = loadIndex();
  assert.deepEqual(disk.entries.map((e) => e.id).sort(), index.entries.map((e) => e.id).sort(), 'library/index.json is stale: node tools/library.mjs build');
  assert.match(readFileSync('library/index.data.js', 'utf8'), /^\/\/ generated.*\nwindow\.LIBRARY = \{/);
});
