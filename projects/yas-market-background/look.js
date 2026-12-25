// The colour of Hero 3 (YAS Marketplace): deep teal, the user's pick (2026-12-14), from Marketplace's own site (teal on
// navy). The rule is Hero 2's (projects/yas-cuts-background/look.js): Hero 1's lights stay where they are at their own
// luminance (so the shading and the shadows are Hero 1's) and take another hue; the room behind takes the same treatment.
// The phone stands where the Y stood, a compact thing among the lights, so no light is pushed out (Hero 2's long bar
// needed that).
//
//   LOOKS        → the teal palettes tried (soft: the broad boxes, strip: the thin line lights, rim: the back rim)
//   METAL        → the phone's frame, lens collars and buttons: a polished dark titanium, neutral, so it shows the light
//                  it is given (teal here)

import { lightsOf, backdropOf, hex } from '../yas-cuts-background/look.js';

export const LOOKS = {
  // a teal leaning blue: petrol boxes, pale aqua lines, a dark petrol room
  petrol: { soft: '#1a6f7a', strip: '#c9f3ef', rim: '#6fd9d0', room: '#0e3a44', gain: 1.15, roomGain: 6, tint: '#e6fbfa' },
  // the middle teal: blue-green boxes, mint-white lines
  teal: { soft: '#178a84', strip: '#d2f7ef', rim: '#5fe0c8', room: '#0d3d3d', gain: 1.15, roomGain: 6, tint: '#e8fbf7' },
  // darker and bluer, towards Marketplace's navy
  navy: { soft: '#145e6e', strip: '#bfe9f0', rim: '#7fd3e0', room: '#0b2c3a', gain: 1.3, roomGain: 6, tint: '#e4f6fa' },
  // round 2 (sheet sway1: teal's reflection of the big panel below burned to an electric aqua): the same teal at less
  // gain, and a deeper, slightly greyer one, so the brightest glass stays a deep teal
  tealLow: { soft: '#178a84', strip: '#d2f7ef', rim: '#5fe0c8', room: '#0d3d3d', gain: 0.75, roomGain: 6, tint: '#e8fbf7' },
  tealDeep: { soft: '#1d6f6c', strip: '#cdeee8', rim: '#59c9b8', room: '#0c3636', gain: 0.8, roomGain: 6, tint: '#e6f6f3' },
};

export const METAL = { f0: [0.42, 0.42, 0.44], rough: 0.16 };

export const lightsFor = (name) => lightsOf(LOOKS[name], {});
export const backdropFor = (name) => backdropOf(LOOKS[name]);
export const tintFor = (name) => hex(LOOKS[name].tint);
