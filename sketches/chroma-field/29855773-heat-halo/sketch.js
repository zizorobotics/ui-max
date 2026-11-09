// arena-29855773 (colour-bloom-1): a document piece; everything lives in piece.json (and masses.wgsl).
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
