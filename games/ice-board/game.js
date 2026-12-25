// Ice Board: the game. The picture is an engine document (piece.json: the sky, the board as a raymarched distance
// field, the ramp dither); this file is everything that moves it. Each drawn frame it reads the keys, steps the physics
// (physics.js), answers what happened with feedback and sound (feel.js, sound.js), places the chase camera, writes the
// frame's values into the document's "$" params and lets the document draw. Nothing in the engine is changed: the
// document's own frame() is wrapped, and the engine's playback keys are stopped before they reach it.
// The picture comes in two sizes, switched with V or the VERSION row of the HUD (the page reloads): version 1 is the
// document as written (320 x 240), version 3 is the same document drawn at 480 x 360. Nothing else differs.
//   ?seed=K   another layout of blocks        ?demo   a scripted run instead of the keyboard (captures use it too)
//   ?v=1|3    the version, whatever the browser remembers

import { loadDocument, pieceFromDocument } from '../../lib/engine/document.js';
import { runPiece } from '../../lib/engine/sketch.js';
import { createTuning } from './metrics.js';
import { createWorld, advance, dropBlock, respawn, reshuffle, MAX_BLOCKS, STRIDE } from './physics.js';
import { createFeel } from './feel.js';
import { createSound } from './sound.js';
import { createHud } from './hud.js';

const BOARD = 8;                              // tiles along a side (the picture's board is 5)
const SIZES = { 1: [320, 240], 3: [480, 360] };   // the picture's size by version (there is no version 2)
const STORE_KEY = 'ice-board:v1';
const CAM_TURN = 2.4;                         // the fastest the camera swings round, radians a second
const LEG_SWING = 0.66, ARM_SWING = 0.5;      // the walk's held poses, radians

const query = new URLSearchParams(location.search);
const capture = query.has('capture') || query.has('frame');
const demo = capture || query.has('demo');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => { a %= 2 * Math.PI; return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
const snapAngle = (a, steps) => (steps > 0 ? Math.round(a / ((2 * Math.PI) / steps)) * ((2 * Math.PI) / steps) : a);

const store = {
  read() { try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'); } catch { return null; } },
  write(v) { try { localStorage.setItem(STORE_KEY, JSON.stringify(v)); } catch { /* a private window keeps nothing */ } },
};

const gameCanvas = document.getElementById('game'), hudCanvas = document.getElementById('hud');
const saved = demo ? null : store.read();     // a scripted run always starts from the defaults
const tuning = createTuning(saved?.values);
if (saved?.mode) tuning.mode = saved.mode;
const M = tuning.values;
const version = +(query.get('v') ?? M.version) === 1 ? 1 : 3;
M.version = version;                          // the address wins over what the browser remembers

const [doc, modes] = await Promise.all([
  loadDocument(new URL('piece.json', import.meta.url)),
  fetch(new URL('modes.json', import.meta.url)).then((r) => r.json()),
]);
doc.systems.board.params.board = BOARD;
// The version only changes how many pixels the document is drawn with. The sky has two things measured in pixels (the
// star grid and the glint's arms): they grow with the size, so the sky keeps its density and the glint its size.
const [W, H] = SIZES[version], grow = W / doc.width;
doc.systems.sky.params.stars[0] = Math.round(doc.systems.sky.params.stars[0] * grow);
doc.systems.sky.params.glint[2] *= grow;
doc.width = W; doc.height = H;
const def = pieceFromDocument(doc);
def.fps = M.fps;

const world = createWorld({ size: BOARD, M, seed: +(query.get('seed') ?? doc.seed ?? 1), blocks: 6 });
const player = world.characters[0];
const feel = createFeel(M);
const sound = createSound(M);
let api = null, paused = false, squashFrames = 0;

// ---- the admin panel ----------------------------------------------------------------------------------------------
function readout() {
  const j = world.stats.lastJump;
  return [
    j ? `JUMP ${j.height.toFixed(2)} UP ${j.length.toFixed(2)} FAR` : 'JUMP -',
    j ? `AIR ${j.air.toFixed(2)}S  LANDED ${j.speed.toFixed(1)}` : 'AIR -',
    `CLEARED ${world.stats.cleared}  FALLS ${world.stats.falls}`,
    `SPEED ${Math.hypot(player.vx, player.vz).toFixed(1)}  BLOCKS ${world.blocks.length}`,
    `GPU ${(api?.engine?.profiler?.gpuAvg ?? 0).toFixed(2)}MS ${M.fps}FPS V${version}`,
  ];
}
let saveTimer = 0;
const kept = () => ({ values: tuning.changed(), mode: tuning.mode, hud: { open: hud.open, page: hud.page } });
const save = () => { if (demo) return; clearTimeout(saveTimer); saveTimer = setTimeout(() => store.write(kept()), 250); };
const hud = createHud({ canvas: hudCanvas, tuning, modes, sound, readout, onState: save, state: capture ? { open: false } : (saved?.hud ?? {}) });
// the other version is the picture at another size, and the engine fixes the size when it starts: keep the choice and
// load the page again
function switchVersion() {
  if (!demo) { clearTimeout(saveTimer); store.write(kept()); }
  const u = new URL(location.href);
  u.searchParams.set('v', M.version);
  location.replace(u.href);
}
tuning.onChange((key) => {
  if (key === 'version' && M.version !== version) { switchVersion(); return; }
  def.fps = M.fps; sound.setVolume(); save();
});

// ---- the keyboard -------------------------------------------------------------------------------------------------
// One listener on the window, in the capture phase: the game's keys stop here, so the engine runner's own playback keys
// (space, arrows, r, s, f) never fire.
const keys = new Set();
let jumpPressed = false;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyQ', 'KeyE', 'KeyB', 'KeyR', 'KeyN',
  'KeyP', 'KeyM', 'KeyF', 'KeyV', 'Tab', 'Digit1', 'Digit2', 'Digit3', 'BracketLeft', 'BracketRight', 'PageUp', 'PageDown', 'Delete', 'Backspace', 'Enter']);
