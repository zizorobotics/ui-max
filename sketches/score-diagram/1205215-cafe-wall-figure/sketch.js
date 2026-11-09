// 1205215-cafe-wall-figure: a document piece (piece.json, written by build.py).
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
