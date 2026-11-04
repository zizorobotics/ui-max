// The dither-ring recipe (recipes/dither-1bit/dither-ring.json) run as pure data through runDocument: it should
// render what the code piece sketches/demo/dither-ring shows (errorDiffuse is a foundation name).
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/dither-1bit/dither-ring.json', import.meta.url))).json());
