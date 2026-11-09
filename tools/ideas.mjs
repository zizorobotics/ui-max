// The ideas index: one statement per piece of the collection, written so a bot can find design ideas by reading
// text instead of opening 389 images. A statement names the things and the move (the decision that makes a designer
// say "that's cool"), not a caption. Reader guide: collection/ideas/README.md. Writer rules: collection/ideas/WRITING.md.
//
//   node tools/ideas.mjs status                             statements written, per family
//   node tools/ideas.mjs batches                            the writing batches (family order, fixed)
//   node tools/ideas.mjs briefs <out dir> [--strips <dir>]  one markdown brief per batch for the writers
//   node tools/ideas.mjs lint [--batch N | <id> ...]        check statements against the rules (exit 1 on problems)
//   node tools/ideas.mjs build                              write INDEX.md, MOVES.md, vibes/*.md, ideas.jsonl
//   node tools/ideas.mjs review                             spread of move types and vibes, phrases repeated across statements
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IDEAS = join(ROOT, 'collection', 'ideas');
const FILE = 'idea.json';
const SIZE = 28, SLACK = 4;   // writing batches hold about SIZE pieces; a family up to SIZE + SLACK stays whole

export const VIBES = ['noir line', 'paper & ink', 'toner & grit', '1-bit & stipple', 'pixel craft', 'signal & glitch', 'dust & smoke',
  'colour bloom', 'chrome & bevel', 'flat editorial', 'op & warp', 'type as matter', 'scan & relief'];

// The move types: creative operations a designer can repeat on another subject. 1 to 3 per statement.
export const MOVES = {
  'material-swap': 'the subject is built from an unexpected material or unit (letters of smoke, a face of ASCII, a sphere of sand)',
  'scale-jump': 'a detail shown as the whole, or the huge shown tiny (a city as a circuit board, a pore as a planet)',
  'process-shows': 'the way it was made is visible and carries the image (toner, plotter path, dither pattern, die-cut template, copy loss)',
  'notation': 'a system of marks used as a picture (score, diagram, chart, map, code, instructions)',
  'repeat-shift': 'one unit repeated with a small change each time (op art, moiré, echo, stacked outlines)',
  'cut-open': 'slicing, tearing, peeling or exploding to show an inside or a layer below',
  'hard-limit': 'a strict constraint carries the style (one bit, three colours, one line, one grid, one font)',
  'wrong-use': 'a tool, format or artefact used against its purpose (test card as portrait, error as ornament, score as drawing ground)',
  'data-shape': 'numbers, a dataset or a signal turned into a form, landscape or pattern',
  'frame-break': 'the image disobeys its own space (a line field ignores the solid, flat and deep disagree, something leaves the frame)',
  'type-object': 'letters treated as objects, terrain, matter or a brush rather than as words',
  'time-trace': 'motion or time made visible as trails, streaks, stacked frames or paths',
  'grow-rule': 'a simple local rule grows the whole form (reaction-diffusion, slime mould, flocking, branching, automata)',
  'collage-clash': 'unrelated fragments, sources or eras stuck together with the seams left showing',
  'era-echo': 'the look of a dated technology or era carries the piece (demoscene, VHS, CRT, photocopy, 8-bit, Swiss modernism)',
  'single-object': 'one object staged alone in an empty or built space, lit like a product or a relic',
  'field-of-force': 'one invisible force across the whole surface made visible (flow lines, magnetism, wind, sound)',
  'hidden-image': 'an image that appears only from a distance, at an angle or out of a pattern (halftone portrait, moiré reveal)',
};

