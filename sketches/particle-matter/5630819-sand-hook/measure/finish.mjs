// Label, note and sources of the kept piece (round 8 on rule/path-birth). node finish.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.label = 'rule/path-birth: sand born along a measured Catmull-Rom path with a half-width at each point, spread by area, veined by a noise in path coordinates, and sprayed off the outside of the bend';
d.note = 'dust & smoke / process: a handful of sand thrown in a hooked arc and frozen mid-flight. rule/path-birth lays 450k grains at birth around a centre line through twelve points measured off the photograph (each with its half-width), in proportion to area so the band stays even, in a round section with a crisp edge, their alpha veined by a noise along the path; 5% are thrown out as specks and 8% as haze, leaning to the outside of the bend and spread along the path as they fly. Lit as occluding smoke under one lamp from above (premultiplied, sorted, shadow with grain), ACES, a light blur for the photograph. Refuses: glow, motion, colour other than tan. Misses: the reference band is crisper and brighter, its spray finer and dimmer.';
d.source = ['reference: the hook centre line and its half-widths read off the photograph, columns for the band and rows for the hook (measure/band.py); measured geometry, no traced pixels'];
delete d.recipe;
const order = ['name', 'label', 'width', 'height', 'fps', 'loop', 'seed', 'note', 'plugins', 'params', 'camera', 'background', 'systems', 'post', 'display', 'source', 'derivedFrom', 'ref'];
const out = {};
for (const k of order) if (k in d) out[k] = d[k];
for (const k of Object.keys(d)) if (!(k in out)) out[k] = d[k];
fs.writeFileSync(f, JSON.stringify(out, null, 2));
console.log('ok', Object.keys(out).join(','));
