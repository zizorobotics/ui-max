// The physics of the game: a small fixed-step engine of our own. Pure JS (no DOM, no GPU), so Node tests it (test.mjs).
// World frame: y up, one tile = 1, the board spans 0..size on x and z with its top at y = 0. Bodies:
//   the board     static
//   characters    upright cylinders, feet at (x, y, z), facing yaw: forward = (cos yaw, 0, sin yaw)
//   blocks        upright cubes with any turn about the vertical: they fall, bounce, land, stack and melt; they never
//                 tumble or roll, and nothing pushes them sideways yet
// Every number that shapes the motion is read from world.M (metrics.js) at each step, so the HUD changes it live.
// What happened goes to world.events (jump, land, step, bump, head, hit, fell, respawn, blockLand, spawn, melt,
// cleared); the game drains that list every frame for feedback and sound. world.stats keeps the measured jumps.

export const CHAR_RADIUS = 0.14;
export const CHAR_HEIGHT = 0.62;
export const BOARD_THICK = 0.1;
export const MAX_BLOCKS = 12;            // the shader's block slots (scene.wgsl)
export const MAX_STEP = 1 / 120;         // the longest physics step
export const STRIDE = 0.42;              // tiles between footfalls
export const KILL_Y = -9;                // below this a faller is gone

const RAD = Math.PI / 180;
const EDGE = CHAR_RADIUS * 0.5;          // how far past an edge the feet still hold
const UP_TOL = 0.02;                     // a surface this far above the feet still counts as under them
const MELT_TIME = 0.6;                   // seconds a block takes to melt away
const BUMP_SPEED = 1.2;                  // running into a block faster than this is a bump
const BOUNCE_MIN = 0.6;                  // a bounce slower than this comes to rest
const CORNER_CLEAR = 1.5;                // blocks keep this far from both start corners
const BOARD = { board: true };           // what a character stands on when it is not a block

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// a small seeded generator (mulberry32): the same seed lays out the same board
export function makeRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWorld({ size = 8, M, seed = 1, blocks = 6 } = {}) {
  if (!M) throw new Error('createWorld: needs the metric values (M)');
  const world = {
    size, M, seed, rng: makeRng(seed), time: 0, characters: [], blocks: [], events: [], dropTimer: 0, cullTimer: 0, nextId: 1,
    stats: { jumps: 0, falls: 0, cleared: 0, hits: 0, lastJump: null },
  };
  world.characters.push(makeCharacter(world, 0));
  scatterBlocks(world, blocks);
  return world;
}

// corner 0 is the tile at the origin, corner 1 the far one; both face the middle of the board
function makeCharacter(world, corner) {
  const S = world.size, far = corner === 1;
  const spawn = { x: far ? S - 0.5 : 0.5, z: far ? S - 0.5 : 0.5, yaw: far ? -0.75 * Math.PI : 0.25 * Math.PI };
  return {
    id: world.nextId++, corner, spawn, x: spawn.x, y: 0, z: spawn.z, vx: 0, vy: 0, vz: 0, yaw: spawn.yaw,
    grounded: true, ground: null, coyote: 0, buffer: 0, air: null, fallen: false, stepAcc: 0, steps: 0, bumpWait: 0,
    input: { x: 0, z: 0, jump: false },     // the wish: a direction on the ground plane (length 0..1) and a jump press
  };
}
export function addCharacter(world, corner = 1) { const c = makeCharacter(world, corner); world.characters.push(c); return c; }

const newAir = (c, jump) => ({ jump, x0: c.x, z0: c.z, y0: c.y, apex: c.y, t: 0, over: new Map() });

export function respawn(world, c = world.characters[0]) {
  const s = c.spawn;
  Object.assign(c, { x: s.x, y: 1.2, z: s.z, vx: 0, vy: 0, vz: 0, yaw: s.yaw, grounded: false, ground: null, coyote: 0, buffer: 0, fallen: false, stepAcc: 0 });
  c.air = newAir(c, false);
  world.events.push({ type: 'respawn', id: c.id });
}

// ---- blocks -------------------------------------------------------------------------------------------------------

