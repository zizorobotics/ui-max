// A font specimen for 1489014-palm-riso (flat-editorial-1): which stand-in faces this machine has. A missing family
// falls back to Consolas (monospace), so a line set in Consolas is a face that is not installed.
import { runDocumentAt } from '../../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
