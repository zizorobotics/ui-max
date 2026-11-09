// Set piece params without a dollar sign in the shell:
//   node sketches/fourth-wall/549724-striped-knot/measure/setp.mjs ring=65 tube=46.5
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '..', 'piece.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const arg of process.argv.slice(2)) {
  const [k, v] = arg.split('=');
  if (!doc.params[k]) throw new Error('no param ' + k);
  doc.params[k].value = Number(v);
}
fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n');
console.log(Object.entries(doc.params).map(([k, p]) => k + '=' + p.value).join(' '));