const cam = { yaw: player.spawn.yaw, groundY: 0, hold: null, last: [0, 0, 0], eye: [0, 1, 0], target: [0, 0, 0], up: [0, 1, 0] };

function setPaused(p) { paused = p; if (api) { if (p) api.pause(); else api.play(); } hud.setPaused(p); }

function keyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || !GAME_KEYS.has(e.code)) return;
  e.preventDefault(); e.stopPropagation();
  sound.unlock();
  if (hud.key(e)) return;                                   // the open panel takes the arrows and its own keys
  if (e.repeat) return;
  switch (e.code) {
    case 'Space': jumpPressed = true; break;
    case 'KeyQ': cam.yaw -= Math.PI / 4; break;
    case 'KeyE': cam.yaw += Math.PI / 4; break;
    case 'KeyB': dropBlock(world); break;
    case 'KeyR': respawn(world, player); break;
    case 'KeyN': reshuffle(world); break;
    case 'KeyP': setPaused(!paused); break;
    case 'KeyM': tuning.set('mute', M.mute ? 0 : 1); break;
    case 'KeyV': tuning.set('version', version === 1 ? 3 : 1); break;
    case 'KeyF': if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); break;
    case 'Tab': hud.toggle(); break;
    case 'Digit1': case 'Digit2': case 'Digit3': hud.loadMode(hud.modeAt(+e.code.slice(5) - 1)); break;
    default: keys.add(e.code);
  }
}
function keyUp(e) { if (GAME_KEYS.has(e.code)) { keys.delete(e.code); e.stopPropagation(); } }
addEventListener('keydown', keyDown, true);
addEventListener('keyup', keyUp, true);
addEventListener('blur', () => keys.clear());

// the stick: x to the camera's right, y away from it. The arrows belong to the panel while it is open.
function readKeys() {
  const arrows = !hud.open, has = (a, b) => keys.has(a) || (arrows && keys.has(b));
  const jump = jumpPressed;
  jumpPressed = false;
  return { x: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), y: (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), jump };
}
// a scripted run for captures and ?demo: forward, two jumps, a curve, a third jump, a sidestep, a rest (20 fps frames)
function readScript(frame) {
  const k = frame % 120;
  if (k < 8) return { x: 0, y: 0, jump: false };
  if (k < 50) return { x: 0, y: 1, jump: k === 20 || k === 38 };
  if (k < 75) return { x: 1, y: 1, jump: k === 60 };
  if (k < 100) return { x: -1, y: 0.3, jump: false };
  return { x: 0, y: 0, jump: false };
}

