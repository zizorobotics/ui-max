// lib/engine/lettering.js and the strokes `text` generator, on the CPU: every letter writes, the box fit puts the ink on
// the box, seeds decide the hand, the lowercase lines move with the style, accents, music signs, clefs on staves and
// formulas that read the letter. node --test tests/unit/lettering.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeText, listLetters, LETTER_STYLES, SIGN_NAMES } from '../../lib/engine/lettering.js';
import { generate, buildStrokeGeometry, computeMotion } from '../../lib/engine/strokes.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
// the bounding box of a set of paths' centre lines
const bbox = (paths) => {
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of paths) for (const q of p.points) b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])];
  return b;
};

test('lettering: every letter, digit, sign and accent writes in every style, inside its line', () => {
  const { letters, signChars } = listLetters();
  for (const style of Object.keys(LETTER_STYLES)) {
    for (const ch of [...letters, ...signChars]) {
      const w = writeText({ text: ch, style, size: 10, at: [0, 0] });
      assert.ok(w.paths.length > 0, `${style} "${ch}" writes`);
      for (const p of w.paths) {
        assert.ok(p.points.length >= 2 && p.points.every((q) => q.length === 3 && q.every(Number.isFinite)), `${style} "${ch}": points [x, y, pressure]`);
        assert.ok(p.points.every((q) => q[1] > -20 && q[1] < 8 && q[2] > 0), `${style} "${ch}": within the line (y ${bbox([p]).map((v) => v.toFixed(1))})`);
      }
    }
  }
  assert.ok(writeText({ text: 'Ça été très déjà, Ñandú, Ångström', size: 10 }).paths.length > 40, 'accented letters');
  assert.throws(() => writeText({ text: 'λ' }), /no letter for "λ" \(U\+03BB\); written: 0123456789ABC/);
  assert.throws(() => writeText({ text: '{oboe}' }), /unknown sign "\{oboe\}" \(signs: \{treble\}/);
  assert.throws(() => writeText({ text: 'A', style: 'gothic' }), /style must be architect, hand, dynamics/);
  assert.throws(() => writeText({ text: 'A', box: [10, 10, 5, 20] }), /box must be \[x0, y0, x1, y1\]/);
  assert.throws(() => writeText({ text: 'A', jitter: { lean: 2 } }), /jitter\.lean: takes numbers for size, baseline, rotate, slant, spacing, wobble/);
});

test('lettering: size is the cap height and at the first baseline; lines, align, letterSpacing', () => {
  const H = writeText({ text: 'H', size: 20, at: [100, 50], jitter: 0, pressure: 0 });
  const b = bbox(H.paths);
  assert.ok(near(b[1], 30, 1e-9) && near(b[3], 50, 1e-9), `H from the cap line 30 to the baseline 50: ${b[1]}..${b[3]}`);
  assert.ok(near(b[0], 100, 1e-9), 'the ink starts at x');
  const two = writeText({ text: 'H\nH', size: 20, at: [0, 50], jitter: 0, lineHeight: 2 });
  assert.ok(near(bbox(two.paths)[3], 90, 1e-9) && two.lines === 2, 'the second line 2 × size lower');
  const c = writeText({ text: 'HH', size: 20, at: [100, 50], align: 'center', jitter: 0 }), cb = bbox(c.paths);
  assert.ok(near((cb[0] + cb[2]) / 2, 100, 1e-9), `centred on x: ${cb[0]}..${cb[2]}`);
  const r = writeText({ text: 'HH', size: 20, at: [100, 50], align: 'right', jitter: 0 });
  assert.ok(near(bbox(r.paths)[2], 100, 1e-9), 'right-aligned: the ink ends at x');
  const tight = bbox(writeText({ text: 'HH', size: 20, jitter: 0 }).paths), loose = bbox(writeText({ text: 'HH', size: 20, jitter: 0, letterSpacing: 7 }).paths);
  assert.ok(near(loose[2] - tight[2], 7, 1e-9), 'letterSpacing adds px between letters');
});

test('lettering: a box puts the written ink (the centre line ± the pen) exactly on it, stretched or by its height', () => {
  for (const [text, style, pen, box] of [['IMAGINARY LANDSCAPE NO. 3', 'architect', 0.6, [73.3, 100.7, 183.3, 107.3]], ['John Cage', 'hand', 1.4, [61.7, 236.7, 96.7, 245]],
    ['(moist)', 'architect', 2.3, [10, 10, 60, 30]], ['sfz', 'dynamics', 1, [0, 0, 30, 12]]]) {
    const w = writeText({ text, style, box, seed: 3 }, { pen });
    assert.ok(w.ink.every((v, k) => near(v, box[k], 1e-6)), `${text}: ink ${w.ink.map((v) => v.toFixed(4))} on ${box}`);
    // check against the points themselves: the outermost centre line plus its own radius
    let e = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of w.paths) for (const [x, y, pr] of p.points) { const r = 0.5 * pen * pr; e = [Math.min(e[0], x - r), Math.min(e[1], y - r), Math.max(e[2], x + r), Math.max(e[3], y + r)]; }
    assert.ok(e.every((v, k) => near(v, box[k], 1e-6)), `${text}: points ± pen ${e.map((v) => v.toFixed(4))}`);
  }
  const h = writeText({ text: 'HELLO', box: [0, 0, 200, 20], boxFit: 'height', align: 'center', jitter: 0 }, { pen: 1 });
  assert.ok(near(h.ink[1], 0, 1e-6) && near(h.ink[3], 20, 1e-6) && near((h.ink[0] + h.ink[2]) / 2, 100, 1e-6) && h.ink[2] - h.ink[0] < 150, `boxFit height keeps the letters' width, centred: ${h.ink.map((v) => v.toFixed(2))}`);
  assert.ok(near(h.scale[0], h.scale[1], 1e-12), 'boxFit height scales x and y alike');
  const turned = writeText({ text: 'AIR', box: [10, 10, 40, 20], angle: 45, jitter: 0 }, { pen: 1 });
  const c = [(turned.ink[0] + turned.ink[2]) / 2, (turned.ink[1] + turned.ink[3]) / 2], tb = bbox(turned.paths);
  assert.ok(near(c[0], 25, 1e-6) && near(c[1], 15, 1e-6) && tb[3] - tb[1] > 15, 'angle turns the fitted block about the box centre');
});

