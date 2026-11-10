// Feedback: what the game answers a hit with. It listens to the physics' events and keeps three short-lived values the
// renderer reads (camera shake, a white flash, a held frame) plus a slow-motion dip. It never touches the simulation:
// the shake moves the camera only, and its timers count real frame time, so a freeze always ends.
// Three sizes; the numbers come from the public game-feel skill as starting values and the FEEDBACK metrics scale them.
// Pure JS: Node tests the timing (test.mjs).

export const TIERS = {
  small: { trauma: 0.15, freeze: 0, flash: 0 },
  medium: { trauma: 0.4, freeze: 0.05, flash: 0 },
  large: { trauma: 0.8, freeze: 0.12, flash: 0.06 },
};
const DECAY = 1.2;                                 // trauma lost per second
const REACH = { x: 0.1, y: 0.07, roll: 0.09 };     // the most the camera moves at full trauma (tiles, radians)
const SLOW_TIME = 0.9, SLOW_SCALE = 0.35;          // the dip when someone goes over the edge

export function createFeel(M, { seed = 7 } = {}) {
  let trauma = 0, freeze = 0, flash = 0, slow = 0, rnd = (seed >>> 0) || 1;
  const rand = () => { rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0; return rnd / 2147483648 - 1; };
  const calm = () => !!M.reduceMotion;

  // one answer: a tier's name or { trauma, freeze, flash }, scaled by k
  function hit(size, k = 1) {
    const t = typeof size === 'string' ? TIERS[size] : size;
    trauma = Math.min(1, trauma + t.trauma * k * (calm() ? 0.3 : 1));
    if (t.freeze && !calm()) freeze = Math.max(freeze, t.freeze * M.freeze);
    if (t.flash && !calm()) flash = Math.max(flash, t.flash * M.flash);
  }

  return {
    hit,
    // an event from the physics. near: 1 at the player's feet, falling toward 0 with distance.
    on(ev, near = 1) {
      switch (ev.type) {
        case 'land':
          if (ev.speed >= 9) hit('medium'); else if (ev.speed >= 4.5) hit('small', Math.min(1, ev.speed / 7));
          break;
        case 'blockLand': {
          const k = Math.min(1, ev.speed / 9) * Math.min(1.5, 0.5 + ev.size * 1.6) * near;
          if (k > 0.7 && near > 0.6) hit('medium', k); else if (k > 0.08) hit('small', k * 1.4);
          break;
        }
        case 'bump': hit('small', Math.min(1, ev.speed / 4) * 0.7); break;
        case 'head': hit('small'); break;
        case 'hit': hit('large'); break;
        case 'fell': hit('large'); slow = SLOW_TIME; break;
      }
    },
    // once per drawn frame, before the physics, with the real frame time: true = hold this frame, do not step
    hold(dt) { if (freeze > 0) { freeze -= dt; return true; } return false; },
    // once per drawn frame, after the frame's values were read
    update(dt) { trauma = Math.max(0, trauma - DECAY * dt); flash = Math.max(0, flash - dt); slow = Math.max(0, slow - dt); },
    // the factor on the world's clock this frame (the slow-motion dip)
    timeScale: () => (slow > 0 ? SLOW_SCALE : 1),
    // this frame's camera offset: right, up (tiles) and roll (radians). A new throw every frame: at 20 fps that is a rattle.
    shake() {
      const s = trauma * trauma * M.shake;
      return { x: REACH.x * s * rand(), y: REACH.y * s * rand(), roll: calm() ? 0 : REACH.roll * s * rand() };
    },
    // 0..1: how white the frame is
    get flash() { return Math.min(1, Math.max(0, flash / 0.06)); },
    get trauma() { return trauma; },
    get frozen() { return freeze > 0; },
    get slowed() { return slow > 0; },
  };
}
