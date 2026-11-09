// arena-25070182 (flat-editorial-1): twelve grey discs, each bitten by an equal black disc slid to its own offset and
// clipped by the circle (an exact two-arc lens), a grey hairline redrawn over each circle, a three-line caption.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
