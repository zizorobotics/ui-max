// The physics and the feedback timing, checked in plain Node:  node --test games/ice-board/test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, createTuning, metric, quantise, METRICS, GROUPS } from './metrics.js';
import { createWorld, advance, stepWorld, placeBlock, dropBlock, respawn, addCharacter, footprintsOverlap, CHAR_RADIUS, CHAR_HEIGHT, MAX_BLOCKS, MAX_STEP } from './physics.js';
import { createFeel, TIERS } from './feel.js';

const STEP = 1 / 120;
// an empty board with no drops, the defaults, and whatever the test overrides
const world = (over = {}, opts = {}) => createWorld({ size: 8, M: { ...defaults(), dropEvery: 0, ...over }, seed: 3, blocks: 0, ...opts });
const run = (w, seconds, each) => { const n = Math.round(seconds / STEP); for (let i = 0; i < n; i++) { each?.(w, i); stepWorld(w, STEP); } };
const types = (w) => w.events.map((e) => e.type);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('metrics: every entry is whole, unique and on its own grid', () => {
  const keys = new Set();
  for (const m of METRICS) {
    assert.ok(GROUPS.includes(m.group), `${m.key}: group ${m.group}`);
    assert.ok(!keys.has(m.key), `${m.key} twice`); keys.add(m.key);
    assert.ok(m.label.length <= 13, `${m.key}: label "${m.label}" is longer than 13`);
    assert.ok(m.min < m.max && m.step > 0, `${m.key}: range`);
    assert.equal(quantise(m, m.value), m.value, `${m.key}: default off its grid`);
  }
});

test('tuning: set clamps and snaps, a mode resets the physics pages only', () => {
  const t = createTuning({ jumpHeight: 99, volume: 0.25, nonsense: 4 });
  assert.equal(t.values.jumpHeight, metric('jumpHeight').max);
  assert.equal(t.values.volume, 0.25);
  assert.ok(!('nonsense' in t.values));
  t.set('gravity', 33.26);
  assert.equal(t.values.gravity, 33.5);
  let seen = null; t.onChange((k) => { seen = k; });
  t.load('slowmo', { timeScale: 0.4 });
  assert.equal(seen, '*');
  assert.equal(t.values.timeScale, 0.4);
  assert.equal(t.values.gravity, metric('gravity').value, 'the mode put gravity back');
  assert.equal(t.values.volume, 0.25, 'the mode left the sound alone');
  assert.equal(t.differsFrom({ timeScale: 0.4 }), false);
  t.nudge('gravity', 2);
  assert.equal(t.differsFrom({ timeScale: 0.4 }), true);
  assert.deepEqual(t.changed(), { timeScale: 0.4, gravity: metric('gravity').value + 1, volume: 0.25 }, 'only what differs from the defaults is kept');
});

test('a block falls as the formula says, and never faster than its top speed', () => {
  const w = world({ gravity: 20, blockGravity: 1, blockMaxFall: 100, bounce: 0 });
  const b = placeBlock(w, { x: 4, z: 4, y: 5 + 0.2, size: 0.4 });          // underside 5 above the board
  let t = 0;
  while (!b.resting && t < 5) { stepWorld(w, STEP); t += STEP; }
  near(t, Math.sqrt(2 * 5 / 20), 2 * STEP, 'time to fall 5 tiles');
  near(b.y - b.h, 0, 1e-9, 'it rests on the board');
  const land = w.events.find((e) => e.type === 'blockLand');
  near(land.speed, Math.sqrt(2 * 20 * 5), 0.2, 'speed at the board');

  const w2 = world({ gravity: 20, blockMaxFall: 3, bounce: 0 });
  const b2 = placeBlock(w2, { x: 4, z: 4, y: 6, size: 0.4 });
  let fastest = 0;
  run(w2, 1.5, () => { fastest = Math.max(fastest, -b2.vy); });
  near(fastest, 3, 1e-9, 'top fall speed');
});

