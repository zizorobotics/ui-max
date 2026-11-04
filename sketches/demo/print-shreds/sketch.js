// print-shreds: a photo dithered into a 1-bit sheet (a finish system), then torn into shreds thrown in a heap (a
// scatter system cutting from "@sheet"), a new throw every frame; everything lives in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