// ---- the chase camera ---------------------------------------------------------------------------------------------
// Behind and above the character, looking a little ahead of them. Its heading swings round behind the way they run (a
// lag, a top speed, and not at all when they run at the camera); the place it follows is snapped to the grid and its
// heading to the turn steps, so the whole view moves in small jumps. A jump lifts it by less than half the height.
function placeCamera(dt, stick) {
  const p = player, g = M.snap, sn = (v) => (g > 0 ? Math.round(v / g) * g : v);
  if (!p.fallen && (stick.x !== 0 || stick.y !== 0) && stick.y > -0.5 && Math.hypot(p.vx, p.vz) > 0.3) {
    const err = wrapAngle(p.yaw - cam.yaw), turn = clamp(err / M.camLag, -CAM_TURN, CAM_TURN) * dt;
    cam.yaw += Math.abs(turn) > Math.abs(err) ? err : turn;
  }
  const yaw = snapAngle(cam.yaw, M.turnSteps), fx = Math.cos(yaw), fz = Math.sin(yaw);
  if (p.grounded) cam.groundY += (p.y - cam.groundY) * Math.min(1, dt * 8);
  const fy = sn(cam.groundY + (p.grounded ? 0 : (p.y - cam.groundY) * 0.4)), px = sn(p.x), pz = sn(p.z);
  let eye, target;
  if (p.fallen && cam.hold) {                                // over the edge: the camera stays up and watches them go
    eye = cam.hold; target = [px, sn(p.y + 0.3), pz];
  } else {
    eye = [px - fx * M.camDist, fy + M.camHeight, pz - fz * M.camDist];
    target = [px + fx * M.camLook, fy + 0.35, pz + fz * M.camLook];
    cam.last = eye;
  }
  const s = feel.shake(), rx = -fz, rz = fx;                 // the shake: along the camera's right and up, and a roll
  cam.eye = [eye[0] + rx * s.x, eye[1] + s.y, eye[2] + rz * s.x];
  cam.target = [target[0] + rx * s.x, target[1] + s.y, target[2] + rz * s.x];
  cam.up = [rx * Math.sin(s.roll), Math.cos(s.roll), rz * Math.sin(s.roll)];
}

// ---- this frame's values for the document -------------------------------------------------------------------------
// Moving things are drawn at snapped places and in held poses; things at rest are drawn where they are.
function frameValues(frame) {
  const p = player, g = M.snap, sn = (v) => (g > 0 ? Math.round(v / g) * g : v);
  let leg = 0, arm = 0, legPair = -1, armPair = -1, squash = 1;
  if (p.fallen) { leg = (frame & 1 ? 0.7 : -0.7); arm = 2.5 + (frame & 1 ? 0.3 : -0.3); armPair = 1; }
  else if (!p.grounded) { leg = -0.4; legPair = 1; arm = 2.3; armPair = 1; squash = p.vy > 0 ? 1.07 : 1; }
  else if (Math.hypot(p.vx, p.vz) > 0.4) {                   // the walk: four held poses to two strides
    leg = [LEG_SWING, 0, -LEG_SWING, 0][(p.steps % 2) * 2 + (p.stepAcc >= STRIDE / 2 ? 1 : 0)];
    arm = -leg * (ARM_SWING / LEG_SWING);
  }
  if (squashFrames > 0) squash = 0.8;
  const yaw = snapAngle(p.yaw, M.turnSteps);
  const out = {
    P: [sn(p.x), p.grounded ? p.y : sn(p.y), sn(p.z), 0],
    Pr: [Math.cos(yaw), Math.sin(yaw), squash, 0],
    pose: [Math.cos(leg), Math.sin(leg), Math.cos(arm), Math.sin(arm)],
    pose2: [legPair, armPair, 0, 0],
    flash: feel.flash,
  };
  const slots = new Array(MAX_BLOCKS).fill(null);
  for (const b of world.blocks) slots[b.slot] = b;
  for (let i = 0; i < MAX_BLOCKS; i++) {
    const b = slots[i];
    out[`b${i}`] = b ? [b.x, b.resting ? b.y : sn(b.y), b.z, b.h] : [0, -100, 0, 0];
  }
  for (let i = 0; i < MAX_BLOCKS; i += 2) {
    const a = slots[i], b = slots[i + 1];
    out[`r${i / 2}`] = [a ? a.cos : 1, a ? a.sin : 0, b ? b.cos : 1, b ? b.sin : 0];
  }
  return out;
}

