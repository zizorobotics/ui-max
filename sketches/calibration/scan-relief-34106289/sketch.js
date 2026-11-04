// A document whose shader layers keep their WGSL in files next to it ("fs": "file:lace.wgsl"): JSON has no
// multi-line strings, so the files are read in before the document runs.
import { runDocument } from '../../../lib/engine/document.js';

const here = (f) => new URL(f, import.meta.url);
const doc = await (await fetch(here('piece.json'))).json();
for (const sys of Object.values(doc.systems ?? {})) {
  for (const k of ['fs', 'extra']) if (typeof sys[k] === 'string' && sys[k].startsWith('file:')) sys[k] = await (await fetch(here(sys[k].slice(5)))).text();
}
runDocument(doc);
