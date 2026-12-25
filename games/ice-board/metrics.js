// Every number of the game that can be tuned, declared once. The physics reads the values, the admin HUD builds a row
// per entry and the browser keeps what was changed. Adding a metric is one line in METRICS.
//   key      the name the code reads (M.key)
//   label    what the HUD shows (capitals, at most 13 letters)
//   group    the HUD page it sits on
//   min, max, step, value   the range, the smallest change and the default
//   toggle   true makes it an ON / OFF switch
// Units: one tile of the board is 1, time is seconds, angles are degrees.

export const GROUPS = ['WORLD', 'CHARACTER', 'BLOCKS', 'FEEL', 'FEEDBACK', 'SOUND', 'CAMERA'];
// the pages a mode (modes.json) may set: the physics. The others are the player's own taste and stay as they are.
export const MODE_GROUPS = new Set(['WORLD', 'CHARACTER', 'BLOCKS']);

export const METRICS = [
  { key: 'timeScale', label: 'TIME SCALE', group: 'WORLD', min: 0.1, max: 2, step: 0.05, value: 1 },
  { key: 'gravity', label: 'GRAVITY', group: 'WORLD', min: 2, max: 60, step: 0.5, value: 20 },

  { key: 'runSpeed', label: 'RUN SPEED', group: 'CHARACTER', min: 0.5, max: 8, step: 0.1, value: 3.2 },
  { key: 'accel', label: 'ACCELERATION', group: 'CHARACTER', min: 2, max: 80, step: 1, value: 22 },
  { key: 'decel', label: 'STOPPING', group: 'CHARACTER', min: 2, max: 80, step: 1, value: 26 },
  { key: 'airControl', label: 'AIR CONTROL', group: 'CHARACTER', min: 0, max: 1, step: 0.05, value: 0.45 },
  { key: 'turnRate', label: 'TURN RATE', group: 'CHARACTER', min: 90, max: 1440, step: 30, value: 720 },
  { key: 'jumpHeight', label: 'JUMP HEIGHT', group: 'CHARACTER', min: 0.1, max: 3, step: 0.05, value: 0.75 },
  { key: 'riseGravity', label: 'RISE GRAVITY', group: 'CHARACTER', min: 0.2, max: 4, step: 0.05, value: 1 },
  { key: 'fallGravity', label: 'FALL GRAVITY', group: 'CHARACTER', min: 0.2, max: 6, step: 0.05, value: 1.6 },
  { key: 'maxFall', label: 'TOP FALL', group: 'CHARACTER', min: 1, max: 40, step: 0.5, value: 14 },
  { key: 'coyote', label: 'COYOTE TIME', group: 'CHARACTER', min: 0, max: 0.4, step: 0.01, value: 0.1 },
  { key: 'jumpBuffer', label: 'JUMP BUFFER', group: 'CHARACTER', min: 0, max: 0.4, step: 0.01, value: 0.12 },

  { key: 'blockGravity', label: 'GRAVITY X', group: 'BLOCKS', min: 0.05, max: 4, step: 0.05, value: 1 },
  { key: 'blockMaxFall', label: 'TOP FALL', group: 'BLOCKS', min: 0.5, max: 40, step: 0.5, value: 10 },
  { key: 'bounce', label: 'BOUNCE', group: 'BLOCKS', min: 0, max: 0.9, step: 0.05, value: 0.25 },
  { key: 'dropEvery', label: 'DROP EVERY', group: 'BLOCKS', min: 0, max: 20, step: 0.5, value: 4 },
  { key: 'dropHeight', label: 'DROP HEIGHT', group: 'BLOCKS', min: 1, max: 14, step: 0.5, value: 6 },
  { key: 'sizeMin', label: 'SIZE MIN', group: 'BLOCKS', min: 0.15, max: 0.8, step: 0.01, value: 0.25 },
  { key: 'sizeMax', label: 'SIZE MAX', group: 'BLOCKS', min: 0.2, max: 1, step: 0.01, value: 0.7 },
  { key: 'maxBlocks', label: 'HOW MANY', group: 'BLOCKS', min: 0, max: 10, step: 1, value: 9 },

  { key: 'fps', label: 'FRAME RATE', group: 'FEEL', min: 10, max: 60, step: 5, value: 20 },
  { key: 'snap', label: 'SNAP GRID', group: 'FEEL', min: 0, max: 0.25, step: 0.01, value: 0.06 },
  { key: 'turnSteps', label: 'TURN STEPS', group: 'FEEL', min: 0, max: 64, step: 4, value: 32 },
  // the size of the picture: 1 is 320 x 240, 3 is the same picture at 480 x 360 (there is no 2). Changing it reloads the page.
  { key: 'version', label: 'VERSION', group: 'FEEL', min: 1, max: 3, step: 2, value: 3 },

  { key: 'shake', label: 'SHAKE', group: 'FEEDBACK', min: 0, max: 2, step: 0.1, value: 1 },
  { key: 'freeze', label: 'FREEZE FRAME', group: 'FEEDBACK', min: 0, max: 2, step: 0.1, value: 1 },
  { key: 'flash', label: 'FLASH', group: 'FEEDBACK', min: 0, max: 2, step: 0.1, value: 1 },
  { key: 'reduceMotion', label: 'CALM MODE', group: 'FEEDBACK', min: 0, max: 1, step: 1, value: 0, toggle: true },

  { key: 'volume', label: 'VOLUME', group: 'SOUND', min: 0, max: 1, step: 0.05, value: 0.6 },
  { key: 'mute', label: 'MUTE', group: 'SOUND', min: 0, max: 1, step: 1, value: 0, toggle: true },

  { key: 'camDist', label: 'DISTANCE', group: 'CAMERA', min: 0.8, max: 6, step: 0.1, value: 1.7 },
  { key: 'camHeight', label: 'HEIGHT', group: 'CAMERA', min: 0.3, max: 5, step: 0.05, value: 1.15 },
  { key: 'camFov', label: 'LENS', group: 'CAMERA', min: 40, max: 110, step: 1, value: 80 },
  { key: 'camLag', label: 'TURN LAG', group: 'CAMERA', min: 0.05, max: 1.5, step: 0.05, value: 0.45 },
  { key: 'camLook', label: 'LOOK AHEAD', group: 'CAMERA', min: 0, max: 2, step: 0.05, value: 0.5 },
];