// ---- the frame ----------------------------------------------------------------------------------------------------
const drawDocument = def.frame;
def.frame = (graph, ctx, t, state) => {
  const dt = 1 / def.fps;                                    // real time: the runner draws at a fixed rate
  const stick = demo ? readScript(t.frame) : readKeys();
  const fx = Math.cos(cam.yaw), fz = Math.sin(cam.yaw);      // the wish, turned from the camera's frame into the board's
  player.input.x = fx * stick.y - fz * stick.x;
  player.input.z = fz * stick.y + fx * stick.x;
  if (stick.jump) player.input.jump = true;

  if (!feel.hold(dt)) advance(world, dt * M.timeScale * feel.timeScale());     // a hit holds the frame; the world waits
  for (const ev of world.events.splice(0)) {
    const near = ev.x === undefined || ev.id === player.id ? 1 : 1 / (1 + ((Math.hypot(ev.x - player.x, ev.z - player.z)) / 3) ** 2);
    feel.on(ev, near); sound.on(ev, near);
    if (ev.type === 'land' && ev.id === player.id && ev.speed > 5) squashFrames = 2;
    if (ev.type === 'fell' && ev.id === player.id) cam.hold = cam.last.slice();
    if (ev.type === 'respawn' && ev.id === player.id) { cam.hold = null; cam.yaw = player.spawn.yaw; cam.groundY = 0; }
  }

  placeCamera(dt, stick);
  Object.assign(ctx.params, frameValues(t.frame));
  drawDocument(graph, ctx, t, state);
  ctx.camera.fov = M.camFov;                                 // after the document: its own still camera is replaced
  ctx.camera.lookAt(cam.eye, cam.target, cam.up);

  feel.update(dt);
  if (squashFrames > 0) squashFrames--;
  hud.tick(dt);
};
def.reset = () => { reshuffle(world, world.seed); };

// ---- the window ---------------------------------------------------------------------------------------------------
// Whole-number scaling in the display's own pixels, so every game pixel is the same size. The HUD's pixel is sized from
// the window alone (about 800 x 450 of them), so the panel is the same in both versions of the look.
function fit() {
  const dpr = window.devicePixelRatio || 1, W = def.width, H = def.height, dw = innerWidth * dpr, dh = innerHeight * dpr;
  const k = Math.max(1, Math.floor(Math.min(dw / W, dh / H)));
  const w = (W * k) / dpr, h = (H * k) / dpr;
  gameCanvas.style.cssText = `display:block;position:absolute;left:${Math.floor((innerWidth - w) / 2)}px;top:${Math.floor((innerHeight - h) / 2)}px;width:${w}px;height:${h}px;image-rendering:pixelated`;
  hud.layout({ scale: +(query.get('hud') ?? 0) || Math.max(1, Math.round(Math.min(dw / 800, dh / 450))), dpr });
}

if (!navigator.gpu) {
  fit();
  hud.message(['THIS BROWSER HAS NO WEBGPU', 'OPEN THE GAME IN CHROME OR EDGE']);
} else {
  try {
    api = await runPiece(def, { canvas: gameCanvas });
    addEventListener('resize', fit);                         // after the runner's own listener, so this one has the last word
    fit();
    if (!capture) hud.note(`VERSION ${version}   V SWITCHES`, 3.5);
    window.__game = { world, player, tuning, M, feel, sound, hud, cam, api, keys, version, press: (code, down = true) => (down ? keys.add(code) : keys.delete(code)), jump: () => { jumpPressed = true; } };
  } catch (err) {
    console.error(err);
    fit();
    hud.message(['THE GAME COULD NOT START', String(err?.message ?? err).slice(0, 44).toUpperCase()]);
  }
}
