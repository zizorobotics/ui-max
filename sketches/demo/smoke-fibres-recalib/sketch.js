// smoke-fibres-recalib: derived from the recipe "smoke-rings-lit" (recipes/particle-matter/smoke-rings-lit.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
