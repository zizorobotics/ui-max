// Slime mould, as a document: agents sense their own trail three ways ahead, turn to the strongest and
// deposit where they walk; the trail diffuses and decays. Every number is a path in piece.json.
import { runDocument } from '../../../lib/engine/document.js';

const doc = await (await fetch(new URL('piece.json', import.meta.url))).json();
runDocument(doc);
