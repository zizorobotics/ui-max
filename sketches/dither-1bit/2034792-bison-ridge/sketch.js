// 2034792-bison-ridge: a document piece; "file:x.wgsl" strings and relative images in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