// Words that describe the writer's feelings instead of the picture. A statement that needs them has not looked yet.
export const BANNED = ['stunning', 'beautiful', 'beautifully', 'striking', 'mesmerizing', 'mesmerising', 'vibrant', 'ethereal', 'dreamy',
  'dreamlike', 'haunting', 'hauntingly', 'captivating', 'dynamic', 'intricate', 'intricately', 'elegant', 'unique', 'powerful', 'evocative',
  'whimsical', 'playful', 'mysterious', 'iconic', 'breathtaking', 'gorgeous', 'sleek', 'seamless', 'seamlessly', 'harmonious', 'harmony',
  'delicate', 'immersive', 'visceral', 'poetic', 'sublime', 'enchanting', 'otherworldly', 'futuristic', 'nostalgic', 'timeless', 'compelling',
  'innovative', 'creative', 'creatively', 'creativity', 'artistic', 'aesthetic', 'aesthetically', 'masterful', 'meticulous', 'meticulously',
  'exquisite', 'profound', 'surreal', 'abstract', 'organic', 'geometric', 'minimalist', 'minimal', 'dramatic', 'epic', 'cinematic', 'moody',
  'lush', 'complex', 'chaos', 'chaotic', 'energy', 'energetic', 'mood', 'vibe', 'vibes', 'feel', 'feels', 'evokes', 'evoke', 'evoking',
  'sense of', 'invites', 'viewer', 'viewers', 'audience', 'artist', 'artists', 'interplay', 'juxtaposition', 'juxtaposes', 'tapestry',
  'symphony', 'dance of', 'testament', 'celebrates', 'explores', 'showcases', 'captures', 'essence', 'delve', 'delves', 'reminiscent',
  'seemingly', 'as if', 'gives the impression', 'adds depth', 'visual language', 'truly', 'very', 'extremely', 'incredibly', 'highly'];

export const LIMITS = { name: 6, see: 50, move: 28, steal: 28, refuses: 10, motion: 15, palette: 12 };
const REQUIRED = ['id', 'name', 'see', 'move', 'moves', 'steal', 'refuses', 'motion', 'vibe', 'palette', 'nouns'];
const OPTIONAL = ['by', 'written'];
const MARKS = ['fav', 'bonus', 'fourth-wall'];

// Writing order: families that share a vibe sit next to each other, so a writer compares like with like.
const FAMILIES = ['line-geometry', 'fourth-wall', 'score-diagram', 'xerox-print', 'zine-flyer', 'dither-1bit', 'pixel-1bit', 'glitch-signal',
  'particle-matter', 'chroma-field', 'chrome-logo', 'editorial-poster', 'type-ascii'];

const num = (id) => +String(id).replace(/\D+/g, '') || 0;
const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const slug = (v) => v.replace(/&/g, 'and').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
const BANNED_RE = BANNED.map((w) => [w, new RegExp(`(^|[^a-z])${esc(w)}([^a-z]|$)`, 'i')]);

/** The on-target pieces of the collection, in writing order. */
export function pieces() {
  const { items } = JSON.parse(readFileSync(join(ROOT, 'collection', 'manifest.json'), 'utf8'));
  const rank = (f) => { const i = FAMILIES.indexOf(f); return i < 0 ? FAMILIES.length : i; };
  return items.filter((x) => x.family && x.family !== 'off-target')
    .sort((a, b) => rank(a.family) - rank(b.family) || a.family.localeCompare(b.family) || num(a.id) - num(b.id));
}

/** Writing batches: each family split into near-equal chunks of about SIZE, then small neighbours merged. */
export function batches(list = pieces()) {
  const chunks = [];
  for (const f of [...new Set(list.map((p) => p.family))]) {
    const xs = list.filter((p) => p.family === f);
    const k = xs.length <= SIZE + SLACK ? 1 : Math.ceil(xs.length / SIZE);
    for (let i = 0; i < k; i++) chunks.push(xs.slice(Math.round((i * xs.length) / k), Math.round(((i + 1) * xs.length) / k)));
  }
  const out = [];
  for (const c of chunks) {
    const last = out.at(-1);
    if (last && last.length + c.length <= SIZE + SLACK) last.push(...c); else out.push([...c]);
  }
  return out;
}

function readIdea(p) {
  const f = join(ROOT, p.dir, FILE);
  if (!existsSync(f)) return null;
  try { return { idea: JSON.parse(readFileSync(f, 'utf8')) }; } catch (e) { return { error: `not valid JSON: ${e.message}` }; }
}

