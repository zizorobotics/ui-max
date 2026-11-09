// 2122734-orb-run: derived from the recipe "orb-bleed" (recipes/chroma-field/orb-bleed.json); "file:x.wgsl" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