test('lettering: the hand is seeded (same seed, same letters; another seed, another hand; jitter 0 is mechanical)', () => {
  const a = writeText({ text: 'Written by hand', style: 'hand', seed: 7, size: 20 }), b = writeText({ text: 'Written by hand', style: 'hand', seed: 7, size: 20 });
  assert.deepEqual(a, b, 'deterministic');
  const c = writeText({ text: 'Written by hand', style: 'hand', seed: 8, size: 20 });
  assert.notDeepEqual(a.paths.map((p) => p.points), c.paths.map((p) => p.points), 'another seed moves the letters');
  // two As side by side: identical shapes with jitter 0 (one a shifted copy of the other), different with the hand's
  const pair = (j) => { const w = writeText({ text: 'AA', style: 'hand', size: 20, jitter: j, seed: 2 }); const n = w.paths.length / 2; return [w.paths.slice(0, n), w.paths.slice(n)]; };
  const [m1, m2] = pair(0), dx = m2[0].points[0][0] - m1[0].points[0][0];
  assert.ok(m1.every((p, k) => p.points.every((q, i) => near(m2[k].points[i][0] - q[0], dx, 1e-9) && near(m2[k].points[i][1], q[1], 1e-9))), 'jitter 0: the second A is the first moved');
  const [h1, h2] = pair(1);
  let diff = 0; h1.forEach((p, k) => p.points.forEach((q, i) => { const r = h2[k].points[i]; if (r) diff = Math.max(diff, Math.abs(r[1] - q[1])); }));
  assert.ok(diff > 0.05, `the hand never draws the same A twice (${diff.toFixed(3)} px apart)`);
  const generated = generate({ shape: 'text', text: 'abc', style: 'hand', seed: 4 }), again = generate({ shape: 'text', text: 'abc', style: 'hand', seed: 4 });
  assert.deepEqual(generated, again, 'the generator is deterministic too');
});

