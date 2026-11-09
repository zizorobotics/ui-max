// Set piece params without a dollar sign in the shell:
//   node sketches/line-geometry/2185654-slat-currents/measure/setp.mjs turn=160 axis=90 f=0.0067 pen=1.7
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
