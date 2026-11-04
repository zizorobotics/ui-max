// letters-doc: every new letters feature in one document (strokes into a layer extruded as chrome, grow, deform, side
// stripes, env stops, distance glyphs warped with an echo); everything lives in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
