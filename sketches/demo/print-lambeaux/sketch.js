// print-lambeaux: derived from the recipe "lambeaux-shreds" (recipes/dither-1bit/lambeaux-shreds.json), redone with the
// scatter system and the <pattern> fills instead of an inline shader; everything lives in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
