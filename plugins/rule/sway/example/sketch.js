// the example piece of plugins/rule/sway: a document that names the plugin ("plugins": ["rule/sway"]) and uses its rule
import { runDocumentAt } from '../../../../lib/engine/document.js';
runDocumentAt(new URL('piece.json', import.meta.url));
