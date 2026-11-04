// The document syntax of print.js and image.js in one small piece: an "image" system draws a scan into the layer
// "photo", the collage cuts it (torn, toner, shadow), pastes a crop of the scan itself ("@scan"), a torn paper strip
// and a word in riso pink, the plates slip, and Atkinson takes the board to 1-bit.
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('piece.json', import.meta.url))).json());
