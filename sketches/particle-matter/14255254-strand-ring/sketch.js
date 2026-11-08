// arena-14255254 as a document (noir-line-1): piece.json is written by make.mjs (the strands are computed there).
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
