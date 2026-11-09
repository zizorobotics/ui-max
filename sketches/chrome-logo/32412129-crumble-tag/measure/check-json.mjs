// Parse every JSON file this shift wrote (results, pieces, templates) and flag a byte-order mark.
//   node sketches/chrome-logo/32412129-crumble-tag/measure/check-json.mjs
import { readFileSync } from 'node:fs';
const files = [
  'research/build/results/arena-32412096.json', 'research/build/results/arena-32412053.json', 'research/build/results/arena-32412129.json',
  'sketches/chrome-logo/32412096-ice-board/piece.json', 'sketches/chrome-logo/32412053-salmon-seal/piece.json', 'sketches/chrome-logo/32412129-crumble-tag/piece.json',
  'recipes/chrome-logo/ice-board.json', 'recipes/chrome-logo/salmon-seal.json', 'recipes/chrome-logo/crumble-tag.json',
];
const BOM = String.fromCharCode(0xfeff);
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  try { const j = JSON.parse(s); console.log('ok ', f, s.startsWith(BOM) ? 'BOM!' : '', j.label ? 'label: ' + j.label.slice(0, 60) : ''); }
  catch (e) { console.log('BAD', f, e.message); }
}
