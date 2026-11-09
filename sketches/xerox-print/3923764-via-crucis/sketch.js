// 3923764-via-crucis: derived from the recipe "telescope-copy" (recipes/xerox-print/telescope-copy.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