const BY_KEY = new Map(METRICS.map((m) => [m.key, m]));
export const metric = (key) => BY_KEY.get(key);
export const defaults = () => Object.fromEntries(METRICS.map((m) => [m.key, m.value]));

const decimals = (step) => (String(step).split('.')[1] ?? '').length;
// a value on the metric's own grid, inside its range
export function quantise(m, v) {
  const x = Math.min(m.max, Math.max(m.min, Math.round((v - m.min) / m.step) * m.step + m.min));
  return +x.toFixed(6);
}
// the value as the HUD writes it
export function format(m, v) { return m.toggle ? (v ? 'ON' : 'OFF') : v.toFixed(decimals(m.step)); }

// The live values and the ways to change them. `values` is one object for the life of the page: the physics, the
// camera and the sound hold on to it and read it every step.
export function createTuning(saved = null) {
  const values = defaults();
  const listeners = new Set();
  const emit = (key) => { for (const fn of listeners) fn(key, values); };
  if (saved && typeof saved === 'object') {
    for (const [k, v] of Object.entries(saved)) if (BY_KEY.has(k) && Number.isFinite(+v)) values[k] = quantise(BY_KEY.get(k), +v);
  }
  const t = {
    values,
    mode: 'normal',
    set(key, v) {
      const m = BY_KEY.get(key);
      if (!m || !Number.isFinite(+v)) return false;
      const x = quantise(m, +v);
      if (x === values[key]) return false;
      values[key] = x; emit(key);
      return true;
    },
    nudge(key, steps) { const m = BY_KEY.get(key); return m ? t.set(key, m.toggle ? (steps > 0 ? 1 : 0) : values[key] + steps * m.step) : false; },
    reset(key) { const m = BY_KEY.get(key); return m ? t.set(key, m.value) : false; },
    // a mode: the physics pages go back to their defaults, then the mode's own numbers are set
    load(name, overrides = {}) {
      for (const m of METRICS) if (MODE_GROUPS.has(m.group)) values[m.key] = m.value;
      for (const [k, v] of Object.entries(overrides)) if (BY_KEY.has(k)) values[k] = quantise(BY_KEY.get(k), +v);
      t.mode = name; emit('*');
    },
    // has the physics been changed away from this mode's numbers?
    differsFrom(overrides = {}) {
      for (const m of METRICS) {
        if (!MODE_GROUPS.has(m.group)) continue;
        const want = m.key in overrides ? quantise(m, +overrides[m.key]) : m.value;
        if (values[m.key] !== want) return true;
      }
      return false;
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    snapshot: () => ({ ...values }),
    // only what differs from the defaults (what the browser keeps): an untouched metric follows the code when its default moves
    changed: () => Object.fromEntries(METRICS.filter((m) => values[m.key] !== m.value).map((m) => [m.key, values[m.key]])),
  };
  return t;
}
