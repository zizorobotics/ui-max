// letters-twist: a document piece (piece.json): two word columns of extruded type twisted about their own vertical axes
// like ribbons, the walls sliced along the depth into colour bands (text3d deform + side stripes), driven by one ramp.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