test('blocks stack, bounce and come to rest', () => {
  const w = world({ bounce: 0 });
  const a = placeBlock(w, { x: 4, z: 4, y: 3, size: 0.5 });
  const b = placeBlock(w, { x: 4.1, z: 4.05, y: 6, size: 0.3, yaw: 0.6 });
  run(w, 3);
  assert.ok(a.resting && b.resting);
  near(a.y - a.h, 0, 1e-9, 'the first on the board');
  near(b.y - b.h, a.y + a.h, 1e-9, 'the second on the first');

  const wb = world({ bounce: 0.5, gravity: 20 });
  const c = placeBlock(wb, { x: 2, z: 2, y: 4, size: 0.4 });
  run(wb, 6);
  assert.ok(c.resting, 'a bouncing block ends at rest');
  assert.ok(wb.events.filter((e) => e.type === 'blockLand').length >= 2, 'it struck the board more than once');
});

test('a block that loses its support falls again', () => {
  const w = world({ bounce: 0 });
  const a = placeBlock(w, { x: 4, z: 4, size: 0.5, resting: true });
  const b = placeBlock(w, { x: 4, z: 4, y: 0.5 + 0.15, size: 0.3, resting: true });
  a.melting = true;
  run(w, 2);
  assert.ok(!w.blocks.includes(a), 'the melted block is gone');
  near(b.y - b.h, 0, 1e-9, 'the one above came down to the board');
});

test('the jump reaches exactly the jump height, whatever the gravity', () => {
  for (const [gravity, jumpHeight, riseGravity] of [[20, 0.75, 1], [34, 1.4, 1], [8, 0.3, 2.5]]) {
    const w = world({ gravity, jumpHeight, riseGravity });
    const c = w.characters[0];
    c.input.jump = true;
    run(w, 3);
    const j = w.stats.lastJump;
    assert.ok(j, 'a jump was measured');
    near(j.height, jumpHeight, jumpHeight * 0.01 + 0.002, `apex at gravity ${gravity}`);
    assert.ok(c.grounded && c.y === 0);
  }
});

test('falling: the landing speed and the fall gravity', () => {
  const w = world({ gravity: 20, riseGravity: 1, fallGravity: 2, jumpHeight: 1, maxFall: 100 });
  w.characters[0].input.jump = true;
  run(w, 3);
  const land = w.events.find((e) => e.type === 'land');
  near(land.speed, Math.sqrt(2 * 20 * 2 * 1), 0.35, 'landing speed from 1 tile under double gravity');
  near(land.air, Math.sqrt(2 * 1 / 20) + Math.sqrt(2 * 1 / 40), 3 * STEP, 'time in the air');
});

test('half the time scale doubles the frames a jump takes', () => {
  const frames = (timeScale) => {
    const w = world();
    w.characters[0].input.jump = true;
    let n = 0;
    do { advance(w, (1 / 20) * timeScale); n++; } while (!w.characters[0].grounded && n < 500);
    return n;
  };
  const full = frames(1), half = frames(0.5);
  assert.ok(Math.abs(half - 2 * full) <= 1, `${half} frames at half speed against ${full} at full`);
});

test('advance never takes a step longer than the limit', () => {
  const w = world();
  assert.equal(advance(w, 1 / 20), 6);
  assert.equal(advance(w, 1 / 10), 12);
  assert.equal(advance(w, 0), 0);
  assert.ok((1 / 20) / 6 <= MAX_STEP + 1e-12);
});

test("a block's side stops the character and its top carries them", () => {
  const w = world();
  const c = w.characters[0];
  Object.assign(c, { x: 2, z: 4, yaw: 0 });
  const b = placeBlock(w, { x: 4, z: 4, size: 0.6, resting: true });
  run(w, 2, () => { c.input.x = 1; c.input.z = 0; });
  near(c.x, 4 - 0.3 - CHAR_RADIUS, 1e-6, 'held at the face');
  assert.ok(types(w).includes('bump'), 'running into it is a bump');

  const w2 = world();
  const c2 = w2.characters[0];
  const b2 = placeBlock(w2, { x: 4, z: 4, size: 0.6, resting: true });
  Object.assign(c2, { x: 4, z: 4, y: 2, grounded: false });
  run(w2, 2);
  assert.ok(c2.grounded && c2.ground === b2);
  near(c2.y, 0.6, 1e-9, 'standing on its top');
  run(w2, 0.5, () => { c2.input.x = 1; });                                  // and walk off it
  run(w2, 1, () => { c2.input.x = 0; });
  assert.ok(c2.grounded && c2.ground === null && c2.y === 0, 'back on the board');
  assert.ok(c2.x > 4.3 + CHAR_RADIUS * 0.5, 'past its edge');
  assert.ok(b.resting);
});

