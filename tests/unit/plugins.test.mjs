// Plugins: the contract (validatePlugin), loading and registering in Node, the scaffold and the gate
// (node --test tests/unit/plugins.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { validatePlugin, loadPlugins, PLUGIN_NAME } from '../../lib/engine/plugins.js';
import { RULES, compileRules, validateRule } from '../../lib/engine/rules.js';
import { checkPlugin } from '../../tools/plugins.mjs';

test('validatePlugin: the shape of every kind, bounded loops, a doc on every rule', () => {
  assert.deepEqual(validatePlugin({ rules: { r: { phase: 'update', doc: 'pushes up a little', params: { k: 1 }, wgsl: 'p.vel.y += R.k * dt;' } } }), []);
  const p = validatePlugin({ rules: { r: { phase: 'sideways', params: {}, wgsl: 'loop { p.vel.x += 1.0; }' } } }, 'bad');
  assert.ok(p.some((m) => /phase must be one of/.test(m)) && p.some((m) => /needs a doc/.test(m)) && p.some((m) => /never ends/.test(m)), p.join('\n'));
  assert.ok(validatePlugin({}, 'x')[0].includes('defines nothing'));
  assert.ok(validatePlugin({ shades: { s: 'fn shade(uv: vec2f) -> vec4f { return vec4f(1.0); }' } })[0].includes('fn shade(p: Particle'));
  assert.deepEqual(validatePlugin({ shades: { s: 'fn shade(p: Particle, uv: vec2f, depthFade: f32) -> vec4f { return p.color; }' } }), []);
  assert.ok(validatePlugin({ effects: { e: 3 } })[0].includes('must be a function'));
  assert.ok(validatePlugin({ generators: { g: { doc: 'x' } } })[0].includes('needs { doc, defaults, make'));
  assert.ok(validateRule({ phase: 'neighbor', doc: 'pulls neighbours', params: {}, each: 'p.vel += d;' })[0].includes('params.radius'));
});

test('plugin names: <kind>/<name>, lowercase with hyphens', () => {
  for (const ok of ['rule/sway', 'shade/lit-bead', 'effect/frost2', 'system/ribbon-twist']) assert.ok(PLUGIN_NAME.test(ok), ok);
  for (const bad of ['sway', 'Rule/Sway', 'rule/sway_x', 'thing/x', 'rule/-x']) assert.ok(!PLUGIN_NAME.test(bad), bad);
});

test('loadPlugins registers the worked example in Node: the composer compiles { rule: "sway" }; a second load is cached', async () => {
  const [p] = await loadPlugins(['rule/sway']);
  assert.deepEqual(p.rules, ['sway']);
  assert.ok(RULES.sway && RULES.sway.phase === 'update');
  const c = compileRules([{ rule: 'sway', strength: 2 }, { rule: 'drag' }]);
  assert.match(c.update, /sin\(/);
  const again = await loadPlugins('rule/sway');
  assert.equal(again.length, 1);
  await assert.rejects(loadPlugins(['rule/does-not-exist']), /cannot load "rule\/does-not-exist"/);
  await assert.rejects(loadPlugins(['nope']), /not a plugin name/);
});

test('plugins new scaffolds every kind; check refuses the unfilled design note, then passes once it is written', async () => {
  const root = mkdtempSync(join(tmpdir(), 'uimax-plugins-'));
  try {
    const out = execFileSync(process.execPath, ['tools/plugins.mjs', 'new', 'rule/nudge-up', '--summary', 'A gentle upward nudge that grows with age, for test smoke rising.', '--vibe', 'dust & smoke', '--by', 'test-bot', '--root', root], { encoding: 'utf8' });
    assert.match(out, /plugin\.json, index\.js, DESIGN\.md, test\.mjs, example/);
    assert.match(out, /close in the library/);
    const dir = join(root, 'rule', 'nudge-up');
    for (const f of ['plugin.json', 'index.js', 'DESIGN.md', 'test.mjs', 'example/piece.json', 'example/sketch.js', 'example/index.html']) assert.ok(existsSync(join(dir, f)), f);
    const m = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'));
    assert.equal(m.origin, 'bot-made'); assert.equal(m.status, 'proposed'); assert.deepEqual(m.vibe, ['dust & smoke']);
    // the gate: the note is unfilled
    let problems = await checkPlugin('rule/nudge-up', { root });
    assert.ok(problems.some((p) => /"What it makes" is not written yet/.test(p)), problems.join('\n'));
    assert.ok(!problems.some((p) => /test\.mjs fails/.test(p)), 'the scaffold\'s own test passes: ' + problems.join('\n'));
    // write the note
    let note = readFileSync(join(dir, 'DESIGN.md'), 'utf8');
    note = note.replace(/TODO[^\n]*/g, 'written.').replace('## Library search (what exists, why it is not enough)\nwritten.', '## Library search (what exists, why it is not enough)\nnode tools/library.mjs search "rise up nudge": gravity pushes one way with no growth over life; wind has no age term.');
    writeFileSync(join(dir, 'DESIGN.md'), note);
    problems = await checkPlugin('rule/nudge-up', { root });
    assert.deepEqual(problems, []);
    assert.equal(JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8')).status, 'checked');
    // a name the foundation has is refused unless replaced on purpose
    writeFileSync(join(dir, 'index.js'), readFileSync(join(dir, 'index.js'), 'utf8').replace('nudgeUp: {', 'drag: {'));
    problems = await checkPlugin('rule/nudge-up', { root });
    assert.ok(problems.some((p) => /rules\.drag exists in the foundation/.test(p)), problems.join('\n'));
    // other kinds scaffold too
    for (const k of ['shade/soft-bead', 'effect/frost-glass', 'generator/zig-zag', 'system/colour-wash']) {
      execFileSync(process.execPath, ['tools/plugins.mjs', 'new', k, '--summary', `A test scaffold of the ${k.split('/')[0]} kind, nothing more.`, '--vibe', 'noir line', '--by', 'test-bot', '--root', root], { encoding: 'utf8' });
      const t = spawnSync(process.execPath, ['--test', join(root, ...k.split('/'), 'test.mjs')], { encoding: 'utf8' });
      assert.equal(t.status, 0, `${k}: its scaffolded test runs\n${t.stdout}${t.stderr}`);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('plugins new refuses a name the library has', () => {
  const r = spawnSync(process.execPath, ['tools/plugins.mjs', 'new', 'rule/curl', '--summary', 'Another curl, which the foundation already has.', '--vibe', 'dust & smoke', '--by', 'test-bot', '--root', join(tmpdir(), 'uimax-none')], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /already has rules\/curl/);
});
