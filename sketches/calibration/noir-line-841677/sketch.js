// noir line, after arena-841677 (a ring of circles): a document piece, everything is in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
