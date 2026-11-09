// Set piece params from the command line without a dollar sign in the shell:
//   node sketches/dither-1bit/205264-grain-screen/measure/setp.mjs amp1=4 fx2=0.08 new.vy=42
// "name=value" changes a param's value; "new.name=value" adds a param (min/max around it) and wires it into the shader system.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '..', 'piece.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
const sys = Object.values(doc.systems).find((s) => s.type === 'shader');
for (const arg of process.argv.slice(2)) {
  const [k, v] = arg.split('=');
  const num = Number(v);
  if (k.startsWith('new.')) {
    const name = k.slice(4);
    doc.params[name] = { value: num, min: Math.min(0, num * 4), max: Math.max(1, num * 4), step: 0.001 };
    sys.params[name] = String.fromCharCode(36) + name;
  } else {
    if (!doc.params[k]) throw new Error('no param ' + k);
    doc.params[k].value = num;
  }
}
fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n');
console.log(Object.entries(doc.params).map(([k, p]) => k + '=' + p.value).join(' '));
