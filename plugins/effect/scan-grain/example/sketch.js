// the example piece of plugins/effect/scan-grain: a document that names the plugin and uses it
import { runDocumentAt } from '../../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
