// paper & ink, after arena-195587 (Imaginary Landscape No. 3, a fan of ruled lines over a printed score):
// a document piece, everything is in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
