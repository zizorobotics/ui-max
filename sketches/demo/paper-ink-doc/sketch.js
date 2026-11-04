// The four-elements recipe (recipes/score-diagram/four-elements.json) run as pure data through runDocument: strokes and
// glyphs draw ink coverage, paper finishes it (both are foundation names now).
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/score-diagram/four-elements.json', import.meta.url))).json());
