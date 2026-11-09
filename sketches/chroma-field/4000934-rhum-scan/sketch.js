// arena-4000934 (colour-bloom-1): a document piece; everything lives in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
