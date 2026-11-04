// Calibration J, 1-bit & stipple: arena-5152581 ("Lambeaux", Nicolas Boillot 2012) as a document.
// The shreds are one shader system (scraps.wgsl): the vocabulary has no pattern fills and no scatter of shapes.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
