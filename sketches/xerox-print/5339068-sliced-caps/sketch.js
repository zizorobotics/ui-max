// 5339068-sliced-caps: a document piece (piece.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
