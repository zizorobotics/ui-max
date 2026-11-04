// smoke-recalib: derived from the recipe "smoke-ball" (recipes/particle-matter/smoke-ball.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
