// The admin HUD: one panel down the left edge that controls every metric of the game while it runs. Deliberately
// plain: a blocky bar with "LABEL: VALUE" under it, one page of bars at a time, a tilted cut-out title for the page and
// a slanted slab on the row in hand. It builds itself from metrics.js, so a new metric is a new row with nothing to
// write here. Drawn on its own 2D canvas in hard pixels (fillRect only), in the picture's own colours.
//   keys (panel open): up / down pick a row (the title is the row above the first), left / right change it or turn
//   the page, shift for big steps, delete puts a row back to its default, 1 2 3 load the modes
//   mouse: drag a bar, wheel for single steps, right click for the default, click the title's halves to turn the page

import { METRICS, GROUPS, format } from './metrics.js';
import { drawText, textWidth, ADVANCE } from './font.js';

const C = {
  black: '#000000', ink: '#000030', track: '#202050', trackHot: '#203060', fill: '#b0d0f0', white: '#f0f0f0',
  label: '#90b0d0', dim: '#507090', faint: '#405060', accent: '#a07050', accentDark: '#704020', tile: '#c0e0f0',
};
const X0 = 6, PW = 144, PANEL_W = X0 + PW + 8;       // the panel's left edge, its bars' width, its whole width
const TITLE_Y = 5, TITLE_H = 32, MODES_Y = 42, ROWS_Y = 58, ROW_H = 20, BAR_H = 6;