test('a turned block is solid on its own sides', () => {
  const w = world();
  const c = w.characters[0];
  const b = placeBlock(w, { x: 4, z: 4, size: 0.6, yaw: Math.PI / 4, resting: true });
  Object.assign(c, { x: 2, z: 4 });
  run(w, 2, () => { c.input.x = 1; });
  // a square turned 45 degrees presents its corner: the circle stops at the corner plus its radius
  near(c.x, 4 - 0.3 * Math.SQRT2 - CHAR_RADIUS, 1e-3, 'held at the corner');
  assert.ok(Math.abs(c.z - 4) < 1e-6);
  assert.ok(b);
});

test('a jump over a block is counted, a landing on it is not', () => {
  const w = world({ jumpHeight: 0.9 });
  const c = w.characters[0];
  Object.assign(c, { x: 2, z: 4 });
  placeBlock(w, { x: 3.4, z: 4, size: 0.4, resting: true });
  run(w, 2.5, (_, i) => { c.input.x = 1; if (c.x > 2.75 && c.grounded && w.stats.jumps === 0) c.input.jump = true; });
  assert.equal(w.stats.jumps, 1);
  assert.equal(w.stats.cleared, 1, 'one block cleared');
  assert.equal(w.stats.lastJump.cleared, 1);
  assert.ok(w.stats.lastJump.margin > 0, 'with room to spare');
  assert.ok(types(w).includes('cleared'));

  const w2 = world({ jumpHeight: 0.9, runSpeed: 1 });
  const c2 = w2.characters[0];
  Object.assign(c2, { x: 3.0, z: 4 });
  const top = placeBlock(w2, { x: 3.6, z: 4, size: 0.5, resting: true });
  run(w2, 1.2, (_, i) => { c2.input.x = c2.grounded && c2.ground ? 0 : 1; if (i === 0) c2.input.jump = true; });
  assert.equal(c2.ground, top, 'landed on the block');
  assert.equal(w2.stats.cleared, 0);
});

test('walking off the edge: fell, then back on the corner', () => {
  const w = world();
  const c = w.characters[0];
  run(w, 0.6, () => { c.input.x = -1; c.input.z = 0; });
  assert.ok(types(w).includes('fell'));
  assert.ok(c.fallen && c.y < -0.5);
  assert.ok(c.x <= -CHAR_RADIUS + 1e-6, 'outside the slab, not through it');
  assert.equal(w.stats.falls, 1);
  c.input.x = 0;                                                            // let go of the stick
  run(w, 6);
  assert.ok(types(w).includes('respawn'));
  assert.ok(c.grounded && !c.fallen);
  near(c.x, 0.5, 1e-9, 'x'); near(c.z, 0.5, 1e-9, 'z');
});

test('coyote time and the jump buffer', () => {
  const edge = (coyote) => {
    const w = world({ coyote });
    const c = w.characters[0];
    Object.assign(c, { x: 0.3, z: 4 });
    let left = -1;
    run(w, 1.5, (_, i) => { c.input.x = -1; if (left < 0 && !c.grounded) left = i; if (left >= 0 && i === left + 4) c.input.jump = true; });
    return w.stats.jumps;
  };
  assert.equal(edge(0.1), 1, 'a press just past the edge still jumps');
  assert.equal(edge(0), 0, 'without coyote time it does not');

  const early = (jumpBuffer) => {
    const w = world({ jumpBuffer });
    const c = w.characters[0];
    Object.assign(c, { y: 0.3, grounded: false });
    run(w, 1, (_, i) => { if (i === 5) c.input.jump = true; });               // pressed in the air, a moment before the ground
    return w.stats.jumps;
  };
  assert.equal(early(0.3), 1, 'a press just before landing jumps on landing');
  assert.equal(early(0), 0);
});