// put a block into the world: { x, z, y (its centre), size (its edge), yaw, resting }. Null when every slot is taken.
export function placeBlock(world, { x, z, y, size, yaw = 0, resting = false }) {
  const used = new Set(world.blocks.map((b) => b.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  if (slot >= MAX_BLOCKS) return null;
  const half = size / 2;
  const b = {
    id: world.nextId++, slot, x, y: y ?? half, z, half, h: half, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), vy: 0,
    resting, landed: resting, melting: false, melt: 0, dead: false, born: world.time, struck: false,
  };
  world.blocks.push(b);
  return b;
}

// a point in a block's own frame: its x axis is (cos, sin) on the ground plane
function toLocal(b, x, z) { const dx = x - b.x, dz = z - b.z; return [dx * b.cos + dz * b.sin, -dx * b.sin + dz * b.cos]; }

// do two blocks' footprints overlap? Separating axes of two turned squares, shrunk a hair so touching sides do not count.
export function footprintsOverlap(a, b, shrink = 0.01) {
  const ha = Math.max(a.h - shrink, 0), hb = Math.max(b.h - shrink, 0);
  const dx = b.x - a.x, dz = b.z - a.z;
  const axes = [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]];
  for (const [ux, uz] of axes) {
    const ra = ha * (Math.abs(a.cos * ux + a.sin * uz) + Math.abs(-a.sin * ux + a.cos * uz));
    const rb = hb * (Math.abs(b.cos * ux + b.sin * uz) + Math.abs(-b.sin * ux + b.cos * uz));
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}

const nearCorner = (world, x, z) => Math.hypot(x - 0.5, z - 0.5) < CORNER_CLEAR || Math.hypot(x - world.size + 0.5, z - world.size + 0.5) < CORNER_CLEAR;
const blockCap = (M) => clamp(Math.round(M.maxBlocks), 0, MAX_BLOCKS - 2);
const pickSize = (world) => { const M = world.M, lo = Math.min(M.sizeMin, M.sizeMax), hi = Math.max(M.sizeMin, M.sizeMax); return lo + world.rng() * (hi - lo); };

// blocks already lying on the board when a round starts: apart from each other and away from the corners
function scatterBlocks(world, n) {
  const S = world.size;
  for (let i = 0; i < n; i++) {
    const size = pickSize(world), half = size / 2, reach = half * Math.SQRT2 + 0.03, yaw = world.rng() * Math.PI / 2;
    for (let tries = 0; tries < 40; tries++) {
      const x = reach + world.rng() * (S - 2 * reach), z = reach + world.rng() * (S - 2 * reach);
      if (nearCorner(world, x, z)) continue;
      const probe = { x, z, h: half + 0.08, cos: Math.cos(yaw), sin: Math.sin(yaw) };
      if (world.blocks.some((o) => footprintsOverlap(probe, o, 0))) continue;
      placeBlock(world, { x, z, y: half, size, yaw, resting: true });
      break;
    }
  }
}

function meltOldest(world) {
  let old = null;
  for (const b of world.blocks) if (!b.melting && (!old || b.born < old.born || (b.born === old.born && b.id < old.id))) old = b;
  if (!old) return null;
  old.melting = true;
  world.events.push({ type: 'melt', block: old.id, x: old.x, z: old.z });
  return old;
}

// a new block from the sky. Past the cap the oldest one melts to make room. `at` = { x, z } drops it on a chosen spot.
export function dropBlock(world, at = null) {
  const M = world.M, S = world.size, cap = blockCap(M);
  if (cap <= 0) return null;
  if (world.blocks.filter((b) => !b.melting).length >= cap) meltOldest(world);
  if (world.blocks.length >= MAX_BLOCKS) return null;                // no free slot until a melt ends
  const size = pickSize(world), half = size / 2, reach = half * Math.SQRT2 + 0.03;   // turned, a cube reaches half x sqrt 2
  let x = S / 2, z = S / 2;
  if (at) { x = clamp(at.x, reach, S - reach); z = clamp(at.z, reach, S - reach); }
  else {
    for (let i = 0; i < 30; i++) {
      const tx = reach + world.rng() * (S - 2 * reach), tz = reach + world.rng() * (S - 2 * reach);
      if (!nearCorner(world, tx, tz)) { x = tx; z = tz; break; }
    }
  }
  const b = placeBlock(world, { x, z, y: M.dropHeight + half, size, yaw: world.rng() * Math.PI / 2, resting: false });
  if (b) world.events.push({ type: 'spawn', block: b.id, x, z, size });
  return b;
}

// a fresh layout: new blocks from a new seed, everyone back on their corner
export function reshuffle(world, seed = world.seed + 1, blocks = 6) {
  world.seed = seed; world.rng = makeRng(seed);
  world.blocks = []; world.dropTimer = 0;
  scatterBlocks(world, blocks);
  for (const c of world.characters) respawn(world, c);
}

// the highest surface under a block's footprint that is at or below its underside: the board, or another block's top
function supportUnder(world, b, bottom) {
  const S = world.size;
  let top = -Infinity, moving = null;
  if (b.x >= 0 && b.x <= S && b.z >= 0 && b.z <= S) top = 0;
  for (const o of world.blocks) {
    if (o === b || o.dead) continue;
    const oTop = o.y + o.h;
    if (oTop > bottom + 1e-3 || oTop <= top) continue;
    if (footprintsOverlap(b, o)) { top = oTop; moving = o.resting ? null : o; }
  }
  return { top, moving };
}

function stepBlock(world, b, dt) {
  const M = world.M;
  if (b.melting) {                                   // it shrinks onto whatever it stands on
    const foot = b.y - b.h;
    b.melt = Math.min(1, b.melt + dt / MELT_TIME);
    b.h = b.half * (1 - b.melt);
    b.y = foot + b.h;
    if (b.melt >= 1) { b.dead = true; return; }
  }
  const bottom = b.y - b.h;
  const { top: sup, moving } = supportUnder(world, b, bottom);
  if (b.resting) {
    if (sup >= bottom - 1e-3) return;
    b.resting = false; b.vy = 0;                     // what held it is gone
  }
  const v0 = b.vy;
  b.vy = Math.max(v0 - M.gravity * M.blockGravity * dt, -M.blockMaxFall);
  let y = b.y + 0.5 * (v0 + b.vy) * dt;
  if (b.vy <= 0 && y - b.h <= sup) {
    const speed = -b.vy;
    y = sup + b.h;
    if (moving) b.vy = moving.vy;                    // on a block that is itself falling: ride it down
    else {
      const bounces = !b.melting && speed * M.bounce > BOUNCE_MIN;
      if (bounces) b.vy = speed * M.bounce; else { b.vy = 0; b.resting = true; }
      if (!b.melting && speed > 0.4) world.events.push({ type: 'blockLand', block: b.id, x: b.x, z: b.z, speed, size: b.half * 2, first: !b.landed, rest: !bounces });
      b.landed = true;
    }
  }
  b.y = y;
  if (b.y < KILL_Y) b.dead = true;
}

// ---- characters ---------------------------------------------------------------------------------------------------

const onBoard = (world, x, z) => x >= -EDGE && x <= world.size + EDGE && z >= -EDGE && z <= world.size + EDGE;

function turnToward(a, target, most) {
  let d = (target - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d) <= most ? target : a + Math.sign(d) * most;
}

// a block's side: the character's circle is pushed out of its footprint, and slides along it
function pushOutOfBlock(world, c, b) {
  const R = CHAR_RADIUS, top = b.y + b.h, bottom = b.y - b.h;
  if (c.y >= top - 0.03 || c.y + CHAR_HEIGHT <= bottom + 0.01) return;      // standing on it, or under it
  const [lx, lz] = toLocal(b, c.x, c.z), h = b.h;
  let nx = lx - clamp(lx, -h, h), nz = lz - clamp(lz, -h, h), pen;
  const d2 = nx * nx + nz * nz;
  if (d2 >= R * R) return;
  if (d2 > 1e-10) { const d = Math.sqrt(d2); nx /= d; nz /= d; pen = R - d; }
  else {                                                                     // the centre is inside: out through the nearest side
    const ex = h - Math.abs(lx), ez = h - Math.abs(lz);
    if (ex < ez) { nx = lx < 0 ? -1 : 1; nz = 0; pen = ex + R; } else { nx = 0; nz = lz < 0 ? -1 : 1; pen = ez + R; }
  }
  const wx = nx * b.cos - nz * b.sin, wz = nx * b.sin + nz * b.cos;
  c.x += wx * pen; c.z += wz * pen;
  const vn = c.vx * wx + c.vz * wz;
  if (vn < 0) {
    c.vx -= vn * wx; c.vz -= vn * wz;
    if (-vn > BUMP_SPEED && c.bumpWait <= 0) { world.events.push({ type: 'bump', id: c.id, block: b.id, speed: -vn }); c.bumpWait = 0.25; }
  }
  // a block coming down on the character knocks them aside
  if (!b.resting && b.vy < -1 && bottom > c.y + CHAR_HEIGHT * 0.35 && !b.struck) {
    b.struck = true; world.stats.hits++;
    c.vx += wx * 3; c.vz += wz * 3;
    world.events.push({ type: 'hit', id: c.id, block: b.id, speed: -b.vy });
  }
}

// the board's own side, for a body that has gone over the edge: it slides down the outside, never through the slab
function pushOutOfBoardSide(world, c) {
  const R = CHAR_RADIUS, S = world.size;
  if (c.y >= -0.03 || c.y + CHAR_HEIGHT <= -BOARD_THICK) return;
  let nx = c.x - clamp(c.x, 0, S), nz = c.z - clamp(c.z, 0, S);
  const d2 = nx * nx + nz * nz;
  if (d2 >= R * R || d2 < 1e-10) return;
  const d = Math.sqrt(d2);
  nx /= d; nz /= d;
  c.x += nx * (R - d); c.z += nz * (R - d);
  const vn = c.vx * nx + c.vz * nz;
  if (vn < 0) { c.vx -= vn * nx; c.vz -= vn * nz; }
}

function land(world, c, ref, speed) {
  const a = c.air;
  c.air = null;
  let cleared = 0, margin = Infinity;
  if (a?.jump) {
    for (const [id, m] of a.over) {
      if (ref !== BOARD && ref.id === id) continue;                           // landed on it: not cleared
      const b = world.blocks.find((o) => o.id === id);
      if (!b) continue;
      const [lx, lz] = toLocal(b, c.x, c.z);
      if (Math.abs(lx) <= b.h && Math.abs(lz) <= b.h) continue;               // still above it
      cleared++;
      if (m < margin) margin = m;
    }
  }
  const info = {
    type: 'land', id: c.id, speed, on: ref === BOARD ? 'board' : 'block', jump: !!a?.jump,
    height: a ? a.apex - a.y0 : 0, length: a ? Math.hypot(c.x - a.x0, c.z - a.z0) : 0, air: a ? a.t : 0, cleared, margin: cleared ? margin : 0,
  };
  world.events.push(info);
  if (a?.jump) world.stats.lastJump = { height: info.height, length: info.length, air: info.air, speed, cleared, margin: info.margin };
  if (cleared) { world.stats.cleared += cleared; world.events.push({ type: 'cleared', id: c.id, n: cleared, margin }); }
}

function stepCharacter(world, c, dt) {
  const M = world.M, ev = world.events, H = CHAR_HEIGHT;

  // the jump button is remembered for a moment (the buffer), and so is the ground (coyote time)
  if (c.input.jump) { c.buffer = Math.max(M.jumpBuffer, dt * 1.01); c.input.jump = false; }
  if (c.grounded) c.coyote = M.coyote;
  c.bumpWait = Math.max(0, c.bumpWait - dt);

  // run: the velocity over the ground moves toward what the stick asks, with less grip in the air
  let ix = c.input.x, iz = c.input.z, mag = Math.hypot(ix, iz);
  const want = mag > 1e-3 && !c.fallen;
  if (want) { ix /= mag; iz /= mag; mag = Math.min(1, mag); } else { ix = 0; iz = 0; mag = 0; }
  const grip = c.grounded ? 1 : M.airControl;
  let dvx = ix * mag * M.runSpeed - c.vx, dvz = iz * mag * M.runSpeed - c.vz;
  const dv = Math.hypot(dvx, dvz), most = (want ? M.accel : M.decel) * grip * dt;
  if (dv > most) { dvx *= most / dv; dvz *= most / dv; }
  c.vx += dvx; c.vz += dvz;
  if (want) c.yaw = turnToward(c.yaw, Math.atan2(iz, ix), M.turnRate * RAD * dt);

  // jump: the take-off speed that reaches exactly the jump height under the rise gravity
  if (c.buffer > 0 && (c.grounded || c.coyote > 0) && !c.fallen) {
    c.vy = Math.sqrt(2 * M.gravity * M.riseGravity * M.jumpHeight);
    c.grounded = false; c.ground = null; c.coyote = 0; c.buffer = 0;
    c.air = newAir(c, true);
    world.stats.jumps++;
    ev.push({ type: 'jump', id: c.id });
  }
  c.buffer = Math.max(0, c.buffer - dt);
  if (!c.grounded) c.coyote = Math.max(0, c.coyote - dt);

  // across the ground, then out of anything solid
  c.x += c.vx * dt; c.z += c.vz * dt;
  for (const b of world.blocks) if (!b.dead) pushOutOfBlock(world, c, b);
  pushOutOfBoardSide(world, c);

  // up and down: its own gravity rising and falling, a top speed, the step taken with the mean of the two speeds
  const v0 = c.vy, y0 = c.y;
  c.vy = Math.max(v0 - M.gravity * (v0 > 0 ? M.riseGravity : M.fallGravity) * dt, -M.maxFall);
  let y1 = y0 + 0.5 * (v0 + c.vy) * dt;

  if (y1 > y0) {                                                              // the head meets a block's underside
    for (const b of world.blocks) {
      if (b.dead) continue;
      const bottom = b.y - b.h;
      if (y0 + H > bottom + UP_TOL || y1 + H <= bottom) continue;
      const [lx, lz] = toLocal(b, c.x, c.z);
      if (Math.abs(lx) > b.h + CHAR_RADIUS * 0.7 || Math.abs(lz) > b.h + CHAR_RADIUS * 0.7) continue;
      y1 = bottom - H; c.vy = Math.min(0, b.vy);
      ev.push({ type: 'head', id: c.id, block: b.id });
    }
  }

  // what is under the feet: the board, or the highest block top below them
  let sup = -Infinity, ref = null;
  if (onBoard(world, c.x, c.z)) { sup = 0; ref = BOARD; }
  for (const b of world.blocks) {
    if (b.dead) continue;
    const top = b.y + b.h;
    if (top > y0 + UP_TOL || top <= sup) continue;
    const [lx, lz] = toLocal(b, c.x, c.z);
    if (Math.abs(lx) <= b.h + EDGE && Math.abs(lz) <= b.h + EDGE) { sup = top; ref = b; }
  }
  if (c.vy <= 0 && y1 <= sup) {
    y1 = sup;
    if (!c.grounded) land(world, c, ref, -c.vy);
    c.vy = ref !== BOARD && !ref.resting ? ref.vy : 0;
    c.grounded = true; c.ground = ref === BOARD ? null : ref;
  } else if (c.grounded) {                                                    // walked off an edge
    c.grounded = false; c.ground = null; c.air = newAir(c, false);
  }
  c.y = y1;

  // in the air: the apex, and every block passed over with the feet above its top (a cleared jump)
  if (!c.grounded && c.air) {
    const a = c.air;
    a.t += dt;
    if (c.y > a.apex) a.apex = c.y;
    for (const b of world.blocks) {
      if (b.dead || b.melting) continue;
      const [lx, lz] = toLocal(b, c.x, c.z);
      if (Math.abs(lx) > b.h || Math.abs(lz) > b.h) continue;
      const m = c.y - (b.y + b.h);
      if (m < -UP_TOL) continue;
      const was = a.over.get(b.id);
      if (was === undefined || m < was) a.over.set(b.id, m);
    }
  }

  // footfalls
  if (c.grounded) {
    const sp = Math.hypot(c.vx, c.vz);
    if (sp > 0.3) {
      c.stepAcc += sp * dt;
      if (c.stepAcc >= STRIDE) { c.stepAcc -= STRIDE; c.steps++; ev.push({ type: 'step', id: c.id, n: c.steps }); }
    } else c.stepAcc = STRIDE * 0.5;
  }

  // over the edge and gone
  if (!c.fallen && !c.grounded && c.y < -0.5) { c.fallen = true; world.stats.falls++; ev.push({ type: 'fell', id: c.id, x: c.x, z: c.z }); }
  if (c.y < KILL_Y) respawn(world, c);
}

// ---- the step -----------------------------------------------------------------------------------------------------

export function stepWorld(world, dt) {
  const M = world.M, cap = blockCap(M);
  world.time += dt;
  if (M.dropEvery > 0 && cap > 0) {
    world.dropTimer += dt;
    if (world.dropTimer >= M.dropEvery) { world.dropTimer = 0; dropBlock(world); }
  } else world.dropTimer = 0;
  world.cullTimer += dt;
  if (world.cullTimer > 0.3) {                                                 // the cap was lowered: melt down to it
    world.cullTimer = 0;
    if (world.blocks.filter((b) => !b.melting).length > cap) meltOldest(world);
  }
  for (const b of world.blocks) stepBlock(world, b, dt);
  if (world.blocks.some((b) => b.dead)) world.blocks = world.blocks.filter((b) => !b.dead);
  for (const c of world.characters) stepCharacter(world, c, dt);
}

// move the world on by dt seconds of its own time, in steps no longer than MAX_STEP. Returns the steps taken.
export function advance(world, dt) {
  if (!(dt > 0)) return 0;
  const n = Math.min(64, Math.max(1, Math.ceil(dt / MAX_STEP - 1e-9)));
  for (let i = 0; i < n; i++) stepWorld(world, dt / n);
  return n;
}
