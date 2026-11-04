// print-telescope: derived from the recipe "telescope-riso" (recipes/xerox-print/telescope-riso.json), redone with
// copyGeneration and box-fitted labels; everything lives in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