test('a block coming down on the character knocks them aside', () => {
  const w = world({ bounce: 0 });
  const c = w.characters[0];
  Object.assign(c, { x: 4.1, z: 4 });
  const b = placeBlock(w, { x: 4, z: 4, y: 3, size: 0.5 });
  run(w, 2);
  assert.ok(types(w).includes('hit'));
  assert.equal(w.stats.hits, 1);
  assert.ok(b.resting && Math.abs(b.y - 0.25) < 1e-9, 'the block is down');
  const [dx, dz] = [c.x - b.x, c.z - b.z];
  assert.ok(Math.max(Math.abs(dx), Math.abs(dz)) >= 0.25 + CHAR_RADIUS - 1e-6, 'the character is outside it');
});

test('drops: the cap melts the oldest, corners stay clear, the same seed gives the same board', () => {
  const w = world({ maxBlocks: 3, dropEvery: 0.5, bounce: 0 });
  run(w, 8);
  const alive = w.blocks.filter((b) => !b.melting);
  assert.ok(alive.length <= 3, `${alive.length} blocks under a cap of 3`);
  assert.ok(w.blocks.length <= MAX_BLOCKS);
  assert.ok(types(w).includes('melt') && types(w).includes('spawn'));
  for (const e of w.events.filter((e) => e.type === 'spawn')) {
    assert.ok(Math.hypot(e.x - 0.5, e.z - 0.5) >= 1.5 && Math.hypot(e.x - 7.5, e.z - 7.5) >= 1.5, 'away from both corners');
    assert.ok(e.x > 0 && e.x < 8 && e.z > 0 && e.z < 8);
  }
  const lay = (seed) => createWorld({ size: 8, M: defaults(), seed, blocks: 6 }).blocks.map((b) => [b.x, b.z, b.half, b.yaw]);
  assert.deepEqual(lay(5), lay(5));
  assert.notDeepEqual(lay(5), lay(6));
  const six = createWorld({ size: 8, M: defaults(), seed: 5, blocks: 6 }).blocks;
  assert.equal(six.length, 6);
  for (const a of six) for (const b of six) if (a !== b) assert.ok(!footprintsOverlap(a, b), 'the first blocks do not overlap');
  assert.equal(dropBlock(world({ maxBlocks: 0 })), null);
});

test('a second character stands on the far corner', () => {
  const w = world();
  const p2 = addCharacter(w, 1);
  run(w, 0.5);
  assert.equal(w.characters.length, 2);
  near(p2.x, 7.5, 1e-9, 'x'); near(p2.z, 7.5, 1e-9, 'z');
  assert.ok(p2.grounded);
  respawn(w, p2);
  assert.ok(!p2.grounded && p2.y > 1);
  assert.equal(CHAR_HEIGHT, 0.62);
});

test('feedback: a freeze ends after its real length, trauma decays, calm mode holds nothing', () => {
  const M = defaults();
  const f = createFeel(M);
  f.hit('large');
  let held = 0;
  for (let i = 0; i < 20; i++) { if (f.hold(1 / 20)) held++; f.update(1 / 20); }
  assert.equal(held, Math.ceil(TIERS.large.freeze / (1 / 20)), 'frames held at 20 fps');
  assert.equal(f.frozen, false);
  assert.equal(f.trauma, 0, 'the shake has died away');
  assert.equal(f.flash, 0);

  f.on({ type: 'fell' });
  assert.equal(f.timeScale(), 0.35);
  assert.ok(f.flash > 0 && f.trauma > 0.7);
  const s = f.shake();
  assert.ok(Math.abs(s.x) <= 0.1 * M.shake && Math.abs(s.y) <= 0.07 * M.shake);
  for (let i = 0; i < 40; i++) { f.hold(1 / 20); f.update(1 / 20); }
  assert.equal(f.timeScale(), 1, 'the slow motion ends');

  const calm = createFeel({ ...M, reduceMotion: 1 });
  calm.hit('large');
  assert.equal(calm.hold(1 / 20), false);
  assert.equal(calm.flash, 0);
  assert.ok(calm.trauma > 0 && calm.trauma < 0.3);
  assert.equal(calm.shake().roll, 0);
});
