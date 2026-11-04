// arena-174106 (KUNST, Marcel Häusler 2013): a document piece; everything lives in piece.json, the cut in cut.wgsl.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
