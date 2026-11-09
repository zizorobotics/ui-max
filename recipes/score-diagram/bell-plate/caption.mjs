// A plate's caption as glyphs systems (noir-line-2, 2026-11-09), from the boxes caption.py measured.
//   import { captionSystems } from '.../recipes/score-diagram/bell-plate/caption.mjs';
//   Object.assign(systems, captionSystems(JSON.parse(readFileSync('caption.json')), TEXT, { grow: -0.12 }));
// TEXT: one array per line, one entry per word: an array of its fragments as caption.py split them (['D', 'y', 'namics']),
// or { marks: '1904' } to set a word mark by mark (one character per measured mark: digits). Every count is checked
// against the measurement, so a misread line fails loudly instead of sliding words onto the wrong boxes.
// Arial is the stand-in for the plates' neo-grotesk; grow -0.12 matched the plate's caption ink on arena-50121193.
export function captionSystems(cap, text, { font = '400 28px Arial', color = '#dcdcdc', grow = 0, prefix = 't' } = {}) {
  const systems = {};
  let n = 0;
  const glyph = (t, box) => {
    systems[`${prefix}${String(++n).padStart(2, '0')}`] = { type: 'glyphs', text: t, font, box, grow, color, gamma: 'srgb' };
  };
  text.forEach((line, i) => {
    const words = cap.lines[i] && cap.lines[i].words;
    if (!words || words.length !== line.length) throw new Error(`caption line ${i}: ${words ? words.length : 0} words measured, ${line.length} written`);
    line.forEach((w, j) => {
      if (!Array.isArray(w)) {
        const chars = [...w.marks], marks = words[j].marks;
        if (marks.length !== chars.length) throw new Error(`caption line ${i} word ${j}: ${marks.length} marks measured, ${chars.length} written`);
        chars.forEach((c, k) => glyph(c, marks[k]));
        return;
      }
      const frags = words[j].frags;
      if (frags.length !== w.length) throw new Error(`caption line ${i} word ${j}: ${frags.length} fragments measured, ${w.length} written`);
      w.forEach((t, k) => glyph(t, frags[k].box));
    });
  });
  return systems;
}
