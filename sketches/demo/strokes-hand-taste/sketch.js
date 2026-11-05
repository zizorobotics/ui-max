// strokes-hand-taste: the taste-rings page written by hands captured from it; "file:" strings in piece.json load from this folder
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
