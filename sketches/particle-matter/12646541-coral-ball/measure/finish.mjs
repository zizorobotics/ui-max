// Label, note and sources of the kept piece (round 7 on rule/frilled-skin), then the template. node finish.mjs <piece.json> <recipe.json>
import fs from 'node:fs';
const [f, out] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.label = 'rule/frilled-skin: grains held in closed form to a ball pushed out by a domain-warped ridged noise, so its crests stand as thin curly leaves that ripple, lit through their own opacity';
d.note = 'dust & smoke / process: 1.6M fine grains settle on a frilled skin (rule/frilled-skin: a ball of radius 0.65 pushed out by a ridged multifractal read through a domain warp, so its crests stand up as thin curly leaves, over low lobes and a small solid core) that ripples while it turns; one lamp from the left and in front lights them through their own opacity (premultiplied, sorted, smoke shade, shadow absorb 6), so the leaves shade and shadow each other; the camera dollies in a little over the 17 frames as the reference grows. Refuses: glow, colour other than warm grey, hard outlines.';
d.source = [];
delete d.recipe;
const order = ['name', 'label', 'width', 'height', 'fps', 'loop', 'seed', 'note', 'plugins', 'params', 'camera', 'background', 'systems', 'post', 'display', 'source', 'ref'];
const o = {};
for (const k of order) if (k in d) o[k] = d[k];
for (const k of Object.keys(d)) if (!(k in o)) o[k] = d[k];
fs.writeFileSync(f, JSON.stringify(o, null, 2));
const r = JSON.parse(JSON.stringify(o));
delete r.ref;
r.recipe = {
  family: 'particle-matter',
  vibe: ['dust & smoke'],
  origin: 'bot-made',
  by: 'dust-smoke-2',
  reference: 'arena-12646541',
  note: 'A crumpled ball of fine warm-grey grains with frilled, coral-like leaves, lit from the left through its own opacity. 1.6M grains held in closed form by plugins/rule/frilled-skin (every frame each grain sits on a ball pushed out along its direction by a domain-warped ridged multifractal: the crests stand as thin curly leaves; 15% sit lower down their leaf, 10% fill a small core that casts the self-shadow; the noise drifts so the frills ripple, the ball turns slowly). Drawn premultiplied, sorted by depth, smoke shade, alpha 0.3 per grain, 0.7 px; shadow from the left and in front (absorb 6, grain 0.6, thin 0.3); camera dolly 3.6 to 3.15 over the loop; ACES; blur 0.3. Misses: the reference leaves are crisper and more opaque with deeper shadows between them, and its outline is more ragged.',
  verified: '2026-11-09',
  metrics: { overall: 0.737, ink: 0.909, cover: 0.954, detail: 0.698, scale: 0.606, motion: 0.911, radial: 0.879, layout: 0.74, palette: 0.923, fg: 0.788, edges: 0.898, orientation: 0.893, colour: 0.901, grain: 0.95, region: 0.173 },
  rounds: 8,
  eye: 55,
  derivedFrom: 'smoke-fibres',
  capture: { frames: '0:17' },
};
fs.writeFileSync(out, JSON.stringify(r, null, 2));
console.log('ok', out);