/** Problems with one statement, as sentences a writer can act on. Empty when it follows the rules. */
export function lintIdea(idea, piece) {
  const bad = [];
  if (!idea || typeof idea !== 'object' || Array.isArray(idea)) return ['not a JSON object'];
  for (const k of REQUIRED) if (idea[k] == null || idea[k] === '' || (Array.isArray(idea[k]) && !idea[k].length)) bad.push(`missing "${k}"`);
  for (const k of Object.keys(idea)) if (!REQUIRED.includes(k) && !OPTIONAL.includes(k)) bad.push(`unknown field "${k}"`);
  if (piece && idea.id != null && idea.id !== piece.id) bad.push(`id is "${idea.id}" but the piece is "${piece.id}"`);
  for (const [k, max] of Object.entries(LIMITS)) {
    if (idea[k] == null) continue;
    if (typeof idea[k] !== 'string') bad.push(`"${k}" must be a string`);
    else if (words(idea[k]) > max) bad.push(`"${k}" has ${words(idea[k])} words (at most ${max})`);
  }
  if (typeof idea.see === 'string') {
    const i = idea.see.indexOf(':');
    if (i < 0 || words(idea.see.slice(0, i)) > 8) bad.push('"see" starts with the medium and a colon ("Scan of a printed score: ...")');
  }
  if (typeof idea.steal === 'string') {
    const first = (idea.steal.trim().split(/\s+/)[0] ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (['a', 'an', 'the', 'this', 'it', 'its', 'use', 'using', 'imagine', 'consider'].includes(first)) bad.push(`"steal" starts with a verb that does something ("${first}" is not one)`);
    if (/\bthis (image|piece|style|look|work|design)\b/i.test(idea.steal)) bad.push('"steal" points back at this image; it must work on another subject');
  }
  const list = (k, lo, hi, allowed) => {
    const v = idea[k];
    if (v == null) return;
    if (!Array.isArray(v)) { bad.push(`"${k}" must be a list`); return; }
    if (v.length < lo || v.length > hi) bad.push(`"${k}" has ${v.length} entries (${lo} to ${hi})`);
    if (allowed) for (const x of v) if (!allowed.includes(x)) bad.push(`"${k}": "${x}" is not one of: ${allowed.join(', ')}`);
    if (new Set(v).size !== v.length) bad.push(`"${k}" repeats an entry`);
  };
  list('moves', 1, 3, Object.keys(MOVES));
  list('vibe', 1, 2, VIBES);
  list('nouns', 3, 10);
  if (Array.isArray(idea.nouns)) for (const n of idea.nouns) if (typeof n !== 'string' || words(n) > 4) bad.push(`noun "${n}" is not a short noun`);
  if (piece?.kind === 'image' && typeof idea.motion === 'string' && idea.motion.trim().toLowerCase() !== 'still') bad.push('a still image has motion "still"');
  // quoted words are what the picture says, not the writer's adjectives: they are left out of the banned-word check
  const text = (['name', 'see', 'move', 'steal', 'refuses', 'motion', 'palette'].map((k) => (typeof idea[k] === 'string' ? idea[k] : '')).join(' \n ')
    + ' \n ' + (Array.isArray(idea.nouns) ? idea.nouns.join(' , ') : '')).replace(/["“][^"”\n]*["”]/g, ' ');
  for (const [w, re] of BANNED_RE) if (re.test(text)) bad.push(`banned word or phrase: "${w}"`);
  return bad;
}

function status() {
  const all = pieces(), fams = [...new Set(all.map((p) => p.family))];
  let done = 0, broken = 0;
  for (const f of fams) {
    const xs = all.filter((p) => p.family === f);
    const r = xs.map((p) => readIdea(p));
    const d = r.filter(Boolean).length, b = xs.filter((p, i) => r[i] && (r[i].error || lintIdea(r[i].idea, p).length)).length;
    done += d; broken += b;
    console.log(`${f.padEnd(18)} ${String(d).padStart(3)} / ${String(xs.length).padEnd(3)}${b ? `  ${b} with problems` : ''}`);
  }
  console.log(`${'all'.padEnd(18)} ${String(done).padStart(3)} / ${all.length}${broken ? `  ${broken} with problems` : ''}`);
}

function showBatches() {
  batches().forEach((b, i) => {
    const fams = [...new Set(b.map((p) => p.family))].map((f) => `${f} ${b.filter((p) => p.family === f).length}`).join(' + ');
    const done = b.filter((p) => existsSync(join(ROOT, p.dir, FILE))).length;
    console.log(`batch ${String(i + 1).padStart(2)}  ${String(b.length).padStart(2)} pieces  ${fams}${done ? `  (${done} written)` : ''}`);
  });
}

function briefs(outDir, stripsDir) {
  if (!outDir) throw new Error('briefs: give an output folder');
  mkdirSync(outDir, { recursive: true });
  const bs = batches();
  bs.forEach((b, i) => {
    const n = i + 1, todo = b.filter((p) => !existsSync(join(ROOT, p.dir, FILE)));
    const fams = [...new Set(b.map((p) => p.family))].join(' + ');
    const lines = [`# Ideas batch ${n} of ${bs.length}: ${fams}`, '',
      `${todo.length} pieces to write${b.length > todo.length ? ` (${b.length - todo.length} in this batch are already written; leave them)` : ''}.`,
      `Rules and examples: ${join(IDEAS, 'WRITING.md')}`, `Fields and move types: ${join(IDEAS, 'README.md')}`,
      `When every piece is written, run from the project folder: node tools/ideas.mjs lint --batch ${n}`, ''];
    for (const p of todo) {
      const look = [];
      if (p.kind === 'gif') {
        const strip = stripsDir ? join(resolve(stripsDir), `${p.id}.png`) : null;
        if (strip && existsSync(strip)) look.push(`${strip}  (strip: four frames through the loop, left to right, magenta bars between)`);
        if (p.file) look.push(`${join(ROOT, p.dir, p.file)}  (the gif itself; opens on its first frame)`);
      } else if (p.file) look.push(join(ROOT, p.dir, p.file));
      if (p.preview && p.kind !== 'gif') look.push(`${join(ROOT, p.dir, p.preview)}  (preview${p.kind === 'embed' ? ' frame of a video' : p.kind === 'link' ? ' of a web page' : ''})`);
      lines.push(`## ${p.id} · ${p.family} · ${p.kind}`,
        `- title: ${clean(p.title) || '(none)'}${p.author ? ` · by ${clean(p.author)}` : ''}`,
        ...(clean(p.description) ? [`- description: ${clean(p.description).slice(0, 300)}`] : []),
        ...look.map((l) => `- look: ${l}`),
        `- write: ${join(ROOT, p.dir, FILE)}`, '');
    }
    writeFileSync(join(outDir, `batch-${String(n).padStart(2, '0')}.md`), lines.join('\n'));
  });
  console.log(`${bs.length} briefs -> ${outDir}`);
}

function lint(args) {
  const all = pieces();
  let sel, strict = false;
  const bi = args.indexOf('--batch');
  if (bi >= 0) {
    const n = +args[bi + 1], bs = batches(all);
    if (!(n >= 1 && n <= bs.length)) throw new Error(`lint: --batch takes 1 to ${bs.length}`);
    sel = bs[n - 1]; strict = true;
  } else if (args.length) {
    const want = new Set(args);
    sel = all.filter((p) => want.has(p.id)); strict = true;
    for (const id of want) if (!sel.some((p) => p.id === id)) console.log(`${id}: not an on-target piece of the manifest`);
  } else sel = all;
  let problems = 0, checked = 0, missing = 0;
  for (const p of sel) {
    const r = readIdea(p);
    if (!r) { missing++; if (strict) { problems++; console.log(`${p.id}: no statement yet (${join(p.dir, FILE)})`); } continue; }
    checked++;
    const bad = r.error ? [r.error] : lintIdea(r.idea, p);
    for (const b of bad) console.log(`${p.id}: ${b}`);
    problems += bad.length;
  }
  console.log(`checked ${checked}${missing ? `, ${missing} not written` : ''}: ${problems ? `${problems} problems` : 'no problems'}`);
  return problems ? 1 : 0;
}

function build() {
  const all = pieces(), ok = [], bad = [];
  for (const p of all) {
    const r = readIdea(p);
    if (!r) continue;
    const problems = r.error ? [r.error] : lintIdea(r.idea, p);
    if (problems.length) bad.push(p.id); else ok.push({ p, s: r.idea });
  }
  mkdirSync(join(IDEAS, 'vibes'), { recursive: true });
  const marks = (p) => p.tags.filter((t) => MARKS.includes(t));
  const media = (p) => `${p.dir}/${p.file ?? p.preview}`;

  writeFileSync(join(IDEAS, 'ideas.jsonl'), ok.map(({ p, s }) => JSON.stringify({ ...s, family: p.family, kind: p.kind,
    title: clean(p.title), author: clean(p.author), url: p.url, media: media(p), marks: marks(p), calibration: p.calibration || null })).join('\n') + '\n');

  const line = ({ p, s }) => `- **${s.name}** · ${s.steal} \`${s.id}\`${marks(p).length ? ` ${marks(p).join(' ')}` : ''}`;
  const index = [`# Ideas index`, '',
    `${ok.length} of ${all.length} pieces, one line each: **name** · the move made reusable · id. Grouped by first vibe.`,
    `Read this file whole, then the full statements in vibes/<vibe>.md for the ones you pick; MOVES.md groups them by move type.`,
    `Marks: fav = picked as a favourite, bonus = from the bonus pack, fourth-wall = the solid and its line field disagree. Generated by node tools/ideas.mjs build.`, ''];
  for (const v of VIBES) {
    const xs = ok.filter(({ s }) => s.vibe[0] === v);
    if (!xs.length) continue;
    index.push(`## ${v} · ${xs.length}`, '', ...xs.map(line), '');
  }
  writeFileSync(join(IDEAS, 'INDEX.md'), index.join('\n'));

  const full = ({ p, s }) => [`### ${s.name} · \`${s.id}\``,
    `${p.family} · ${p.kind}${p.author ? ` · ${clean(p.author)}` : ''}${marks(p).length ? ` · ${marks(p).join(' ')}` : ''} · ${media(p)}`, '',
    `- **see** ${s.see}`, `- **move** ${s.move} *(${s.moves.join(', ')})*`, `- **steal** ${s.steal}`, `- **refuses** ${s.refuses}`,
    `- **motion** ${s.motion}`, `- **palette** ${s.palette} · **vibe** ${s.vibe.join(', ')}`, `- **nouns** ${s.nouns.join(', ')}`, ''].join('\n');
  for (const v of VIBES) {
    const first = ok.filter(({ s }) => s.vibe[0] === v), second = ok.filter(({ s }) => s.vibe[1] === v);
    const doc = [`# ${v} · ${first.length} pieces`, '', `Full statements whose first vibe is ${v}. What the vibe asks of the engine: docs/vibes.md.`, '',
      ...first.map(full)];
    if (second.length) doc.push(`## Also ${v} (second vibe)`, '', ...second.map(({ s }) => `- **${s.name}** \`${s.id}\` (first: ${s.vibe[0]})`), '');
    writeFileSync(join(IDEAS, 'vibes', `${slug(v)}.md`), doc.join('\n'));
  }

  const moves = [`# Moves`, '', `The ${Object.keys(MOVES).length} move types and every piece that uses each. A new idea often joins two moves that never met.`, ''];
  for (const [m, def] of Object.entries(MOVES)) {
    const xs = ok.filter(({ s }) => s.moves.includes(m));
    moves.push(`## ${m} · ${xs.length}`, '', def, '', ...xs.map(({ s }) => `- **${s.name}** · ${s.vibe[0]} \`${s.id}\``), '');
  }
  writeFileSync(join(IDEAS, 'MOVES.md'), moves.join('\n'));
  console.log(`built from ${ok.length} statements (${all.length - ok.length - bad.length} not written${bad.length ? `, ${bad.length} left out with problems: ${bad.join(' ')}` : ''})`);
}

// Sameness is slop too: the same three words opening half the moves, one move type on every piece. This prints the
// spread of move types and vibes, the verbs steals open with, and phrases repeated across many statements.
function review() {
  const all = pieces(), ok = [];
  for (const p of all) { const r = readIdea(p); if (r?.idea && !lintIdea(r.idea, p).length) ok.push(r.idea); }
  if (!ok.length) { console.log('no statements yet'); return; }
  const count = (xs) => Object.entries(xs.reduce((o, x) => ((o[x] = (o[x] || 0) + 1), o), {})).sort((a, b) => b[1] - a[1]);
  const pct = (n) => `${Math.round((100 * n) / ok.length)}%`;
  console.log(`${ok.length} statements`);
  console.log('\nmove types:', count(ok.flatMap((s) => s.moves)).map(([k, n]) => `${k} ${n}`).join(', '));
  console.log('first vibe:', count(ok.map((s) => s.vibe[0])).map(([k, n]) => `${k} ${n}`).join(', '));
  console.log('steal opens with:', count(ok.map((s) => s.steal.split(/\s+/)[0].toLowerCase())).slice(0, 12).map(([k, n]) => `${k} ${n}`).join(', '));
  for (const k of ['see', 'move', 'steal']) console.log(`${k} words: average ${(ok.reduce((a, s) => a + words(s[k]), 0) / ok.length).toFixed(1)}`);
  const grams = {};
  for (const s of ok) {
    const seen = new Set();
    for (const k of ['move', 'steal']) {
      const w = s[k].toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
      for (let i = 0; i + 3 <= w.length; i++) seen.add(w.slice(i, i + 3).join(' '));
    }
    for (const g of seen) grams[g] = (grams[g] || 0) + 1;
  }
  // a subject that shows up in many steals means the writers wrote for one brief instead of any brief
  const STOP = new Set(['that', 'with', 'into', 'from', 'each', 'every', 'then', 'them', 'their', 'they', 'this', 'over', 'only', 'under',
    'until', 'where', 'while', 'which', 'when', 'what', 'like', 'onto', 'through', 'across', 'page', 'make', 'draw', 'build', 'show', 'same',
    'than', 'other', 'your', 'some', 'more', 'most', 'just', 'both', 'between', 'behind', 'around', 'along', 'turn', 'turns', 'reads', 'keep',
    'leave', 'side', 'half', 'whole', 'line', 'lines', 'colour', 'black', 'white', 'down', 'back', 'once', 'there', 'part', 'parts', 'make',
    'becomes', 'become', 'until', 'after', 'before', 'about', 'without', 'single', 'small', 'large', 'flat']);
  const subjects = count(ok.flatMap((s) => [...new Set(s.steal.toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !STOP.has(w))));
  console.log('\nwords most used in steals (a trade near the top means the steals favour it):');
  console.log('  ' + subjects.slice(0, 20).map(([k, n]) => `${k} ${n}`).join(', '));
  const common = Object.entries(grams).filter(([, n]) => n >= Math.max(4, ok.length * 0.04)).sort((a, b) => b[1] - a[1]).slice(0, 20);
  console.log('\nphrases repeated across statements (move and steal):');
  for (const [g, n] of common) console.log(`  ${String(n).padStart(3)} ${pct(n).padStart(4)}  "${g}"`);
  if (!common.length) console.log('  none above the threshold');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...args] = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
  if (cmd === 'status') status();
  else if (cmd === 'batches') showBatches();
  else if (cmd === 'briefs') briefs(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--strips'), opt('strips'));
  else if (cmd === 'lint') process.exitCode = lint(args);
  else if (cmd === 'build') build();
  else if (cmd === 'review') review();
  else { console.log('usage: node tools/ideas.mjs status | batches | briefs <dir> [--strips <dir>] | lint [--batch N | <id> ...] | build | review'); process.exitCode = 1; }
}
