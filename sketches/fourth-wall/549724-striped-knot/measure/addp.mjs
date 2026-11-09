// Add a param to the piece and wire it into the shader system (no dollar sign in the shell):
//   node sketches/fourth-wall/549724-striped-knot/measure/addp.mjs off 0.52 -1 1
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '..', 'piece.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
const [name, value, min, max] = process.argv.slice(2);
doc.params[name] = { value: Number(value), min: Number(min), max: Number(max), step: 0.001 };
doc.systems.knot.params[name] = String.fromCharCode(36) + name;
fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n');
console.log('added', name, doc.params[name], doc.systems.knot.params[name]);
