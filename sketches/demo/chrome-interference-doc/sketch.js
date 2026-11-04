// The recipe recipes/chrome-logo/interference.json run as pure data through runDocument: it should show the same
// picture as the code piece sketches/demo/chrome-interference (text3d, glyphs, glint and amiga are foundation names).
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/chrome-logo/interference.json', import.meta.url))).json());
