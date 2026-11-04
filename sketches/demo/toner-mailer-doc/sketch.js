// The toner-mailer recipe (recipes/zine-flyer/toner-mailer.json) run as pure data through runDocument: "images",
// a shader system drawn "into" a layer, "@pebbles" and "@face" inside the collage's layers, toner and the scan's blur.
import { runDocument } from '../../../lib/engine/document.js';
runDocument(await (await fetch(new URL('../../../recipes/zine-flyer/toner-mailer.json', import.meta.url))).json());
