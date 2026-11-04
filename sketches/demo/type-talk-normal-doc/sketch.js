// The recipe recipes/editorial-poster/talk-normal.json run as pure data through runDocument: it should show the same
// picture as the code piece sketches/demo/type-talk-normal (glyphs is a foundation system type).
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/editorial-poster/talk-normal.json', import.meta.url))).json());
