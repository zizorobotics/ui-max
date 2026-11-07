// cage-column: a test of a captured hand (sketches/hands-test); "file:" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
