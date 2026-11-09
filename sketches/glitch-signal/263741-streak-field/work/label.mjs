// Writes the label, note and source into ../piece.json (node: no byte-order mark).
// usage: node sketches/glitch-signal/263741-streak-field/work/label.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'sketches/glitch-signal/263741-streak-field/piece.json';
const doc = JSON.parse(readFileSync(path, 'utf8'));
const out = {
  name: doc.name, ref: doc.ref,
  label: 'colour placement as a measured table: the reference\'s mean colour in 24 bins across the slant by 2 down, read bilinearly by the dot palette rule and calibrated per bin against the capture',
  note: 'signal & glitch / process: noise-smear with its colour placed: a field of coloured dots is carried down a gently bending 81 degree slant by a mean drag, so colour smudges into long streaks; each dot takes the colour of its place from a table of the reference\'s mean colours (24 bins across the slant, x0 = x + 0.27 y, which is constant along a streak, by 2 bands down; bilinear), mixed 35 % with the old anisotropic-noise ramp for the streak-to-streak hues at the table\'s luminance; the table was calibrated per bin and channel against the capture (table *= reference / ours, twice: work/palette.py calib). A denser band of smaller undragged dots with fewer accents; four tears; silver 0.9 and saturation 1.6. Refuses bloom and clean gradients without grain.',
  source: ['reference: the mean colour of 24 x 2 bins across and down the slant (linear RGB), calibrated against the capture; no pixels of the image are used'],
};
const { name, ref, label, note, source, ...rest } = doc;
writeFileSync(path, JSON.stringify({ ...out, ...rest }, null, 1));
console.log('label written');
