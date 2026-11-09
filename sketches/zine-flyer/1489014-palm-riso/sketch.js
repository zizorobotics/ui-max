// arena-1489014 (flat-editorial-1): both sides of a one-ink riso flyer, photographed on black. Both sides' ink is laid out
// as one master (the back printed a little off-square on its sheet), screened and inked in one blue in one print step,
// and multiplied onto the two white cards.
import { runDocumentAt } from '../../../lib/engine/document.js';

runDocumentAt(new URL('piece.json', import.meta.url));
