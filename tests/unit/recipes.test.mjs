// The recipe library: every recipe names its vibe(s) from docs/vibes.md, its family and its process; `new` derives a
// runnable piece with lineage (node --test tests/unit/recipes.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { vibeNames, loadRecipes, checkRecipe } from '../../tools/recipes.mjs';

test('docs/vibes.md names thirteen vibes', () => {
  const v = vibeNames();
  assert.equal(v.length, 13, v.join(', '));
  for (const name of ['paper & ink', 'toner & grit', '1-bit & stipple', 'chrome & bevel', 'dust & smoke']) assert.ok(v.includes(name), name);
});

test('every recipe carries a vibe tag, a family and a note', () => {
  const vibes = vibeNames(), all = loadRecipes();
  assert.ok(all.length >= 2, 'recipes exist');
  const problems = all.map((r) => [r.rel, checkRecipe(r, vibes)]).filter(([, p]) => p.length);
  assert.deepEqual(problems, [], problems.map(([f, p]) => `${f}: ${p.join('; ')}`).join('\n'));
});

test('recipes new derives a runnable piece with lineage and edits', () => {
  const dir = mkdtempSync(join(tmpdir(), 'uimax-recipe-'));
  try {
    const out = join(dir, 'ring-torus');
    execFileSync(process.execPath, ['tools/recipes.mjs', 'new', 'ring-ink', out, '--set', 'systems.ink.emitters[0].shape=torus', '--set', 'seed=11'], { encoding: 'utf8' });
    const doc = JSON.parse(readFileSync(join(out, 'piece.json'), 'utf8'));
    assert.equal(doc.name, 'ring-torus'); assert.equal(doc.seed, 11); assert.equal(doc.systems.ink.emitters[0].shape, 'torus');
    assert.equal(doc.recipe.derivedFrom, 'ring-ink'); assert.deepEqual(doc.derivedFrom.edits, ['systems.ink.emitters[0].shape', 'seed']);
    assert.ok(existsSync(join(out, 'sketch.js')) && existsSync(join(out, 'index.html')), 'sketch.js and index.html written');
    assert.match(readFileSync(join(out, 'sketch.js'), 'utf8'), /runDocumentAt\(new URL\('piece\.json', import\.meta\.url\)\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
