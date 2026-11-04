// print-patterns: the <pattern> library as a card, every fill by name at five tones (3 px per bit). A bot picking a
// fill for a shred, a screen-tone sheet or a logo looks here: the row is the name, the column the tone.
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
