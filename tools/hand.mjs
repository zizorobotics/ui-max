// A captured hand, written back: the bot's loop for handwriting. No GPU (python draws and scores on the CPU).
//   node tools/hand.mjs check <hand.json> [--sheet side.png] [--movement json] [--seed 1]
//       write every line the hand was captured from back into its word boxes with the hand, and score the copy against
//       the picture (tools/hand.py score: recall, precision, F per line); --sheet draws picture and copy overlaid
//   node tools/hand.mjs write <hand.json> --out paths.json [--movement json] [--seed 1]
//       the same paths, for a look or another tool (page px, [x, y, pressure] points, the hand's pen width)
//   node tools/hand.mjs specimen <hand.json> --out specimen.png [--text "..."] [--size 40] [--movement json]
//       the hand writing a text and every letter it holds (captured letters dark, fallbacks from its base style grey)
// The hand's own word boxes and pen come from capture (tools/hand.py capture … --out hand.json).
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeText } from '../lib/engine/lettering.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const [cmd, file] = args;
if (!['check', 'write', 'specimen'].includes(cmd) || !file) {
  console.error('usage: node tools/hand.mjs check|write|specimen <hand.json> [--out file] [--sheet file] [--text "..."] [--movement json] [--seed 1]');
  process.exit(1);
}
const handText = readFileSync(file, 'utf8');
const hand = JSON.parse(handText);
const movement = opt('movement') ? JSON.parse(opt('movement')) : undefined;
const seed = +opt('seed', 1);
const pen = hand.pen?.px ?? 1;

// a python with numpy, scipy and PIL (PYTHON=... picks one)
function python(argv) {
  for (const cmd of [process.env.PYTHON, 'python', 'python3', 'py'].filter(Boolean)) {
    const r = spawnSync(cmd, argv, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    if (r.error?.code === 'ENOENT') continue;
    return r;
  }
  throw new Error('hand.mjs: no python found (set PYTHON=<path>)');
}

// every captured line, word by word: side to side on its measured box, on its baseline at its line's cap height and
// slant; each path knows its line. A word with a letter neither the hand nor its base style has (a hand's own 少 written
// by the bare base style) is left out and counted
export function writeBack(h, text, { seed = 1, movement } = {}) {
  const paths = [];
  let k = 0, skipped = 0;
  (h.from?.lines ?? []).forEach((line, L) => {
    for (const w of line.words) {
      const o = { text: w.text, hand: text, box: w.box, boxFit: 'width', at: [w.box[0], w.baseline], size: line.cap, seed: seed * 1000 + k++, slant: line.slant };
      if (movement !== undefined) o.movement = movement;
      let written;
      try { written = writeText(o, { pen, tolerance: 0.15 }); } catch (e) { if (!/no letter for/.test(e.message)) throw e; skipped++; continue; }
      for (const p of written.paths) paths.push({ points: p.points, width: pen, line: L });
    }
  });
  return { paths, skipped };
}

// write the copy, score it against the picture (python), → the score's output
function scoreCopy(text, sheet) {
  const { paths, skipped } = writeBack(JSON.parse(text), text, { seed, movement });
  const out = join(mkdtempSync(join(tmpdir(), 'hand-')), 'paths.json');
  writeFileSync(out, JSON.stringify({ paths, pen }));
  const lines = (hand.from?.lines ?? []).flatMap((l) => ['--line', `${l.box.join(',')}:${l.cap}|${l.text}`]);
  const r = python(['tools/hand.py', 'score', hand.from.ref, out, ...lines, '--pen', String(pen), ...(sheet ? ['--sheet', resolve(sheet)] : [])]);
  if (r.status) { process.stderr.write(r.stderr); process.exit(r.status); }
  return skipped ? r.stdout.replace(/\n$/, '') + ` (${skipped} word${skipped > 1 ? 's' : ''} it cannot write left out)\n` : r.stdout;
}

if (cmd === 'write') {
  const { paths } = writeBack(hand, handText, { seed, movement });
  const out = resolve(opt('out', 'hand-paths.json'));
  writeFileSync(out, JSON.stringify({ paths, pen }));
  console.log(`wrote ${out}: ${paths.length} strokes`);
} else if (cmd === 'check') {
  const sheet = opt('sheet');
  process.stdout.write(scoreCopy(handText, sheet));
  if (sheet) console.log(`sheet: ${resolve(sheet)}`);
  // the same lines with each letter's most typical instance only, and in the hand's base style set to its measures
  // only (no captured letter): what the variation costs and what the letters add
  const typical = JSON.stringify({ ...hand, letters: Object.fromEntries(Object.entries(hand.letters).map(([ch, l]) => [ch, l.slice(0, 1)])) });
  const bare = JSON.stringify({ ...hand, letters: {} });
  console.log(`each letter's most typical instance only: ${scoreCopy(typical, null).trim().split('\n').pop().replace(/^all: /, '')}`);
  console.log(`without its letters (the ${hand.base ?? 'hand'} style at the same measures): ${scoreCopy(bare, null).trim().split('\n').pop().replace(/^all: /, '')}`);
} else {
  // the specimen: a text, then the letters the hand holds (grey: written by its base style)
  const size = +opt('size', 40), text = opt('text', 'the quick brown fox jumps over the lazy dog\nThe Quick Brown Fox 0123456789');
  const paths = [];
  const add = (o, grey) => { for (const p of writeText({ hand: handText, seed, ...(movement !== undefined ? { movement } : {}), ...o }, { pen: pen * size / (hand.from?.lines?.[0]?.cap ?? size), tolerance: 0.15 }).paths) paths.push({ points: p.points, width: pen * size / (hand.from?.lines?.[0]?.cap ?? size), grey }); };
  let y = size * 1.4;
  for (const line of text.split('\n')) { add({ text: line, at: [size * 0.5, y], size }, false); y += size * 1.9; }
  const held = Object.keys(hand.letters ?? {}).join('');
  const all = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let x = size * 0.5;
  for (const ch of all) {
    if (x > size * 26) { x = size * 0.5; y += size * 1.9; }
    add({ text: ch, at: [x, y], size }, !held.includes(ch));
    x += size * 0.95;
  }
  const W = Math.ceil(size * 28), H = Math.ceil(y + size);
  const tmp = join(mkdtempSync(join(tmpdir(), 'hand-')), 'specimen.json');
  writeFileSync(tmp, JSON.stringify({ paths: paths.filter((p) => !p.grey), size: [W, H] }));
  const tmpGrey = tmp.replace('specimen.json', 'grey.json');
  writeFileSync(tmpGrey, JSON.stringify({ paths: paths.filter((p) => p.grey), size: [W, H] }));
  const out = resolve(opt('out', 'hand-specimen.png'));
  const r = python(['tools/hand.py', 'render', tmp, out, '--ink', hand.pen?.ink ?? '#141414', '--paper', hand.pen?.paper ?? '#ffffff', '--under', tmpGrey]);
  process.stdout.write(r.stdout);
  if (r.status) { process.stderr.write(r.stderr); process.exit(r.status); }
}