test('lettering: the lowercase lines follow the style; slant leans the stems; serifs cross the stem ends', () => {
  const xh = (style) => { const w = writeText({ text: 'x', style, size: 100, jitter: 0, slant: 0 }); return bbox(w.paths)[3] - bbox(w.paths)[1]; };
  assert.ok(near(xh('architect'), 60, 1e-6) && near(xh('hand'), 55, 1e-6), `x-height 0.6 / 0.55 of the cap: ${xh('architect')}, ${xh('hand')}`);
  assert.ok(near(bbox(writeText({ text: 'x', size: 100, jitter: 0, xHeight: 0.5 }).paths)[1], -50, 1e-6), 'xHeight overrides the style');
  const desc = bbox(writeText({ text: 'p', size: 100, jitter: 0 }).paths)[3];
  assert.ok(near(desc, 35, 1e-6), `descender 0.35 of the cap below the baseline: ${desc}`);
  const I = writeText({ text: 'I', size: 100, jitter: 0, slant: 10 }).paths[0].points;
  assert.ok(near(I[0][0] - I[I.length - 1][0], 100 * Math.tan(10 * Math.PI / 180), 1e-6), 'slant 10°: the top moves right by tan(10°) × the height');
  const plain = writeText({ text: 'I', size: 100, jitter: 0 }).paths.length, serifed = writeText({ text: 'I', size: 100, jitter: 0, serif: true }).paths;
  assert.equal(serifed.length, plain + 2, 'I gets a serif at the cap line and the baseline');
  assert.ok(serifed.slice(1).every((p) => near(p.points[0][1], p.points.at(-1)[1], 1e-9) && near(Math.abs(p.points.at(-1)[0] - p.points[0][0]), 18, 1e-6)), 'serifs are horizontal, 0.18 of the cap across');
  assert.equal(writeText({ text: 'O', serif: true, jitter: 0 }).paths.length, 1, 'an O has no stem ends');
  // accents: é's acute above its x-height, í's dot gone
  const e = writeText({ text: 'é', size: 100, jitter: 0 }).paths, acute = e[e.length - 1].points;
  assert.ok(Math.max(...acute.map((q) => q[1])) < -60 && near(acute[0][0] + 12, acute.at(-1)[0], 1e-6), `the acute sits above the x-height, rising to the right (${acute[0].map((v) => v.toFixed(1))} → ${acute.at(-1).map((v) => v.toFixed(1))})`);
  assert.equal(writeText({ text: 'í', jitter: 0 }).paths.length, writeText({ text: 'ı', jitter: 0 }).paths.length + 1, 'í: a dotless i and the accent');
});

test('lettering: pressure lands and lifts lighter; a broad nib writes by direction; dots are the pen pressed', () => {
  const [stem] = writeText({ text: 'I', size: 50, jitter: 0, pressure: 0.3 }).paths;
  const pr = stem.points.map((q) => q[2]);
  assert.ok(near(pr[0], 0.7, 1e-9) && near(pr[pr.length - 1], 0.7, 1e-9), `ends 0.7: ${pr[0]}, ${pr[pr.length - 1]}`);
  const flat = writeText({ text: 'I', size: 50, jitter: 0, pressure: 0 }).paths[0].points;
  assert.ok(flat.every((q) => near(q[2], 1, 1e-9)), 'pressure 0: an even technical pen');
  const nib = (ch) => writeText({ text: ch, size: 50, jitter: 0, pressure: 0, nib: { angle: -30, contrast: 0.8 } }).paths[0].points[0][2];
  assert.ok(near(nib('|'), 0.2 + 0.8 * Math.sin(120 * Math.PI / 180), 1e-9) && near(nib('-'), 0.2 + 0.8 * 0.5, 1e-9), `nib: | ${nib('|').toFixed(3)}, - ${nib('-').toFixed(3)}`);
  const dot = writeText({ text: '.', jitter: 0 }).paths[0];
  assert.ok(dot.points.length === 2 && near(dot.points[0][0], dot.points[1][0]) && dot.style.cap === 'round' && near(dot.points[0][2], 1.25, 1e-9), 'a dot: one place, round, 1.25 × the pen');
});

