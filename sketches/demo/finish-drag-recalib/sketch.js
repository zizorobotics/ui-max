// finish-drag-recalib: arena-263741 again, from F's recipe "noise-drag" (recipes/glitch-signal/noise-drag.json), with the
// drag pass where F wrote 40 lines of WGSL; everything lives in piece.json.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
