// Writes one small chrome piece per popular area and language (tags/<area>-<lang>/): the wordmark's letters with the
// area's name, no floor, on the key colour, swinging on a 1 s loop at 20 fps. The packer crops each to its ink, so the
// picture width here only has to be generous.   node projects/yascuts-v1/pieces/tags/build.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const AREAS = {
  salmiya: { en: 'SALMIYA', ar: 'السالمية' },
  hawally: { en: 'HAWALLY', ar: 'حولي' },
  kuwait_city: { en: 'KUWAIT CITY', ar: 'مدينة الكويت' },
  farwaniya: { en: 'FARWANIYA', ar: 'الفروانية' },
  jabriya: { en: 'JABRIYA', ar: 'الجابرية' },
  mishref: { en: 'MISHREF', ar: 'مشرف' },
};
const PALETTE = ['#000000', '#0d0d0d', '#111315', '#1a1a1a', '#2b2b2b', '#3d3d3d', '#4f4f4f', '#6d6d6d', '#888888', '#b0b0b0', '#d1d1d1', '#e8e8e8', '#f5f5f5', '#ffffff',
  '#1c1402', '#312303', '#463304', '#5e4405', '#745407', '#8b6508', '#a1750a', '#b8860b', '#d4a012', '#e9b022', '#ffc033', '#ffd066', '#f1c37a', '#ffe099', '#fff0cc', '#fff9eb', '#ff00ff'];

const even = (n) => 2 * Math.ceil(n / 2);
// the Arabic names come as mask pictures (masks.mjs writes them and their sizes, 4x the tag's pixels)
const MASKS = existsSync(join(here, 'masks.json')) ? JSON.parse(readFileSync(join(here, 'masks.json'), 'utf8')) : {};
const names = [];
for (const [key, label] of Object.entries(AREAS)) {
  for (const lang of ['en', 'ar']) {
    const text = label[lang];
    const name = `${key}-${lang}`;
    const dir = join(here, name);
    mkdirSync(dir, { recursive: true });
    const width = even(Math.min(1024, 110 + text.length * (lang === 'en' ? 54 : 62)));
    const doc = {
      name: `yascuts-tag-${name}`,
      note: `The popular-area tag "${text}": chrome letters in the wordmark's make, swinging on a 1 s loop at 20 fps; magenta is the key colour.`,
      width, height: 96, fps: 20, loop: 20, seed: 1, pixelated: true,
      background: '#ff00ff',
      // a long lens: the 96 px of height show 1.25 world units, so every tag's letters are the same size
      camera: { fov: 8, keys: [{ t: 0, position: [0, 0, 8.94], target: [0, 0, 0] }] },
      systems: {
        tag: {
          type: 'text3d', text,
          font: lang === 'en' ? 'condensed 700 200px Bahnschrift' : '700 200px "Segoe UI"',
          letterSpacing: lang === 'en' ? 18 : 0,
          size: lang === 'en' ? 1.02 : 0.9,
          position: [0, 0, 0],
          rotate: [0, { driver: 'lfo', wave: 'sine', base: -14, amp: 7, cycles: 1 }, 0],
          depth: 0.3, bevel: 0.012, bevelShape: 'round',
          material: { albedo: '#FFC033', metallic: 1, roughness: 0.04 },
          side: { albedo: '#8B6508', metallic: 0.4, roughness: 0.5 },
          env: { preset: 'black', sharp: 1, horizon: 0,
            stops: [[-90, '#312303'], [-30, '#8B6508'], [-0.01, '#D4A012'], [0, '#FFF9EB'], [1.2, '#E8E8E8'], [2.6, '#B0B0B0'], [4.5, '#4f4f4f'], [90, '#1a1a1a']] },
          lights: [{ pos: [-6, 6, 10], color: [1, 0.96, 0.88], intensity: 260, radius: 0.6 }],
          ambient: [0.02, 0.018, 0.012], reflections: 1, ao: true, shadows: 'none', background: 'transparent',
        },
      },
      post: [['amiga', { colors: PALETTE, dither: 'bayer4', spread: 0.45, cell: 2 }]],
      display: { tonemap: 'none', exposure: 1, dither: 0 },
      project: 'yascuts-v1', vibes: ['chrome & bevel'],
    };
    if (lang === 'ar') {
      const mask = MASKS[key];
      if (!mask) { console.log(`${name}: no mask yet (run masks.mjs first), skipped`); continue; }
      doc.width = mask.width / 4;
      doc.images = { word: 'mask.png' };
      const t = doc.systems.tag;
      delete t.text; delete t.font; delete t.letterSpacing;
      Object.assign(t, { mask: '@word', channel: 'luma', smooth: 2, size: 1.25 });
    }
    writeFileSync(join(dir, 'piece.json'), JSON.stringify(doc) + '\n');
    writeFileSync(join(dir, 'sketch.js'), `// yascuts-tag-${name}: written by tags/build.mjs\nimport { runDocumentAt } from '../../../../../lib/engine/document.js';\nrunDocumentAt(new URL('piece.json', import.meta.url));\n`);
    writeFileSync(join(dir, 'index.html'), '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>sketch</title>\n</head>\n<body>\n<script type="module" src="sketch.js"></script>\n</body>\n</html>\n');
    names.push(name);
  }
}
console.log(`${names.length} tags: ${names.join(' ')}`);
