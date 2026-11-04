// finish-ssao-doc: ambient occlusion from the frame's depth in a document ("post": [["ssao", …]]); everything lives in
// piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
