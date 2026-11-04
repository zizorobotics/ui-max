// strokes-lettering: the strokes `text` generator (lib/engine/lettering.js) as a specimen sheet: architect's capitals,
// a looser hand, dynamics, clefs on staves, a word written on and a word waving letter by letter; ink, then paper
import { runDocumentAt } from '../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
