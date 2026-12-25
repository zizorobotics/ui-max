// The colour of Hero 2. MetaLab's rule, as the user put it (2026-12-14): every tab its own colour, the same shading and
// the same shadows. Hero 1's colour is not in the Y (the lacquer is black): it is the colour of the lights the lacquer
// reflects and of the room behind it. So Hero 2 keeps every light where it is, at the brightness it has (the same
// luminance, so the same shading), and gives it another hue; the room behind takes the same treatment.
//
//   lightsFor(look) → Hero 1's LIGHTS, recoloured: the broad softboxes take `soft`, the thin strips `strip`
//   LOOKS           → the palettes tried; `gain` lifts them all (a saturated blue looks brighter than a brown of the
//                     same luminance, so a brown at equal luminance reads muddier)

import { LIGHTS } from '../yas-y-background/lights.js';
import { START } from '../yas-y-background/timeline.js';

export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
// '#rrggbb' (sRGB) → linear rgb
export function hex(h) {
  return [1, 3, 5].map((k) => { const v = parseInt(h.slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
}
// the hue of `to` at the luminance of `c`, times gain
const recolour = (c, to, gain = 1) => { const k = lum(c) / lum(to) * gain; return to.map((x) => x * k); };

const STRIPS = new Set(['left strip', 'back rim strip']);   // Hero 1's near-white lines; the rest are its violet boxes

// YASCuts' own colours (yascuts-import: the gold scale #FFF9EB … #D4A012 … #5E4405 … #312303, charcoal, cream)
export const LOOKS = {
  // a leather brown: the boxes a soft tan, the lines cream, the room an espresso brown
  leather: { soft: '#a87a55', strip: '#ffe2b8', room: '#5a3a22', gain: 1.4, roomGain: 3, tint: '#fff2e6' },
  // richer: the boxes amber-brown, the lines YASCuts' pale gold, the room a deeper brown
  amber: { soft: '#b5732e', strip: '#ffd98a', room: '#4a2c12', gain: 1.3, roomGain: 3, tint: '#fff0dd' },
  // cooler and darker: the boxes a cocoa brown, the lines cream, the gold kept for the back rim only
  cocoa: { soft: '#8e6a52', strip: '#f3e0c8', rim: '#e0b24a', room: '#3e2a1e', gain: 1.6, roomGain: 3, tint: '#f6efe8' },
  // round 2 (sheet looks1: the tan boxes went cream on the lit face, the room read black): deeper, more saturated
  // browns at less gain, so more of the lit face sits in the mid-tones where brown shows; gold lines; a lighter room
  // chosen (sheet looks2): copper-brown mid-tones running into YASCuts gold, gold rim lines, a warm dark brown room
  // (its red taken down a little from #5a3218, towards walnut's neutral brown)
  cognac: { soft: '#8a4f26', strip: '#ffe0a8', rim: '#e8b04a', room: '#56321c', gain: 1.15, roomGain: 6, tint: '#fff0e0' },
  walnut: { soft: '#7a5236', strip: '#f5dcb4', rim: '#d4a012', room: '#4a2e1c', gain: 1.25, roomGain: 6, tint: '#f8eee4' },
  ember: { soft: '#b5732e', strip: '#ffd98a', room: '#4a2c12', gain: 0.95, roomGain: 6, tint: '#fff0dd' },
};

// Every light moved k times further from the point it is aimed at, and made k times larger: from that point it fills
// the same solid angle at the same radiance, so the Y's arm (round the aim) sees the same light, but its plane moves
// out. Needed because the bar runs far past the Y: a light is a one-sided panel, and where the bar crossed a light's
// plane its lit face stopped in a hard edge the shape of the bar's section, a false end (measure/planes.mjs).
// k: one factor for all, or { name: factor } (the rest stay)
export function pushOut(list, k) {
  return list.map((l) => {
    const f = typeof k === 'number' ? k : (k[l.name] ?? 1);
    return f === 1 ? l : { ...l, centre: l.centre.map((v, i) => l.aim[i] + (v - l.aim[i]) * f), size: l.size.map((v) => v * f) };
  });
}
// only the left strip (Hero 1's thin white line light) crossed the visible bar (at t 0.39, near the top-left corner)
export const PUSH_OUT = { 'left strip': 2.5 };

// any palette (a LOOKS entry, or another hero's own: Hero 3 brings its teal) → Hero 1's lights recoloured
export function lightsOf(L, push = PUSH_OUT) {
  return pushOut(LIGHTS, push).map((l) => {
    const to = l.name === 'back rim strip' && L.rim ? L.rim : STRIPS.has(l.name) ? L.strip : L.soft;
    return { ...l, color: recolour(l.color, hex(to), L.gain) };
  });
}
export const lightsFor = (name) => lightsOf(LOOKS[name]);

// the room behind: Hero 1's violet-black gradient at its luminance, in the look's colour
export function backdropOf(L) {
  const room = hex(L.room), b = START.backdrop;
  // roomGain: a brown room at Hero 1's violet luminance reads as black, so the room is lifted on its own
  const g = L.roomGain ?? L.gain;
  return { left: recolour(b.left, room, g), right: recolour(b.right, room, g), curve: b.curve };
}
export const backdropFor = (name) => backdropOf(LOOKS[name]);

// the base layer's tint (Hero 1: a cool [0.85, 0.85, 1]); here a warm one
export const tintFor = (name) => hex(LOOKS[name].tint);
