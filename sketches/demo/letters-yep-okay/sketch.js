// letters-yep-okay: "Yep. Okay!" (arena-9601242) as a document: distance glyphs warped with an echo; everything lives in
// piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
