// Label, note and sources of the kept piece. node finish.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.label = 'rule/let-go: grains leave a held spark shell one by one by a rising share and fly off along its spin, so its bright patches turn into sprinkler nozzles that draw the arms';
d.note = 'dust & smoke / process: a shell of glowing gold sparks held to an ellipsoid that drifts along a measured path; it turns about the vertical, then wrings about the view axis on a flat rotation curve (the inside turns faster, so the dark swirls of its birth noise wind into a spiral); rule/let-go lets grains go from it: a rising share of the brightest patches flies off along the spin as bigger, brighter sparks (the arms), the left flank peels off as a sheet flung up and round the ball (the crescent) and is gathered back by a second morph, and late sparks drip from the underside under gravity (the tail). Refuses: lit or shadowed smoke, a second colour, hard edges.';
d.source = ['reference: the ball centre path and its size read off the bright core per frame (measure/track.py), and its brightness level per frame (measure/lumas.py); measured values, no traced content'];
const order = ['name', 'label', 'width', 'height', 'fps', 'loop', 'seed', 'note', 'plugins', 'params', 'camera', 'background', 'systems', 'post', 'display', 'source', 'ref'];
const out = {};
for (const k of order) if (k in d) out[k] = d[k];
for (const k of Object.keys(d)) if (!(k in out)) out[k] = d[k];
fs.writeFileSync(f, JSON.stringify(out, null, 2));
console.log('ok', Object.keys(out).join(','));
