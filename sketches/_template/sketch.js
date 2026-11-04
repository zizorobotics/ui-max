// A piece from a document: the systems, rules and finishing live in piece.json as data, so the next version is an edit
// of a value, not a rewrite. "file:x.wgsl" strings in piece.json load from this folder (long shaders in their own files).
// Start a new piece with `node tools/recipes.mjs new <recipe> sketches/<family>/<id>-<name>`: it writes this file with the
// right import depth (a piece one folder deeper than this template needs '../../../lib/…').
// For anything the vocabulary lacks, write a code piece instead (see sketches/demo/particle-field/sketch.js).
import { runDocumentAt } from '../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