// a small repeatable scatter for the title's cut-out letters
const hash = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function createHud({ canvas, tuning, modes, sound = null, readout = () => [], onState = () => {}, state = {} }) {
  const ctx = canvas.getContext('2d');
  const pages = GROUPS.map((g) => ({ name: g, rows: METRICS.filter((m) => m.group === g) }));
  const modeList = Object.entries(modes).map(([key, m]) => ({ key, label: m.label ?? key.toUpperCase(), set: m.set ?? {} }));
  const st = {
    open: state.open ?? true, page: Math.min(pages.length - 1, Math.max(0, state.page ?? 1)), row: 0,
    scale: 2, dpr: 1, lw: 0, lh: 0, drag: null, paused: false, message: null, note: null, noteTimer: 0, queued: false, readTimer: 0, chips: [],
  };

  // the mesh that dims what is behind the panel: every other pixel black, as a 16-bit machine would
  const mesh = (() => {
    const c = document.createElement('canvas'); c.width = 2; c.height = 2;
    const g = c.getContext('2d'); g.fillStyle = C.black; g.fillRect(0, 0, 1, 1); g.fillRect(1, 1, 1, 1);
    return ctx.createPattern(c, 'repeat');
  })();

  const rect = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  // a slab cut on a slant: its top edge pushed sideways by `shear` pixels
  function slab(x, y, w, h, shear, color) {
    ctx.fillStyle = color;
    for (let r = 0; r < h; r++) ctx.fillRect(x + Math.round(shear * (1 - r / Math.max(1, h - 1))), y + r, w, 1);
  }
  const rows = () => pages[st.page].rows;

  function drawTitle() {
    const name = pages[st.page].name, held = st.row === -1;
    slab(X0 - 3, TITLE_Y + 4, PW + 3, TITLE_H - 3, 7, held ? C.white : C.accent);
    slab(X0, TITLE_Y, PW - 3, TITLE_H - 2, -4, C.black);
    // the name in double-size letters that climb to the right, two of them cut out of pale paper
    const cutA = Math.floor(hash(st.page * 7 + 1) * name.length), cutB = Math.floor(hash(st.page * 13 + 5) * name.length);
    for (let i = 0; i < name.length; i++) {
      const gx = X0 + 7 + i * ADVANCE * 2, gy = TITLE_Y + 9 - Math.floor(i / 2) - Math.round(hash(st.page * 31 + i) * 2 - 1);
      const cut = i === cutA || i === cutB;
      if (cut) rect(gx - 1, gy - 1, 12, 16, C.tile);
      drawText(ctx, name[i], gx, gy, cut ? C.black : C.white, 2);
    }
    const count = `< ${st.page + 1}/${pages.length} >`;
    drawText(ctx, count, X0 + PW - textWidth(count) - 10, TITLE_Y + TITLE_H - 10, held ? C.white : C.label);
  }

  function drawModes() {
    st.chips = [];
    let x = X0;
    for (const m of modeList) {
      const on = tuning.mode === m.key, label = m.label + (on && tuning.differsFrom(m.set) ? '*' : '');
      const w = textWidth(label) + 6;
      if (on) rect(x, MODES_Y, w, 11, C.fill);
      drawText(ctx, label, x + 3, MODES_Y + 2, on ? C.black : C.dim);
      st.chips.push({ key: m.key, x, y: MODES_Y, w, h: 11 });
      x += w + 3;
    }
  }

  function drawRows() {
    rows().forEach((m, i) => {
      const y = ROWS_Y + i * ROW_H, v = tuning.values[m.key], held = i === st.row;
      const span = m.max - m.min, frac = m.toggle ? (v ? 1 : 0) : (v - m.min) / span;
      rect(X0, y, PW, BAR_H, held ? C.trackHot : C.track);
      const w = Math.round(frac * PW);
      if (w > 0) rect(X0, y, w, BAR_H, held ? C.white : C.fill);
      if (!m.toggle) rect(X0 + Math.round(((m.value - m.min) / span) * (PW - 1)), y + BAR_H, 1, 2, C.accent);   // where the default sits
      const text = `${m.label}: ${format(m, v)}`;
      if (held) slab(X0 - 3, y + BAR_H + 2, textWidth(text) + 9, 10, 3, C.accent);
      drawText(ctx, text, X0 + 1, y + BAR_H + 3, held ? C.white : C.label);
    });
  }

  function drawFoot() {
    const lines = readout(), hints = ['TAB HIDE   DEL DEFAULT', 'ARROWS PICK AND CHANGE'];
    const rowsEnd = ROWS_Y + rows().length * ROW_H;
    let y = st.lh - 6 - hints.length * 9;
    if (y < rowsEnd + 4) return;
    hints.forEach((h, i) => drawText(ctx, h, X0, y + i * 9, C.faint));
    y -= 6 + lines.length * 9;
    if (y < rowsEnd + 4) return;
    rect(X0, y - 4, PW, 1, C.track);
    lines.forEach((l, i) => drawText(ctx, l, X0, y + i * 9, C.dim));
  }

  // a line or two across the upper part of the screen, clear of the character (paused, or what went wrong)
  function drawBanner(lines, scale) {
    const w = Math.max(...lines.map((l) => textWidth(l, scale))), h = lines.length * 9 * scale;
    const x = Math.round((st.lw - w) / 2), y = Math.round(st.lh * 0.26 - h / 2);
    slab(x - 9, y - 4, w + 20, h + 10, 6, C.accent);
    slab(x - 12, y - 7, w + 20, h + 10, -4, C.black);
    lines.forEach((l, i) => drawText(ctx, l, Math.round((st.lw - textWidth(l, scale)) / 2), y + i * 9 * scale, C.white, scale));
  }

  function draw() {
    st.queued = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (st.open) {
      ctx.fillStyle = mesh; ctx.fillRect(0, 0, PANEL_W, st.lh);
      drawTitle(); drawModes(); drawRows(); drawFoot();
    }
    if (st.message) drawBanner(st.message, 1);
    else if (st.paused) drawBanner(['PAUSED'], 2);
    else if (st.note) drawBanner([st.note], 1);
  }
  const redraw = () => { if (!st.queued) { st.queued = true; requestAnimationFrame(draw); } };

  // ---- changing things ---------------------------------------------------------------------------------------
  function turnPage(d) { st.page = (st.page + d + pages.length) % pages.length; st.row = Math.min(st.row, rows().length - 1); onState(); redraw(); }
  function change(m, fn) { if (fn()) sound?.play('tick'); redraw(); }
  function loadMode(key) { const m = modeList.find((x) => x.key === key); if (m) { tuning.load(m.key, m.set); sound?.play('tick'); onState(); redraw(); } }

  // a key while the panel is open; true when the panel used it
  function key(e) {
    if (!st.open) return false;
    const m = rows()[st.row], big = e.shiftKey ? 10 : 1;
    switch (e.code) {
      case 'ArrowUp': st.row = st.row <= -1 ? rows().length - 1 : st.row - 1; redraw(); return true;
      case 'ArrowDown': st.row = st.row >= rows().length - 1 ? -1 : st.row + 1; redraw(); return true;
      case 'ArrowLeft': if (m) change(m, () => tuning.nudge(m.key, -big)); else turnPage(-1); return true;
      case 'ArrowRight': if (m) change(m, () => tuning.nudge(m.key, big)); else turnPage(1); return true;
      case 'BracketLeft': case 'PageUp': turnPage(-1); return true;
      case 'BracketRight': case 'PageDown': turnPage(1); return true;
      case 'Delete': case 'Backspace': if (m) change(m, () => tuning.reset(m.key)); return true;
      case 'Enter': if (m?.toggle) change(m, () => tuning.set(m.key, tuning.values[m.key] ? 0 : 1)); return true;
      default: return false;
    }
  }

  const at = (e) => [(e.clientX * st.dpr) / st.scale, (e.clientY * st.dpr) / st.scale];
  const rowAt = (x, y) => { if (x < 0 || x > PANEL_W) return -2; const i = Math.floor((y - ROWS_Y + 2) / ROW_H); return i >= 0 && i < rows().length ? i : -2; };
  const setFromX = (m, x) => tuning.set(m.key, m.min + Math.min(1, Math.max(0, (x - X0) / PW)) * (m.max - m.min));

  canvas.addEventListener('pointerdown', (e) => {
    if (!st.open) return;
    const [x, y] = at(e), i = rowAt(x, y);
    if (i >= 0) {
      const m = rows()[i];
      st.row = i;
      if (e.button === 2) change(m, () => tuning.reset(m.key));
      else if (m.toggle) change(m, () => tuning.set(m.key, tuning.values[m.key] ? 0 : 1));
      else { st.drag = m; canvas.setPointerCapture(e.pointerId); change(m, () => setFromX(m, x)); }
      return;
    }
    if (x <= PANEL_W && y >= TITLE_Y && y < TITLE_Y + TITLE_H + 4) { st.row = -1; turnPage(x < X0 + PW / 2 ? -1 : 1); return; }
    const chip = st.chips.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
    if (chip) loadMode(chip.key);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!st.open) return;
    const [x, y] = at(e);
    if (st.drag) { if (setFromX(st.drag, x)) redraw(); return; }
    const i = rowAt(x, y);
    if (i >= 0 && i !== st.row) { st.row = i; redraw(); }
  });
  const drop = () => { if (st.drag) { st.drag = null; sound?.play('tick'); } };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('contextmenu', (e) => { if (st.open) e.preventDefault(); });
  canvas.addEventListener('wheel', (e) => {
    if (!st.open) return;
    const [x, y] = at(e), i = rowAt(x, y);
    if (i < 0) return;
    e.preventDefault();
    const m = rows()[i];
    st.row = i;
    change(m, () => tuning.nudge(m.key, e.deltaY < 0 ? 1 : -1));
  }, { passive: false });

  tuning.onChange(redraw);

  return {
    get open() { return st.open; },
    get page() { return st.page; },
    get row() { return st.row; },
    get size() { return [st.lw, st.lh, st.scale]; },
    toggle() { st.open = !st.open; canvas.style.pointerEvents = st.open ? 'auto' : 'none'; onState(); redraw(); },
    key, loadMode, redraw, turnPage,
    modeAt: (n) => modeList[n]?.key,
    // the window changed: scale = screen pixels per HUD pixel, dpr = the display's own ratio
    layout({ scale, dpr }) {
      st.scale = scale; st.dpr = dpr;
      st.lw = canvas.width = Math.max(1, Math.floor((innerWidth * dpr) / scale));
      st.lh = canvas.height = Math.max(1, Math.floor((innerHeight * dpr) / scale));
      canvas.style.width = `${(st.lw * scale) / dpr}px`; canvas.style.height = `${(st.lh * scale) / dpr}px`;
      canvas.style.pointerEvents = st.open ? 'auto' : 'none';
      draw();
    },
    // once per drawn frame: the readout refreshes a few times a second
    tick(dt) { st.readTimer += dt; if (st.open && st.readTimer >= 0.25) { st.readTimer = 0; redraw(); } },
    setPaused(p) { st.paused = p; redraw(); },
    message(lines) { st.message = lines; redraw(); },
    // a line that shows for a few seconds and goes
    note(text, seconds = 3) { st.note = text; clearTimeout(st.noteTimer); st.noteTimer = setTimeout(() => { st.note = null; redraw(); }, seconds * 1000); redraw(); },
  };
}
