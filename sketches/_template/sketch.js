// A piece from a document: the systems, rules and finishing live in piece.json as data, so the next
// version is an edit of a value, not a rewrite. For anything the vocabulary lacks, write a code piece
// instead (see sketches/demo/particle-field/sketch.js) or add a rule to lib/engine/rules.js.
import { runDocument } from '../../lib/engine/document.js';

const doc = await (await fetch(new URL('piece.json', import.meta.url))).json();
runDocument(doc);