test('lettering: music signs sit on the staff grid; clefs open every staff and the notes start after them', () => {
  assert.deepEqual(SIGN_NAMES, ['treble', 'bass', 'percussion', 'sharp', 'flat', 'natural']);
  const tb = bbox(writeText({ text: '{treble}', size: 40, at: [0, 40], jitter: 0 }).paths);   // the staff: top line y 0, bottom line 40
  assert.ok(tb[1] < -12 && tb[3] > 52 && tb[1] > -22 && tb[3] < 62, `the treble clef reaches past both ends of the staff: ${tb[1].toFixed(1)}..${tb[3].toFixed(1)}`);
  const bb = bbox(writeText({ text: '𝄢', size: 40, at: [0, 40], jitter: 0 }).paths);
  assert.ok(bb[1] > -3 && bb[3] < 42, `the bass clef stays on the staff: ${bb[1].toFixed(1)}..${bb[3].toFixed(1)}`);
  const staff = { shape: 'staff', rect: [10, 20, 300, 16], measures: 4 };
  const plain = generate(staff), withClef = generate({ ...staff, clef: 'treble' });
  assert.ok(withClef.length > plain.length && withClef.slice(plain.length).every((p) => p.style.width > 1 && p.points.every((q) => q[0] >= 10 && q[0] < 10 + 3.2 * 4)), 'the clef at the staff\'s start, in its own weight');
  const perc = generate({ ...staff, clef: 'percussion' }).slice(plain.length);
  assert.ok(perc.length === 2 && perc.every((p) => near(p.points[0][1], 24, 1e-9) && near(p.points[1][1], 32, 1e-9) && p.style.cap === 'butt'), 'percussion: two bars from the second line to the fourth');
  assert.throws(() => generate({ ...staff, clef: 'alto' }), /clef must be treble, bass or percussion/);
  // the first measure's notes move in past the clef
  const firstHead = (clef) => generate({ shape: 'notes', rect: [10, 20, 300, 16], measures: 4, music: 'q q q q', clef }).find((p) => p.dot)?.points[0][0];
  assert.ok(firstHead('treble') - firstHead(null) > 3 * 4 - 1e-9, `the first head moves past the clef: ${firstHead(null).toFixed(1)} → ${firstHead('treble').toFixed(1)}`);
  const sharp = bbox(writeText({ text: '♯', size: 40, at: [0, 40], jitter: 0 }).paths);
  assert.ok(near((sharp[1] + sharp[3]) / 2, 20, 2), 'an accidental is centred on its line (the middle of the grid)');
});

test('lettering: each stroke is an element that turns about its letter; formulas read letter, letters, line, lines', () => {
  const g = buildStrokeGeometry({ generate: [{ shape: 'text', text: 'AB\nC', size: 20, jitter: 0 }], width: 1 });
  const els = g.elements;
  assert.ok(els.every((e) => e.vars && e.vars.letters === 3 && e.vars.lines === 2), 'every stroke knows the count of letters and lines');
  assert.deepEqual([...new Set(els.map((e) => e.vars.letter))], [0, 1, 2]);
  assert.ok(els.filter((e) => e.vars.letter === 0).every((e, _, a) => near(e.pivot[0], a[0].pivot[0]) && near(e.pivot[1], a[0].pivot[1])), 'the strokes of one letter share its middle as their pivot');
  const f = new Float32Array(64 + els.length * 20);
  computeMotion(f, els, { generate: [{ shape: 'text' }], each: { offset: [0, '=10 * letter + 100 * line'] } });
  const dy = (e) => f[64 + e * 20 + 7];   // the second row's translation
  els.forEach((e, k) => assert.ok(near(dy(k), 10 * e.vars.letter + 100 * e.vars.line, 1e-4), `stroke ${k} of letter ${e.vars.letter}: ${dy(k)}`));
  assert.throws(() => computeMotion(new Float32Array(64 + 20 * els.length), els, { each: { offset: [0, '=word'] } }), /unknown name "word" \(i, n, .*letter, letters, line, lines/);
  // a code piece's function sees them in its row
  const f2 = new Float32Array(64 + els.length * 20);
  computeMotion(f2, els, { each: { opacity: (i, n, t, row) => row.letter / 4 } });
  assert.ok(near(f2[64 + (els.length - 1) * 20 + 13], 0.5, 1e-6), 'functions read row.letter');
});
